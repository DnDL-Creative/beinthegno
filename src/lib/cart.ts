/* ═══════════════════════════════════════════════════════════════════
   Cart — all-Stripe cookie cart. Server-side.

   The `itg_cart` cookie stores a minimal list of line refs
   ({ handle, options, quantity }); full product data (price, title,
   image, type) is hydrated from the catalog at read time so prices can
   never be tampered with client-side. Checkout builds a Stripe Checkout
   Session from the hydrated cart.

   The cookie belongs to the visitor, who can write anything in it, so
   readCookie() is where every line is checked and the count is capped.
   ═══════════════════════════════════════════════════════════════════ */

import { cookies } from "next/headers";
import { getProductByHandle, getProductsByHandles, readProductsByHandles } from "./catalog";
import type { CartLineInput, CartLine, Cart } from "@/types/cart";
import type { CatalogProduct } from "@/types/catalog";

const CART_COOKIE = "itg_cart";
const CART_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const MAX_QTY = 20;

/** Different items one cart can hold. A browser drops a cookie over about
 *  4,000 characters, which is roughly this many shirts. */
const MAX_LINES = 25;
const MAX_COOKIE_CHARS = 3900;

/** Same rule admin uses for a product's handle, plus a generous length. */
const HANDLE_RE = /^[a-z0-9][a-z0-9-]{0,199}$/;

/** Files download once, so a second copy would only charge the buyer twice. */
function isOneOnly(product: CatalogProduct): boolean {
  return product.productType === "digital" || product.productType === "bundle";
}

function maxQty(product: CatalogProduct): number {
  return isOneOnly(product) ? 1 : MAX_QTY;
}

/** The picks in the product's own order (size, then color). Anything the
 *  product doesn't offer stays on the end, where checkout turns it away. */
function inProductOrder(
  product: CatalogProduct,
  options: Record<string, string>
): Record<string, string> {
  const ordered: Record<string, string> = {};
  for (const { name } of product.options) {
    if (options[name] !== undefined) ordered[name] = options[name];
  }
  return { ...ordered, ...options };
}

/** Stable id for a line: handle + its selected options. */
export function lineKey(handle: string, options: Record<string, string>): string {
  const opt = Object.keys(options)
    .sort()
    .map((k) => `${k}:${options[k]}`)
    .join("|");
  return opt ? `${handle}::${opt}` : handle;
}

async function readCookie(): Promise<CartLineInput[]> {
  const store = await cookies();
  const raw = store.get(CART_COOKIE)?.value;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (l): l is CartLineInput =>
          l &&
          typeof l.handle === "string" &&
          HANDLE_RE.test(l.handle) &&
          typeof l.quantity === "number"
      )
      .slice(0, MAX_LINES)
      .map((l) => ({
        handle: l.handle,
        options: l.options && typeof l.options === "object" ? l.options : {},
        quantity: Math.max(1, Math.min(MAX_QTY, Math.floor(l.quantity))),
      }));
  } catch {
    return [];
  }
}

async function writeCookie(lines: CartLineInput[]): Promise<void> {
  const store = await cookies();
  if (lines.length === 0) {
    store.delete(CART_COOKIE);
    return;
  }
  store.set(CART_COOKIE, JSON.stringify(lines), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: CART_COOKIE_MAX_AGE,
    path: "/",
  });
}

/** Raw cookie lines — no hydration. Used by mutations. */
export async function getCartLines(): Promise<CartLineInput[]> {
  return readCookie();
}

/** Hydrated cart for display. Lines whose product is missing or no longer
 *  active are left out and counted in `dropped`. Products that couldn't be
 *  read are a different thing: that sets `incomplete`. The cookie stays as it
 *  is either way. */
export async function getCart(): Promise<Cart> {
  const stored = await readCookie();
  try {
    return (await hydrate(stored, (handles) => getProductsByHandles(handles))).cart;
  } catch (e) {
    console.warn("[intheGno] cart products failed to load:", e);
    const { cart } = await hydrate([], async () => []);
    return { ...cart, incomplete: true };
  }
}

/**
 * The cart as checkout must see it: prices, options and availability read
 * straight from the database, along with the products themselves so the
 * caller can check each line. Throws if the database can't be reached.
 */
export async function getCartForCheckout(): Promise<{
  cart: Cart;
  products: Map<string, CatalogProduct>;
}> {
  return hydrate(await readCookie(), (handles) =>
    readProductsByHandles(handles, true)
  );
}

async function hydrate(
  stored: CartLineInput[],
  load: (handles: string[]) => Promise<CatalogProduct[]>
): Promise<{ cart: Cart; products: Map<string, CatalogProduct> }> {
  const handles = [...new Set(stored.map((l) => l.handle))].sort();
  const found = handles.length > 0 ? await load(handles) : [];
  const products = new Map(found.map((p) => [p.handle, p]));

  const lines: CartLine[] = [];
  let subtotal = 0;
  let currency = "USD";
  let hasPhysical = false;
  let dropped = 0;

  for (const input of stored) {
    const product = products.get(input.handle);
    if (!product) {
      dropped += 1;
      continue;
    }

    const quantity = Math.min(input.quantity, maxQty(product));
    const unitPrice = product.price;
    const lineTotal = unitPrice * quantity;
    subtotal += lineTotal;
    currency = product.currency || currency;
    const requiresShipping =
      product.productType === "physical" || product.requiresShipping;
    if (requiresShipping) hasPhysical = true;

    lines.push({
      lineId: lineKey(input.handle, input.options),
      productId: product.id,
      handle: input.handle,
      title: product.title,
      subtitle: product.subtitle,
      options: inProductOrder(product, input.options),
      image: product.images[0]?.url ?? null,
      unitPrice,
      currency: product.currency,
      quantity,
      lineTotal,
      productType: product.productType,
      requiresShipping,
      oneOnly: isOneOnly(product),
    });
  }

  return {
    cart: {
      lines,
      subtotal,
      currency,
      count: lines.reduce((n, l) => n + l.quantity, 0),
      hasPhysical,
      incomplete: false,
      dropped,
    },
    products,
  };
}

/** Add (or increment) a line. Returns false, changing nothing, when the cart
 *  has no room, so the page never says "added" for something that wasn't.
 *  Throws if the product isn't there to add. */
export async function addItem(
  handle: string,
  options: Record<string, string>,
  quantity = 1
): Promise<boolean> {
  const product = await getProductByHandle(handle);
  if (!product) throw new Error(`No active product "${handle}"`);
  const max = maxQty(product);

  const lines = await readCookie();
  const key = lineKey(handle, options);
  const existing = lines.find((l) => lineKey(l.handle, l.options) === key);
  if (existing) {
    existing.quantity = Math.min(max, existing.quantity + quantity);
  } else {
    lines.push({ handle, options, quantity: Math.min(max, quantity) });
    const size = encodeURIComponent(JSON.stringify(lines)).length;
    if (lines.length > MAX_LINES || size > MAX_COOKIE_CHARS) return false;
  }
  await writeCookie(lines);
  return true;
}

/** Set a line's quantity (<=0 removes it). */
export async function setQty(lineId: string, quantity: number): Promise<void> {
  let lines = await readCookie();
  if (quantity <= 0) {
    lines = lines.filter((l) => lineKey(l.handle, l.options) !== lineId);
  } else {
    const line = lines.find((l) => lineKey(l.handle, l.options) === lineId);
    if (line) {
      const product = await getProductByHandle(line.handle);
      line.quantity = Math.min(product ? maxQty(product) : MAX_QTY, quantity);
    }
  }
  await writeCookie(lines);
}

/** Remove a line. */
export async function removeItem(lineId: string): Promise<void> {
  const lines = (await readCookie()).filter(
    (l) => lineKey(l.handle, l.options) !== lineId
  );
  await writeCookie(lines);
}

/** Empty the cart (after successful checkout). */
export async function clearCart(): Promise<void> {
  await writeCookie([]);
}

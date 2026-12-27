import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { getCartForCheckout } from "@/lib/cart";
import { getPurchasability } from "@/lib/catalog";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { SITE_URL, shippingCents } from "@/lib/constants";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import type { CartLine } from "@/types/cart";
import type { ProductOptionGroup } from "@/types/catalog";

export const runtime = "nodejs";

// Every try writes an order row and opens a Stripe checkout. Twenty in ten
// minutes leaves room for someone going back and forth to change their cart.
const LIMIT = 20;
const WINDOW_MS = 10 * 60 * 1000;

function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL || SITE_URL;
}

const SHIP_COUNTRIES: Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[] =
  ["US", "CA", "GB", "AU", "DE", "FR", "IT", "ES", "NL", "IE", "NZ"];

/** "All Outta Loosh (M, Black)". The picks are part of the name, so they show
 *  wherever Stripe, the emails and the order page show the item. */
function itemName(line: CartLine): string {
  const picks = Object.values(line.options);
  return picks.length ? `${line.title} (${picks.join(", ")})` : line.title;
}

/**
 * Did the buyer pick exactly what this product offers: every choice made,
 * each one from its own list, and nothing extra? The picks come from the
 * buyer's cookie and end up on the order and in Stripe, so without this
 * someone could write their own size or a note to whoever packs it.
 */
function optionsMatch(
  groups: ProductOptionGroup[],
  picked: Record<string, string>
): boolean {
  const names = new Set(groups.map((g) => g.name));
  return (
    Object.keys(picked).length === names.size &&
    [...names].every((name) =>
      groups.some((g) => g.name === name && g.values.includes(picked[name]))
    )
  );
}

/**
 * Build a Stripe Checkout Session from the cookie cart (digital +
 * physical in one order). Creates a pending itg_orders row + line items;
 * once Stripe says it's paid, lib/orders.ts opens the downloads, emails the
 * shop and the buyer, and hands shirts to the print shop.
 *
 * POST (no body) → { url }  (redirect the browser there)
 */
export async function POST(request: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "Checkout isn't wired up yet. Add STRIPE_SECRET_KEY." },
      { status: 503 }
    );
  }

  const gate = rateLimit(`checkout:${clientIp(request)}`, LIMIT, WINDOW_MS);
  if (!gate.ok) {
    return NextResponse.json(
      { error: "That's a lot of tries in a row. Please wait a few minutes and check out again." },
      { status: 429, headers: { "Retry-After": String(gate.retryAfter) } }
    );
  }

  // Never charge for part of an order because one item couldn't be read.
  let loaded: Awaited<ReturnType<typeof getCartForCheckout>>;
  try {
    loaded = await getCartForCheckout();
  } catch (e) {
    console.error("[intheGno] Checkout could not read the catalog:", e);
    return NextResponse.json(
      {
        error:
          "We couldn't read your whole cart just now, so nothing was charged. Try again in a moment.",
      },
      { status: 503 }
    );
  }
  const { cart, products } = loaded;
  if (cart.lines.length === 0) {
    return NextResponse.json({ error: "Your cart is empty." }, { status: 400 });
  }

  // ── SERVER-SIDE PURCHASABILITY GATE ────────────────────────────────
  // The product page disables the buy button for unpurchasable items, but
  // that is UI only: the cart cookie is client-controlled and add-to-cart
  // accepts any active handle. Without this check a digital/bundle product
  // with ZERO deliverable files could be paid for and deliver nothing.
  // Re-run the SAME getPurchasability the UI uses, against fresh catalog
  // data, so an asset deleted after add-to-cart is caught too.
  const blocked: string[] = [];
  const pickAgain: string[] = [];
  for (const line of cart.lines) {
    const fresh = products.get(line.handle);
    if (!fresh || !getPurchasability(fresh).canBuy) {
      blocked.push(line.title);
    } else if (!optionsMatch(fresh.options, line.options)) {
      pickAgain.push(line.title);
    }
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      blocked.push(line.title);
    }
  }
  if (blocked.length > 0) {
    return NextResponse.json(
      {
        error: `Not available right now: ${[...new Set(blocked)].join(
          ", "
        )}. Please remove ${blocked.length > 1 ? "them" : "it"} from your cart.`,
      },
      { status: 400 }
    );
  }
  if (pickAgain.length > 0) {
    const names = [...new Set(pickAgain)].join(", ");
    return NextResponse.json(
      {
        error: `The choices for ${names} have changed. Please remove ${
          pickAgain.length > 1 ? "them" : "it"
        } from your cart, then add ${
          pickAgain.length > 1 ? "them" : "it"
        } again.`,
      },
      { status: 400 }
    );
  }

  const db = createSupabaseAdminClient();

  // Pending order + items (authoritative prices from the catalog).
  const { data: order, error: orderErr } = await db
    .from("itg_orders")
    .insert({
      amount_total: cart.subtotal,
      currency: cart.currency,
      status: "pending",
      stripe_session_id: `pending_${crypto.randomUUID()}`,
    })
    .select("id")
    .single<{ id: string }>();

  if (orderErr || !order) {
    console.error("[intheGno] Failed to create order:", orderErr);
    return NextResponse.json({ error: "Could not start checkout." }, { status: 500 });
  }

  const { error: itemsErr } = await db.from("itg_order_items").insert(
    cart.lines.map((l: CartLine) => ({
      order_id: order.id,
      product_id: l.productId,
      title: itemName(l),
      unit_amount: l.unitPrice,
      quantity: l.quantity,
    }))
  );

  // Without line items the order can never be fulfilled (fulfillPaidOrder
  // reads them to find physical goods), so bail BEFORE taking money.
  if (itemsErr) {
    console.error("[intheGno] Failed to create order items:", itemsErr);
    await db.from("itg_orders").delete().eq("id", order.id);
    return NextResponse.json({ error: "Could not start checkout." }, { status: 500 });
  }

  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = cart.lines.map(
    (l) => ({
      quantity: l.quantity,
      price_data: {
        currency: l.currency.toLowerCase(),
        unit_amount: Math.round(l.unitPrice * 100),
        product_data: {
          name: itemName(l),
          // Stripe turns down the whole checkout if a picture isn't a full web
          // address, and pictures kept in /public start with a slash.
          ...(l.image ? { images: [new URL(l.image, siteUrl()).toString()] } : {}),
        },
      },
    })
  );

  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "payment",
    line_items: lineItems,
    metadata: { itg_order_id: order.id },
    success_url: `${siteUrl()}/downloads/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl()}/cart?canceled=1`,
  };

  // Physical goods → collect a shipping address + a shipping rate.
  // Honors the advertised free-shipping threshold instead of charging the
  // flat rate on every order.
  if (cart.hasPhysical) {
    const amount = shippingCents(cart.subtotal);

    params.shipping_address_collection = { allowed_countries: SHIP_COUNTRIES };
    params.shipping_options = [
      {
        shipping_rate_data: {
          type: "fixed_amount",
          display_name: amount === 0 ? "Free shipping" : "Standard shipping",
          fixed_amount: {
            amount,
            currency: cart.currency.toLowerCase(),
          },
        },
      },
    ];
  }

  let session: Stripe.Checkout.Session;
  try {
    session = await getStripe().checkout.sessions.create(params);
  } catch (e) {
    // Don't leave an orphan pending order behind a failed session.
    console.error("[intheGno] Stripe session create failed:", e);
    await db.from("itg_order_items").delete().eq("order_id", order.id);
    await db.from("itg_orders").delete().eq("id", order.id);
    return NextResponse.json(
      { error: "Could not reach checkout. Please try again." },
      { status: 502 }
    );
  }

  // Bind the order to the real session id. The webhook looks orders up by
  // this id, so a silent failure here would strand a paid order — log it.
  // (markOrderPaidFromSession also falls back to metadata.itg_order_id.)
  const { error: bindErr } = await db
    .from("itg_orders")
    .update({ stripe_session_id: session.id })
    .eq("id", order.id);
  if (bindErr) {
    console.error(
      `[intheGno] Failed to bind session ${session.id} to order ${order.id}:`,
      bindErr
    );
  }

  return NextResponse.json({ url: session.url });
}

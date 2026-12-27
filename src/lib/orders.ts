/* ═══════════════════════════════════════════════════════════════════
   Orders — paid, refunded, delivered. Server-side only.
   Shared by the Stripe webhook, the checkout success page, and the
   tokenized download endpoints.
   ═══════════════════════════════════════════════════════════════════ */

import type Stripe from "stripe";
import { createSupabaseAdminClient } from "./supabase-admin";
import { getStripe } from "./stripe";
import { isPrintifyConfigured, createPrintifyOrder } from "./printify";
import { orderPageUrl, sendBuyerEmail, sendShopNotice, type OrderSummary } from "./order-mail";
import type {
  ItgOrderRow,
  ItgOrderItemRow,
  ItgProductAssetRow,
} from "@/types/database";

/** How long download links stay live after purchase. */
const DOWNLOAD_WINDOW_DAYS = 30;

export type OrderFile = {
  assetId: string;
  productTitle: string;
  kind: ItgProductAssetRow["kind"];
  label: string;
  fileName: string;
  sizeBytes: number;
  durationSeconds: number | null;
};

/** The short number a buyer can quote: the front of the order's own id. */
export function orderNumber(orderId: string): string {
  return orderId.slice(0, 8).toUpperCase();
}

export type FulfilledOrder = {
  order: ItgOrderRow;
  items: ItgOrderItemRow[];
  files: OrderFile[];
};

/** When downloads close for an order that is paid right now. */
function downloadsCloseAt(): string {
  const expires = new Date();
  expires.setDate(expires.getDate() + DOWNLOAD_WINDOW_DAYS);
  return expires.toISOString();
}

/**
 * Mark the order behind a Stripe Checkout Session as paid.
 * Idempotent — safe to call from both the webhook and the success
 * page. Only a PENDING order moves, and the database makes sure exactly
 * one caller moves it, so a refunded order never reopens and the emails
 * and print order behind `alreadyPaid: false` happen once.
 *
 * Returns the order plus `alreadyPaid`, so callers can tell a FIRST
 * transition to paid from a repeat call. A repeat call gets the order as
 * it stands now, which may be `refunded`.
 *
 * Throws on a DB failure so the webhook can return a non-2xx and let
 * Stripe retry. A missing order row returns null (retrying won't help).
 */
export async function markOrderPaidFromSession(
  session: Stripe.Checkout.Session
): Promise<(ItgOrderRow & { alreadyPaid: boolean }) | null> {
  if (session.payment_status !== "paid") return null;

  const db = createSupabaseAdminClient();
  // Look up by session id, falling back to the order id we stamped into
  // metadata at checkout — covers the case where binding the real session
  // id to the row failed and it is still `pending_<uuid>`.
  const metadataOrderId =
    typeof session.metadata?.itg_order_id === "string"
      ? session.metadata.itg_order_id
      : null;

  const bySession = await db
    .from("itg_orders")
    .select("*")
    .eq("stripe_session_id", session.id)
    .maybeSingle<ItgOrderRow>();
  // A failed read is not "no such order": throw, so Stripe tries again.
  if (bySession.error) throw new Error(`Couldn't read the order: ${bySession.error.message}`);
  let existing = bySession.data;

  if (!existing && metadataOrderId) {
    const byId = await db
      .from("itg_orders")
      .select("*")
      .eq("id", metadataOrderId)
      .maybeSingle<ItgOrderRow>();
    if (byId.error) throw new Error(`Couldn't read the order: ${byId.error.message}`);
    existing = byId.data;
  }

  if (!existing) {
    console.warn(`[intheGno] No order row for Stripe session ${session.id}`);
    return null;
  }
  // Paid already, or refunded since: either way there's nothing left to run.
  if (existing.status !== "pending") return { ...existing, alreadyPaid: true };

  const { data: updated, error } = await db
    .from("itg_orders")
    .update({
      status: "paid",
      email: session.customer_details?.email ?? existing.email,
      stripe_payment_intent:
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id ?? "",
      amount_total: (session.amount_total ?? 0) / 100,
      // Keep the row bound to the real session id even if the checkout-side
      // binding update failed (row would otherwise stay `pending_<uuid>`).
      stripe_session_id: session.id,
      expires_at: downloadsCloseAt(),
    })
    .eq("id", existing.id)
    .eq("status", "pending")
    .select("*")
    .maybeSingle<ItgOrderRow>();

  // THROW, don't swallow: the caller (webhook) must fail loudly so Stripe
  // retries. Returning null here silently stranded paid orders as pending.
  if (error) {
    console.error("[intheGno] Failed to mark order paid:", error);
    throw new Error(`Failed to mark order ${existing.id} paid: ${error.message}`);
  }
  if (updated) return { ...updated, alreadyPaid: false };

  // Nothing was pending any more: the other caller got there first.
  const { data: current, error: rereadError } = await db
    .from("itg_orders")
    .select("*")
    .eq("id", existing.id)
    .maybeSingle<ItgOrderRow>();
  if (rereadError || !current) {
    throw new Error(
      `Failed to re-read order ${existing.id}: ${rereadError?.message ?? "no row returned"}`
    );
  }
  return { ...current, alreadyPaid: true };
}

/* ── REFUNDS + DISPUTES ──────────────────────────────────────────── */

/**
 * The order behind a Stripe payment. An order that was never marked paid
 * has no payment id saved yet, so for those Stripe is asked which checkout
 * the payment came from. Null when the payment isn't one of our orders.
 */
async function findOrderIdForPayment(paymentIntentId: string): Promise<string | null> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("itg_orders")
    .select("id")
    .eq("stripe_payment_intent", paymentIntentId)
    .limit(1)
    .maybeSingle<{ id: string }>();
  if (error) throw error;
  if (data) return data.id;

  const sessions = await getStripe().checkout.sessions.list({
    payment_intent: paymentIntentId,
    limit: 1,
  });
  return sessions.data[0]?.metadata?.itg_order_id ?? null;
}

/**
 * Close an order after a full refund or a card dispute: the download page
 * and every file link on it stop working. Records what already happened in
 * Stripe; it never refunds anything. Throws on a failure so Stripe retries.
 */
export async function closeOrderForPayment(paymentIntentId: string | null): Promise<void> {
  // Unpaid orders are saved with an EMPTY payment id. Without one there is
  // nothing to match, and matching on it would close every pending order.
  if (!paymentIntentId) return;
  const orderId = await findOrderIdForPayment(paymentIntentId);
  if (!orderId) return;

  const { error } = await createSupabaseAdminClient()
    .from("itg_orders")
    .update({ status: "refunded", stripe_payment_intent: paymentIntentId })
    .eq("id", orderId)
    .in("status", ["pending", "paid"]);
  if (error) throw error;
}

/**
 * Reopen an order after a dispute ended in our favor: the buyer did pay, so
 * they get their downloads back with a fresh window.
 */
export async function reopenOrderForPayment(paymentIntentId: string | null): Promise<void> {
  if (!paymentIntentId) return;
  const orderId = await findOrderIdForPayment(paymentIntentId);
  if (!orderId) return;

  const { error } = await createSupabaseAdminClient()
    .from("itg_orders")
    .update({ status: "paid", expires_at: downloadsCloseAt() })
    .eq("id", orderId)
    .eq("status", "refunded");
  if (error) throw error;
}

/* ── FULFILLMENT ─────────────────────────────────────────────────── */

type PaidItem = {
  title: string;
  quantity: number;
  unit_amount: number;
  product_id: string | null;
  /** Null when the product has been deleted since. */
  itg_products: {
    product_type: string;
    requires_shipping: boolean;
    metadata: unknown;
  } | null;
};

/** What was bought, or null if it can't be read. Asks twice, because this runs
 *  once per order and a blip here would cost both emails their list. */
async function loadPaidItems(orderId: string): Promise<PaidItem[] | null> {
  for (let tries = 0; tries < 2; tries++) {
    const { data, error } = await createSupabaseAdminClient()
      .from("itg_order_items")
      .select(
        "title, quantity, unit_amount, product_id, itg_products(product_type, requires_shipping, metadata)"
      )
      .eq("order_id", orderId);
    // The client types the joined product as a list; it is one row or null.
    if (!error) return (data ?? []) as unknown as PaidItem[];
    console.error(`[intheGno] Order ${orderId} is PAID but its items couldn't be read:`, error);
  }
  return null;
}

const deliversFiles = ({ itg_products: p }: PaidItem) =>
  p?.product_type === "digital" || p?.product_type === "bundle";

/** Same rule as the cart: anything that has to be mailed. A file never is. */
function isMailed({ itg_products: p }: PaidItem): boolean {
  return p?.product_type === "physical" || (p?.product_type !== "digital" && Boolean(p?.requires_shipping));
}

/** Does this order have anything to download? If the files can't be counted,
 *  go by what was bought, so a buyer never misses their link over a hiccup. */
async function hasDownloads(items: PaidItem[]): Promise<boolean> {
  const productIds = items
    .map((i) => i.product_id)
    .filter((id): id is string => Boolean(id));
  if (productIds.length === 0) return false;
  const { count, error } = await createSupabaseAdminClient()
    .from("itg_product_assets")
    .select("id", { count: "exact", head: true })
    .in("product_id", productIds)
    .eq("is_preview", false);
  return error ? items.some(deliversFiles) : (count ?? 0) > 0;
}

const PRINT_BY_HAND = "Nothing has gone to the print shop. Place the print order yourself.";

/**
 * The Printify item number for one order line, or null when there isn't one.
 * They live in itg_products.metadata.printify.variants, keyed
 * "Size:M|Color:Black"; an order line carries the same picks in its title,
 * "All Outta Loosh (M, Black)".
 */
function printifyVariantId(item: PaidItem): number | null {
  const metadata = item.itg_products?.metadata as
    | { printify?: { variants?: Record<string, unknown> } }
    | null
    | undefined;
  for (const [key, id] of Object.entries(metadata?.printify?.variants ?? {})) {
    const picks = key.split("|").map((part) => part.slice(part.indexOf(":") + 1));
    if (item.title.endsWith(`(${picks.join(", ")})`)) {
      return typeof id === "number" && id > 0 ? id : null;
    }
  }
  return null;
}

/**
 * Hand the shirts to Printify if everything it needs is really there, and
 * say in plain words what happened. Never throws and never sends a made-up
 * item number: when in doubt the order is left for a person to place.
 */
async function printOrder(
  orderId: string,
  physical: PaidItem[],
  session: Stripe.Checkout.Session
): Promise<string> {
  if (!isPrintifyConfigured()) return PRINT_BY_HAND;

  const lineItems: { variantId: number; quantity: number }[] = [];
  for (const item of physical) {
    const variantId = printifyVariantId(item);
    if (!variantId) {
      return `${PRINT_BY_HAND} Printify has no item number saved for ${item.title}.`;
    }
    lineItems.push({ variantId, quantity: item.quantity });
  }

  const ship = shipTo(session);
  const addr = ship?.address;
  if (!addr) return `${PRINT_BY_HAND} Stripe sent no shipping address.`;

  const [first, ...rest] = (ship.name ?? "").split(" ");
  try {
    await createPrintifyOrder({
      externalId: orderId,
      lineItems,
      address: {
        first_name: first || "Customer",
        last_name: rest.join(" ") || "-",
        email: session.customer_details?.email ?? "",
        country: addr.country ?? "US",
        region: addr.state ?? "",
        address1: addr.line1 ?? "",
        address2: addr.line2 ?? undefined,
        city: addr.city ?? "",
        zip: addr.postal_code ?? "",
      },
    });
    return "Sent to Printify. Check it there before it prints.";
  } catch (e) {
    // A refusal and a lost answer look the same from here, and after a lost
    // answer the order may be sitting in Printify already.
    console.error(`[intheGno] Printify fulfillment failed for ${orderId}:`, e);
    return "Printify didn't confirm this order. Look for it in Printify first, and place it yourself if it isn't there.";
  }
}

/** Where the order goes: the shipping address, or the billing one if that's all there is. */
function shipTo(
  session: Stripe.Checkout.Session
): { name?: string | null; address?: Stripe.Address | null } | null {
  return session.collected_information?.shipping_details ?? session.customer_details ?? null;
}

/**
 * Everything that happens once, right after an order is first paid:
 *   1. the buyer gets one email: what they bought and their download link
 *   2. printed items go to Printify, if it's connected
 *   3. we get one email: what to make, where it goes, and anything above
 *      that didn't work
 *
 * Call it ONLY for the caller that got `alreadyPaid: false`, webhook or
 * success page. It never throws: the order is already saved as paid, so a
 * failure here is reported in the email and the log instead of retried.
 */
export async function fulfillPaidOrder(
  order: ItgOrderRow,
  session: Stripe.Checkout.Session
): Promise<void> {
  const found = await loadPaidItems(order.id);
  const items = found ?? [];
  const notes: string[] = [];

  let downloads: OrderSummary["downloads"] = "none";
  if (!found) {
    downloads = "unsure";
    notes.push(
      `The shop couldn't read what's in this order, so look it up in Stripe. The buyer's own page is ${orderPageUrl(order)}`
    );
  } else if (await hasDownloads(items)) {
    downloads = "files";
  } else if (items.some(deliversFiles)) {
    downloads = "unsure";
    notes.push(
      "This order includes a download, but no file is attached to that product. Upload it in the admin and the buyer's page will show it."
    );
  }
  for (const item of items.filter((i) => !i.itg_products)) {
    notes.push(`${item.title} has been deleted from the shop, so check what this buyer is owed.`);
  }

  // Checkout asks for a shipping address only when something has to be mailed,
  // which settles it for an item whose product can't be read.
  const physical = items.filter(isMailed);
  const mailed =
    physical.length > 0 ||
    ((!found || items.some((i) => !i.itg_products)) &&
      Boolean(session.collected_information?.shipping_details));

  const summary: OrderSummary = {
    number: orderNumber(order.id),
    order,
    lines: items.map((i) => ({
      title: i.title,
      quantity: i.quantity,
      total: Number(i.unit_amount) * i.quantity,
    })),
    shipping: mailed ? (session.shipping_cost?.amount_total ?? 0) / 100 : null,
    shipTo: mailed ? shipTo(session) : null,
    downloads,
  };

  const failed = (e: unknown) => {
    console.error(`[intheGno] Order ${order.id} email broke:`, e);
    return false;
  };
  if (!(await sendBuyerEmail(summary).catch(failed))) {
    notes.push(
      downloads === "none"
        ? "The buyer's email didn't go through, so please write to them yourself."
        : `The buyer's email didn't go through, so please send them their download page: ${orderPageUrl(order)}`
    );
  }

  let printing: string | null = null;
  if (physical.length) printing = await printOrder(order.id, physical, session);
  else if (mailed) printing = PRINT_BY_HAND;

  const notified = await sendShopNotice({
    ...summary,
    printing,
    toFill: mailed || items.some((i) => !deliversFiles(i)),
    notes,
    livemode: session.livemode,
  }).catch(failed);
  if (!notified) {
    console.error(
      `[intheGno] Order ${order.id} is PAID and the shop was NOT emailed. Look it up in Stripe:`,
      items.map((i) => `${i.quantity}x ${i.title}`).join(", "),
      ...notes
    );
  }
}

/**
 * Load a paid, unexpired order with its deliverable files.
 * Returns null for unknown tokens, unpaid orders, or expired windows.
 * Throws if the database can't be read, so a buyer is never told a good
 * link has expired.
 */
export async function getFulfilledOrder(token: string): Promise<FulfilledOrder | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;

  const db = createSupabaseAdminClient();
  const { data: order, error: orderErr } = await db
    .from("itg_orders")
    .select("*")
    .eq("download_token", token)
    .eq("status", "paid")
    .maybeSingle<ItgOrderRow>();
  if (orderErr) throw new Error(`Couldn't read the order: ${orderErr.message}`);

  if (!order) return null;
  if (order.expires_at && new Date(order.expires_at) < new Date()) return null;

  const { data: items, error: itemsErr } = await db
    .from("itg_order_items")
    .select("*")
    .eq("order_id", order.id);
  if (itemsErr) throw new Error(`Couldn't read the order's items: ${itemsErr.message}`);

  const orderItems = (items ?? []) as ItgOrderItemRow[];
  const productIds = orderItems
    .map((i) => i.product_id)
    .filter((id): id is string => Boolean(id));

  let files: OrderFile[] = [];
  if (productIds.length > 0) {
    const { data: assets, error: assetsErr } = await db
      .from("itg_product_assets")
      .select("*")
      .in("product_id", productIds)
      .eq("is_preview", false)
      .order("sort_order", { ascending: true });
    if (assetsErr) throw new Error(`Couldn't read the order's files: ${assetsErr.message}`);

    const titleById = new Map(orderItems.map((i) => [i.product_id, i.title]));
    files = ((assets ?? []) as ItgProductAssetRow[]).map((a) => ({
      assetId: a.id,
      productTitle: titleById.get(a.product_id) ?? "",
      kind: a.kind,
      label: a.label || a.file_name,
      fileName: a.file_name,
      sizeBytes: a.size_bytes,
      durationSeconds: a.duration_seconds,
    }));
  }

  return { order, items: orderItems, files };
}

/**
 * Resolve the R2 key for one asset within a paid order, bumping the
 * download counter. Returns null if the asset isn't part of the order.
 */
export async function resolveOrderAsset(
  token: string,
  assetId: string
): Promise<{ r2Key: string; fileName: string } | null> {
  const fulfilled = await getFulfilledOrder(token);
  if (!fulfilled) return null;
  if (!fulfilled.files.some((f) => f.assetId === assetId)) return null;

  const db = createSupabaseAdminClient();
  const { data: asset, error: assetErr } = await db
    .from("itg_product_assets")
    .select("r2_key, file_name")
    .eq("id", assetId)
    .eq("is_preview", false)
    .maybeSingle<{ r2_key: string; file_name: string }>();
  if (assetErr) throw new Error(`Couldn't read the file: ${assetErr.message}`);

  if (!asset) return null;

  await db
    .from("itg_orders")
    .update({ download_count: fulfilled.order.download_count + 1 })
    .eq("id", fulfilled.order.id);

  return { r2Key: asset.r2_key, fileName: asset.file_name };
}

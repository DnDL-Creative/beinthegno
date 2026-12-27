/* ═══════════════════════════════════════════════════════════════════
   Order emails (Brevo). Server-side only.

     sendBuyerEmail()  → the buyer: what they bought, and the way to
                         their files when there are any
     sendShopNotice()  → us: what to make, where it goes, and anything
                         that went wrong along the way

   One of each per paid order, both sent by fulfillPaidOrder() in
   orders.ts. They never throw: a failed email comes back as false and is
   logged loudly, because the order itself is already paid and saved.

   They need BREVO_API_KEY and EMAIL_FROM, like the freebie email.
   ═══════════════════════════════════════════════════════════════════ */

import type Stripe from "stripe";
import type { ItgOrderRow } from "@/types/database";
import { formatDate } from "@/utils/dates";
import { formatPrice } from "@/utils/formatPrice";
import { emailConfigured, sendEmail } from "./brevo";
import { SHOP_EMAIL } from "./constants";
import { escapeHtml } from "./freebie-mail";

/** With the www, because the bare address only redirects here. */
const MAIL_SITE = "https://www.beinthegno.com";

export type OrderLine = { title: string; quantity: number; total: number };

export type OrderSummary = {
  number: string;
  order: ItgOrderRow;
  /** Empty when the items couldn't be read. */
  lines: OrderLine[];
  /** What the buyer paid for shipping, or null when nothing is mailed. */
  shipping: number | null;
  shipTo: { name?: string | null; address?: Stripe.Address | null } | null;
  /** "files" to download, "unsure" when a file is owed but we can't see it. */
  downloads: "files" | "unsure" | "none";
};

/** True when order emails can go out at all. */
export function orderMailReady(): boolean {
  return emailConfigured() && Boolean(process.env.EMAIL_FROM);
}

export function orderPageUrl(order: ItgOrderRow): string {
  return `${MAIL_SITE}/downloads/${order.download_token}`;
}

function money(amount: number, order: ItgOrderRow): string {
  return formatPrice({ amount: String(amount), currencyCode: order.currency || "USD" });
}

/** What was bought and what it came to, one line each. */
function receiptLines({ lines, shipping, order }: OrderSummary): string[] {
  return [
    ...lines.map((l) => `${l.quantity} x ${l.title}: ${money(l.total, order)}`),
    ...(shipping === null ? [] : [`Shipping: ${shipping ? money(shipping, order) : "free"}`]),
    `Total: ${money(Number(order.amount_total), order)}`,
  ];
}

function addressLines(shipTo: OrderSummary["shipTo"]): string[] {
  const a = shipTo?.address;
  if (!a) return [];
  const cityLine = [a.city, [a.state, a.postal_code].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  return [shipTo?.name, a.line1, a.line2, cityLine, a.country].filter(
    (line): line is string => Boolean(line)
  );
}

/** One of our own addresses. Only these become links: names and addresses are
 *  typed by the buyer, and nothing in them should be clickable. */
type OwnLink = { href: string; button?: string };

/** Each block is a paragraph; a block's lines sit under one another. */
type Block = (string | OwnLink)[];

function asText(blocks: Block[]): string {
  return blocks
    .map((b) => b.map((line) => (typeof line === "string" ? line : line.href)).join("\n"))
    .join("\n\n");
}

function asHtml(title: string, blocks: Block[]): string {
  const asLine = (line: string | OwnLink) => {
    if (typeof line === "string") return escapeHtml(line);
    const href = escapeHtml(line.href);
    const link = `<a href="${href}" style="color:#B87333">${href}</a>`;
    if (!line.button) return link;
    return `<a href="${href}" style="display:inline-block;background:#B87333;color:#fff;text-decoration:none;font-family:'Space Grotesk',Arial,sans-serif;font-size:14px;letter-spacing:0.02em;padding:12px 22px;border-radius:8px;margin:0 0 14px">${escapeHtml(line.button)}</a><br>
      <span style="font-size:13px;color:#8A7D6B">Or paste this link in your browser:<br>${link}</span>`;
  };
  return `<div style="font-family:Georgia,'Times New Roman',serif;max-width:520px;margin:0 auto;color:#2b2320;line-height:1.6;font-size:16px">
    <p style="font-family:'Space Grotesk',Arial,sans-serif;font-size:11px;letter-spacing:0.18em;color:#B87333;margin:0 0 6px">intheGno</p>
    <h1 style="font-family:'Space Grotesk',Arial,sans-serif;font-weight:600;font-size:22px;color:#1C1C1C;margin:0 0 14px">${escapeHtml(title)}</h1>
    ${blocks.map((b) => `<p style="margin:0 0 20px">${b.map(asLine).join("<br>")}</p>`).join("\n    ")}
  </div>`;
}

/** Send, and ask once more if Brevo clearly said "not now". A request that
 *  got no answer is left alone, since that email may already be on its way. */
async function send(
  what: string,
  mail: { to: string; replyTo: string; subject: string; title: string; blocks: Block[] }
): Promise<boolean> {
  const from = process.env.EMAIL_FROM;
  if (!emailConfigured() || !from || !mail.to) {
    console.error(`[intheGno] ${what} NOT SENT: BREVO_API_KEY, EMAIL_FROM or the address is missing.`);
    return false;
  }

  const input = {
    from,
    to: mail.to,
    replyTo: mail.replyTo || undefined,
    subject: mail.subject,
    html: asHtml(mail.title, mail.blocks),
    text: asText([[mail.title], ...mail.blocks]),
  };
  let { error } = await sendEmail(input);
  if (error?.status && (error.status === 429 || error.status >= 500)) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    ({ error } = await sendEmail(input));
  }
  if (error) console.error(`[intheGno] ${what} NOT SENT:`, error.message);
  return !error;
}

/** To the buyer. With files it's their own copy of the download link, so
 *  closing the tab after paying doesn't cost them the files. */
export async function sendBuyerEmail(summary: OrderSummary): Promise<boolean> {
  const { number, order, downloads } = summary;
  const until = order.expires_at ? formatDate(order.expires_at) : null;
  const bought = receiptLines(summary);
  const mailTo = addressLines(summary.shipTo);
  const mailing: Block[] = mailTo.length ? [["We're mailing your order to:", ...mailTo]] : [];

  if (downloads === "files") {
    const stays = until ? `, which stays open until ${until}` : "";
    return send(`Buyer email for order ${order.id}`, {
      to: order.email,
      replyTo: SHOP_EMAIL,
      subject: "Your downloads from intheGno",
      title: "Your downloads are ready",
      blocks: [
        [
          `Thank you for your order. Your files are waiting on your own download page${stays}. Save them to your device and they're yours to keep.`,
        ],
        [{ href: orderPageUrl(order), button: "Open your downloads" }],
        [`Order ${number}:`, ...bought],
        ...mailing,
        [
          "Anyone with this link can open your files, so please keep it to yourself. If a file gives you trouble, reply to this email and we'll sort it out.",
        ],
      ],
    });
  }

  const page: Block[] =
    downloads === "unsure"
      ? [
          [
            "Any files you bought will be on your order page:",
            { href: orderPageUrl(order) },
            ...(until ? [`That page stays open until ${until}.`] : []),
          ],
        ]
      : [];
  return send(`Buyer email for order ${order.id}`, {
    to: order.email,
    replyTo: SHOP_EMAIL,
    subject: `Your intheGno order ${number}`,
    title: `Order ${number}`,
    blocks: [
      ["Thank you for your order:", ...bought],
      ...page,
      ...mailing,
      [`If anything looks wrong, write to ${SHOP_EMAIL} and include your order number.`],
    ],
  });
}

/** To the shop: what to make, who it's for, where it goes, and `notes` for
 *  anything a person has to look at. */
export async function sendShopNotice(
  summary: OrderSummary & {
    printing: string | null;
    toFill: boolean;
    notes: string[];
    livemode: boolean;
  }
): Promise<boolean> {
  const { number, order, printing, toFill, notes, livemode } = summary;
  const mailTo = addressLines(summary.shipTo);
  const blocks: Block[] = [
    ...notes.map((note) => [note]),
    receiptLines(summary),
    ["Buyer:", order.email || "no email given"],
  ];
  if (printing) {
    blocks.push(["Mail it to:", ...(mailTo.length ? mailTo : ["No address came through. Check the payment in Stripe."])]);
    blocks.push(["Printing:", printing]);
  }
  if (order.stripe_payment_intent) {
    blocks.push([
      "The payment in Stripe:",
      {
        href: `https://dashboard.stripe.com/${livemode ? "" : "test/"}payments/${order.stripe_payment_intent}`,
      },
    ]);
  }

  const status = notes.length ? " needs a look" : toFill ? " to fill" : "";
  return send(`Shop notice for order ${order.id}`, {
    to: SHOP_EMAIL,
    replyTo: order.email,
    subject: `${livemode ? "" : "TEST: "}Order ${number}${status}: ${money(Number(order.amount_total), order)}`,
    title: `Order ${number} is paid`,
    blocks,
  });
}

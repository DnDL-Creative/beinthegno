import { NextResponse, after } from "next/server";
import type Stripe from "stripe";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import {
  markOrderPaidFromSession,
  fulfillPaidOrder,
  closeOrderForPayment,
  reopenOrderForPayment,
} from "@/lib/orders";

export const runtime = "nodejs";

/**
 * Stripe Webhook — the authoritative word on every order: paid, refunded
 * or disputed.
 * Configure in Stripe Dashboard → Developers → Webhooks:
 *   endpoint  https://www.beinthegno.com/api/webhooks/stripe
 *             (keep the www: without it the address redirects, and Stripe
 *             counts a redirect as a failed delivery)
 *   payload   Snapshot (constructEvent can't read Thin)
 *   events    checkout.session.completed
 *             checkout.session.async_payment_succeeded  (bank payments that
 *                                                        clear days later)
 *             charge.refunded
 *             charge.dispute.created
 *             charge.dispute.closed
 * and set STRIPE_WEBHOOK_SECRET.
 */
export async function POST(request: Request) {
  if (!isStripeConfigured() || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Stripe not configured" }, { status: 503 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const body = await request.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error("[intheGno] Stripe webhook signature verification failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    await handleEvent(event);
  } catch (err) {
    // A transient DB failure must NOT be acked. Returning 500 makes
    // Stripe retry with backoff instead of marking the event delivered
    // and stranding a paid order as `pending` forever.
    console.error(`[intheGno] Stripe webhook ${event.type} failed:`, err);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

async function handleEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object;
      const order = await markOrderPaidFromSession(session);
      // Only fulfill on the FIRST transition to paid. Stripe redelivers
      // webhooks, and the thank-you page may have got here first; running
      // it twice would print, bill and email everything twice. It runs
      // after the reply, because Stripe holds the buyer on its page until
      // we answer.
      if (order && !order.alreadyPaid) {
        after(() => fulfillPaidOrder(order, session));
      }
      return;
    }

    case "charge.refunded": {
      // Fires on partial refunds too. Money back for one shirt must not
      // take away the book in the same order.
      const charge = event.data.object;
      if (charge.refunded) await closeOrderForPayment(idOf(charge.payment_intent));
      return;
    }

    case "charge.dispute.created":
      await closeOrderForPayment(idOf(event.data.object.payment_intent));
      return;

    case "charge.dispute.closed": {
      const dispute = event.data.object;
      if (dispute.status !== "won" && dispute.status !== "warning_closed") return;
      // We may have refunded them while the dispute was open. Then it stays closed.
      const chargeId = idOf(dispute.charge);
      if (chargeId && (await getStripe().charges.retrieve(chargeId)).refunded) return;
      await reopenOrderForPayment(idOf(dispute.payment_intent));
      return;
    }
  }
}

/** Stripe sends either an id or the whole object. */
function idOf(ref: string | { id: string } | null): string | null {
  return typeof ref === "string" ? ref : ref?.id ?? null;
}

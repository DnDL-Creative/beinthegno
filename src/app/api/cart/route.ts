import { NextResponse } from "next/server";
import { getCart } from "@/lib/cart";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

// The nav badge asks on every page load, cart change and return to the tab,
// so this is far above what a person does. The badge keeps its last number
// when it's told to wait.
const LIMIT = 120;
const WINDOW_MS = 60 * 1000;

/**
 * Lightweight cart summary for the nav badge.
 * Client-side fetch keeps catalog pages fully static/ISR.
 */
export async function GET(request: Request) {
  const gate = rateLimit(`cart:${clientIp(request)}`, LIMIT, WINDOW_MS);
  if (!gate.ok) {
    return NextResponse.json(
      { error: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(gate.retryAfter) } }
    );
  }

  const cart = await getCart();
  // The badge keeps its last number instead of dropping to a wrong one.
  if (cart.incomplete) {
    return NextResponse.json(
      { error: "Couldn't read the cart." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  return NextResponse.json(
    { totalQuantity: cart.count },
    { headers: { "Cache-Control": "no-store" } }
  );
}

import { NextResponse } from "next/server";
import { subscribe } from "@/lib/newsletter";
import { getFreebie, DEFAULT_FREEBIE_SLUG } from "@/lib/freebies";
import { sendFreebieEmail } from "@/lib/freebie-mail";
import { publicUrl } from "@/lib/r2";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

/**
 * Lead-magnet capture + delivery.
 *   POST { email, slug? } → { ok, downloadUrl, emailed }
 *
 * Adds the email to itg_subscribers (source: "freebie:<slug>"), returns
 * the instant download link, and best-effort emails a copy. Unauthenticated
 * + writes with the service-role client via subscribe(), so it's throttled.
 */
const LIMIT = 5;
const WINDOW_MS = 10 * 60 * 1000;

export async function POST(request: Request) {
  const gate = rateLimit(`freebie:${clientIp(request)}`, LIMIT, WINDOW_MS);
  if (!gate.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(gate.retryAfter) } }
    );
  }

  let email: unknown;
  let slug: unknown;
  try {
    ({ email, slug } = await request.json());
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  if (typeof email !== "string" || !email.trim()) {
    return NextResponse.json({ ok: false, error: "Email is required." }, { status: 400 });
  }

  const freebie =
    getFreebie(typeof slug === "string" ? slug : DEFAULT_FREEBIE_SLUG) ??
    getFreebie(DEFAULT_FREEBIE_SLUG);
  if (!freebie) {
    return NextResponse.json(
      { ok: false, error: "That download isn't available." },
      { status: 404 }
    );
  }

  // Persist to the list (same table + validation as newsletter signups).
  const result = await subscribe(email, `freebie:${freebie.slug}`);
  if (!result.ok) {
    return NextResponse.json(result, { status: 400 });
  }

  // Instant link is the guaranteed delivery path; email is a bonus copy.
  const downloadUrl = publicUrl(freebie.pdfKey);
  const emailed = await sendFreebieEmail(email, freebie, downloadUrl);

  return NextResponse.json({ ok: true, downloadUrl, emailed });
}

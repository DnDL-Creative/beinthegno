/* ═══════════════════════════════════════════════════════════════════
   Newsletter — Brevo list + Supabase mirror. Server-side only.
   We keep our own copy of every subscriber in itg_subscribers (so the
   list survives a provider swap, as it did when Resend went on
   2026-11-17) and best-effort sync to a Brevo list for sending. Brevo is
   optional: with no BREVO_API_KEY or BREVO_LIST_ID, signups still
   persist to Supabase and the form works.
   ═══════════════════════════════════════════════════════════════════ */

import { addContact, emailConfigured } from "./brevo";
import { createSupabaseAdminClient } from "./supabase-admin";

/** True when signups also reach the Brevo list. */
export function isNewsletterConfigured(): boolean {
  return emailConfigured() && Boolean(process.env.BREVO_LIST_ID);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return EMAIL_RE.test(email) && email.length <= 254 ? email : null;
}

/** Longest list of places one person's row will hold. */
const MAX_SOURCES = 500;

/** "footer" plus a new place is "footer,free-session:glp-run". */
function withSource(saved: string, added: string): string {
  const places = saved.split(",").filter(Boolean);
  if (places.includes(added)) return saved;
  const next = [...places, added].join(",");
  return next.length <= MAX_SOURCES ? next : saved;
}

export type SubscribeResult =
  | { ok: true; alreadySubscribed: boolean }
  | { ok: false; error: string };

/**
 * Subscribe an email. Idempotent: re-subscribing an existing address
 * succeeds (and re-activates an unsubscribed one), and the new place is
 * added to the ones already on their row, so asking for the free session
 * after joining in the footer still counts. Stores in Supabase first;
 * Brevo sync is best-effort and never fails the signup.
 */
export async function subscribe(
  rawEmail: string,
  source = "site"
): Promise<SubscribeResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) return { ok: false, error: "Enter a valid email." };

  const db = createSupabaseAdminClient();

  const { data: existing, error: readErr } = await db
    .from("itg_subscribers")
    .select("id, status, source")
    .eq("email", email)
    .maybeSingle<{ id: string; status: string; source: string }>();
  // Without this row we can't tell new from known, and the source would be lost.
  if (readErr) {
    console.error("[intheGno] subscribe read failed:", readErr);
    return { ok: false, error: "Something went wrong. Try again." };
  }

  const alreadySubscribed = existing?.status === "subscribed";

  // Best-effort Brevo list sync. The resend_contact_id column keeps its
  // old name and now holds the Brevo contact id (Brevo returns one only
  // for a brand-new contact).
  let contactId = "";
  if (isNewsletterConfigured()) {
    const { data, error } = await addContact(email, Number(process.env.BREVO_LIST_ID));
    if (error) console.warn("[intheGno] Brevo contact sync failed (non-fatal):", error.message);
    else contactId = data?.id ?? "";
  }

  if (existing) {
    const { error } = await db
      .from("itg_subscribers")
      .update({
        status: "subscribed",
        source: withSource(existing.source, source),
        ...(contactId ? { resend_contact_id: contactId } : {}),
      })
      .eq("id", existing.id);
    if (error) {
      console.error("[intheGno] subscribe update failed:", error);
      return { ok: false, error: "Something went wrong. Try again." };
    }
    return { ok: true, alreadySubscribed };
  }

  const { error } = await db.from("itg_subscribers").insert({
    email,
    source,
    status: "subscribed",
    resend_contact_id: contactId,
  });
  if (error) {
    // Unique-violation race → treat as success.
    if (error.code === "23505") return { ok: true, alreadySubscribed: true };
    console.error("[intheGno] subscribe insert failed:", error);
    return { ok: false, error: "Something went wrong. Try again." };
  }

  return { ok: true, alreadySubscribed: false };
}

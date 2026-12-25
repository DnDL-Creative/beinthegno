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

export type SubscribeResult =
  | { ok: true; alreadySubscribed: boolean }
  | { ok: false; error: string };

/**
 * Subscribe an email. Idempotent: re-subscribing an existing address
 * succeeds (and re-activates an unsubscribed one). Stores in Supabase
 * first; Brevo sync is best-effort and never fails the signup.
 */
export async function subscribe(
  rawEmail: string,
  source = "site"
): Promise<SubscribeResult> {
  const email = normalizeEmail(rawEmail);
  if (!email) return { ok: false, error: "Enter a valid email." };

  const db = createSupabaseAdminClient();

  const { data: existing } = await db
    .from("itg_subscribers")
    .select("id, status")
    .eq("email", email)
    .maybeSingle<{ id: string; status: string }>();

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

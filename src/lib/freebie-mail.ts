/* ═══════════════════════════════════════════════════════════════════
   Freebie delivery email (Brevo; was Resend until 2026-11-17).
   Server-side only, BEST-EFFORT.

   The instant on-page download link is the primary delivery path and
   works with zero config. This email is a bonus copy in the subscriber's
   inbox — so it must never fail the signup. If BREVO_API_KEY or
   EMAIL_FROM is unset, we log and return false; the caller ignores it.

   EMAIL_FROM must be on a domain authenticated in Brevo, e.g.
   "intheGno <dm@beinthegno.com>".
   ═══════════════════════════════════════════════════════════════════ */

import { emailConfigured, sendEmail } from "./brevo";
import type { Freebie } from "./freebies";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendFreebieEmail(
  email: string,
  freebie: Freebie,
  downloadUrl: string
): Promise<boolean> {
  const from = process.env.EMAIL_FROM;
  if (!emailConfigured() || !from) {
    console.warn(
      "[intheGno] Freebie email skipped (BREVO_API_KEY / EMAIL_FROM unset) — instant link still delivered."
    );
    return false;
  }

  const title = escapeHtml(freebie.title);
  const intro = escapeHtml(freebie.emailIntro);

  const html = `<div style="font-family:Georgia,'Times New Roman',serif;max-width:520px;margin:0 auto;color:#2b2320;line-height:1.6">
    <p style="font-family:'Space Grotesk',Arial,sans-serif;font-size:11px;letter-spacing:0.18em;text-transform:lowercase;color:#B87333;margin:0 0 6px">intheGno</p>
    <h1 style="font-family:'Space Grotesk',Arial,sans-serif;font-weight:600;font-size:22px;color:#1C1C1C;margin:0 0 14px">${title}</h1>
    <p style="margin:0 0 20px">${intro}</p>
    <p style="margin:0 0 28px">
      <a href="${downloadUrl}" style="display:inline-block;background:#B87333;color:#fff;text-decoration:none;font-family:'Space Grotesk',Arial,sans-serif;font-size:14px;letter-spacing:0.02em;padding:12px 22px;border-radius:8px">Download the worksheet →</a>
    </p>
    <p style="font-size:13px;color:#8A7D6B;margin:0">Or paste this link in your browser:<br><a href="${downloadUrl}" style="color:#B87333">${downloadUrl}</a></p>
    <hr style="border:none;border-top:1px solid #e7ded0;margin:28px 0" />
    <p style="font-size:12px;color:#8A7D6B;margin:0">You're getting this because you asked for it at beinthegno.com. Stay grounded.</p>
  </div>`;

  const text = `${freebie.title}

${freebie.emailIntro}

Download: ${downloadUrl}

— intheGno · beinthegno.com`;

  try {
    const { error } = await sendEmail({
      from,
      to: email,
      subject: freebie.emailSubject,
      html,
      text,
    });
    if (error) {
      console.error("[intheGno] Freebie email send failed:", error);
      return false;
    }
    return true;
  } catch (e) {
    console.error("[intheGno] Freebie email threw:", e);
    return false;
  }
}

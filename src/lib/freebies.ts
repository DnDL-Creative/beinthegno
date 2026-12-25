/* ═══════════════════════════════════════════════════════════════════
   Lead-magnet registry — the free downloads offered in exchange for an
   email. ONE source of truth for the popup, the /free landing page, and
   the delivery email, so title/URL/copy can never drift between them.

   Pure data (no server-only imports) so client components can read the
   title/tagline. The download URL is composed server-side from `pdfKey`
   via r2.publicUrl() and handed back by /api/freebie — never imported
   into the client bundle.
   ═══════════════════════════════════════════════════════════════════ */

export type Freebie = {
  slug: string;
  /** false = the popup, /free and the signup all stay off. */
  ready: boolean;
  /** Popup + landing headline. */
  title: string;
  /** One-line hook under the title. */
  tagline: string;
  /** R2 object key of the PDF (public bucket). publicUrl() prepends host. */
  pdfKey: string;
  /** Subject line of the delivery email. */
  emailSubject: string;
  /** First line of the delivery email body. */
  emailIntro: string;
};

export const FREEBIES: Record<string, Freebie> = {
  "npcisms-worksheet": {
    slug: "npcisms-worksheet",
    // Turn this to true AFTER the PDF opens at the address below. On
    // 2026-12-24 it answered 404 and ten of its slots still said [FILL IN].
    ready: false,
    title: "The NPCisms Worksheet",
    tagline:
      "the programmed phrases running the crowd — and how to combat each one.",
    // TODO(Daniel): upload the finished PDF to R2 at this exact key
    //   (public bucket → media.beinthegno.com/free/npcisms-worksheet.pdf).
    //   Until then the download link 404s. The editable skeleton lives at
    //   intheGno/freebies/npcisms-worksheet.html — fill it, Print → Save as
    //   PDF, upload here.
    pdfKey: "free/npcisms-worksheet.pdf",
    emailSubject: "Your NPCisms Worksheet is here",
    emailIntro:
      "Here's your worksheet. Print it, keep it close, and start catching the scripts as they run.",
  },
};

/** The freebie the site-wide popup offers by default. */
export const DEFAULT_FREEBIE_SLUG = "npcisms-worksheet";

export function getFreebie(slug: string): Freebie | null {
  const freebie = FREEBIES[slug];
  return freebie?.ready ? freebie : null;
}

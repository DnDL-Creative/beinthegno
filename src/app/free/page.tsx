import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PipeFrame } from "@/components/ui/PipeFrame/PipeFrame";
import { FreebieForm } from "@/components/marketing/FreebieForm";
import { getFreebie, DEFAULT_FREEBIE_SLUG } from "@/lib/freebies";
import styles from "./page.module.css";

/* ═══════════════════════════════════════════════════════════════════
   /free — the lead-magnet landing page. The permanent home you link in
   social comments and DMs. Same capture as the site-wide popup.
   ═══════════════════════════════════════════════════════════════════ */

const freebie = getFreebie(DEFAULT_FREEBIE_SLUG);

export const metadata: Metadata = {
  title: freebie?.title ?? "Free download",
  description: freebie?.tagline,
  openGraph: {
    title: freebie?.title ?? "Free download",
    description: freebie?.tagline,
    type: "website",
    url: "https://beinthegno.com/free",
  },
};

export default function FreePage() {
  if (!freebie) notFound(); // off until the PDF is up (see src/lib/freebies.ts)

  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <p className={styles.kicker}>free download</p>
        <h1 className={styles.title}>{freebie.title}</h1>
        <p className={styles.tagline}>{freebie.tagline}</p>
      </header>

      <div className={styles.body}>
        <div className={styles.pitch}>
          {/* TODO(Daniel): tune this pitch once the worksheet content is final. */}
          <p>
            An NPCism is a line the crowd repeats without ever running it
            through their own head &mdash; a thought-terminating script handed
            down and parroted back. &ldquo;Violence is never the answer.&rdquo;
            &ldquo;Trust the experts.&rdquo; &ldquo;It is what it is.&rdquo; Each
            one ends a thought instead of starting one.
          </p>
          <p>
            This worksheet lays the common ones out in the open: what the phrase
            is really doing, why it spreads, and the exact move to combat it and
            think for yourself again. Print it, keep it close, and start catching
            the scripts as they run.
          </p>
          <p className={styles.reward}>
            Drop your email and it&apos;s yours &mdash; instant download, plus a
            copy in your inbox.
          </p>
        </div>

        <div className={styles.formFrame}>
          <PipeFrame bg="hsl(40, 35%, 97%)">
            <div className={styles.formInner}>
              <FreebieForm slug={freebie.slug} />
            </div>
          </PipeFrame>
        </div>
      </div>
    </main>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { PipeFrame } from "@/components/ui/PipeFrame/PipeFrame";
import { useScrollLock } from "@/hooks/useScrollLock";
import { getFreebie, DEFAULT_FREEBIE_SLUG } from "@/lib/freebies";
import { FreebieForm } from "./FreebieForm";
import styles from "./FreebiePopup.module.css";

/* ═══════════════════════════════════════════════════════════════════
   Site-wide lead-magnet popup. Appears 8s after load, but ONLY once the
   cookie-consent banner has been actioned (so the two never stack).

   Memory (localStorage "itg_freebie"):
     "done"            → converted, never show again
     "dismissed:<ts>"  → re-show 14 days after they closed it
   ═══════════════════════════════════════════════════════════════════ */

const KEY = "itg_freebie";
const DELAY_MS = 8_000;
const RESHOW_MS = 14 * 24 * 60 * 60 * 1000;

function shouldShow(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    if (!v) return true;
    if (v === "done") return false;
    if (v.startsWith("dismissed:")) {
      const ts = Number(v.slice("dismissed:".length));
      return !Number.isFinite(ts) || Date.now() - ts > RESHOW_MS;
    }
    return true;
  } catch {
    return false; // storage blocked → don't nag
  }
}

function consentGiven(): boolean {
  try {
    return localStorage.getItem("cookie_consent") !== null;
  } catch {
    return true; // storage blocked → don't wait forever
  }
}

export function FreebiePopup() {
  const [open, setOpen] = useState(false);
  const freebie = getFreebie(DEFAULT_FREEBIE_SLUG);
  useScrollLock(open);

  useEffect(() => {
    if (!freebie || !shouldShow()) return;

    let timer: ReturnType<typeof setTimeout>;
    let poll: ReturnType<typeof setInterval>;

    const arm = () => {
      timer = setTimeout(() => setOpen(true), DELAY_MS);
    };

    // Wait for cookie consent to be actioned first, then start the 8s clock.
    if (consentGiven()) {
      arm();
    } else {
      poll = setInterval(() => {
        if (consentGiven()) {
          clearInterval(poll);
          arm();
        }
      }, 1_000);
    }

    return () => {
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, [freebie]);

  const close = useCallback(() => {
    setOpen(false);
    try {
      localStorage.setItem(KEY, `dismissed:${Date.now()}`);
    } catch {
      /* ignore */
    }
  }, []);

  const markDone = useCallback(() => {
    try {
      localStorage.setItem(KEY, "done");
    } catch {
      /* ignore */
    }
  }, []);

  // Esc to close.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open || !freebie) return null;

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="freebie-title"
      onClick={close}
    >
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        <PipeFrame bg="hsl(40, 35%, 97%)">
          <div className={styles.inner}>
            <button
              type="button"
              className={styles.close}
              onClick={close}
              aria-label="Close"
            >
              <X size={18} aria-hidden="true" />
            </button>

            <p className={styles.kicker}>free download</p>
            <h2 id="freebie-title" className={styles.title}>
              {freebie.title}
            </h2>
            <p className={styles.tagline}>{freebie.tagline}</p>

            <FreebieForm slug={freebie.slug} onSuccess={markDone} />
          </div>
        </PipeFrame>
      </div>
    </div>
  );
}

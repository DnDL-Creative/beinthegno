"use client";

import { useState } from "react";
import styles from "./FreebieForm.module.css";

/* ═══════════════════════════════════════════════════════════════════
   Freebie capture form. Posts to /api/freebie, then reveals the instant
   download link (an emailed copy is sent server-side too). Shared by the
   site-wide popup and the /free landing page so both behave identically.
   ═══════════════════════════════════════════════════════════════════ */

export function FreebieForm({
  slug,
  onSuccess,
}: {
  slug: string;
  /** Fired once on first successful submit (popup uses it to mark "seen"). */
  onSuccess?: () => void;
}) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [emailed, setEmailed] = useState(false);
  const [message, setMessage] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (state === "loading") return;
    setState("loading");
    setMessage("");
    try {
      const res = await fetch("/api/freebie", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, slug }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setState("error");
        setMessage(data.error || "Something went wrong. Try again.");
        return;
      }
      setDownloadUrl(data.downloadUrl ?? null);
      setEmailed(Boolean(data.emailed));
      setState("done");
      onSuccess?.();
    } catch {
      setState("error");
      setMessage("Something went wrong. Try again.");
    }
  }

  if (state === "done") {
    return (
      <div className={styles.success}>
        <p className={styles.successHead}>It&apos;s yours.</p>
        <p className={styles.successBody}>
          {emailed
            ? "The link is below, and a copy is on its way to your inbox."
            : "The link is below. Save it now."}
        </p>
        {downloadUrl && (
          <a
            href={downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.downloadBtn}
          >
            Download the worksheet →
          </a>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <label htmlFor={`freebie-email-${slug}`} className={styles.srOnly}>
        Email address
      </label>
      <input
        id={`freebie-email-${slug}`}
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="your email"
        className={styles.input}
        disabled={state === "loading"}
        autoComplete="email"
      />
      <button type="submit" className={styles.button} disabled={state === "loading"}>
        {state === "loading" ? "sending..." : "send me the worksheet"}
      </button>
      {state === "error" && <p className={styles.error}>{message}</p>}
      <p className={styles.fineprint}>
        No spam. Unsubscribe anytime. A practice, not therapy or medical care.
      </p>
    </form>
  );
}

"use client";

import { useState } from "react";
import { PipeFrame } from "@/components/ui/PipeFrame/PipeFrame";
import styles from "./FreeSessionCapture.module.css";

/* ═══════════════════════════════════════════════════════════════════
   "Get a free session" capture.

   Posts to the EXISTING newsletter endpoint (/api/newsletter →
   itg_subscribers) with a per-product source so the free-session
   subscribers are distinguishable from footer signups.

   TODO (owner): attach the actual free-session audio file and send it
   on subscribe. The capture is live now; delivery is not wired yet, so
   until SESSION_READY is true the box says the session is still coming.
   ═══════════════════════════════════════════════════════════════════ */

const SESSION_READY = false;

export function FreeSessionCapture({ handle }: { handle: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (state === "loading") return;
    setState("loading");
    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source: `free-session:${handle}` }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setState("error");
        setMessage(data.error || "Something went wrong. Try again.");
        return;
      }
      // Our own words: the newsletter's "you're already on the list" reads
      // like nothing was saved.
      setState("done");
      setMessage(
        SESSION_READY
          ? "Check your inbox."
          : "You're on the list, and we'll email you when the session is ready."
      );
    } catch {
      setState("error");
      setMessage("Something went wrong. Try again.");
    }
  }

  return (
    <PipeFrame className={styles.frame}>
      <div className={styles.inner}>
        <p className={styles.heading}>
          {SESSION_READY ? "get a free session" : "a free session is coming"}
        </p>
        <p className={styles.blurb}>
          {SESSION_READY
            ? "One guided session, free. No charge, no pitch."
            : "One guided session, free, as soon as it's recorded. No charge, no pitch."}
        </p>

        {state === "done" ? (
          <p className={styles.success}>{message}</p>
        ) : (
          <form onSubmit={onSubmit} className={styles.form}>
            <label htmlFor={`free-session-${handle}`} className={styles.srOnly}>
              Email address
            </label>
            <input
              id={`free-session-${handle}`}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your email"
              className={styles.input}
              disabled={state === "loading"}
            />
            <button
              type="submit"
              className={styles.button}
              disabled={state === "loading"}
            >
              {state === "loading" ? "sending..." : SESSION_READY ? "send it" : "save me one"}
            </button>
          </form>
        )}

        {state === "error" && <p className={styles.error}>{message}</p>}
      </div>
    </PipeFrame>
  );
}

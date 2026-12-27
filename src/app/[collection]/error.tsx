"use client";

import { useEffect } from "react";
import comingSoon from "../coming-soon.module.css";

/* A shop page that couldn't be read just now. Without this, the visitor gets
   a blank error, and before that they were told the product didn't exist. */
export default function ShopError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className={comingSoon.main}>
      <div className={comingSoon.content}>
        <h1 className={comingSoon.title}>
          inthe<span className={comingSoon.accent}>Gno</span>
        </h1>
        <p className={comingSoon.message}>we couldn&apos;t load this page just now.</p>
        <button type="button" className={comingSoon.retry} onClick={() => retry()}>
          try again
        </button>
      </div>
    </main>
  );
}

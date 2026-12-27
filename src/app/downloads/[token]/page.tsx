import type { Metadata } from "next";
import { getFulfilledOrder, orderNumber, type FulfilledOrder, type OrderFile } from "@/lib/orders";
import { SHOP_EMAIL } from "@/lib/constants";
import { formatPrice } from "@/utils/formatPrice";
import comingSoon from "../../coming-soon.module.css";
import styles from "./page.module.css";

/* ═══════════════════════════════════════════════════════════════════
   Order page — tokenized, for any paid order. Always shows the order
   number and what was bought. Files, when there are any, are grouped by
   product; each row links to the streaming /api/download/[token]
   endpoint. Never indexed.
   ═══════════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your Order",
  robots: { index: false, follow: false },
  // The address of this page is the key to the files, so links out of it
  // only say which site they came from.
  referrer: "strict-origin",
};

type Params = Promise<{ token: string }>;

const KIND_LABEL: Record<OrderFile["kind"], string> = {
  audio: "audio",
  text: "text",
  pdf: "pdf",
  video: "video",
  archive: "archive",
  image: "image",
  other: "file",
};

function humanSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function humanDuration(seconds: number | null): string | null {
  if (seconds === null || seconds <= 0) return null;
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function readableDate(iso: string | null): string {
  if (!iso) return "your purchase window";
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default async function DownloadPage({ params }: { params: Params }) {
  const { token } = await params;

  let fulfilled: FulfilledOrder | null;
  try {
    fulfilled = await getFulfilledOrder(token);
  } catch (e) {
    console.error("[intheGno] Order page couldn't load:", e);
    return (
      <main className={comingSoon.main}>
        <div className={comingSoon.content}>
          <h1 className={comingSoon.title}>
            inthe<span className={comingSoon.accent}>Gno</span>
          </h1>
          <p className={comingSoon.message}>
            we couldn&apos;t open your order just now, but it&apos;s safe.
          </p>
          <a href={`/downloads/${encodeURIComponent(token)}`} className={comingSoon.retry}>
            try again
          </a>
        </div>
      </main>
    );
  }

  if (!fulfilled) {
    return (
      <main className={comingSoon.main}>
        <div className={comingSoon.content}>
          <h1 className={comingSoon.title}>
            inthe<span className={comingSoon.accent}>Gno</span>
          </h1>
          <p className={comingSoon.message}>
            this download link is invalid or has expired.
          </p>
          <a href="/contact" className={comingSoon.backLink}>
            contact us →
          </a>
        </div>
      </main>
    );
  }

  const { order, items, files } = fulfilled;
  const money = (amount: number) =>
    formatPrice({ amount: String(amount), currencyCode: order.currency || "USD" });
  // Shipping is the only thing checkout ever adds to the items.
  const shipping =
    Number(order.amount_total) -
    items.reduce((sum, item) => sum + Number(item.unit_amount) * item.quantity, 0);

  // Group files by product title, preserving first-seen order.
  const groups: Array<{ title: string; files: OrderFile[] }> = [];
  const indexByTitle = new Map<string, number>();
  for (const file of files) {
    const title = file.productTitle || "your download";
    let idx = indexByTitle.get(title);
    if (idx === undefined) {
      idx = groups.length;
      indexByTitle.set(title, idx);
      groups.push({ title, files: [] });
    }
    groups[idx].files.push(file);
  }

  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <h1>
          inthe<span className={styles.accent}>Gno</span>{" "}
          {files.length > 0 ? "your downloads" : "order confirmed"}
        </h1>
        <p className={styles.subtitle}>
          {files.length > 0
            ? "thank you, these are yours to keep."
            : "thank you, your payment went through."}
        </p>
      </header>

      <section className={styles.order} aria-label="Your order">
        <h2 className={styles.groupTitle}>order {orderNumber(order.id)}</h2>
        <ul className={styles.itemList}>
          {items.map((item) => (
            <li key={item.id} className={styles.itemRow}>
              <span>
                {item.quantity} x {item.title}
              </span>
              <span>{money(Number(item.unit_amount) * item.quantity)}</span>
            </li>
          ))}
          {shipping >= 0.01 && (
            <li className={styles.itemRow}>
              <span>shipping</span>
              <span>{money(shipping)}</span>
            </li>
          )}
          <li className={styles.itemRow}>
            <span>total paid</span>
            <span>{money(Number(order.amount_total))}</span>
          </li>
        </ul>
        <p className={styles.fileMeta}>
          questions? write to <a href={`mailto:${SHOP_EMAIL}`}>{SHOP_EMAIL}</a> with your order
          number.
        </p>
      </section>

      {groups.length > 0 && (
        <div className={styles.groups}>
          {groups.map((group) => (
            <section key={group.title} className={styles.group}>
              <h2 className={styles.groupTitle}>{group.title}</h2>
              <ul className={styles.fileList}>
                {group.files.map((file) => {
                  const duration = humanDuration(file.durationSeconds);
                  return (
                    <li key={file.assetId} className={styles.fileRow}>
                      <div className={styles.fileInfo}>
                        <span className={styles.kind}>
                          {KIND_LABEL[file.kind]}
                        </span>
                        <span className={styles.fileLabel}>{file.label}</span>
                        <span className={styles.fileMeta}>
                          {humanSize(file.sizeBytes)}
                          {duration ? ` · ${duration}` : ""}
                        </span>
                      </div>
                      <a
                        href={`/api/download/${token}?asset=${file.assetId}`}
                        className={styles.download}
                      >
                        download
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {files.length > 0 && (
        <p className={styles.footer}>
          links stay live until {readableDate(order.expires_at)}. download your files before then
          and they&apos;re yours forever.
        </p>
      )}
    </main>
  );
}

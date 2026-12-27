import type { Metadata } from "next";
import { getCart } from "@/lib/cart";
import { PipeButton } from "@/components/ui/PipeButton/PipeButton";
import { CartLines } from "./CartLines";
import comingSoon from "../coming-soon.module.css";
import styles from "./page.module.css";

/* ═══════════════════════════════════════════════════════════════════
   Cart — cookie cart line items → Stripe Checkout.
   ═══════════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cart",
  description: "Your intheGno cart.",
};

export default async function CartPage() {
  const cart = await getCart();

  // Something couldn't be read. Say so, and don't offer checkout for the rest.
  if (cart.incomplete) {
    return (
      <main className={comingSoon.main}>
        <div className={comingSoon.content}>
          <h1 className={comingSoon.title}>
            inthe<span className={comingSoon.accent}>Gno</span> Cart
          </h1>
          <p className={comingSoon.message}>
            we couldn&apos;t load your cart just now. everything you added is still in it.
          </p>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full reload on purpose */}
          <a href="/cart" className={comingSoon.retry}>
            try again
          </a>
        </div>
      </main>
    );
  }

  const dropped =
    cart.dropped === 0
      ? null
      : cart.dropped === 1
        ? "one item in your cart is no longer available, so we took it out."
        : `${cart.dropped} items in your cart are no longer available, so we took them out.`;

  if (cart.lines.length === 0) {
    return (
      <main className={comingSoon.main}>
        <div className={comingSoon.content}>
          <h1 className={comingSoon.title}>
            inthe<span className={comingSoon.accent}>Gno</span> Cart
          </h1>
          <p className={comingSoon.message}>{dropped ?? "nothing in the vessel yet."}</p>
          <PipeButton href="/innerwork">browse innerwork</PipeButton>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <h1>
          inthe<span className={styles.accent}>Gno</span> Cart
        </h1>
      </header>
      {dropped && (
        <p className={styles.dropped} role="status">
          {dropped}
        </p>
      )}
      <CartLines cart={cart} />
    </main>
  );
}

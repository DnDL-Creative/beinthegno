/* ═══════════════════════════════════════════════════════════════════
   Cart Types — all-Stripe cookie cart.
   The cart cookie holds only minimal line refs; full product data is
   hydrated server-side from the catalog at read time.
   ═══════════════════════════════════════════════════════════════════ */

import type { ProductType } from "./catalog";

/** Stored in the `itg_cart` cookie. */
export type CartLineInput = {
  handle: string;
  options: Record<string, string>;
  quantity: number;
};

/** Hydrated line for display + checkout. */
export type CartLine = {
  lineId: string;
  productId: string;
  handle: string;
  title: string;
  subtitle: string;
  options: Record<string, string>;
  image: string | null;
  unitPrice: number;
  currency: string;
  quantity: number;
  lineTotal: number;
  productType: ProductType;
  requiresShipping: boolean;
  /** Downloads sell one at a time: a second copy is the same files. */
  oneOnly: boolean;
};

export type Cart = {
  lines: CartLine[];
  subtotal: number;
  currency: string;
  count: number;
  /** True if any line ships a physical good (drives address collection). */
  hasPhysical: boolean;
  /** True when a product couldn't be read just now. Its line is still saved in
   *  the cookie, so ask the buyer to try again and never check out without it. */
  incomplete: boolean;
  /** How many lines were left out because we don't sell them any more. */
  dropped: number;
};

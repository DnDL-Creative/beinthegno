/* ═══════════════════════════════════════════════════════════════════
   Global Constants
   Single source of truth for API versions, endpoints, and config.
   ═══════════════════════════════════════════════════════════════════ */

/* ── SHOPIFY ─────────────────────────────────────────────────────── */

/** Shopify Storefront API version. Update quarterly. */
export const SHOPIFY_API_VERSION = "2026-04";

/** Shopify store domain — reads from env at build/runtime. */
export const SHOPIFY_STORE_DOMAIN =
  process.env.SHOPIFY_STORE_DOMAIN ?? process.env.NEXT_PUBLIC_SHOPIFY_STORE_DOMAIN ?? "";

/** Fully qualified Storefront API endpoint. */
export const SHOPIFY_STOREFRONT_ENDPOINT =
  `https://${SHOPIFY_STORE_DOMAIN}/api/${SHOPIFY_API_VERSION}/graphql.json`;

/* ── SITE ────────────────────────────────────────────────────────── */

export const SITE_NAME = "intheGno";
export const SITE_DOMAIN = "beinthegno.com";
export const SITE_URL = `https://${SITE_DOMAIN}`;
/** What a search result or a shared link says about the site. Name only what's sold today. */
export const SITE_DESCRIPTION =
  "Apparel and books for the spiritually autonomous, and for those who question everything.";
/** The picture a shared link shows when the page has none of its own. */
export const SITE_CARD = {
  url: "https://media.beinthegno.com/branding/og-default.png",
  width: 1200,
  height: 630,
  alt: "intheGno — Stay Grounded",
};
/** Where buyers write, and where every paid order is sent. */
export const SHOP_EMAIL = "dm@beinthegno.com";

/* ── BRAND ───────────────────────────────────────────────────────── */

export const BRAND = {
  /** Product categories as defined in the brand strategy */
  categories: {
    RESONANCE_ARMOR: "Resonance Armor",
    SOMA_VITALITY: "Soma / Vitality Alchemy",
    ALCHEMICAL_CONSUMABLES: "Alchemical Consumables",
    APPAREL: "Apparel",
  },
  /** Collection handles that map to brand categories */
  collections: {
    resonanceArmor: "resonance-armor",
    somaVitality: "soma-vitality-alchemy",
    consumables: "alchemical-consumables",
    apparel: "apparel",
  },
} as const;

/* ── CACHE / ISR ─────────────────────────────────────────────────── */

/** Default ISR revalidation for product data (5 minutes). */
export const REVALIDATE_PRODUCTS = 300;

/** Default ISR revalidation for Codex articles (1 hour). */
export const REVALIDATE_CODEX = 3600;

/** Default ISR revalidation for collections (15 minutes). */
export const REVALIDATE_COLLECTIONS = 900;

/* ── SHIPPING ────────────────────────────────────────────────────── */

/**
 * Order subtotal (USD) at which physical shipping becomes free.
 * SINGLE SOURCE OF TRUTH: used by the checkout route to zero the shipping
 * rate AND by the product page and cart copy, so the promise on the page and
 * the amount charged can never drift apart again. Set to null to remove the
 * offer entirely (the lines about it disappear with it).
 */
export const FREE_SHIPPING_THRESHOLD: number | null = 75;

/** Flat shipping per order, in cents, under the threshold. */
export const FLAT_SHIPPING_CENTS = 600;

/** What shipping costs, in cents, on an order with something to mail. */
export function shippingCents(subtotal: number): number {
  return FREE_SHIPPING_THRESHOLD !== null && subtotal >= FREE_SHIPPING_THRESHOLD
    ? 0
    : FLAT_SHIPPING_CENTS;
}

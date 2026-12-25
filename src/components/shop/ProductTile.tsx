import Link from "next/link";
import Image from "next/image";
import type { CatalogProduct } from "@/types/catalog";
import { formatPrice } from "@/utils/formatPrice";
import { TitlePlate } from "./TitlePlate";
import styles from "./ProductTile.module.css";

/* ═══════════════════════════════════════════════════════════════════
   ProductTile — one piece on the shelf, for a collection with more than
   three products. The whole tile is the link.
   ═══════════════════════════════════════════════════════════════════ */

export function ProductTile({ product }: { product: CatalogProduct }) {
  const image = product.images[0];
  const money = (amount: number) =>
    formatPrice({ amount: String(amount), currencyCode: product.currency });

  return (
    <Link
      href={`/${product.collectionSlug ? `${product.collectionSlug}/` : ""}${product.handle}`}
      className={styles.tile}
    >
      <span className={styles.imageWrap}>
        {image ? (
          <Image
            src={image.url}
            alt={image.alt || product.title}
            width={550}
            height={608}
            className={styles.image}
            unoptimized
          />
        ) : (
          <TitlePlate product={product} />
        )}
      </span>

      <span className={styles.text}>
        <span className={styles.title}>{product.title}</span>
        {product.subtitle && <span className={styles.subtitle}>{product.subtitle}</span>}
        <span className={styles.price}>
          <span className={styles.amount}>{money(product.price)}</span>
          {product.compareAtPrice !== null && (
            <span className={styles.compareAt}>{money(product.compareAtPrice)}</span>
          )}
          {product.badge && <span className={styles.badge}>{product.badge}</span>}
        </span>
      </span>
    </Link>
  );
}

"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { TitlePlate } from "@/components/shop/TitlePlate";
import { PipeFrame } from "@/components/ui/PipeFrame/PipeFrame";
import type { CatalogProduct, ProductImage } from "@/types/catalog";
import { formatPrice } from "@/utils/formatPrice";
import TickerWrapper from "./TickerWrapper";
import styles from "./ProductCarousel.module.css";

/** Only what a card shows, so a post doesn't carry the whole shop with it. */
export type ShelfProduct = Pick<
  CatalogProduct,
  | "handle"
  | "title"
  | "productType"
  | "price"
  | "currency"
  | "badge"
  | "createdAt"
  | "collectionSlug"
  | "collectionNavLabel"
> & { image: ProductImage | null };

const CATEGORY_COLORS: Record<string, string> = {
  apparel: "var(--pipe-color)",
  copper: "#b87333",
  "anti-emf": "#8b5e3c",
  orgone: "#6b705c",
};

type SortOption = "newest" | "oldest";

const SORT_OPTIONS: { label: string; value: SortOption }[] = [
  { label: "↑ Newest", value: "newest" },
  { label: "↓ Oldest", value: "oldest" },
];

/** The real shop, at the end of a post. Everything on a card comes from the catalog. */
export default function ProductCarousel({ products }: { products: ShelfProduct[] }) {
  const [sortOption, setSortOption] = useState<SortOption>("newest");
  const [isPlaying, setIsPlaying] = useState(true);

  const sorted = [...products].sort((a, b) => {
    const age = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    return sortOption === "oldest" ? age : -age;
  });

  if (sorted.length === 0) return null;

  return (
    <>
      {/* Controls row — play/pause always here, sort pills appear when paused */}
      <div className={styles.controlsRow}>
        <button
          onClick={() => setIsPlaying((p) => !p)}
          className={styles.playBtn}
          aria-label={isPlaying ? "Pause" : "Play"}
        >
          {isPlaying ? "❚❚" : "▶"}
        </button>
        <span className={styles.modeLabel}>
          {isPlaying ? "auto scroll" : "manual scroll →"}
        </span>
        {!isPlaying && SORT_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            onClick={() => setSortOption(opt.value)}
            className={`${styles.sortPill} ${sortOption === opt.value ? styles.sortPillActive : ""}`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <TickerWrapper speed={0.4} isPlaying={isPlaying}>
        {sorted.map((product) => (
          <Link
            key={product.handle}
            href={`/${product.collectionSlug}/${product.handle}`}
            className={styles.cardLink}
          >
            <PipeFrame bg="hsl(38, 28%, 88%)">
              <article className={styles.card}>
                {product.image ? (
                  <div className={styles.imageWrap}>
                    <Image
                      src={product.image.url}
                      alt={product.image.alt || product.title}
                      width={240}
                      height={240}
                      className={styles.image}
                    />
                  </div>
                ) : (
                  <div className={styles.imageWrap}>
                    <TitlePlate product={product} />
                  </div>
                )}
                <div className={styles.details}>
                  <span
                    className={styles.categoryTag}
                    style={{
                      borderColor: CATEGORY_COLORS[product.collectionSlug ?? ""] || "var(--pipe-color)",
                      color: CATEGORY_COLORS[product.collectionSlug ?? ""] || "var(--pipe-color)",
                    }}
                  >
                    {product.collectionNavLabel}
                  </span>
                  <h3 className={styles.productTitle}>{product.title}</h3>
                  <span className={styles.price}>
                    {formatPrice({ amount: String(product.price), currencyCode: product.currency })}
                  </span>
                  {product.badge && <span className={styles.badge}>{product.badge}</span>}
                </div>
              </article>
            </PipeFrame>
          </Link>
        ))}
      </TickerWrapper>
    </>
  );
}

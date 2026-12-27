import type { CatalogProduct } from "@/types/catalog";
import { cn } from "@/utils/cn";
import styles from "./TitlePlate.module.css";

/* ═══════════════════════════════════════════════════════════════════
   TitlePlate — what a product shows until it has a photo.

   Same copper wall the tees hang on. A book is a book, the trilogy is
   three of them, and anything you can hold gets a paper swing tag. It's
   all CSS and type, so it costs nothing to load and the moment a product
   gets an image in /admin, the image takes its place.
   ═══════════════════════════════════════════════════════════════════ */

/** "Controlled Chaos; or, Spontaneous Structure" → title + the rest. */
function split(title: string): { ink: string; copper: string; rest: string } {
  const [main, rest = ""] = title.split(/[;:]\s+/, 2);
  const at = Math.max(main.lastIndexOf(" "), main.lastIndexOf("-")) + 1;
  return { ink: main.slice(0, at), copper: main.slice(at), rest };
}

export function TitlePlate({
  product,
}: {
  product: Pick<CatalogProduct, "title" | "productType">;
}) {
  const { ink, copper, rest } = split(product.title);
  const isBook = product.productType === "digital" || product.productType === "bundle";

  return (
    <div className={styles.wall} role="img" aria-label={product.title}>
      <div className={cn(isBook ? styles.book : styles.tag, product.productType === "bundle" && styles.set)} aria-hidden="true">
        <span className={styles.face}>
          <span className={styles.title}>
            {ink}
            <span className={styles.copper}>{copper}</span>
          </span>
          {rest && <span className={styles.rest}>{rest}</span>}
          <span className={styles.mark}>
            inthe<span className={styles.copper}>Gno</span>
          </span>
        </span>
      </div>
    </div>
  );
}

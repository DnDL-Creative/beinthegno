import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCollections, getCollectionWithProducts, slugMatches } from "@/lib/catalog";
import { ProductCard, ProductTile, MadeToOrder, TrilogyGrid } from "@/components/shop";
import { PipeFrame } from "@/components/ui/PipeFrame/PipeFrame";
import { shareCard } from "@/lib/share-card";
import comingSoon from "../coming-soon.module.css";
import styles from "./page.module.css";

/* ═══════════════════════════════════════════════════════════════════
   Collection — dynamic, CMS-driven catalog page.
   Replaces the static /apparel /copper /anti-emf /orgone routes.
   ═══════════════════════════════════════════════════════════════════ */

export const revalidate = 300;

type Params = Promise<{ collection: string }>;

export async function generateStaticParams() {
  const collections = await getCollections();
  return collections.map((c) => ({ collection: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { collection: slug } = await params;
  const result = await getCollectionWithProducts(slug);
  if (!result) return { title: "Not Found" };

  const { collection, products } = result;
  const title = collection.seoTitle || collection.title;
  const description = collection.seoDescription || collection.description;
  return {
    title,
    description,
    ...shareCard({ title, description }),
    // Nothing in it yet, so keep it out of search results until there is.
    ...(products.length === 0 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function CollectionPage({ params }: { params: Params }) {
  const { collection: slug } = await params;
  const result = await getCollectionWithProducts(slug);
  if (!result) notFound();

  const { collection, products } = result;

  /* ── EMPTY → coming-soon layout ─────────────────────────────── */
  if (products.length === 0) {
    return (
      <main className={comingSoon.main}>
        <div className={comingSoon.content}>
          <h1 className={comingSoon.title}>
            inthe<span className={comingSoon.accent}>Gno</span> {collection.title}
          </h1>
          {collection.description && (
            <p className={comingSoon.message}>{collection.description}</p>
          )}
          {collection.badge && (
            <PipeFrame className={styles.comingSoonFrame}>
              <span className={styles.comingSoonBadge}>{collection.badge}</span>
            </PipeFrame>
          )}
        </div>
      </main>
    );
  }

  const lead = products.find((p) => p.featured) ?? products[0];

  /* ── HAS PRODUCTS → grid ────────────────────────────────────── */
  return (
    <main className={styles.main}>
      <header className={styles.header}>
        <h1>
          inthe<span className={styles.accent}>Gno</span> {collection.title}
        </h1>
        {collection.tagline && (
          <p className={styles.subtitle}>{collection.tagline}</p>
        )}
        <MadeToOrder collectionSlug={collection.slug} align="inherit" className={styles.madeToOrderHeader} />
      </header>

      {/* Innerwork gets the Trilogy layout (bundle hero + 3 books);
          every other collection keeps the generic product grid. */}
      {slugMatches("innerwork", collection.slug) ? (
        <TrilogyGrid products={products} />
      ) : (
        <div className={styles.grid}>
          {(products.length > 3 ? [lead] : products).map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
          {/* more than three: the featured one leads, the rest go on a shelf */}
          {products.length > 3 && (
            <div className={styles.shelf}>
              {products
                .filter((product) => product.id !== lead.id)
                .map((product) => (
                  <ProductTile key={product.id} product={product} />
                ))}
            </div>
          )}
        </div>
      )}
    </main>
  );
}

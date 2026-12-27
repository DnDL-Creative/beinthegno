import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { draftMode } from "next/headers";
import parse from "html-react-parser";
import { PipeFrame } from "@/components/ui/PipeFrame/PipeFrame";
import { getMenuProducts } from "@/lib/catalog";
import { shareCard } from "@/lib/share-card";
import { getPost, getAllSlugs, getAllPosts } from "../posts";
import { processShortcodes } from "../processShortcodes";
import { richReplace } from "./_components/richReplace";
import { renderInlineMarkup, stripInlineMarkup } from "./_components/inlineMarkup";
import ReadingProgress from "./_components/ReadingProgress";
import RelatedPosts from "./_components/RelatedPosts";
import ProductCarousel from "./_components/ProductCarousel";
import CarouselHydrator from "./_components/CarouselHydrator";
import ImageLightbox from "@/components/ui/ImageLightbox";
import AudioSection from "./_components/AudioSection";
import AudioHydrator from "./_components/AudioHydrator";
import styles from "./page.module.css";

/** Revalidate every 60s so VibeWriter edits go live without redeploying */
export const revalidate = 60;

type Params = Promise<{ slug: string }>;

export async function generateStaticParams() {
  const slugs = await getAllSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) return { title: "Not Found" };
  const title = post.seoTitle || stripInlineMarkup(post.title);
  const description = post.metaDescription || stripInlineMarkup(post.subtitle);
  return {
    title,
    description,
    ...shareCard({
      title,
      description,
      type: "article",
      image: post.heroImage
        ? { url: post.heroImage, width: 1200, height: 630, alt: post.heroImageAlt || stripInlineMarkup(post.title) }
        : undefined,
    }),
  };
}

export default async function BlogPostPage({
  params,
}: {
  params: Params;
}) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound();

  // Draft Mode = we arrived via VibeWriter's "Save & Preview". Show an
  // unmistakable banner (with a one-click exit) so a preview is never mistaken
  // for the live page. The cookie is per-browser, not per-post — so once you've
  // previewed one draft, every blog page shows the strip until you exit. Only
  // call it a "draft" when this post is actually unpublished.
  const { isEnabled: isDraft } = await draftMode();

  const [allPosts, products] = await Promise.all([getAllPosts(), getMenuProducts()]);
  // The cards never show a post's body, so don't send every body to the phone.
  const otherPosts = allPosts
    .filter((p) => p.slug !== slug)
    .map((p) => ({ ...p, content: "" }));

  return (
    <main className={styles.main}>
      {isDraft && (
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 1000,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "center",
            gap: "0.4rem 1rem",
            padding: post.published === false ? "0.6rem 1rem" : "0.4rem 1rem",
            background:
              post.published === false
                ? "linear-gradient(90deg, #B87333, hsl(28, 80%, 55%))"
                : "rgba(28,28,28,0.92)",
            color: post.published === false ? "#1C1C1C" : "#B87333",
            fontSize: post.published === false ? "0.82rem" : "0.74rem",
            fontWeight: 700,
            letterSpacing: "0.02em",
            textAlign: "center",
            borderBottom:
              post.published === false ? "none" : "1px solid rgba(184,115,51,0.25)",
            boxShadow:
              post.published === false ? "0 2px 12px rgba(0,0,0,0.25)" : "none",
          }}
        >
          <span>
            {post.published === false
              ? "Draft preview — this post is not published. Only you can see this."
              : "Preview mode is on — this post is already published (you're seeing the live version)."}
          </span>
          <a
            href={`/api/preview/disable?slug=${encodeURIComponent(slug)}`}
            style={{
              color: post.published === false ? "#1C1C1C" : "#B87333",
              textDecoration: "underline",
              fontWeight: 800,
              whiteSpace: "nowrap",
            }}
          >
            Exit preview →
          </a>
        </div>
      )}
      <ReadingProgress color="var(--color-copper, #B87333)" />
      {/* ── HERO IMAGE ──────────────────────────────────────────── */}
      {post.heroImage && (
      <div className={styles.heroWrap} style={{ margin: '46px auto 44px' }}>
          {/* Use PipeFrame for default/square (rectangular corners), CSS border for circle/rounded */}
          {post.heroStyle?.shape === 'circle' || post.heroStyle?.shape === 'rounded' ? (
            <div style={{
              display: 'flex',
              justifyContent: 'center',
            }}>
              <Image
                src={post.heroImage}
                alt={post.heroImageAlt || stripInlineMarkup(post.title)}
                width={960}
                height={540}
                priority
                style={{
                  width: '100%',
                  maxWidth: post.heroStyle?.shape === 'circle' ? '540px' : undefined,
                  height: 'auto',
                  aspectRatio: post.heroStyle?.ratio || (post.heroStyle?.shape === 'circle' ? '1/1' : undefined),
                  objectFit: 'cover',
                  borderRadius: post.heroStyle?.shape === 'circle' ? '50%' : '16px',
                  border: '3px solid #B87333',
                  boxShadow: '0 0 20px rgba(184, 115, 51, 0.3)',
                }}
              />
            </div>
          ) : (
            <PipeFrame>
              <Image
                src={post.heroImage}
                alt={post.heroImageAlt || stripInlineMarkup(post.title)}
                width={960}
                height={540}
                className={styles.heroImage}
                priority
                style={{
                  aspectRatio: post.heroStyle?.ratio || undefined,
                  objectFit: 'cover',
                }}
              />
            </PipeFrame>
          )}
          {post.heroImageAlt && post.heroImageAlt !== post.title && (
            <div className={styles.heroCaption}>
              {post.heroImageAlt}
            </div>
          )}
        </div>
      )}

      {/* ── ARTICLE ─────────────────────────────────────────────── */}
      <article className={styles.article}>

        {/* ── HEADER ────────────────────────────────────────────── */}
        <header className={styles.header}>
          <h1 className={styles.title} dangerouslySetInnerHTML={{ __html: renderInlineMarkup(post.title) }} />
          {post.subtitle && (
            <p className={styles.subtitle} dangerouslySetInnerHTML={{ __html: renderInlineMarkup(post.subtitle) }} />
          )}
          <div className={styles.meta}>
            <span>{post.date}</span>
            <span className={styles.metaPipe} />
            {post.tags.length > 0 && (
              <>
                <span className={styles.metaTag}>{post.tags[0]}</span>
                <span className={styles.metaPipe} />
              </>
            )}
            <span>{post.wordCount.toLocaleString()} words · {post.readTime}</span>
            {post.blogcastUrl && (
              <>
                <span className={styles.metaPipe} />
                <span>~{post.blogcastTime} min blogcast</span>
              </>
            )}
          </div>
        </header>

        {/* ── AUDIO (Spotify / Blogcast) ────────────────────────── */}
        <AudioSection musicEmbed={post.musicEmbed} blogcastUrl={post.blogcastUrl} />

        {/* ── BODY CONTENT ────────────────────────────────────── */}
        {/* .hasToc reveals the per-h2 "back to contents" arrows (only when the
            post actually has a Table of Contents block). */}
        <div
          className={`${styles.body}${post.content?.includes("data-vibe-toc") ? ` ${styles.hasToc}` : ""}`}
          data-lightbox
        >
          <CarouselHydrator />
          <ImageLightbox />
          <AudioHydrator />
          {post.content ? parse(processShortcodes(post.content), { replace: richReplace }) : (
            <p>Content unavailable.</p>
          )}
        </div>

        <footer className={styles.postFooter}>
          {post.author && (
            <div className={styles.authorBlock}>
              <span className={styles.authorName}>{post.author}</span>
              {post.authorTitle && (
                <>
                  <span className={styles.metaPipe} />
                  <span className={styles.authorTitle}>{post.authorTitle}</span>
                </>
              )}
            </div>
          )}
          <Link href="/blog" className={styles.backLink}>
            ← all observations
          </Link>
        </footer>
      </article>

      {/* ── STAY GROUNDED — LATEST RELEASES ───────────────────── */}
      {products.length > 0 && (
        <section className={styles.carouselSection}>
          <h2 className={styles.carouselHeading}>Stay Grounded</h2>
          <ProductCarousel
            products={products.map((p) => ({
              handle: p.handle,
              title: p.title,
              productType: p.productType,
              price: p.price,
              currency: p.currency,
              badge: p.badge,
              createdAt: p.createdAt,
              collectionSlug: p.collectionSlug,
              collectionNavLabel: p.collectionNavLabel,
              image: p.images[0] ?? null,
            }))}
          />
        </section>
      )}

      {/* ── RELATED POSTS CAROUSEL ──────────────────────────────── */}
      {otherPosts.length > 0 && (
        <section className={styles.carouselSection}>
          <h2 className={styles.carouselHeading}>More Observations</h2>
          <RelatedPosts currentSlug={slug} allPosts={otherPosts} />
        </section>
      )}
    </main>
  );
}

import Image from "next/image";
import { PipeButton } from "@/components/ui/PipeButton/PipeButton";
import { getCollections, slugMatches } from "@/lib/catalog";
import { getAllPosts } from "./blog/posts";
import styles from "./page.module.css";

const LOGO_URL =
  "https://media.beinthegno.com/branding/main-logo.png";

export default async function HomePage() {
  const [posts, collections] = await Promise.all([getAllPosts(), getCollections()]);
  // Until the first post is published, Observations is an empty room, so the
  // third button goes to the books. It switches back by itself.
  const books = collections.find((c) => c.showInNav && slugMatches("innerwork", c.slug));

  return (
    <main className={styles.main}>
      <div className={styles.content}>
        <h1 className={styles.heroHeading}>
          <Image
            src={LOGO_URL}
            alt="intheGno"
            width={400}
            height={130}
            className={styles.heroLogo}
            priority
          />
        </h1>

        <p className={styles.tagline}>Stay Grounded</p>

        <div className={styles.actions}>
          <PipeButton href="/apparel">apparel</PipeButton>
          <PipeButton href="/about">about</PipeButton>
          {posts.length > 0 ? (
            <PipeButton href="/blog">observations</PipeButton>
          ) : (
            books && (
              <PipeButton href={`/${books.slug}`}>{books.navLabel.toLowerCase()}</PipeButton>
            )
          )}
        </div>

      </div>
    </main>
  );
}

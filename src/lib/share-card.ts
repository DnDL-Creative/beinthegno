import type { Metadata } from "next";
import { SITE_CARD, SITE_NAME } from "./constants";

/**
 * What a page looks like when its link is texted or posted. A page that sets
 * any of this replaces the site's whole card, so everything is filled in here,
 * and the site's own picture stands in when the page has none.
 */
export function shareCard({
  title,
  description,
  image,
  type = "website",
}: {
  title: string;
  description?: string;
  image?: { url: string; alt?: string; width?: number; height?: number };
  type?: "website" | "article";
}): Pick<Metadata, "openGraph" | "twitter"> {
  const picture = image ?? SITE_CARD;
  return {
    openGraph: { type, locale: "en_US", siteName: SITE_NAME, title, description, images: [picture] },
    twitter: { card: "summary_large_image", title, description, images: [picture.url] },
  };
}

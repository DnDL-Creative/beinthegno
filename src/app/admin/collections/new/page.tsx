import type { Metadata } from "next";
import { CollectionForm } from "../CollectionForm";
import { requireAdminPage } from "@/lib/auth";

/* ═══════════════════════════════════════════════════════════════════
   New Collection — thin shell around the shared CollectionForm.
   ═══════════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "New Collection",
  robots: { index: false, follow: false },
};

export default async function NewCollectionPage() {
  await requireAdminPage(); // every admin page checks for itself (see src/lib/auth.ts)
  return <CollectionForm collection={null} />;
}

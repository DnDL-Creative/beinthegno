/* ═══════════════════════════════════════════════════════════════════
   Cloudflare R2 — media + digital goods storage. Server-side only.

   Bucket layout:
     inthegno (public, media.beinthegno.com)
       products/…   product images          → served via public URL
       previews/…   sample audio/text       → served via public URL
     R2_PRIVATE_BUCKET (no public address)
       digital/…    paid deliverables       → served ONLY via one-hour
                    signed links from /api/download/[token]

   Matches the DnDL house R2 convention (cinesonic, danielnotdaylewis):
   R2_PUBLIC_BUCKET + R2_PRIVATE_BUCKET + bare R2_PUBLIC_DOMAIN.

   UNTIL R2_PRIVATE_BUCKET IS SET, paid files go in the public bucket's
   digital/ folder. The signed link shows the file's path there, and that
   same path works forever on media.beinthegno.com. So set the private
   bucket BEFORE the first paid upload (steps in LAUNCH.md). Setting it
   later is safe too: files already in the public bucket keep downloading.
   ═══════════════════════════════════════════════════════════════════ */

import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "crypto";

export const R2_PUBLIC_BUCKET = process.env.R2_PUBLIC_BUCKET || "inthegno";

/** Paid digital deliverables. Falls back to the public bucket (under the
 *  unguessable digital/ prefix) when no dedicated private bucket exists. */
export const R2_PRIVATE_BUCKET = process.env.R2_PRIVATE_BUCKET || R2_PUBLIC_BUCKET;

/** Every place a paid file can be: the private bucket, then the public one
 *  for anything uploaded before the private bucket existed. */
const DIGITAL_BUCKETS = [...new Set([R2_PRIVATE_BUCKET, R2_PUBLIC_BUCKET])];

/** True once paid files have a bucket of their own, with no public address. */
export function isPrivateStorageConfigured(): boolean {
  return isR2Configured() && R2_PRIVATE_BUCKET !== R2_PUBLIC_BUCKET;
}

/** Bare custom domain per house convention; tolerate a full URL or trailing
 *  slash too. https:// is prepended in publicUrl(). */
export const R2_PUBLIC_DOMAIN = (
  process.env.R2_PUBLIC_DOMAIN ||
  process.env.R2_PUBLIC_URL ||
  "media.beinthegno.com"
)
  .replace(/^https?:\/\//, "")
  .replace(/\/$/, "");

let _client: S3Client | null = null;

export function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY
  );
}

function getClient(): S3Client {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error("[intheGno] Missing R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY");
  }

  if (!_client) {
    _client = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    });
  }
  return _client;
}

/** Public CDN URL for an object in the public bucket. */
export function publicUrl(key: string): string {
  return `https://${R2_PUBLIC_DOMAIN}/${key.replace(/^\//, "")}`;
}

/** Slugify a filename, keeping the extension. */
function safeFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "file";
  const ext = dot > 0 ? name.slice(dot).toLowerCase().replace(/[^a-z0-9.]/g, "") : "";
  return `${base}${ext}`;
}

/**
 * Build the R2 object key for an upload.
 * Public scopes get readable paths; digital deliverables get an
 * unguessable uuid segment so the public domain can't be brute-forced.
 */
export function buildObjectKey(
  scope: "image" | "preview" | "digital",
  fileName: string
): string {
  const name = safeFileName(fileName);
  switch (scope) {
    case "image":
      return `products/${randomUUID().slice(0, 8)}-${name}`;
    case "preview":
      return `previews/${randomUUID().slice(0, 8)}-${name}`;
    case "digital":
      return `digital/${randomUUID()}/${name}`;
  }
}

/** Presigned PUT URL for direct browser → R2 uploads (10 min). */
export async function presignUpload(
  key: string,
  contentType: string,
  scope: "image" | "preview" | "digital"
): Promise<string> {
  const bucket = scope === "digital" ? R2_PRIVATE_BUCKET : R2_PUBLIC_BUCKET;
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: contentType || "application/octet-stream",
  });
  return getSignedUrl(getClient(), command, { expiresIn: 600 });
}

/** The bucket holding a paid file. Only asks R2 when there are two to choose
 *  from; throws when the file is in neither. */
async function findDigitalBucket(key: string): Promise<string> {
  if (DIGITAL_BUCKETS.length === 1) return DIGITAL_BUCKETS[0];
  let lastError: unknown;
  for (const bucket of DIGITAL_BUCKETS) {
    try {
      await getClient().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return bucket;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

/** Presigned GET URL for a paid deliverable (1 hour, forces download). */
export async function presignDownload(
  key: string,
  fileName?: string
): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: await findDigitalBucket(key),
    Key: key,
    ResponseContentDisposition: fileName
      ? `attachment; filename="${fileName.replace(/"/g, "")}"`
      : "attachment",
  });
  return getSignedUrl(getClient(), command, { expiresIn: 3600 });
}

/** Delete an object (used when removing assets in the CMS). A paid file is
 *  removed from both buckets, so an early upload never stays public. */
export async function deleteObject(key: string, scope: "public" | "digital"): Promise<void> {
  const buckets = scope === "digital" ? DIGITAL_BUCKETS : [R2_PUBLIC_BUCKET];
  const results = await Promise.allSettled(
    buckets.map((bucket) =>
      getClient().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    )
  );
  const failed = results.find((r) => r.status === "rejected");
  if (failed) throw failed.reason;
}

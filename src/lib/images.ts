import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { ImageSlot } from "@/config/images";
import { products } from "@/config/products";
import type { Locale } from "@/i18n/config";
import { getSitePhotos } from "@/lib/server/settings";

const EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".avif", ".svg"];
const publicDir = path.join(process.cwd(), "public");

/** A photo slot with its file resolved: `src` is null while no photo has been added yet. */
export type ResolvedImage = {
  src: string | null;
  /** Path shown on the placeholder so the owner knows where to put the file. */
  slot: string;
  alt: string;
};

/** Returns the public path of the file if it exists, trying common image extensions. */
export function findPublicFile(src: string): string | null {
  if (fs.existsSync(path.join(publicDir, src))) return src;
  const base = src.replace(/\.[a-z0-9]+$/i, "");
  for (const ext of EXTENSIONS) {
    if (fs.existsSync(path.join(publicDir, base + ext))) return base + ext;
  }
  return null;
}

/** The photo for a slot: one uploaded in admin (→ Site photos) wins over a file in /public. */
export function photoSrc(src: string): string | null {
  try {
    const uploaded = getSitePhotos()[src];
    if (uploaded) return `/media/${uploaded}`;
  } catch {
    /* no database — /public only */
  }
  return findPublicFile(src);
}

/** Product id → photo path (or null while no photo has been added). */
export function productImages(): Record<string, string | null> {
  return Object.fromEntries(products.map((p) => [p.id, photoSrc(p.image.src)]));
}

export function resolveImage(image: ImageSlot, locale: Locale): ResolvedImage {
  return { src: photoSrc(image.src), slot: image.src.replace(/^\//, ""), alt: image.alt[locale] };
}

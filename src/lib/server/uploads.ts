import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { uploadsDir } from "./db";

const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/heif": "heif",
};

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const isImageFile = (f: unknown): f is File => f instanceof File && f.size > 0 && f.size <= MAX_UPLOAD_BYTES && f.type in TYPES;

/**
 * Saves an uploaded image under uploads/<folder>/ and returns its path relative to the uploads folder.
 * Product photos are resized to a web-friendly WebP; request photos are kept as sent (full quality for the artist).
 */
export async function saveImage(file: File, folder: "products" | `requests/${string}`, opts: { optimize?: boolean } = {}): Promise<string> {
  if (!isImageFile(file)) throw new Error("invalid_image");
  const dir = path.join(/* turbopackIgnore: true */ uploadsDir, folder);
  await mkdir(dir, { recursive: true });
  const id = randomBytes(8).toString("hex");
  const input = Buffer.from(await file.arrayBuffer());
  if (opts.optimize) {
    try {
      const sharp = (await import("sharp")).default;
      const out = await sharp(input).rotate().resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
      await writeFile(path.join(/* turbopackIgnore: true */ dir, `${id}.webp`), out);
      return `${folder}/${id}.webp`;
    } catch {
      // sharp unavailable or unsupported format — keep the original
    }
  }
  const name = `${id}.${TYPES[file.type]}`;
  await writeFile(path.join(/* turbopackIgnore: true */ dir, name), input);
  return `${folder}/${name}`;
}

const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", heic: "image/heic", heif: "image/heif", wav: "audio/wav" };

/** Reads an uploaded file safely (no path tricks). Returns null if missing. */
export async function readUpload(rel: string): Promise<{ data: Buffer; type: string } | null> {
  // Validate each segment before normalization so a public media path stays in its original folder.
  if (rel.split(/[\\/]/).some(part => !part || part === "." || part === "..")) return null;
  const clean = path.normalize(rel).replace(/^([/\\])+/, "");
  if (clean.includes("..")) return null;
  const full = path.join(/* turbopackIgnore: true */ uploadsDir, clean);
  if (!full.startsWith(uploadsDir + path.sep)) return null;
  try {
    const s = await stat(full);
    if (!s.isFile()) return null;
    const ext = path.extname(full).slice(1).toLowerCase();
    return { data: await readFile(full), type: MIME[ext] ?? "application/octet-stream" };
  } catch {
    return null;
  }
}

/** Public URL of a product photo. */
export const productImageUrl = (rel: string) => `/media/${rel}`;

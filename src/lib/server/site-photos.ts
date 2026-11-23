import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { comparison, galleryItems, giftImage, heroImages, processImages } from "@/config/images";
import { products } from "@/config/products";
import { findPublicFile } from "@/lib/images";
import { uploadsDir } from "./db";
import { getSitePhotos, saveSetting } from "./settings";
import { isImageFile } from "./uploads";

/**
 * Photos of the site itself (hero, gallery, gift, steps, shop cards), uploaded from the admin panel.
 * A slot is identified by its path in /public (config/images.ts); an uploaded photo takes priority
 * over a file in /public and is served from <DATA_DIR>/uploads/site via /media/site/….
 */
export type PhotoSlot = {
  key: string;
  group: string;
  label: string;
  /** CSS aspect-ratio of the frame the photo fills on the site. */
  ratio: string;
  hint: string;
  /** The photos visitors see first (hero, gallery) — counted in the launch checklist. */
  important: boolean;
};

const shape = (ratio: string) => {
  const [w, h] = ratio.split("/").map((n) => Number(n.trim()));
  if (!w || !h || w === h) return "კვადრატული";
  return w < h ? "ვერტიკალური" : "ჰორიზონტალური";
};

export function photoSlots(): PhotoSlot[] {
  const slot = (key: string, group: string, label: string, ratio: string, important = false): PhotoSlot => ({
    key,
    group,
    label,
    ratio,
    hint: `${shape(ratio)} · ${ratio.replace(/\s/g, "")}`,
    important,
  });
  return [
    slot(heroImages.figurine.src, "მთავარი ეკრანი", "მზა ფიგურა (დიდი ფოტო)", "3 / 4", true),
    slot(heroImages.photo.src, "მთავარი ეკრანი", "ორიგინალი ფოტო (პატარა, პოლაროიდი)", "1 / 1", true),
    ...galleryItems.map((g) => slot(g.src, "გალერეა — ჩვენი ნამუშევრები", g.title.ka, g.ratio, true)),
    slot(comparison.photo.src, "ფოტოდან ფიგურამდე", "მომხმარებლის ფოტო", "4 / 5"),
    slot(comparison.figurine.src, "ფოტოდან ფიგურამდე", "იმავე ფოტოთი შექმნილი ფიგურა", "4 / 5"),
    slot(giftImage.src, "საჩუქრის სექცია", "ფიგურა საჩუქრად", "3 / 4"),
    ...processImages.map((p, i) => slot(p.src, "როგორ ვმუშაობთ (არასავალდებულო — ილუსტრაციის ნაცვლად)", `ნაბიჯი ${i + 1}: ${p.alt.ka}`, "1 / 1")),
    ...products.map((p) => slot(p.image.src, "ფიგურების მაღაზია (/shop)", p.title.ka, "4 / 5")),
  ];
}

/** Where the photo of a slot comes from right now. */
export function photoSource(key: string): "upload" | "file" | null {
  if (getSitePhotos()[key]) return "upload";
  return findPublicFile(key) ? "file" : null;
}

const slug = (key: string) =>
  key
    .replace(/^\/images\//, "")
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase() || "photo";

async function removeFile(rel: string | undefined) {
  if (!rel || !rel.startsWith("site/")) return;
  try {
    await unlink(path.join(/* turbopackIgnore: true */ uploadsDir, rel));
  } catch {
    /* already gone */
  }
}

/** Saves an uploaded photo for a slot (resized to a sharp, light WebP) and replaces the previous one. */
export async function saveSitePhoto(key: string, file: File) {
  if (!photoSlots().some((s) => s.key === key)) throw new Error("unknown_slot");
  if (!isImageFile(file)) throw new Error("invalid_image");
  const sharp = (await import("sharp")).default;
  const input = Buffer.from(await file.arrayBuffer());
  const out = await sharp(input)
    .rotate()
    .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer();
  const dir = path.join(/* turbopackIgnore: true */ uploadsDir, "site");
  await mkdir(dir, { recursive: true });
  const rel = `site/${slug(key)}-${randomBytes(4).toString("hex")}.webp`;
  await writeFile(path.join(/* turbopackIgnore: true */ uploadsDir, rel), out);
  const photos = { ...getSitePhotos() };
  const previous = photos[key];
  photos[key] = rel;
  saveSetting("photos", photos);
  await removeFile(previous);
  return rel;
}

export async function removeSitePhoto(key: string) {
  const photos = { ...getSitePhotos() };
  const previous = photos[key];
  delete photos[key];
  saveSetting("photos", photos);
  await removeFile(previous);
}

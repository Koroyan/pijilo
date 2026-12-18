import { after, NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { isAdmin } from "@/lib/admin/auth";
import { settings, folder, buildFiles, caseProject, makerZip, type Built, memoryToken, memoryUrl, BuildError } from "@/lib/maker/server";
import { artGrid } from "@/lib/maker/album-art";
import { albumPixels, albumSlots, readMaker, makerPrice, makerTitles, makerVariant, type MakerSpec } from "@/lib/maker/spec";
import { zipHeaders } from "@/lib/print-lab/server";
import { isLocale } from "@/i18n/config";
import { allow, ipFrom } from "@/lib/server/rate-limit";
import { enqueueTelegram, drainTelegram } from "@/lib/server/request-telegram";
import { validPhone } from "@/lib/order-input";
import { one, run, tx } from "@/lib/server/db";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
const error = (error: string, status = 400) => Response.json({ error }, { status, headers });
const hash = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex");
const success = (reference: string) => Response.json({ reference }, { headers });
/** Design problems the customer can fix (text too long for the size, a letter no font has). */
const designError = (e: unknown) => (e instanceof BuildError && ["long", "large", "glyph", "text", "spec"].includes(e.code) ? error("design:" + e.code, 422) : error("save", 500));

type Stored = { spec: MakerSpec; token?: string };

// Album uploads are the final, ordered crops. Validate the exact grid before stripping metadata.
const pageFile = (s: MakerSpec, i: number) => "photo-" + (i + 1) +
  (s.product === "album" && albumSlots(s)[i]?.kind === "ams" ? ".bin" : ".jpg");
async function albumPhotos(f: FormData, spec: MakerSpec) {
  const files = f.getAll("photo");
  if (spec.product !== "album") return files.length ? null : [];
  const slots = albumSlots(spec);
  if (files.length !== slots.length) return null;
  const photos: Buffer[] = [];
  try {
    for (const file of files) {
      if (!(file instanceof File) || !file.size || file.size > (spec.width > 60 ? 2 : 1) * 1024 * 1024) return null;
      if (slots[photos.length].kind === "ams") {
        const { nx, ny } = artGrid(spec);
        if (file.size !== nx * ny) return null;
        const ids = Buffer.from(await file.arrayBuffer());
        if (ids.some(v => v > 3)) return null;
        photos.push(ids);
        continue;
      }
      const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: albumPixels(spec.width) * albumPixels(spec.height) });
      const meta = await image.metadata();
      if (meta.format !== "jpeg" || meta.width !== albumPixels(spec.width) || meta.height !== albumPixels(spec.height)) return null;
      photos.push(await image.toColourspace("srgb").jpeg({ quality: 96, chromaSubsampling: "4:4:4" }).toBuffer());
    }
  } catch {
    return null;
  }
  return photos;
}

// The binding can be test-printed before a customer chooses their images.
function bookDownload(built: Built, ref = "") {
  const data = caseProject(built);
  const name = ref ? `PIJILO-${ref}-Book.3mf` : "PIJILO-Book.3mf";
  return new Response(new Uint8Array(data), {
    headers: { ...zipHeaders(name, data.length), "Content-Type": "model/3mf" },
  });
}

/** Admin: the print files of an order. */
export async function GET(req: NextRequest) {
  const ref = req.nextUrl.searchParams.get("ref") ?? "";
  if (!/^MK-[0-9A-F]{12}$/.test(ref) || !(await isAdmin())) return error("missing", 404);
  const row = one<{ spec: string }>("SELECT spec FROM maker_orders WHERE reference=?", ref);
  if (!row) return error("missing", 404);
  const stored = JSON.parse(row.spec) as Stored;
  const spec = readMaker(stored.spec);
  if (!spec) return error("invalid", 409);
  try {
    const built = await buildFiles(spec, stored.token ? memoryUrl(stored.token) : undefined);
    if (req.nextUrl.searchParams.get("format") === "3mf") {
      return spec.product === "album" && spec.binding === "case" ? bookDownload(built, ref) : error("fields");
    }
    const preview = await readFile(join(folder(ref), "preview.png")).catch(() => null);
    const photos = spec.product === "album"
      ? await Promise.all(albumSlots(spec).map((_,i) => readFile(join(folder(ref), pageFile(spec,i)))))
      : [];
    const { name, data } = await makerZip(spec, built, ref, preview, photos);
    return new Response(new Uint8Array(data), { headers: zipHeaders(name, data.length) });
  } catch (e) {
    return designError(e);
  }
}

async function parse(req: NextRequest, limit: number) {
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || length > limit) return null;
  return req.formData().catch(() => null);
}
const specOf = (f: FormData) => {
  const raw = String(f.get("spec") ?? "");
  if (!raw || raw.length > 4000) return null;
  try {
    return readMaker(JSON.parse(raw));
  } catch {
    return null;
  }
};

/** The customer's recording: a 16-bit PCM WAV, mono, at most 31 seconds (the browser converts every format to this). */
function readWav(b: Buffer) {
  if (b.length < 44 || b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE") return null;
  let o = 12,
    rate = 0,
    ok = false;
  while (o + 8 <= b.length) {
    const id = b.toString("ascii", o, o + 4),
      size = b.readUInt32LE(o + 4);
    if (id === "fmt ") {
      if (size < 16 || o + 24 > b.length) return null;
      ok = b.readUInt16LE(o + 8) === 1 && b.readUInt16LE(o + 10) === 1 && b.readUInt16LE(o + 22) === 16;
      rate = b.readUInt32LE(o + 12);
    } else if (id === "data") {
      if (!ok || rate < 8000 || rate > 48000) return null;
      const seconds = Math.min(size, b.length - o - 8) / (rate * 2);
      return seconds >= 0.5 && seconds <= 31 ? { seconds } : null;
    }
    o += 8 + size + (size % 2);
  }
  return null;
}

export async function POST(req: NextRequest) {
  const purpose = req.headers.get("x-pijilo");
  if ((purpose !== "maker" && purpose !== "maker-files") || req.headers.get("sec-fetch-site") === "cross-site") return error("origin", 403);

  // The workshop can download the print files of any design straight from the studio.
  if (purpose === "maker-files") {
    if (!(await isAdmin())) return error("origin", 403);
    const f = await parse(req, 35 * 1024 * 1024);
    const spec = f && specOf(f);
    if (!f || !spec) return error("fields");
    if (f.get("format") === "3mf") {
      if (spec.product !== "album" || spec.binding !== "case") return error("fields");
      try {
        return bookDownload(await buildFiles(spec));
      } catch (e) {
        return designError(e);
      }
    }
    const photos = await albumPhotos(f, spec);
    if (!photos) return error("photo");
    try {
      const built = await buildFiles(spec, spec.product === "voice" && spec.qr ? memoryUrl("PIJILOtest") : undefined);
      const { name, data } = await makerZip(spec, built, "", null, photos);
      return new Response(new Uint8Array(data), { headers: zipHeaders(name, data.length) });
    } catch (e) {
      return designError(e);
    }
  }

  const config = settings();
  if (!config.open) return error("closed", 503);
  if (!allow("maker:" + ipFrom(req.headers), 12, 3600000)) return error("limit", 429);
  const f = await parse(req, 39 * 1024 * 1024);
  if (!f) return error("size", 413);
  const get = (key: string) => String(f.get(key) ?? "").trim();
  const name = get("name"),
    phone = get("phone"),
    area = get("area"),
    address = get("address"),
    notes = get("notes"),
    locale = get("locale");
  if (
    !name ||
    name.length > 80 ||
    phone.length > 32 ||
    !validPhone(phone) ||
    !address ||
    address.length > 180 ||
    notes.length > 500 ||
    !isLocale(locale) ||
    (area !== "tbilisi" && area !== "regions") ||
    get("consent") !== "yes"
  )
    return error("fields");
  const spec = specOf(f);
  if (!spec) return error("fields");
  const price = makerPrice(config.prices, spec);
  const delivery = config.delivery[area];
  if (get("delivery") !== String(delivery) || get("price") !== String(price ?? "quote")) return error("price", 409);

  const crops = await albumPhotos(f, spec);
  if (!crops) return error("photo");

  // The preview the customer approved (re-encoded: only pixels are kept).
  const input = f.get("preview");
  if (!(input instanceof File) || input.size > 4 * 1024 * 1024) return error("preview");
  const preview = await sharp(Buffer.from(await input.arrayBuffer()), { limitInputPixels: 4096 * 4096 })
    .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .png()
    .toBuffer()
    .catch(() => null);
  if (!preview) return error("preview");
  let audio: Buffer | null = null;
  if (spec.product === "voice") {
    const a = f.get("audio");
    if (!(a instanceof File) || a.size > 3 * 1024 * 1024) return error("audio");
    audio = Buffer.from(await a.arrayBuffer());
    if (!readWav(audio)) return error("audio");
  }

  const submission = hash(JSON.stringify([spec, hash(preview), ...crops.map(hash), audio ? hash(audio) : "", name, phone, area, address, notes, price, delivery, locale]));
  const existing = () => one<{ reference: string }>("SELECT reference FROM maker_orders WHERE submission=?", submission)?.reference;
  const duplicate = existing();
  if (duplicate) return success(duplicate);

  // A voice plaque with a QR gets its memory page now: the QR in the print files points at it.
  const token = spec.product === "voice" && spec.qr ? memoryToken() : undefined;
  let built;
  try {
    built = await buildFiles(spec, token ? memoryUrl(token) : undefined);
  } catch (e) {
    return designError(e);
  }
  const ref = "MK-" + randomBytes(6).toString("hex").toUpperCase();
  const dir = folder(ref);
  const v = makerVariant(spec);
  const details = [
    ...v.lines,
    "ზომა: " + built.size.join(" × ") + " მმ",
    token && "ჩანაწერის გვერდი: " + memoryUrl(token),
    audio && "ხმის ჩანაწერი: " + readWav(audio)!.seconds.toFixed(1) + " წმ (voice.wav)",
    notes && "კომენტარი: " + notes,
  ]
    .filter(Boolean)
    .join("\n");
  const items = [
    { title: makerTitles[spec.product], variant: v.variant, qty: 1, lineTotal: price },
    { title: "მიწოდება", variant: area, qty: 1, lineTotal: delivery },
  ];
  const total = price === null ? null : Math.round((price + delivery) * 100) / 100;
  const photos = ["maker/" + ref + "/preview.png"];
  let saved = false;
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(join(dir, "preview.png"), preview, { mode: 0o600 });
    for (const [i, crop] of crops.entries()) await writeFile(join(dir, pageFile(spec,i)), crop, { mode: 0o600 });
    if (audio) await writeFile(join(dir, "voice.wav"), audio, { mode: 0o600 });
    const reference = tx(() => {
      const prior = existing();
      if (prior) return prior;
      const now = new Date().toISOString();
      run(
        `INSERT INTO requests(id,created_at,updated_at,status,name,phone,address,notes,items,total,has_quote,photos,locale)
        VALUES(?,?,?,'new',?,?,?,?,?,?,?,?,?)`,
        ref,
        now,
        now,
        name,
        phone,
        address,
        details,
        JSON.stringify(items),
        total,
        Number(price === null),
        JSON.stringify(photos),
        locale,
      );
      const stored: Stored = token ? { spec, token } : { spec };
      run("INSERT INTO maker_orders(reference,submission,product,spec) VALUES(?,?,?,?)", ref, submission, spec.product, JSON.stringify(stored));
      if (token && spec.product === "voice")
        run("INSERT INTO memories(token,reference,title,subtitle,created_at) VALUES(?,?,?,?,?)", token, ref, spec.title, spec.subtitle, now);
      enqueueTelegram(ref, { kind: "maker" });
      return ref;
    });
    saved = reference === ref;
    if (saved) after(drainTelegram);
    return success(reference);
  } catch {
    return error("save", 500);
  } finally {
    if (!saved) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

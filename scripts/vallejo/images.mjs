// Builds the market images and the compact client catalog.
//
//  1. Real product photos (Vallejo's official image pack) — drop them anywhere inside
//     `vallejo/photos/` (sub-folders are fine). A file is matched to a product by its
//     EAN barcode (8429551…) or its reference in the file name: "70951.jpg",
//     "70.951 White.png", "VAL-70951_front.webp", "ST-AFV001.jpg" all work.
//  2. Catalog photos picked by import.py (sets, pigments, aerosols…) are used where no
//     real photo exists.
//
// usage: node scripts/vallejo/images.mjs   (or `npm run market:photos`; safe to re-run)
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");
const cache = join(here, ".cache", "img");
const photosDir = join(root, "vallejo", "photos");
const outDir = join(root, "public", "market", "img");
const catalogPath = join(root, "src", "data", "market", "catalog.json");

const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
// Keep the original catalog-photo name so this script can be re-run.
for (const p of catalog.products) {
  if (p.catalogPhoto === undefined) p.catalogPhoto = p.photo && p.photo.endsWith(".png") ? p.photo : null;
}

/* ---------- 1. real photos ---------- */
// Unpack any .zip archives dropped into vallejo/photos (once — next to the archive).
const zips = (dir) =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((f) => {
        const full = join(dir, f);
        return statSync(full).isDirectory() ? zips(full) : extname(f).toLowerCase() === ".zip" ? [full] : [];
      })
    : [];
for (const zip of zips(photosDir)) {
  const dest = zip.slice(0, -4);
  if (existsSync(dest)) continue;
  mkdirSync(dest, { recursive: true });
  try {
    if (process.platform === "win32") {
      // PowerShell copes with non-ASCII folder names (e.g. "Рабочий стол"); tar.exe does not.
      const q = (p) => `'${p.replace(/'/g, "''")}'`;
      execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `Expand-Archive -LiteralPath ${q(zip)} -DestinationPath ${q(dest)} -Force`]);
    } else {
      execFileSync("unzip", ["-oq", zip, "-d", dest]);
    }
    console.log("unzipped:", basename(zip));
  } catch (e) {
    console.warn("could not unzip", basename(zip), "-", e.message);
  }
}

const IMG = new Set([".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".avif"]);
const walk = (dir) =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((f) => {
        const full = join(dir, f);
        // "categories" holds brochure covers (range artwork), not product photos.
        if (statSync(full).isDirectory()) return f === "categories" ? [] : walk(full);
        return IMG.has(extname(f).toLowerCase()) ? [full] : [];
      })
    : [];

const compact = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const files = walk(photosDir).map((path) => {
  const name = basename(path, extname(path));
  const fromCharts = /[\\/]photos[\\/]charts[\\/]/.test(path);
  return { path, name, compact: compact(name), fromCharts, barcodes: name.match(/(?<!\d)\d{13}(?!\d)/g) ?? [] };
});
// Front/main shots first: shorter names, and nothing that looks like a back/side/swatch view.
const secondary = /(back|rear|side|swatch|chip|detail|_b$|-b$|\(2\)|_2$|-2$)/i;
// Official photos you add win over the ones cut from the PDF charts (vallejo/photos/charts).
files.sort(
  (a, b) =>
    Number(a.fromCharts) - Number(b.fromCharts) ||
    Number(secondary.test(a.name)) - Number(secondary.test(b.name)) ||
    a.name.length - b.name.length,
);

const byBarcode = new Map();
for (const f of files) for (const code of f.barcodes) if (!byBarcode.has(code)) byBarcode.set(code, f);

function realPhotoFor(p) {
  if (p.barcode && byBarcode.has(p.barcode)) return byBarcode.get(p.barcode);
  const ref = compact(p.ref);
  if (ref.length < 4) return null;
  // The reference must stand on its own: "70951" matches "70951WHITE" / "VAL70951" but not "709510" or "170951".
  const re = new RegExp(`(^|[^0-9])${ref}([^0-9]|$)`);
  return files.find((f) => re.test(f.compact)) ?? null;
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

let bytes = 0;
let real = 0;
const converted = new Map();
for (const p of catalog.products) {
  const file = files.length ? realPhotoFor(p) : null;
  if (!file) {
    p.realPhoto = false;
    continue;
  }
  const name = `p-${p.id.toLowerCase().replace(/[^a-z0-9-]/g, "")}.webp`;
  if (!converted.has(file.path)) {
    const { hasAlpha } = await sharp(file.path).metadata();
    // Cut-outs (transparent PNGs) stay transparent; photos on white get trimmed and padded on white.
    const bg = hasAlpha ? { r: 0, g: 0, b: 0, alpha: 0 } : "#ffffff";
    let img = sharp(file.path).rotate();
    img = hasAlpha ? img.trim({ threshold: 1 }) : img.flatten({ background: "#ffffff" }).trim({ background: "#ffffff", threshold: 8 });
    const buf = await sharp(await img.toBuffer())
      .resize({ width: 820, height: 820, fit: "inside", withoutEnlargement: true })
      .extend({ top: 12, bottom: 12, left: 12, right: 12, background: bg })
      .webp({ quality: 84, alphaQuality: 90, effort: 5 })
      .toBuffer();
    writeFileSync(join(outDir, name), buf);
    bytes += buf.length;
    converted.set(file.path, name);
  }
  p.photo = converted.get(file.path);
  p.realPhoto = true;
  real++;
}

/* ---------- 2. catalog photos for everything else ---------- */
const renamed = new Map();
for (const p of catalog.products) {
  if (p.realPhoto) continue;
  const src = p.catalogPhoto;
  if (!src || !existsSync(join(cache, src))) {
    p.photo = null;
    continue;
  }
  if (!renamed.has(src)) {
    const name = src.replace(/\.png$/, ".webp");
    // Catalog cut-outs often carry wide empty margins (white or transparent): trim them so the product fills its tile.
    let trimmed = join(cache, src);
    try {
      const { data, info } = await sharp(trimmed).trim({ threshold: 10 }).toBuffer({ resolveWithObject: true });
      if (info.width >= 40 && info.height >= 40) trimmed = data;
    } catch {
      /* a uniform image: keep it as is */
    }
    const { hasAlpha } = await sharp(trimmed).metadata();
    const buf = await sharp(trimmed)
      .resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true })
      .extend({ top: 8, bottom: 8, left: 8, right: 8, background: hasAlpha ? { r: 0, g: 0, b: 0, alpha: 0 } : "#ffffff" })
      .webp({ quality: 78, alphaQuality: 80, effort: 5 })
      .toBuffer();
    writeFileSync(join(outDir, name), buf);
    bytes += buf.length;
    renamed.set(src, name);
  }
  p.photo = renamed.get(src);
}
writeFileSync(catalogPath, JSON.stringify(catalog));

/* ---------- 3. range media: example bottle, brochure cover, wide banner ---------- */
const charts = JSON.parse(readFileSync(join(here, "charts.json"), "utf8"));
const linesCache = join(here, ".cache", "lines");
const coversDir = join(photosDir, "categories");
const linesOut = join(root, "public", "market", "lines");
rmSync(linesOut, { recursive: true, force: true });
mkdirSync(linesOut, { recursive: true });
const media = {};
const put = (line, key, value) => ((media[line] ??= {})[key] = value);
let mediaBytes = 0;
const save = async (pipeline, name) => {
  const buf = await pipeline.toBuffer();
  writeFileSync(join(linesOut, name), buf);
  mediaBytes += buf.length;
  return name;
};
/**
 * Dropper bottles print "Name 70.909 Nombre" on a white strip at the bottom of the label.
 * The example bottle stands for every color of its range, so that one strip is cleared
 * (dark text → the strip's own white) — the photo stays real, it just carries no wrong code.
 */
async function blankCodeStrip(input) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  const lum = (i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  // Per row: share of white pixels, white bounds and mean white tone.
  const rows = [];
  for (let y = 0; y < h; y++) {
    let opaque = 0, white = 0, sum = 0, minX = w, maxX = -1;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * c;
      if (data[i + 3] < 200) continue;
      opaque++;
      const l = lum(i);
      if (l > 200) {
        white++;
        sum += l;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    rows.push({ pure: opaque > w * 0.3 && white / opaque >= 0.88, minX, maxX, tone: white ? sum / white : 255 });
  }
  // The strip: a pure-white border, a few text rows, another pure-white border — low on the label.
  const from = Math.floor(h * 0.7);
  let a = rows.findIndex((r, y) => y >= from && r.pure);
  if (a < 0) return input;
  let a2 = a;
  while (rows[a2 + 1]?.pure) a2++;
  let b = a2 + 1;
  while (b < h && !rows[b].pure) b++;
  if (b >= h || b - a2 < 3 || b - a2 > h * 0.12) return input;
  let b2 = b;
  while (rows[b2 + 1]?.pure) b2++;
  const minX = Math.max(rows[a].minX, rows[b].minX) + 1;
  const maxX = Math.min(rows[a].maxX, rows[b].maxX) - 1;
  const tone = Math.round((rows[a].tone + rows[b].tone) / 2);
  for (let y = a; y <= b2; y++) {
    for (let x = minX; x <= maxX; x++) {
      const i = (y * w + x) * c;
      if (data[i + 3] >= 200) data[i] = data[i + 1] = data[i + 2] = tone;
    }
  }
  return sharp(data, { raw: { width: w, height: h, channels: c } }).png().toBuffer();
}
const DROPPERS = new Set(charts.blankCodeStrip ?? []);

/** Labels that print the example's own code & name (Premium, Textile, tubes …): those areas
 *  (charts.json → blankLabel, fractions of the bottle) are filled with the label's own white. */
async function blankLabel(input, rects) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  const lum = (i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  const chroma = (i) => Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
  for (const [fx0, fy0, fx1, fy1] of rects) {
    const [x0, y0, x1, y1] = [Math.round(fx0 * w), Math.round(fy0 * h), Math.round(fx1 * w), Math.round(fy1 * h)];
    // the label's white; every neutral pixel (white, black or grey print) takes it — colored paint stays
    const tones = [];
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * c;
        if (data[i + 3] >= 200 && chroma(i) < 40) tones.push(lum(i));
      }
    if (!tones.length) continue;
    tones.sort((a, b) => a - b);
    const white = Math.round(tones[Math.floor(tones.length * 0.8)]);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * c;
        if (data[i + 3] >= 200 && chroma(i) < 40) data[i] = data[i + 1] = data[i + 2] = white;
      }
    }
  }
  return sharp(data, { raw: { width: w, height: h, channels: c } }).png().toBuffer();
}

/* Paint map: where the example bottle shows its paint (body, label color band) and how that paint is lit.
   Grey = shading relative to the paint's own tone (50 % = unchanged), alpha = paint area. On the site the
   black & white bottle gets the product's exact color in that area, with this map on top in "hard-light"
   mode — so every color is shown in its range's real bottle, with the photo's own light and shadow. */
const hsv = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  return [(h + 360) % 360, mx ? d / mx : 0, mx / 255];
};
const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const productByRef = new Map(catalog.products.map((p) => [p.ref, p]));

async function paintMap(line, trimmed) {
  const [pdf, xref] = charts.lineBottles[line];
  const seed = productByRef.get(charts.products[pdf]?.[String(xref)])?.color; // the bottle's own paint
  if (!seed) return null;
  const [seedHue, seedSat, seedVal] = hsv(...[1, 3, 5].map((k) => parseInt(seed.slice(k, k + 2), 16)));
  if (seedSat < 0.25 || seedVal < 0.15) return null; // grey paints (primers, aluminium) can't be told from the label
  const { data, info } = await sharp(trimmed).resize({ height: 520, withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = info.width * info.height;
  // The photographed paint hue: the strongest hue near the catalog color's (labels carry other colors).
  const hist = new Array(36).fill(0);
  const px = (i) => hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  for (let i = 0; i < n; i++) {
    if (data[i * 4 + 3] < 200) continue;
    const [h, s, v] = px(i);
    if (s > 0.2 && v > 0.15) hist[Math.floor(h / 10) % 36]++;
  }
  const score = (k) => hist[k] + hist[(k + 35) % 36] + hist[(k + 1) % 36];
  let mode = -1;
  for (let k = 0; k < 36; k++) if (hueDist(k * 10 + 5, seedHue) <= 15 && (mode < 0 || score(k) > score(mode))) mode = k;
  const hue = mode * 10 + 5;
  const tones = [];
  for (let i = 0; i < n; i++) {
    const [h, s, v] = px(i);
    if (data[i * 4 + 3] >= 200 && s > 0.35 && v > 0.2 && hueDist(h, hue) < 15) tones.push(luma(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]));
  }
  if (tones.length < n * 0.01) return null;
  tones.sort((a, b) => a - b);
  const ref = tones[Math.floor(tones.length * 0.6)];
  const out = Buffer.alloc(n * 4);
  let area = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const [h, s, v] = px(i);
    const m = smooth(32, 16, hueDist(h, hue)) * smooth(0.12, 0.3, s) * smooth(0.06, 0.16, v) * (data[o + 3] / 255);
    out[o] = out[o + 1] = out[o + 2] = Math.max(0, Math.min(255, Math.round((128 * luma(data[o], data[o + 1], data[o + 2])) / ref)));
    out[o + 3] = Math.round(m * 255);
    if (m > 0.5) area++;
  }
  return {
    image: sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).webp({ quality: 90, alphaQuality: 100 }),
    area: Math.round((area / n) * 1000) / 1000,
  };
}

for (const line of Object.keys(charts.lineBottles)) {
  const src = join(linesCache, `${line}-bottle.png`);
  if (!existsSync(src)) continue;
  const cut = await sharp(src).trim({ threshold: 1 }).toBuffer();
  const trimmed = charts.blankLabel?.[line] ? await blankLabel(cut, charts.blankLabel[line]) : cut;
  const base = (buf = trimmed) => sharp(buf).resize({ height: 520, withoutEnlargement: true });
  put(line, "bottle", await save(base().webp({ quality: 84, alphaQuality: 90 }), `${line}-bottle.webp`));
  // Neutral (black & white) version — shown next to a product's exact color swatch so the
  // example bottle's own paint color never competes with the product's color.
  const neutral = DROPPERS.has(line) ? await blankCodeStrip(trimmed) : trimmed;
  put(line, "bottleMono", await save(base(neutral).modulate({ saturation: 0, brightness: 1.04 }).webp({ quality: 84, alphaQuality: 90 }), `${line}-bottle-mono.webp`));
  const { width, height } = await base().toBuffer({ resolveWithObject: true }).then((r) => r.info);
  put(line, "ratio", Math.round((width / height) * 10000) / 10000);
  const paint = await paintMap(line, trimmed);
  if (paint) {
    put(line, "paint", await save(paint.image, `${line}-paint.webp`));
    put(line, "paintArea", paint.area); // share of the bottle that shows paint (tubes: just a label band)
  }
}
const coverDone = new Map();
for (const [line, file] of Object.entries(charts.covers)) {
  const src = join(coversDir, file);
  if (!existsSync(src)) continue;
  if (!coverDone.has(file)) {
    const name = `cover-${file.replace(/\.[a-z]+$/i, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.webp`;
    coverDone.set(file, await save(sharp(src).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 78 }), name));
  }
  put(line, "cover", coverDone.get(file));
}
for (const line of Object.keys(charts.banners)) {
  const src = join(linesCache, `${line}-banner.png`);
  if (!existsSync(src)) continue;
  put(line, "banner", await save(sharp(src).flatten({ background: "#0d0d0e" }).resize({ width: 1800, withoutEnlargement: true }).webp({ quality: 70 }), `${line}-banner.webp`));
}
writeFileSync(join(root, "src", "data", "market", "lines-media.json"), JSON.stringify(media, null, 1));
console.log(`range media: ${Object.keys(media).length} ranges · ${(mediaBytes / 1024 / 1024).toFixed(1)} MB → public/market/lines`);

/* ---------- 4. an example picture for products with no photo, color or set palette ---------- */
// charts.json → examples (checked by hand) → the same product in another size → the range's real bottle
// (black & white, code cleared) → (not for sets) an item of the same sub-range → the range's brochure cover.
// Shown labelled "illustrative" on the site. Nothing is better than a picture of another product.
const norm = (s) => (s ?? "").toLowerCase().trim();
const isSet = (p) => /\b(sets?|cases?)\b|colou?rs\b/i.test(`${p.range ?? ""} ${p.name}`);
const withPhoto = catalog.products.filter((p) => p.photo);
const byRef = new Map(catalog.products.map((p) => [compact(p.ref), p]));
const coverOf = charts.exampleCover ?? {}; // e.g. a book about a range → that range's brochure cover
const exampleCache = join(here, ".cache", "examples");
const artDir = join(here, "art");
const made = new Map();
/** An illustrative picture → public/market/img/x-<name>.webp (cut from the PDFs by charts.py, or drawn: art/*.svg). */
async function examplePicture(name, src, density) {
  if (!made.has(name)) {
    const buf = await sharp(await sharp(src, density ? { density } : {}).trim({ threshold: 1 }).toBuffer())
      .resize({ width: 820, height: 820, fit: "inside", withoutEnlargement: !density })
      .extend({ top: 12, bottom: 12, left: 12, right: 12, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 84, alphaQuality: 90, effort: 5 })
      .toBuffer();
    writeFileSync(join(outDir, `x-${name}.webp`), buf);
    bytes += buf.length;
    made.set(name, `img/x-${name}.webp`);
  }
  return made.get(name);
}
const fixed = new Map();
for (const [ref, spec] of Object.entries(charts.examples ?? {})) {
  if (ref.startsWith("_")) continue;
  const p = byRef.get(compact(ref));
  if (!p) {
    console.warn("examples: no product", ref);
    continue;
  }
  let pic = null;
  if (spec.line) pic = media[spec.line]?.bottleMono ? `lines/${media[spec.line].bottleMono}` : null;
  else if (spec.of) pic = byRef.get(compact(spec.of))?.photo ? `img/${byRef.get(compact(spec.of)).photo}` : null;
  else if (spec.art) pic = existsSync(join(artDir, `${spec.art}.svg`)) ? await examplePicture(spec.art, join(artDir, `${spec.art}.svg`), 300) : null;
  else if (existsSync(join(exampleCache, `${ref}.png`))) pic = await examplePicture(p.id.toLowerCase(), join(exampleCache, `${ref}.png`));
  if (pic) fixed.set(p, pic);
  else console.warn("examples: nothing for", ref);
}
let examples = 0;
for (const p of catalog.products) {
  p.example = null;
  if (p.photo || p.color || p.palette?.length) continue;
  const line = p.line;
  const same = (q) => q !== p && q.line === p.line;
  const sameName = withPhoto.find((q) => same(q) && norm(q.name) === norm(p.name));
  const sameRange = !isSet(p) && p.range ? withPhoto.find((q) => same(q) && norm(q.range) === norm(p.range)) : undefined;
  const bottle = media[line]?.bottleMono ?? media[line]?.bottle; // code strip cleared: no other product's code
  p.example =
    fixed.get(p) ??
    (media[coverOf[p.id]]?.cover
      ? `lines/${media[coverOf[p.id]].cover}`
      : sameName
        ? `img/${sameName.photo}`
        : bottle
          ? `lines/${bottle}`
          : sameRange
            ? `img/${sameRange.photo}`
            : media[line]?.cover
              ? `lines/${media[line].cover}`
              : null);
  if (p.example) examples++;
  else console.log("no picture:", p.ref, p.name);
}
console.log(`example pictures: ${examples} · set palettes: ${catalog.products.filter((p) => p.palette?.length).length}`);
writeFileSync(catalogPath, JSON.stringify(catalog));

// Compact copy for the store page (loaded in the browser for instant search & filters):
// [id, ref, slug, name, line, range, vol, unitEur, srpEur, color, family, photo, barcode, realPhoto, example, palette]
const client = catalog.products.map((p) => [
  p.id, p.ref, p.slug, p.name, p.line, p.range, p.vol, p.unit, p.srp, p.color, p.family, p.photo, p.barcode, p.realPhoto ? 1 : 0,
  p.example ?? null, p.palette?.length ? p.palette : null,
]);
writeFileSync(join(root, "src", "data", "market", "client.json"), JSON.stringify(client));

const unmatched = files.filter((f) => !converted.has(f.path));
console.log(
  `real photos: ${real}/${catalog.products.length} products (${files.length} files in vallejo/photos, ${unmatched.length} unmatched)` +
    ` · catalog photos: ${renamed.size} · ${(bytes / 1024 / 1024).toFixed(1)} MB → public/market/img`,
);
if (unmatched.length) console.log("unmatched:", unmatched.slice(0, 15).map((f) => basename(f.path)).join(", "), unmatched.length > 15 ? "…" : "");

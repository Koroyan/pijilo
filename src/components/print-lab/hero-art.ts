import { cleanPicture, floorGrid, heroColors, heroGrid, heroImage, heroMasks, heroProjection, hexRgb, solidCorners } from "@/lib/print-lab/hero-lamp";
import { albumPalettes } from "@/lib/maker/spec";
import { shadowModel, type ShadowModel, type ShadowSpec } from "@/lib/print-lab/shadow";
import type { Picture } from "./render";

// The site's own lettering files (public/fonts/maker): bold Latin, Georgian and Cyrillic.
const family = "pj-hero";
let fonts: Promise<unknown> | undefined;
export function loadHeroFont() {
  fonts ??= Promise.all([
    ["sans-georgian-700", "U+10A0-10FF, U+1C90-1CBF, U+2D00-2D2F"],
    ["sans-latin-800", "U+0000-024F, U+2000-206F, U+20AC"],
    ["sans-cyrillic-800", "U+0400-04FF"],
  ].map(([file, unicodeRange]) => {
    const face = new FontFace(family, "url(/fonts/maker/" + file + ".woff)", { weight: "700", unicodeRange });
    document.fonts.add(face);
    return face.load().catch(() => null);
  }));
  return fonts;
}

/** Where the figure sits on the wall picture: its height in % of the picture, its centre in %. */
export type Pose = { zoom: number; x: number; y: number };
/** The name: letter height in % of the default and its centre in half box heights above the lamp's centre. */
export type Lettering = { size: number; height: number };
export const poseDefault: Pose = { zoom: 100, x: 50, y: 54 };
export const letteringDefault: Lettering = { size: 100, height: 1.75 };
/** Where a figure's pixels come from: figure pixel + (x0, y0) is a pixel of the photo scaled by k. */
export type Origin = { x0: number; y0: number; k: number };
export type Figure = { image: HTMLCanvasElement; pose: Pose; origin?: Origin };

const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const georgian = /[Ⴀ-ჿᲐ-Ჿⴀ-⴯]/;
/** Latin and Cyrillic in capitals, Georgian as typed (its capitals are rarely in fonts). */
export const shout = (text: string) => [...text].map((c) => georgian.test(c) ? c : c.toUpperCase()).join("");
const font = (px: number) => '700 ' + px.toFixed(1) + 'px "' + family + '", "Arial Black", sans-serif';

function crop(c: HTMLCanvasElement, alpha: Uint8ClampedArray) {
  const { width: w, height: h } = c;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[(y * w + x) * 4 + 3] > 127) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  const out = canvas(x1 + 1 - x0, y1 + 1 - y0);
  out.getContext("2d")!.drawImage(c, -x0, -y0);
  return { image: out, x0, y0, x1, y1 };
}

/**
 * The dark parts of a photo become the figure: black on transparent, cropped. For the
 * sample (drawn at the size of the wall picture) the pose puts it back where it was drawn.
 */
export function darkFigure(pic: Picture, threshold: number, invert: boolean, sample = false): Figure | null {
  const { width, height } = pic.image;
  const k = Math.min(1, 1000 / Math.max(width, height));
  const c = canvas(Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k)));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(pic.image, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    // Transparent pixels count as white paper, not black.
    const o = d[i + 3] / 255, v = (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) * o + 255 * (1 - o);
    const a = Math.max(0, Math.min(1, ((invert ? v - threshold : threshold - v) + 10) / 20));
    d[i] = d[i + 1] = d[i + 2] = 0;
    d[i + 3] = Math.round(a * 255);
  }
  ctx.putImageData(img, 0, 0);
  const cut = crop(c, d);
  if (!cut) return null;
  const pose = sample
    ? { zoom: +((cut.y1 + 1 - cut.y0) / c.height / .92 * 100).toFixed(1), x: (cut.x0 + cut.x1 + 1) / 2 / c.width * 100, y: (cut.y0 + cut.y1 + 1) / 2 / c.height * 100 }
    : poseDefault;
  return { image: cut.image, pose, origin: { x0: cut.x0, y0: cut.y0, k: c.width / width } };
}

/** A pose that puts one point of the photo (fractions of its size) in the middle of the box. */
export function aimPose(figure: Figure, pic: Picture, px: number, py: number, zoom: number): Pose {
  const o = figure.origin;
  if (!o) return poseDefault;
  const { cols, rows } = heroImage, f = figure.image;
  const kf = rows * .92 / f.height * zoom / 100;
  const fx = px * pic.image.width * o.k - o.x0, fy = py * pic.image.height * o.k - o.y0;
  return {
    zoom,
    x: +((cols / 2 + f.width * kf / 2 - fx * kf) / cols * 100).toFixed(1),
    y: +((rows / 2 + f.height * kf / 2 - fy * kf) / rows * 100).toFixed(1),
  };
}

/** A part of a photo as fractions of its width and height (it may reach past the edges). */
export type Rect = { x: number; y: number; w: number; h: number };
/**
 * The part of the photo that the box covers in the shadow: the floor of the box sits in the
 * middle of the wall picture, so the colour picture continues the silhouette around it.
 */
export function shadowRect(s: ShadowSpec, figure: Figure, pose: Pose, pic: Picture): Rect | null {
  const o = figure.origin;
  if (!o) return null;
  const { cols, rows } = heroImage, g = heroGrid(s), p = g.photo, f = figure.image;
  const fw = p.nx * p.cell / (2 * g.X) * cols, fh = p.ny * p.cell / (2 * g.Y) * rows;
  const kf = rows * .92 / f.height * pose.zoom / 100;
  const left = cols * pose.x / 100 - f.width * kf / 2, top = rows * pose.y / 100 - f.height * kf / 2;
  const { width, height } = pic.image, k = o.k;
  return {
    x: (((cols - fw) / 2 - left) / kf + o.x0) / k / width,
    y: (((rows - fh) / 2 - top) / kf + o.y0) / k / height,
    w: fw / kf / k / width,
    h: fh / kf / k / height,
  };
}

/**
 * A cut-out person: at most 90 % of the picture wide, with the lamp 42 % down from the top
 * of the figure, about the chest. Below the picture the figure simply continues off the wall.
 */
export function fitPose(image: HTMLCanvasElement): Pose {
  const { cols, rows } = heroImage;
  const zoom = Math.round(Math.min(130, cols * .9 / image.width / (rows * .92 / image.height) * 100));
  return { zoom, x: 50, y: +(50 + 8 * .92 * zoom / 100).toFixed(1) };
}

/** The name's font size in pixels of the wall picture, fitted across the shoulders. */
function nameFont(ctx: CanvasRenderingContext2D, s: ShadowSpec, text: string, l: Lettering) {
  const { cols } = heroImage, perMm = cols / (s.size * 6);
  let px = .24 * s.size * l.size / 100 / .72 * perMm;
  ctx.font = font(px);
  const room = 1.75 * s.size * perMm, wide = ctx.measureText(text).width;
  if (wide > room) px *= room / wide;
  return px;
}

/**
 * The picture the panels are cut from: white where light should reach the wall, the figure
 * black, the name white again. Also how much of the box the figure hides.
 */
export function composeHero(s: ShadowSpec, figure: Figure | null, pose: Pose, l: Lettering) {
  const { cols, rows } = heroImage;
  const c = canvas(cols, rows), ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, cols, rows);
  if (figure) {
    const f = figure.image, k = rows * .92 / f.height * pose.zoom / 100;
    const w = f.width * k, h = f.height * k;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(f, cols * pose.x / 100 - w / 2, rows * pose.y / 100 - h / 2, w, h);
  }
  const bw = cols / 6, bh = rows / 6, bx = (cols - bw) / 2, by = (rows - bh) / 2;
  const box = ctx.getImageData(Math.round(bx), Math.round(by), Math.round(bw), Math.round(bh)).data;
  let dark = 0;
  for (let i = 0; i < box.length; i += 4) if (box[i] < 128) dark++;
  const text = shout(s.name ?? "");
  if (text) {
    nameFont(ctx, s, text, l);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cols / 2, rows / 2 - l.height * rows / 12);
  }
  const data = ctx.getImageData(0, 0, cols, rows).data, img = new Uint8Array(cols * rows);
  for (let i = 0; i < img.length; i++) img[i] = data[4 * i] > 127 ? 255 : 0;
  return { img, canvas: c, cover: dark / (box.length / 4) };
}

/** The number for the floor of the box, one byte per 0.5 mm cell, top row first. */
export function heroDigits(s: ShadowSpec) {
  const { digits: d } = heroGrid(s);
  const out = new Uint8Array(d.bytes);
  const text = s.number ?? "";
  if (!text) return out;
  const c = canvas(d.nx, d.ny), ctx = c.getContext("2d", { willReadFrequently: true })!;
  let px = d.ny * 1.12;
  ctx.font = font(px);
  const wide = ctx.measureText(text).width;
  if (wide > d.nx * .86) px *= d.nx * .86 / wide;
  ctx.font = font(px);
  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const m = ctx.measureText(text), tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  ctx.fillText(text, d.nx / 2, d.ny / 2 + tall / 2 - m.actualBoundingBoxDescent);
  const data = ctx.getImageData(0, 0, d.nx, d.ny).data;
  for (let i = 0; i < out.length; i++) if (data[4 * i + 3] > 127) out[i] = 255;
  solidCorners(out, d.nx, d.ny);
  return out;
}

/** Where the floor picture is cut from its photo: zoom in % of a cover fit, centre in %. */
export type Frame = { zoom: number; x: number; y: number };
export const frameDefault: Frame = { zoom: 100, x: 50, y: 40 };

/**
 * The colour picture for the floor of the box: each 0.6 mm cell takes the nearest of the
 * four colours (black body + three of the palette), after a little local contrast. The
 * cells under the post stay black. Returns the ranks and a preview the size of the grid.
 */
export function heroPicture(s: ShadowSpec, pic: Picture, f: Frame | Rect) {
  const g = heroGrid(s), p = g.photo;
  const c = canvas(p.nx * 2, p.ny * 2), ctx = c.getContext("2d", { willReadFrequently: true })!;
  const { width: w, height: h } = pic.image;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  if ("w" in f) {
    const k = c.width / (f.w * w);
    ctx.drawImage(pic.image, -f.x * w * k, -f.y * h * k, w * k, h * k);
  } else {
    const k = Math.max(c.width / w, c.height / h) * f.zoom / 100, dw = w * k, dh = h * k;
    ctx.drawImage(pic.image, (c.width - dw) * f.x / 100, (c.height - dh) * f.y / 100, dw, dh);
  }
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const n = p.nx * p.ny, mean = new Float32Array(n * 3);
  for (let j = 0; j < p.ny; j++) for (let i = 0; i < p.nx; i++) for (let ch = 0; ch < 3; ch++) {
    let sum = 0;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) sum += d[((2 * j + b) * c.width + 2 * i + a) * 4 + ch];
    mean[(j * p.nx + i) * 3 + ch] = sum / 4;
  }
  const colors = [...albumPalettes[s.palette ?? "sunset"]].map(hexRgb);
  const ids = new Uint8Array(n);
  for (let q = 0; q < n; q++) {
    const x = q % p.nx;
    let best = Infinity;
    const rgb = [0, 1, 2].map((ch) => {
      const v = mean[q * 3 + ch];
      let sum = 0;
      for (const r of [x ? q - 1 : q, x + 1 < p.nx ? q + 1 : q, q - p.nx, q + p.nx]) sum += mean[r * 3 + ch] ?? v;
      return v + .75 * (v - sum / 4);
    });
    colors.forEach((col, rank) => {
      const dist = .3 * (rgb[0] - col[0]) ** 2 + .52 * (rgb[1] - col[1]) ** 2 + .18 * (rgb[2] - col[2]) ** 2;
      if (dist < best) { best = dist; ids[q] = rank; }
    });
  }
  cleanPicture(g, ids);
  const look = canvas(p.nx, p.ny), image = new ImageData(p.nx, p.ny);
  const shown = heroColors(s).map(hexRgb);
  for (let q = 0; q < n; q++) {
    const col = shown[ids[q]];
    image.data.set([col[0], col[1], col[2], 255], q * 4);
  }
  look.getContext("2d")!.putImageData(image, 0, 0);
  return { ids, look };
}

/** Panels and the floor (number or picture) as one order field, checked like the server does. */
export function heroModel(s: ShadowSpec, img: Uint8Array, picture?: Uint8Array) {
  const g = heroGrid(s), holes = heroMasks(s, img);
  const art = floorGrid(s, g) === g.digits ? heroDigits(s) : picture ?? new Uint8Array(g.photo.bytes);
  const field = new Uint8Array(holes.length + art.length);
  field.set(holes);
  field.set(art, holes.length);
  return { field, model: shadowModel(s, field) };
}

export function drawHero(el: HTMLCanvasElement, m: ShadowModel, width: number, on: boolean) {
  const { w, h, rgba } = heroProjection(m, width, on);
  el.width = w;
  el.height = h;
  el.getContext("2d")!.putImageData(new ImageData(rgba, w, h), 0, 0);
}

/** The four panels as they come off the printer, bed side down, numbered. */
export function drawHeroPanels(el: HTMLCanvasElement, m: ShadowModel) {
  const g = heroGrid(m.lamp), gap = 8;
  const height = g.foot + g.nv * g.dv;
  const total = g.panels[0].len + g.panels[1].len + gap * 3;
  const k = 1100 / total;
  el.width = 1100;
  el.height = Math.round((2 * height + gap * 3) * k);
  const ctx = el.getContext("2d")!;
  ctx.clearRect(0, 0, el.width, el.height);
  ctx.scale(k, k);
  ctx.imageSmoothingEnabled = false;
  g.panels.forEach((p, f) => {
    const ox = gap + (f % 2 ? g.panels[0].len + gap : 0), oy = gap + (f < 2 ? 0 : height + gap);
    // One pixel per cell, then stretched: no seams between rows.
    const cells = new ImageData(p.nu, g.nv);
    for (let j = 0; j < g.nv; j++) for (let i = 0; i < p.nu; i++) {
      if (m.holes[p.offset + j * p.nu + i]) continue;
      const k = ((g.nv - 1 - j) * p.nu + i) * 4;
      cells.data[k] = 36; cells.data[k + 1] = 37; cells.data[k + 2] = 42; cells.data[k + 3] = 255;
    }
    const tile = Object.assign(document.createElement("canvas"), { width: p.nu, height: g.nv });
    tile.getContext("2d")!.putImageData(cells, 0, 0);
    ctx.drawImage(tile, ox, oy + height - g.foot - g.nv * g.dv, p.len, g.nv * g.dv);
    ctx.fillStyle = "#24252a";
    ctx.fillRect(ox, oy + height - g.foot, p.len, g.foot);
    ctx.fillStyle = "#5b6b66";
    ctx.font = "700 7px sans-serif";
    ctx.fillText("0" + (f + 1), ox + 1, oy + 7);
  });
}

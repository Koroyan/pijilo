import { frontBytes, readFront, type Front } from "./wall-front.ts";
import { validWalls, wallLayout, wallMasks, wallProjection } from "./wall-lamp.ts";
import { heroField, heroLayout, heroNameMax, heroPalettes, heroProjection, type HeroPalette } from "./hero-lamp.ts";

/** The ordered field is the finished perforation pattern, not a re-crop of the original photograph. */
export const lampSizes = [100, 130, 160] as const;
export const lampShapes = ["square", "portrait", "landscape", "circle"] as const;
export type ShadowSpec = {
  product: "shadow";
  size: typeof lampSizes[number];
  shape: typeof lampShapes[number];
  detail: "fine" | "bold";
  led: 5 | 8 | 10;
  style: "photo" | "silhouette";
  color: "warm" | "neutral" | "ice";
  distance: number; // projector only, panel to wall in cm
  mount?: "wall" | "hero"; // omitted on existing freestanding projectors
  spread?: number;
  front?: Front;
  name?: string; // hero: lit letters in the shadow
  number?: string; // hero: up to two digits on the floor of the box
  inside?: "number" | "photo" | "upload"; // hero: the floor shows the number, or a colour picture of the same or another photo
  palette?: HeroPalette; // hero picture: AMS colours 2–4
};
export const shadowDefaults: ShadowSpec = {
  product: "shadow", size: 160, shape: "square", detail: "fine", led: 5, style: "photo", color: "warm", distance: 50,
};
export const wallDefaults: ShadowSpec = {
  ...shadowDefaults, mount: "wall", style: "silhouette", size: 130, shape: "circle", spread: 5,
};
export const heroDefaults: ShadowSpec = {
  ...shadowDefaults, mount: "hero", style: "silhouette", size: 130, shape: "portrait", led: 8, color: "ice", name: "PIJILO", number: "", inside: "photo", palette: "sunset",
};
export const heroText = (name: unknown, number: unknown) =>
  typeof name === "string" && typeof number === "string" && [...name].length <= heroNameMax && name === name.trim() &&
  !/[\u0000-\u001f\u007f-\u009f<>\\]/.test(name) && /^\d{0,2}$/.test(number);
export function readShadow(raw: unknown): ShadowSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const { product, size, shape, detail, led, style, color, distance } = raw as ShadowSpec;
  if (product !== "shadow" || !lampSizes.includes(size) || !lampShapes.includes(shape) ||
      ![5, 8, 10].includes(led) || !["fine", "bold"].includes(detail) ||
      !["photo", "silhouette"].includes(style) || !["warm", "neutral", "ice"].includes(color) ||
      !Number.isInteger(distance) || distance < 15 || distance > 150) return null;
  const { mount, spread, front, name, number, inside, palette } = raw as ShadowSpec;
  if (mount === "hero") {
    if (spread !== undefined || front !== undefined || shape !== "portrait" || style !== "silhouette" || !heroText(name, number)) return null;
    if (inside === "number") {
      if (palette !== undefined) return null;
      return { product, size, shape, detail, led, style, color, distance: shadowDefaults.distance, mount, name, number, inside };
    }
    if ((inside !== "photo" && inside !== "upload") || number !== "" || typeof palette !== "string" || !Object.hasOwn(heroPalettes, palette)) return null;
    return { product, size, shape, detail, led, style, color, distance: shadowDefaults.distance, mount, name, number, inside, palette };
  }
  if (name !== undefined || number !== undefined || inside !== undefined || palette !== undefined) return null;
  if (mount === "wall") {
    if (spread === undefined || !Number.isInteger(spread) || spread < 4 || spread > 7) return null;
    const picture=readFront(front);
    if (front!==undefined && !picture) return null;
    return { product, size, shape, detail, led, style, color, distance: shadowDefaults.distance, mount, spread, ...(picture && { front: picture }) };
  }
  if (mount !== undefined || spread !== undefined || front !== undefined) return null;
  return { product, size, shape, detail, led, style, color, distance };
}

export function lampLayout(s: ShadowSpec) {
  if (s.mount === "wall") return wallLayout(s);
  if (s.mount === "hero") return heroLayout(s);
  const side = s.size - 12;
  const n = Math.floor(side / (s.detail === "fine" ? 2 : 2.9));
  const pitch = side / n;
  const cols = s.shape === "portrait" ? Math.round(n * .75) : n;
  const rows = s.shape === "landscape" ? Math.round(n * .75) : n;
  const width = cols * pitch, height = rows * pitch;
  // The light is slightly below the image. All rays go above the table.
  const w = width + 12, h = height + 26, depth = s.size + 12;
  const thickness = 1.6, lightY = 14, base = 20;
  const magnification = (depth + thickness + s.distance * 10) / depth;
  return { w, h, cols, rows, pitch, width, height, depth, base, thickness, lightY, magnification,
    caseW: w + 4.6, caseH: h + 4.6, caseD: 4 + depth + thickness + .4 };
}
export type LampLayout = ReturnType<typeof lampLayout>;
export type ShadowModel = LampLayout & { lamp: ShadowSpec; holes: Uint8Array; art?: Uint8Array };
export function inLamp(s: ShadowSpec, cols: number, rows: number, x: number, y: number) {
  return s.shape !== "circle" || Math.hypot(x + .5 - cols / 2, y + .5 - rows / 2) <= cols / 2;
}
export function lampField(m:ShadowModel) {
  const field=new Uint8Array(m.holes.length+(m.art?.length ?? 0));
  field.set(m.holes);
  if (m.art) field.set(m.art,m.holes.length);
  return field;
}
export function shadowModel(lamp: ShadowSpec, holes: Uint8Array): ShadowModel | null {
  const g = lampLayout(lamp);
  if (lamp.mount === "hero") {
    const field = heroField(lamp, holes);
    return field && { ...g, lamp, ...field };
  }
  if (lamp.mount === "wall") {
    const length=frontBytes(lamp);
    const mask=holes.subarray(0,holes.length-length);
    if (!validWalls(lamp,mask)) return null;
    if (!length) return { ...g,lamp,holes:mask };
    const art=holes.subarray(mask.length);
    if (art.length!==length || art.some(v=>v>3) || !art.some(v=>v!==art[0])) return null;
    return { ...g,lamp,holes:mask,art };
  }
  if (holes.length !== g.cols * g.rows) return null;
  let low = 255, high = 0, open = 0;
  for (let i = 0; i < holes.length; i++) {
    const b = holes[i];
    if (!inLamp(lamp, g.cols, g.rows, i % g.cols, Math.floor(i / g.cols))) {
      if (b) return null;
      continue;
    }
    if (b && b < 80) return null;
    if (lamp.style === "silhouette" && b && b !== 255) return null;
    if (b) open++;
    low = Math.min(low, b);
    high = Math.max(high, b);
  }
  return high - low < 4 || open < 5 ? null : { ...g, lamp, holes };
}

// Byte 0 is solid. Remaining codes express square aperture width, leaving at least
// two 0.4 mm lines between openings. Dither very dark tones instead of printing pinholes.
export const aperture = (pitch: number, b: number) => b ? .8 + (pitch - 1.6) * (b - 80) / 175 : 0;
export function pierce(s: ShadowSpec, gray: Uint8Array, contrast: number, brightness: number, negative: boolean) {
  if (s.mount === "wall") return wallMasks(s, gray, contrast, brightness, negative);
  const g = lampLayout(s);
  const holes = new Uint8Array(g.cols * g.rows);
  const error = new Float32Array(holes.length);
  const max = g.pitch - .8;
  for (let y = 0; y < g.rows; y++) {
    const dir = y % 2 ? -1 : 1;
    for (let k = 0; k < g.cols; k++) {
      const x = dir === 1 ? k : g.cols - 1 - k;
      if (!inLamp(s, g.cols, g.rows, x, y)) continue;
      const i = y * g.cols + x;
      const v = gray[i] / 255;
      const light = Math.min(1, Math.max(0, ((negative ? 1 - v : v) - .5) * contrast / 100 + .5 + brightness / 100));
      if (s.style === "silhouette") {
        holes[i] = light >= .5 ? 255 : 0;
        continue;
      }
      const target = Math.max(0, light ** 1.28 + error[i]);
      const d = Math.min(max, Math.sqrt(target) * max);
      const b = d < .8 / Math.SQRT2 ? 0 : Math.round(80 + 175 * (Math.max(.8, d) - .8) / (max - .8));
      holes[i] = b;
      const diff = target - (aperture(g.pitch, b) / max) ** 2;
      if (k + 1 < g.cols) error[i + dir] += diff * 7 / 16;
      if (y + 1 < g.rows) {
        if (k) error[i + g.cols - dir] += diff * 3 / 16;
        error[i + g.cols] += diff * 5 / 16;
        if (k + 1 < g.cols) error[i + g.cols + dir] += diff / 16;
      }
    }
  }
  return holes;
}

/** Rasterize exactly the projected apertures. Softening approximates the emitting area
 * of a small single LED, not the outside diameter of its lens. */
export function projection(m: ShadowModel, pixels = 10, on = true) {
  if (m.lamp.mount === "wall") return wallProjection(m, pixels * 56, on);
  if (m.lamp.mount === "hero") return heroProjection(m, pixels * 45, on);
  const { cols, rows, pitch, holes, magnification } = m;
  const w = cols * pixels, h = rows * pixels;
  const light = new Float32Array(w * h), tmp = new Float32Array(light.length);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = Math.floor(i / pixels), y = Math.floor(j / pixels);
    const b = holes[y * cols + x];
    if (!b) continue;
    const r = aperture(pitch, b) / pitch * pixels / 2;
    const alpha = (v: number) => Math.min(1, Math.max(0, r + .5 - Math.abs(v % pixels + .5 - pixels / 2)));
    const dx = (x + .5 - cols / 2) * pitch, dy = (rows - y - .5) * pitch + m.base - m.lightY;
    light[j*w+i] = alpha(i) * alpha(j) / (1 + (dx*dx + dy*dy) / m.depth ** 2) ** 1.35;
  }
  const radius = Math.max(1, Math.round(pixels * 1.15 * (1 - 1 / magnification) / pitch));
  function blur(src: Float32Array, dst: Float32Array, n: number, lines: number, stride: number, step: number) {
    for (let l = 0; l < lines; l++) {
      const start = l * step;
      let sum = 0;
      for (let i = -radius; i < n; i++) {
        if (i + radius < n) sum += src[start + (i + radius) * stride];
        if (i >= 0) dst[start + i * stride] = sum / (2 * radius + 1);
        if (i >= radius) sum -= src[start + (i - radius) * stride];
      }
    }
  }
  for (let k = 0; k < 2; k++) {
    blur(light, tmp, w, h, 1, w);
    blur(tmp, light, h, w, w, 1);
  }
  const rgb = { warm: [255,187,101], neutral: [250,242,213], ice: [150,213,255] }[m.lamp.color];
  const rgba = new Uint8ClampedArray(w*h*4);
  const exposure = 3.6 * Math.min(1.25, (5 / magnification) ** .6);
  for (let i = 0; i < light.length; i++) {
    const glow = (light[i] * exposure) ** .8;
    for (let c = 0; c < 3; c++) rgba[i*4+c] = rgb[c] * glow;
    rgba[i*4+3] = 255;
  }
  return { w, h, rgba };
}

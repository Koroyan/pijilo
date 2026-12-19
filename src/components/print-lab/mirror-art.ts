import { mirrorCell, mirrorLayout, mirrorPicks, mirrorWarp, type MirrorLayout, type MirrorModel, type MirrorSpec } from "@/lib/print-lab/mirror";
import { createSegmenter } from "./shadow-portrait";

const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const MAX = 900;
/** The picture as the mirror shows it: a square of N × N tones. */
export const SEEN = 360;

/** A photo at working size and its darkness (0 white … 1 black). */
export type Portrait = { image: HTMLCanvasElement; w: number; h: number; dark: Float32Array };
/** Where the person is in a portrait's photo (0…1), found by AI on this device. */
export type Person = Float32Array;
/** The square of the photo the mirror shows, in photo pixels. */
export type Crop = { x: number; y: number; size: number };
export type Framing = { zoom: number; x: number; y: number };
export const framingDefault: Framing = { zoom: 100, x: 0, y: 0 };

export async function loadPortrait(file: Blob): Promise<Portrait> {
  if (!file.size || file.size > 25 * 1024 * 1024 || (file.type && !["image/jpeg", "image/png", "image/webp"].includes(file.type))) throw Error("photo");
  const bitmap = await createImageBitmap(file).catch(() => { throw Error("photo"); });
  if (Math.min(bitmap.width, bitmap.height) < 200) { bitmap.close(); throw Error("photo"); }
  const k = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * k), h = Math.round(bitmap.height * k), image = canvas(w, h);
  const d = image.getContext("2d", { willReadFrequently: true })!;
  d.fillStyle = "#fff";
  d.fillRect(0, 0, w, h);
  d.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const px = d.getImageData(0, 0, w, h).data, dark = new Float32Array(w * h);
  for (let i = 0; i < dark.length; i++) dark[i] = 1 - (.2126 * px[4 * i] + .7152 * px[4 * i + 1] + .0722 * px[4 * i + 2]) / 255;
  return { image, w, h, dark };
}

/** The person in the photo (AI, on this device), or null when there is nobody. */
export async function findPerson({ image }: Portrait): Promise<Person | null> {
  const segmenter = await createSegmenter();
  try {
    let out: Float32Array | null = null;
    segmenter.segment(image, (result) => {
      const mask = result.confidenceMasks?.[1] ?? result.confidenceMasks?.[0];
      if (!mask) return;
      const prob = mask.getAsFloat32Array(), v = new Float32Array(image.width * image.height);
      for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++)
        v[y * image.width + x] = prob[Math.min(mask.height - 1, Math.floor(y * mask.height / image.height)) * mask.width + Math.min(mask.width - 1, Math.floor(x * mask.width / image.width))];
      out = v;
    });
    const v = out as Float32Array | null;
    if (!v) return null;
    let count = 0;
    for (let i = 0; i < v.length; i++) count += v[i] > .5 ? 1 : 0;
    return count > v.length * .02 ? v : null;
  } finally {
    segmenter.close();
  }
}

/** Head and shoulders when a person was found (else the middle square), then zoomed and moved. */
export function cropFor(p: Portrait, person: Person | null, f: Framing): Crop {
  let cx = p.w / 2, cy = p.h / 2, size = Math.min(p.w, p.h);
  if (person) {
    let x0 = p.w, y0 = p.h, x1 = -1, y1 = -1;
    for (let y = 0; y < p.h; y += 2) for (let x = 0; x < p.w; x += 2) {
      if (person[y * p.w + x] < .5) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (x1 > x0 && y1 > y0) {
      size = Math.min(Math.max(p.w, p.h), Math.max((x1 - x0) * 1.12, Math.min(y1 - y0, (x1 - x0) * 1.5) * .92));
      cx = (x0 + x1) / 2;
      cy = y0 - size * .06 + size / 2;
    }
  }
  size *= 100 / f.zoom;
  return { x: cx - size / 2 + f.x / 100 * size, y: cy - size / 2 + f.y / 100 * size, size };
}

function sample(v: Float32Array, w: number, h: number, x: number, y: number, outside: number) {
  x -= .5;
  y -= .5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? outside : v[j * w + i]);
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

/**
 * The square the mirror shows, in tones (0 paper … 3 black), poster style: with the person cut
 * out the background is paper and the person takes three tones by darkness, else the whole photo
 * takes four. Darkness gets a gentle stretch, then `bias` (−0.4…0.4) darkens or lightens it.
 */
export function seenTones(p: Portrait, person: Person | null, crop: Crop, bias: number) {
  const N = SEEN, dark = new Float32Array(N * N), inside = new Uint8Array(N * N), hist = new Uint32Array(256);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = crop.x + (i + .5) / N * crop.size, y = crop.y + (j + .5) / N * crop.size, q = j * N + i;
    if (person && sample(person, p.w, p.h, x, y, 0) < .5) continue;
    const d = sample(p.dark, p.w, p.h, x, y, 0);
    dark[q] = d;
    inside[q] = 1;
    hist[Math.max(0, Math.min(255, Math.round(d * 255)))]++;
  }
  let total = 0;
  for (const v of hist) total += v;
  const at = (share: number) => {
    let sum = 0;
    for (let i = 0; i < 256; i++) if ((sum += hist[i]) >= share * total) return i / 255;
    return 1;
  };
  const lo = total ? Math.min(at(.01), .3) : 0, hi = total ? Math.max(at(.995), .7) : 1;
  const tones = new Uint8Array(N * N);
  for (let q = 0; q < N * N; q++) {
    if (!inside[q]) continue;
    const d = Math.max(0, Math.min(1, (dark[q] - lo) / (hi - lo))) + bias;
    tones[q] = person ? (d < 1 / 3 ? 1 : d < 2 / 3 ? 2 : 3) : d < .25 ? 0 : d < .5 ? 1 : d < .75 ? 2 : 3;
  }
  return tones;
}

/**
 * The plate's cells: the square stretched through the mirror's warp (each warp triangle filled
 * cell by cell), a border in the frame's colour, paper under the socket, and lone cells merged
 * into their neighbours so every dot prints.
 */
export function plateCells(spec: MirrorSpec, tones: Uint8Array) {
  const g = mirrorLayout(spec), cells = new Uint8Array(g.cols * g.rows), N = SEEN;
  const { nu, nv, pts } = mirrorWarp(g, 200, 200);
  const tri = (a: number, b: number, c: number) => {
    const ax = pts[4 * a], ay = pts[4 * a + 1], bx = pts[4 * b], by = pts[4 * b + 1], cx = pts[4 * c], cy = pts[4 * c + 1];
    if ([ax, ay, bx, by, cx, cy].some(Number.isNaN)) return;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) return;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - g.x0) / mirrorCell)), i1 = Math.min(g.cols - 1, Math.ceil((Math.max(ax, bx, cx) - g.x0) / mirrorCell));
    const j0 = Math.max(0, Math.floor((g.y1 - Math.max(ay, by, cy)) / mirrorCell)), j1 = Math.min(g.rows - 1, Math.ceil((g.y1 - Math.min(ay, by, cy)) / mirrorCell));
    for (let j = j0; j <= j1; j++) {
      const y = g.y1 - (j + .5) * mirrorCell;
      for (let i = i0; i <= i1; i++) {
        const x = g.x0 + (i + .5) * mirrorCell;
        const wa = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, wb = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area, wc = 1 - wa - wb;
        if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
        const u = wa * pts[4 * a + 2] + wb * pts[4 * b + 2] + wc * pts[4 * c + 2], v = wa * pts[4 * a + 3] + wb * pts[4 * b + 3] + wc * pts[4 * c + 3];
        if (u < -1 || u > 1 || v < 0 || v > 1) continue;
        cells[j * g.cols + i] = tones[Math.min(N - 1, Math.floor((1 - v) * N)) * N + Math.min(N - 1, Math.floor((u + 1) / 2 * N))];
      }
    }
  };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = j * (nu + 1) + i;
    tri(k, k + 1, k + nu + 2);
    tri(k, k + nu + 2, k + nu + 1);
  }
  frameCells(g, cells, spec.frame === "black" ? 3 : 0);
  return cells;
}

function frameCells(g: MirrorLayout, cells: Uint8Array, edge: number) {
  const b = Math.round(g.border / mirrorCell), out = g.socketOuter + mirrorCell;
  // Lone cells (all four neighbours alike and different) take their neighbours' colour.
  const copy = cells.slice();
  for (let j = 1; j < g.rows - 1; j++) for (let i = 1; i < g.cols - 1; i++) {
    const q = j * g.cols + i, l = copy[q - 1];
    if (copy[q] !== l && copy[q + 1] === l && copy[q - g.cols] === l && copy[q + g.cols] === l) cells[q] = l;
  }
  for (let j = 0; j < g.rows; j++) for (let i = 0; i < g.cols; i++) {
    const q = j * g.cols + i;
    if (i < b || j < b || i >= g.cols - b || j >= g.rows - b) cells[q] = edge;
    else if (Math.hypot(g.x0 + (i + .5) * mirrorCell, g.y1 - (j + .5) * mirrorCell) < out) cells[q] = 0;
  }
}

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The plate's top as printed, one pixel per cell (the back edge at the top). */
export function plateImage(m: MirrorModel) {
  const c = canvas(m.cols, m.rows), d = c.getContext("2d")!, img = d.createImageData(m.cols, m.rows), colors = mirrorPicks(m.spec).map(rgbOf);
  for (let q = 0; q < m.cells.length; q++) img.data.set([...colors[m.cells[q]], 255], 4 * q);
  d.putImageData(img, 0, 0);
  return c;
}

/** The square the mirror shows, in the palette, `size` px. */
export function seenImage(spec: Pick<MirrorSpec, "palette">, tones: Uint8Array, size = SEEN) {
  const c = canvas(SEEN, SEEN), d = c.getContext("2d")!, img = d.createImageData(SEEN, SEEN), colors = mirrorPicks(spec).map(rgbOf);
  for (let q = 0; q < tones.length; q++) img.data.set([...colors[tones[q]], 255], 4 * q);
  d.putImageData(img, 0, 0);
  if (size === SEEN) return c;
  const out = canvas(size, size);
  out.getContext("2d")!.drawImage(c, 0, 0, size, size);
  return out;
}

/** The photo the order keeps for reference (JPEG, short side at least 640 px). */
export function photoFile(p: Portrait): Promise<File> {
  const k = Math.max(1, 640 / Math.min(p.w, p.h)), c = canvas(Math.round(p.w * k), Math.round(p.h * k));
  c.getContext("2d")!.drawImage(p.image, 0, 0, c.width, c.height);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(new File([b], "portrait.jpg", { type: "image/jpeg" })) : reject(Error("photo"))), "image/jpeg", .9));
}

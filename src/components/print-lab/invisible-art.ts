import { invisibleAngles, type InvisibleLayout } from "@/lib/print-lab/invisible";
import type { Framing, Person, Portrait } from "./mirror-art";

const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const top = invisibleAngles.length - 1;
/** The part of the photo the card shows, in photo pixels. */
export type Area = { x: number; y: number; w: number; h: number };

/** The box around the person (photo pixels), or null. */
export function personBox(p: Portrait, person: Person) {
  let x0 = p.w, y0 = p.h, x1 = -1, y1 = -1;
  for (let y = 0; y < p.h; y += 2) for (let x = 0; x < p.w; x += 2) {
    if (person[y * p.w + x] < .5) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return x1 > x0 && y1 > y0 ? { x0, y0, x1: x1 + 2, y1: y1 + 2 } : null;
}

/**
 * The whole person with a little room when one was found (else the middle of the photo) at the
 * card's shape, then zoomed and moved. Where the photo cuts the person off at the bottom, the
 * card does too, so nobody floats above an empty strip.
 */
export function areaFor(p: Portrait, person: Person | null, f: Framing, aspect: number): Area {
  let w = Math.min(p.w, p.h * aspect), cx = p.w / 2, cy = p.h / 2;
  const box = person && personBox(p, person);
  if (box) {
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
    w = Math.max(bw * 1.1, bh * 1.06 * aspect);
    const h = w / aspect;
    cx = (box.x0 + box.x1) / 2;
    cy = box.y0 - Math.min(h - bh, h * .06) + h / 2;
    if (box.y1 >= p.h - 4) cy = Math.min(cy, p.h - h / 2);
  }
  w *= 100 / f.zoom;
  const h = w / aspect;
  return { x: cx - w / 2 + f.x / 100 * w, y: cy - h / 2 + f.y / 100 * h, w, h };
}

function sample(v: Float32Array, w: number, h: number, x: number, y: number, outside: number) {
  x -= .5;
  y -= .5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? outside : v[j * w + i]);
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

/**
 * The card's tones (0 dark … 4 brightest), one per cell, rows from the top: the photo's
 * brightness with a gentle stretch, then `bias` (−0.4…0.4). With the person cut out the
 * background stays dark and the person takes tones 1…4, so the outline always shows.
 */
export function cardTones(p: Portrait, person: Person | null, area: Area, g: Pick<InvisibleLayout, "cols" | "rows">, bias: number) {
  const { cols, rows } = g, n = cols * rows, light = new Float32Array(n), inside = new Uint8Array(n), hist = new Uint32Array(256);
  // Each cell averages a few photo points, so fine texture doesn't speckle.
  const k = Math.max(1, Math.min(3, Math.round(area.w / cols / 2)));
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    let sum = 0, me = 0;
    for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) {
      const x = area.x + (i + (a + .5) / k) / cols * area.w, y = area.y + (j + (b + .5) / k) / rows * area.h;
      sum += 1 - sample(p.dark, p.w, p.h, x, y, 0);
      if (person) me += sample(person, p.w, p.h, x, y, 0);
    }
    const q = j * cols + i;
    if (person && me / (k * k) < .5) continue;
    light[q] = sum / (k * k);
    inside[q] = 1;
    hist[Math.max(0, Math.min(255, Math.round(light[q] * 255)))]++;
  }
  let total = 0;
  for (const v of hist) total += v;
  const at = (share: number) => {
    let s = 0;
    for (let i = 0; i < 256; i++) if ((s += hist[i]) >= share * total) return i / 255;
    return 1;
  };
  const lo = total ? Math.min(at(.01), .3) : 0, hi = total ? Math.max(at(.99), .7) : 1;
  const cells = new Uint8Array(n);
  for (let q = 0; q < n; q++) {
    if (!inside[q]) continue;
    const v = Math.max(0, Math.min(.999, (light[q] - lo) / (hi - lo) + bias));
    cells[q] = person ? 1 + Math.floor(v * top) : Math.floor(v * (top + 1));
  }
  return clean(cells, cols, rows);
}

/** Lone cells take their neighbours' tone (twice), so every region is wide enough for whole lines. */
function clean(cells: Uint8Array, cols: number, rows: number) {
  for (let pass = 0; pass < 2; pass++) {
    const copy = cells.slice(), count = new Uint8Array(top + 1);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const q = j * cols + i;
      count.fill(0);
      const near = [i > 0 ? copy[q - 1] : -1, i < cols - 1 ? copy[q + 1] : -1, j > 0 ? copy[q - cols] : -1, j < rows - 1 ? copy[q + cols] : -1];
      for (const v of near) if (v >= 0) count[v]++;
      if (count[copy[q]] > 1) continue;
      let best = copy[q];
      for (let v = 0; v <= top; v++) if (count[v] >= 3 || (count[v] === 2 && count[copy[q]] === 0 && v !== copy[q])) best = v;
      cells[q] = best;
    }
  }
  return cells;
}

/** The tones in the colours `colors` (8-bit sRGB per tone), one pixel per cell. */
export function tonesImage(cells: Uint8Array, cols: number, rows: number, colors: [number, number, number][]) {
  const c = canvas(cols, rows), d = c.getContext("2d")!, img = d.createImageData(cols, rows);
  for (let q = 0; q < cells.length; q++) img.data.set([...colors[cells[q]], 255], 4 * q);
  d.putImageData(img, 0, 0);
  return c;
}

/** The card in ordinary light: clear plastic where the line angles barely catch the light. */
export function glassImage(cells: Uint8Array, cols: number, rows: number) {
  const c = canvas(cols, rows), d = c.getContext("2d")!, img = d.createImageData(cols, rows);
  for (let q = 0; q < cells.length; q++) img.data.set([236 - cells[q], 241 - cells[q], 243 - cells[q], 255], 4 * q);
  d.putImageData(img, 0, 0);
  return c;
}

/* ─────────────── The stage: a phone with the card on its white screen ─────────────── */

/** A phone in mm (lying in portrait; turned for a landscape card). */
const PHONE = { w: 75, h: 156, r: 12, bezel: 3.4, screen: 9 };
/** Scale (px per mm) and the card's centre on a canvas. */
export type StageFit = { k: number; cx: number; cy: number };
export const stageFit = (w: number, h: number, g: { W: number; H: number }): StageFit => ({ k: Math.min(w * .7 / g.W, h * .76 / g.H), cx: w / 2, cy: h / 2 });
/** The filter's radius (mm): about a sunglasses lens. */
export const lensRadius = (g: { W: number; H: number }) => .37 * Math.min(g.W, g.H);

const shape = (d: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  d.beginPath();
  d.roundRect(x, y, w, h, r);
};
const rgb = (c: readonly number[]) => "rgb(" + c.join(",") + ")";

/**
 * The phone lying on a table with the card on its white screen: in ordinary light, or with
 * `filter` seen through a polarizing filter, where `screen` is the bare screen's colour and
 * `card` the card's (see tonesImage).
 */
export function drawStage(d: CanvasRenderingContext2D, g: { W: number; H: number; radius: number }, fit: StageFit, dpr: number, filter?: { screen: readonly number[]; card: HTMLCanvasElement }) {
  const { k, cx, cy } = fit, W = d.canvas.width, H = d.canvas.height;
  const land = g.W > g.H, pw = (land ? PHONE.h : PHONE.w) * k, ph = (land ? PHONE.w : PHONE.h) * k;
  d.save();
  const table = d.createRadialGradient(W * .45, H * .3, 0, W * .45, H * .3, Math.max(W, H) * .85);
  table.addColorStop(0, "#fdf8ec");
  table.addColorStop(1, "#e2d9cc");
  d.fillStyle = table;
  d.fillRect(0, 0, W, H);
  // The phone, its screen and the camera island.
  d.save();
  d.shadowColor = "#3125165c";
  d.shadowBlur = 42 * dpr;
  d.shadowOffsetY = 18 * dpr;
  shape(d, cx - pw / 2, cy - ph / 2, pw, ph, PHONE.r * k);
  d.fillStyle = "#1d1d22";
  d.fill();
  d.restore();
  d.lineWidth = Math.max(dpr, .45 * k);
  d.strokeStyle = "#6b6b75";
  d.stroke();
  const b = PHONE.bezel * k, sx = cx - pw / 2 + b, sy = cy - ph / 2 + b, sw = pw - 2 * b, sh = ph - 2 * b;
  shape(d, sx, sy, sw, sh, PHONE.screen * k);
  d.fillStyle = "#fbfbf8";
  d.fill();
  const iw = 22 * k, ih = 6.5 * k;
  if (land) shape(d, sx + 3 * k, cy - iw / 2, ih, iw, ih / 2);
  else shape(d, cx - iw / 2, sy + 3 * k, iw, ih, ih / 2);
  d.fillStyle = "#0b0b0d";
  d.fill();
  // The clear card: a pale tint, a glare and bright edges.
  const w = g.W * k, h = g.H * k, x = cx - w / 2, y = cy - h / 2, r = g.radius * k;
  d.save();
  d.shadowColor = "#28323c47";
  d.shadowBlur = 9 * dpr;
  d.shadowOffsetY = 2.5 * dpr;
  shape(d, x, y, w, h, r);
  d.fillStyle = "rgba(224,232,236,.66)";
  d.fill();
  d.restore();
  d.save();
  shape(d, x, y, w, h, r);
  d.clip();
  const glare = d.createLinearGradient(x, y, x + w, y + h);
  glare.addColorStop(0, "rgba(255,255,255,.55)");
  glare.addColorStop(.36, "rgba(255,255,255,.04)");
  glare.addColorStop(.45, "rgba(255,255,255,.36)");
  glare.addColorStop(.53, "rgba(255,255,255,.03)");
  glare.addColorStop(1, "rgba(196,212,220,.3)");
  d.fillStyle = glare;
  d.fillRect(x, y, w, h);
  d.restore();
  if (filter) {
    // Unpolarized light: the filter lets through about 40 %. The screen's polarized light and
    // the card's turned light: exactly what the physics gives.
    d.globalCompositeOperation = "multiply";
    d.fillStyle = "#62676a";
    d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = "source-over";
    shape(d, sx, sy, sw, sh, PHONE.screen * k);
    d.fillStyle = rgb(filter.screen);
    d.fill();
    if (land) shape(d, sx + 3 * k, cy - iw / 2, ih, iw, ih / 2);
    else shape(d, cx - iw / 2, sy + 3 * k, iw, ih, ih / 2);
    d.fillStyle = "#050506";
    d.fill();
    d.save();
    shape(d, x, y, w, h, r);
    d.clip();
    d.imageSmoothingEnabled = true;
    d.imageSmoothingQuality = "high";
    // Printed lines blur the cells' steps a little.
    d.filter = "blur(" + (.22 * k).toFixed(2) + "px)";
    d.drawImage(filter.card, x, y, w, h);
    d.filter = "none";
    d.fillStyle = glare;
    d.globalAlpha = .16;
    d.fillRect(x, y, w, h);
    d.restore();
  }
  shape(d, x + .5 * dpr, y + .5 * dpr, w - dpr, h - dpr, r);
  d.lineWidth = 1.2 * dpr;
  d.strokeStyle = filter ? "rgba(255,255,255,.16)" : "rgba(128,146,156,.62)";
  d.stroke();
  if (!filter) {
    shape(d, x + 2 * dpr, y + 2 * dpr, w - 4 * dpr, h - 4 * dpr, Math.max(0, r - 2 * dpr));
    d.lineWidth = dpr;
    d.strokeStyle = "rgba(255,255,255,.9)";
    d.stroke();
  }
  d.restore();
}

/** A round filter with a handle at `at` (mm from the card's centre): the scene seen through it inside. */
export function drawLens(d: CanvasRenderingContext2D, fit: StageFit, at: { x: number; y: number }, radius: number, seen: HTMLCanvasElement, dpr: number) {
  const { k } = fit, x = fit.cx + at.x * k, y = fit.cy + at.y * k, r = radius * k, rim = 2.3 * k;
  d.save();
  d.shadowColor = "#1d150e59";
  d.shadowBlur = 20 * dpr;
  d.shadowOffsetY = 11 * dpr;
  d.save();
  d.translate(x, y);
  d.rotate(Math.PI / 4);
  shape(d, r, -3.2 * k, 26 * k, 6.4 * k, 3.2 * k);
  d.fillStyle = "#2a2a30";
  d.fill();
  d.restore();
  d.beginPath();
  d.arc(x, y, r + rim, 0, Math.PI * 2);
  d.fillStyle = "#2a2a30";
  d.fill();
  d.restore();
  d.save();
  d.beginPath();
  d.arc(x, y, r, 0, Math.PI * 2);
  d.clip();
  d.drawImage(seen, 0, 0);
  const glare = d.createLinearGradient(x - r, y - r, x + r * .2, y + r * .2);
  glare.addColorStop(0, "rgba(255,255,255,.2)");
  glare.addColorStop(1, "rgba(255,255,255,0)");
  d.fillStyle = glare;
  d.fillRect(x - r, y - r, 2 * r, 2 * r);
  d.restore();
  d.beginPath();
  d.arc(x, y, r + .5 * dpr, 0, Math.PI * 2);
  d.lineWidth = dpr;
  d.strokeStyle = "rgba(255,255,255,.22)";
  d.stroke();
}

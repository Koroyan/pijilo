/**
 * Living photo: a short clip as a printed picture that moves.
 *
 * A few frames of the clip are cut into 0.6 mm strips and woven side by side: strip c shows
 * frame c mod n. A black grille with one 0.6 mm slit every n strips slides over the picture.
 * Through the slits one frame shows at a time, so moving the grille by one strip shows the
 * next frame and pushing it along plays the clip again and again (barrier-grid animation,
 * "scanimation"). No batteries.
 *
 * The frame: a white slab with the woven picture in its top 0.4 mm and two rails. The grille
 * slides between the rails, two bezel strips glued on the rails keep it down, a foot holds
 * the frame up. The picture is two colours (one ink on white) or four (a palette from black to
 * its light tone, the light one the paper). Shared by the studio and the print files; no DOM or
 * Node APIs.
 */
import { albumPalettes } from "../maker/spec.ts";

export const liveSizes = [100, 130, 150] as const;
export type LiveSize = (typeof liveSizes)[number];
export const liveCounts = [4, 5, 6] as const;
export type LiveCount = (typeof liveCounts)[number];
export const liveInks = ["black", "navy", "red", "green"] as const;
export type LiveInk = (typeof liveInks)[number];
export const liveFrames = ["white", "wood", "black", "sage"] as const;
export type LiveFrame = (typeof liveFrames)[number];
export const liveOrients = ["portrait", "landscape"] as const;
export type LiveOrient = (typeof liveOrients)[number];
export const liveTones = [2, 4] as const;
export type LiveTones = (typeof liveTones)[number];
/** Four-colour sets: the site's photo palettes (as on the silhouette lamp), their darkest tone black. */
export const livePalettes = albumPalettes;
export type LivePalette = keyof typeof albumPalettes;
/** Filament colours by name. White is the picture's paper; the grille is always black. */
export const liveColors: Record<LiveInk | LiveFrame, string> = {
  white: "#FFFFFF", black: "#16161A", navy: "#1E3A6E", red: "#B3242C", green: "#1E5C45", wood: "#C49A6C", sage: "#97B3A3",
};

/** In four colours the frame is the palette's light tone ("white") or its black. */
export type LiveSpec = {
  product: "live"; size: LiveSize; count: LiveCount; orient: LiveOrient;
  colors: LiveTones; ink: LiveInk; palette: LivePalette; frame: LiveFrame;
};
export const liveDefaults: LiveSpec = { product: "live", size: 130, count: 5, orient: "portrait", colors: 4, ink: "black", palette: "sunset", frame: "white" };

/** The colour of every cell value, paper first, darkest last. */
export function livePicks(s: Pick<LiveSpec, "colors" | "ink" | "palette">): string[] {
  if (s.colors === 2) return [liveColors.white, liveColors[s.ink]];
  const p = livePalettes[s.palette];
  return [p[3], p[2], p[1], liveColors.black];
}

/** One strip of one frame, and one row of the picture (mm). */
export const liveStrip = 0.6, liveRow = 0.3;

export function readLive(raw: unknown): LiveSpec | null {
  const s = raw as Partial<LiveSpec> | null;
  if (!s || typeof s !== "object" || s.product !== "live") return null;
  if (!liveSizes.includes(s.size as never) || !liveCounts.includes(s.count as never) || !liveOrients.includes(s.orient as never)) return null;
  if (!liveInks.includes(s.ink as never) || !liveFrames.includes(s.frame as never)) return null;
  const colors = s.colors ?? 2, palette = s.palette ?? "sunset";
  if (!liveTones.includes(colors) || typeof palette !== "string" || !Object.hasOwn(livePalettes, palette)) return null;
  if (colors === 4 && s.frame !== "white" && s.frame !== "black") return null;
  return { product: "live", size: s.size!, count: s.count!, orient: s.orient!, colors, ink: s.ink!, palette, frame: s.frame! };
}

/**
 * The picture is 3 : 4, its short side `size`, cut to whole periods. The grille is wider than
 * the picture by the travel (four periods, at least 10 mm) and a finger tab at each end.
 */
export function liveLayout(s: Pick<LiveSpec, "size" | "count" | "orient">) {
  const long = Math.round(s.size * 4 / 3);
  const w0 = s.orient === "portrait" ? s.size : long, h0 = s.orient === "portrait" ? long : s.size;
  const n = s.count, period = n * liveStrip;
  const cols = Math.floor(w0 / period) * n, rows = Math.round(h0 / liveRow);
  const W = +(cols * liveStrip).toFixed(2), H = +(rows * liveRow).toFixed(2);
  const border = 9, margin = 4, lip = 3, clear = .3, travel = Math.max(10, 4 * period), tab = 12;
  const slab = 2, ink = .4, grille = 1, gap = .4, bezel = 1.2;
  return {
    n, cols, rows, W, H, period, border, margin, lip, clear, travel, tab, slab, ink, grille, gap, bezel,
    /** Frame, grille and bezel outlines (mm). */
    fw: W + 2 * border, fh: H + 2 * border, gw: W + travel + 2 * tab, gh: H + 2 * margin, bw: border - margin + lip,
    /** Thickness of the assembled frame at its top and bottom edges. */
    depth: slab + ink + grille + gap + bezel,
  };
}
export type LiveLayout = ReturnType<typeof liveLayout>;
export type LiveModel = LiveLayout & { spec: LiveSpec; cells: Uint8Array };

/** The field an order carries: one byte per cell, its colour (0 paper … colours − 1), rows from the top. */
export const liveBytes = (s: LiveSpec) => {
  const g = liveLayout(s);
  return g.cols * g.rows;
};
export function liveModel(s: LiveSpec, cells: Uint8Array): LiveModel | null {
  const g = liveLayout(s);
  if (cells.length !== g.cols * g.rows) return null;
  for (let i = 0; i < cells.length; i++) if (cells[i] >= s.colors) return null;
  return { ...g, spec: s, cells };
}

/** One frame back out of the woven picture: its strips, side by side (cols / n × rows). */
export function liveFrame(m: Pick<LiveModel, "n" | "cols" | "rows" | "cells">, f: number) {
  const w = m.cols / m.n, out = new Uint8Array(w * m.rows);
  for (let j = 0; j < m.rows; j++) for (let i = 0; i < w; i++) out[j * w + i] = m.cells[j * m.cols + i * m.n + f];
  return out;
}
/** How much the picture changes from frame to frame (share of cells, 0…1). */
export function liveMotion(m: Pick<LiveModel, "n" | "cols" | "rows" | "cells">) {
  const frames = Array.from({ length: m.n }, (_, f) => liveFrame(m, f));
  let changed = 0;
  for (let f = 0; f < m.n; f++) {
    const a = frames[f], b = frames[(f + 1) % m.n];
    for (let i = 0; i < a.length; i++) changed += a[i] !== b[i] ? 1 : 0;
  }
  return changed / (m.n * frames[0].length);
}

/**
 * Filament slots (1-based) for every cell colour, the grille and the frame, with shared spools
 * merged: a black ink is the grille's black, a white frame is the paper's white. Four colours
 * fill the AMS: paper, two tones and black, the frame one of the ends. `names` only in two.
 */
export function liveSlots(s: LiveSpec) {
  if (s.colors === 4) return { cells: [1, 2, 3, 4], grille: 4, frame: s.frame === "black" ? 4 : 1, names: null, colors: livePicks(s) };
  const names: (LiveInk | LiveFrame)[] = [];
  const slot = (name: LiveInk | LiveFrame) => (names.includes(name) ? names.indexOf(name) : names.push(name) - 1) + 1;
  const paper = slot("white"), ink = slot(s.ink), grille = slot("black"), frame = slot(s.frame);
  return { cells: [paper, ink], grille, frame, names, colors: names.map((n) => liveColors[n]) };
}

/** In every column, runs shorter than `min` rows take the colour above them (printable dots). */
export function liveClean(cells: Uint8Array, cols: number, rows: number, min = 2) {
  for (let c = 0; c < cols; c++) {
    let j = 0;
    while (j < rows) {
      const v = cells[j * cols + c];
      let e = j;
      while (e < rows && cells[e * cols + c] === v) e++;
      if (e - j < min && (j > 0 || e < rows)) {
        const fill = j > 0 ? cells[(j - 1) * cols + c] : cells[e * cols + c];
        for (let k = j; k < e; k++) cells[k * cols + c] = fill;
        if (j > 0) { j = Math.max(0, j - 1); while (j > 0 && cells[(j - 1) * cols + c] === fill) j--; continue; }
      }
      j = e;
    }
  }
  return cells;
}

/** Slit positions on the grille, as offsets from its centre: [start, end] of each slit. */
export function liveSlits(g: Pick<LiveLayout, "W" | "travel" | "period">) {
  const from = -(g.W + g.travel) / 2, to = -from, out: [number, number][] = [];
  for (let x = from; x + liveStrip <= to + 1e-6; x += g.period) out.push([+x.toFixed(4), +(x + liveStrip).toFixed(4)]);
  return out;
}

/** Thin ribs across the slits keep the bars flat: one every ~45 mm of height. */
export function liveRibs(g: Pick<LiveLayout, "H">) {
  const count = Math.max(1, Math.floor(g.H / 45));
  return Array.from({ length: count }, (_, r) => -g.H / 2 + (r + 1) * g.H / (count + 1));
}

/** Tells a living photo from the other print models. */
export const isLive = (m: object): m is LiveModel => "cells" in m && "period" in m;

/**
 * Mirror portrait: cylindrical anamorphosis. A flat plate carries the portrait stretched into
 * an arc round a socket; a mirror cylinder stood in the socket shows it upright again to an eye
 * in front, about 40° above the table. The plate prints face up, its picture in the top 0.4 mm
 * in four colours (one of the site's photo palettes with black); the mirror is bought in.
 *
 * Plate coordinates in mm: the mirror's axis at x = y = 0, the viewer towards −y, z up from the
 * plate's surface. Shared by the studio and the print files; no DOM or Node APIs.
 */
import { albumPalettes } from "../maker/spec.ts";

export const mirrorSizes = [40, 50] as const;
export type MirrorSize = (typeof mirrorSizes)[number];
export const mirrorPalettes = albumPalettes;
export type MirrorPalette = keyof typeof albumPalettes;
export const mirrorFrames = ["white", "black"] as const;
export type MirrorFrame = (typeof mirrorFrames)[number];
/** `size` is the mirror's diameter (mm); the frame is a border in the palette's light tone or black. */
export type MirrorSpec = { product: "mirror"; size: MirrorSize; palette: MirrorPalette; frame: MirrorFrame };
export const mirrorDefaults: MirrorSpec = { product: "mirror", size: 50, palette: "sunset", frame: "white" };
export const mirrorBlack = "#16161A";

/** The eye the picture is drawn for (mm from the mirror's axis, and above the plate). */
export const mirrorEye = { distance: 400, height: 350 };
/** One cell of the plate's picture (mm). */
export const mirrorCell = .5;
/** Half the mirror's width the picture uses, from its front: the middle reads best (edges squeeze it) and the plate fits the bed. */
const sweep = 50 * Math.PI / 180;
/** The socket takes a mirror up to 1.2 mm wider than its size (a 2-inch tube in the 50), so bought tubes fit. */
const socket = { height: 4, wall: 2.4, clear: .6 };
const margin = 9;

export function readMirror(raw: unknown): MirrorSpec | null {
  const s = raw as Partial<MirrorSpec> | null;
  if (!s || typeof s !== "object" || s.product !== "mirror") return null;
  if (!mirrorSizes.includes(s.size as never) || !mirrorFrames.includes(s.frame as never)) return null;
  if (typeof s.palette !== "string" || !Object.hasOwn(mirrorPalettes, s.palette)) return null;
  return { product: "mirror", size: s.size!, palette: s.palette, frame: s.frame! };
}

/** The eye looks at the mirror's axis this high (× its radius), about the picture's middle. */
const gaze = 1.3;
/**
 * Where the mirror's point at angle `phi` (from its front) and height z lands on the eye's
 * picture plane: [across, up], as tangents from the line of sight. Equal steps here look equal,
 * so a square here is a square to the eye (the angles round the axis would shrink sideways by
 * the cosine of the look down).
 */
export function mirrorView(r: number, phi: number, z: number) {
  const fy = mirrorEye.distance, fz = gaze * r - mirrorEye.height, k = Math.hypot(fy, fz);
  const dx = r * Math.sin(phi), dy = mirrorEye.distance - r * Math.cos(phi), dz = z - mirrorEye.height;
  const depth = (dy * fy + dz * fz) / k;
  return [dx / depth, (dz * fy - dy * fz) / k / depth] as const;
}

/** The plate point the eye sees in the mirror at (phi, z), or null when the ray leaves the table. */
export function mirrorHit(r: number, phi: number, z: number): [number, number] | null {
  const s = Math.sin(phi), c = Math.cos(phi);
  const q = [r * s, -r * c, z], n = [s, -c];
  const d = [q[0], q[1] + mirrorEye.distance, q[2] - mirrorEye.height], k = Math.hypot(d[0], d[1], d[2]);
  const dn = (d[0] * n[0] + d[1] * n[1]) / k;
  const rx = d[0] / k - 2 * dn * n[0], ry = d[1] / k - 2 * dn * n[1], rz = d[2] / k;
  if (rz >= -1e-6) return null;
  const t = -z / rz;
  return [q[0] + t * rx, q[1] + t * ry];
}

/**
 * The plate for a mirror of diameter `size`: the picture is square as the eye sees it, the
 * mirror's front ±50° wide and from just above the socket up to `zTop`. The plate holds that
 * arc and the socket with a margin, in whole cells.
 */
export function mirrorLayout(s: Pick<MirrorSpec, "size">) {
  const r = s.size / 2, z0 = socket.height + 1.5;
  // The square is as wide as the mirror's ±sweep at its foot (the narrowest there), starts above
  // the foot all along (the sides' foot looks higher), and the mirror is used up to where the
  // square ends all along.
  const across = (z: number) => Array.from({ length: 25 }, (_, i) => mirrorView(r, -sweep + sweep * i / 12, z)[1]);
  const alpha = mirrorView(r, sweep, z0)[0], beta0 = Math.max(...across(z0)), beta1 = beta0 + 2 * alpha;
  let zTop = z0;
  while (Math.min(...across(zTop)) < beta1 && zTop < 400) zTop += .25;
  let minX = 0, maxX = 0, minY = -r, maxY = r;
  for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) {
    const p = mirrorHit(r, -sweep + 2 * sweep * i / 40, z0 + (zTop - z0) * j / 40);
    if (!p) continue;
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  }
  const outer = r + socket.clear + socket.wall;
  const half = Math.ceil(Math.max(-minX, maxX) + margin);
  const y0 = Math.floor(minY - margin), y1 = Math.ceil(Math.max(maxY, outer) + margin);
  const W = 2 * half, H = y1 - y0;
  return {
    r, z0, zTop: +zTop.toFixed(2), alpha, beta0, beta1, sweep,
    W, H, x0: -half, y0, y1, cols: Math.round(W / mirrorCell), rows: Math.round(H / mirrorCell),
    slab: 2, ink: .4, socketInner: r + socket.clear, socketOuter: outer, socketHeight: socket.height,
    /** The mirror must reach this high above the plate. */
    mirrorHeight: Math.ceil((zTop + 6) / 5) * 5,
    border: 3,
  };
}
export type MirrorLayout = ReturnType<typeof mirrorLayout>;
export type MirrorModel = MirrorLayout & { spec: MirrorSpec; cells: Uint8Array };

/**
 * The warp as a grid over the mirror's used surface: per point the plate point (mm) and the
 * picture point as the eye sees it (u across −1…1 left to right, v up 0…1). NaN where no hit.
 */
export function mirrorWarp(g: MirrorLayout, nu = 160, nv = 160) {
  const pts = new Float32Array((nu + 1) * (nv + 1) * 4);
  for (let j = 0; j <= nv; j++) {
    const z = g.z0 + (g.zTop - g.z0) * j / nv;
    for (let i = 0; i <= nu; i++) {
      const phi = -g.sweep + 2 * g.sweep * i / nu, k = 4 * (j * (nu + 1) + i), p = mirrorHit(g.r, phi, z), [a, b] = mirrorView(g.r, phi, z);
      pts[k] = p ? p[0] : NaN;
      pts[k + 1] = p ? p[1] : NaN;
      pts[k + 2] = a / g.alpha;
      pts[k + 3] = (b - g.beta0) / (2 * g.alpha);
    }
  }
  return { nu, nv, pts };
}

/** The field an order carries: one byte per cell (0 paper … 3 black), rows from the plate's back edge. */
export const mirrorBytes = (s: MirrorSpec) => {
  const g = mirrorLayout(s);
  return g.cols * g.rows;
};
export function mirrorModel(s: MirrorSpec, cells: Uint8Array): MirrorModel | null {
  const g = mirrorLayout(s);
  if (cells.length !== g.cols * g.rows) return null;
  for (let i = 0; i < cells.length; i++) if (cells[i] > 3) return null;
  return { ...g, spec: s, cells };
}

/** The colour of every cell value: paper (the light tone), two tones, black. */
export function mirrorPicks(s: Pick<MirrorSpec, "palette">): string[] {
  const p = mirrorPalettes[s.palette];
  return [p[3], p[2], p[1], mirrorBlack];
}
/** AMS slots: the four colours in order; the socket is black. */
export const mirrorSlots = (s: MirrorSpec) => ({ cells: [1, 2, 3, 4], socket: 4, colors: mirrorPicks(s) });

/** Tells a mirror portrait from the other print models. */
export const isMirror = (m: object): m is MirrorModel => "cells" in m && "zTop" in m;

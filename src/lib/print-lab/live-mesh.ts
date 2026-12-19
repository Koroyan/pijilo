/**
 * Living photo: the printed parts (see live.ts). Flat-printed solids in millimetres, the frame
 * face up with its picture in the top 0.4 mm.
 */
import { Vector2 } from "three";
import { Tris, prism, rect } from "./hero-mesh.ts";
import { extrudeCells } from "./raster-mesh.ts";
import { liveRibs, liveRow, liveSlits, liveStrip, type LiveLayout, type LiveModel } from "./live.ts";

/**
 * The frame, printed face up, as closed solids that only touch: the base slab, the picture's
 * paper cells, its cells of every other colour, the border round the picture and the two rails.
 * Rows of the field run down, y runs up.
 */
export function livePicture(m: LiveModel) {
  const { W, H, cols, rows, fw, fh, gh, clear, slab, ink } = m;
  const X = Float64Array.from({ length: cols + 1 }, (_, i) => -W / 2 + i * liveStrip);
  const Y = Float64Array.from({ length: rows + 1 }, (_, j) => -H / 2 + j * liveRow);
  const cell = (i: number, j: number) => m.cells[(rows - 1 - j) * cols + i];
  const base = new Tris(), paper = new Tris(), border = new Tris(), rails = new Tris();
  const inks = Array.from({ length: m.spec.colors - 1 }, () => new Tris());
  prism(base, rect(-fw / 2, -fh / 2, fw / 2, fh / 2), [], 0, slab);
  extrudeCells(paper, cols, rows, (i, j) => cell(i, j) === 0, X, Y, slab, slab + ink, true);
  inks.forEach((T, k) => extrudeCells(T, cols, rows, (i, j) => cell(i, j) === k + 1, X, Y, slab, slab + ink, true));
  prism(border, rect(-fw / 2, -fh / 2, fw / 2, fh / 2), [rect(-W / 2, -H / 2, W / 2, H / 2)], slab, slab + ink);
  const top = slab + ink, inner = gh / 2 + clear;
  prism(rails, rect(-fw / 2, inner, fw / 2, fh / 2), [], top, top + m.grille + m.gap);
  prism(rails, rect(-fw / 2, -fh / 2, fw / 2, -inner), [], top, top + m.grille + m.gap);
  return { base, paper, inks, border, rails };
}


/** The grille, printed flat: solid finger tabs at both ends, slits between them. */
export function liveGrille(g: LiveLayout, T = new Tris()) {
  const BX = [-g.gw / 2, ...liveSlits(g).flat(), g.gw / 2];
  const BY = [-g.gh / 2, -g.H / 2 - .5, ...liveRibs(g).flatMap((y) => [y - .3, y + .3]), g.H / 2 + .5, g.gh / 2];
  // Odd columns are slits, odd rows the open bands between margins and ribs.
  extrudeCells(T, BX.length - 1, BY.length - 1, (i, j) => !(i % 2 === 1 && j % 2 === 1), BX, BY, 0, g.grille, true);
  return T;
}

/** A bezel strip, printed flat; glued on a rail, its lip holds the grille's edge. */
export function liveBezel(g: LiveLayout, T = new Tris()) {
  prism(T, rect(-g.fw / 2, -g.bw / 2, g.fw / 2, g.bw / 2), [], 0, g.bezel);
  return T;
}

/**
 * The foot: a wedge with a slot that holds the frame leaning back 12°. Long enough behind the
 * slot that even the tallest frame's centre of mass stays over it. Printed as it stands.
 */
export function liveStandShape(g: Pick<LiveLayout, "depth">) {
  const tilt = 12 * Math.PI / 180, slot = g.depth + .5, length = 70, sx = Math.sin(tilt), cy = Math.cos(tilt);
  const f0 = [15, 2.5], b0 = [15 + slot / cy, 2.5];
  const f1 = [f0[0] + 7 * sx, f0[1] + 7 * cy], b1 = [b0[0] + 13 * sx, b0[1] + 13 * cy];
  const points = [[0, 0], [length, 0], [length, 4.5], [b1[0] + 2, b1[1]], b1, b0, f0, f1, [f1[0] - 2, f1[1]], [2, 4], [0, 2.5]];
  return { length, points };
}
export function liveStand(g: LiveLayout, T = new Tris()) {
  const { length, points } = liveStandShape(g), width = Math.round(Math.min(90, Math.max(50, g.fw * .45)));
  prism(T, points.map(([u, v]) => new Vector2(u, v)), [], -width / 2, width / 2, (u, v, e) => [u - length / 2, -e, v]);
  return { tris: T, width, length };
}

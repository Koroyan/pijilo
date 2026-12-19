/**
 * Mirror portrait: the plate (see mirror.ts), printed face up as closed solids that only touch:
 * the base slab, the picture's cells of each colour in the top 0.4 mm, and the ring that holds
 * the mirror standing on them.
 */
import { Vector2 } from "three";
import { Tris, prism, rect } from "./hero-mesh.ts";
import { extrudeCells } from "./raster-mesh.ts";
import { mirrorCell, type MirrorModel } from "./mirror.ts";

const circle = (r: number, n = 144) =>
  Array.from({ length: n }, (_, i) => new Vector2(r * Math.cos(2 * Math.PI * i / n), r * Math.sin(2 * Math.PI * i / n)));

export function mirrorPlate(m: MirrorModel) {
  const { cols, rows, x0, y0, W, H, slab, ink } = m;
  const X = Float64Array.from({ length: cols + 1 }, (_, i) => x0 + i * mirrorCell);
  const Y = Float64Array.from({ length: rows + 1 }, (_, j) => y0 + j * mirrorCell);
  // Rows of the field run from the back edge forward; y runs back.
  const cell = (i: number, j: number) => m.cells[(rows - 1 - j) * cols + i];
  const base = new Tris(), socket = new Tris();
  const colors = [0, 1, 2, 3].map(() => new Tris());
  prism(base, rect(x0, y0, x0 + W, y0 + H), [], 0, slab);
  colors.forEach((T, k) => extrudeCells(T, cols, rows, (i, j) => cell(i, j) === k, X, Y, slab, slab + ink));
  prism(socket, circle(m.socketOuter), [circle(m.socketInner)], slab + ink, slab + ink + m.socketHeight);
  return { base, colors, socket };
}

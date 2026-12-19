import { ShapeUtils, Vector2 } from "three";
import { floorGrid, heroGrid, heroPanels, inPost, keyholes, solidCorners, trayParts } from "./hero-lamp.ts";
import type { ShadowSpec } from "./shadow.ts";

type V = [number, number, number];
type Hero = { lamp: ShadowSpec; holes: Uint8Array; art?: Uint8Array };

/** Triangles collected first, then written as a binary STL or handed to three.js. */
export class Tris {
  private data: number[] = [];
  tri(a: V, b: V, c: V) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    if (!(Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) > 1e-9)) return;
    this.data.push(...a, ...b, ...c);
  }
  quad(a: V, b: V, c: V, d: V) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  get count() { return this.data.length / 9; }
  positions() { return new Float32Array(this.data); }
  stl(label: string) {
    const n = this.count, bytes = new Uint8Array(84 + n * 50), view = new DataView(bytes.buffer);
    bytes.set(new TextEncoder().encode(label).subarray(0, 80));
    view.setUint32(80, n, true);
    const d = this.data;
    for (let t = 0, k = 84; t < n; t++, k += 50) {
      const o = t * 9;
      const ux = d[o + 3] - d[o], uy = d[o + 4] - d[o + 1], uz = d[o + 5] - d[o + 2];
      const vx = d[o + 6] - d[o], vy = d[o + 7] - d[o + 1], vz = d[o + 8] - d[o + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
      view.setFloat32(k, nx / l, true);
      view.setFloat32(k + 4, ny / l, true);
      view.setFloat32(k + 8, nz / l, true);
      for (let q = 0; q < 9; q++) view.setFloat32(k + 12 + q * 4, d[o + q], true);
    }
    return bytes;
  }
}

/** Extrudes cells of a grid between z0 and z1. Shared walls between solid cells are left out. */
function cells(T: Tris, nx: number, ny: number, solid: (i: number, j: number) => boolean,
  X: (i: number) => number, Y: (j: number) => number, z0: number, z1: number, at: (x: number, y: number, z: number) => V, j0 = 0) {
  for (let j = j0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!solid(i, j)) continue;
    const p = at(X(i), Y(j), z0), q = at(X(i + 1), Y(j), z0), r = at(X(i + 1), Y(j + 1), z0), s = at(X(i), Y(j + 1), z0);
    const P = at(X(i), Y(j), z1), Q = at(X(i + 1), Y(j), z1), R = at(X(i + 1), Y(j + 1), z1), S = at(X(i), Y(j + 1), z1);
    T.quad(s, r, q, p);
    T.quad(P, Q, R, S);
    if (!solid(i, j - 1)) T.quad(p, q, Q, P);
    if (!solid(i + 1, j)) T.quad(q, r, R, Q);
    if (!solid(i, j + 1)) T.quad(r, s, S, R);
    if (!solid(i - 1, j)) T.quad(s, p, P, S);
  }
}

/** Printed size of a panel: its length and the height of its tallest material. */
export function panelSize(m: Hero, f: number) {
  const g = heroGrid(m.lamp), p = g.panels[f];
  let top = -1;
  for (let j = g.nv - 1; j >= 0 && top < 0; j--) for (let i = 0; i < p.nu; i++) if (!m.holes[p.offset + j * p.nu + i]) { top = j; break; }
  return { w: p.len, h: g.foot + (top + 1) * g.dv };
}

/**
 * One side panel. Printed flat: x along the panel, y up from its foot, the inner face
 * (towards the light) on the bed. `world` instead places it on the assembled lamp.
 */
export function panelTris(m: Hero, f: number, world = false, T = new Tris()) {
  const g = heroGrid(m.lamp), p = g.panels[f], nv = g.nv;
  const solid = (i: number, j: number) => i >= 0 && i < p.nu && j >= -1 && j < nv && (j < 0 || m.holes[p.offset + j * p.nu + i] === 0);
  const X = (i: number) => i * p.du, Y = (j: number) => j < 0 ? 0 : g.foot + j * g.dv;
  const inner = p.mid - g.t / 2;
  // Columns: along the panel, rows: up from the floor, thickness: outward. A rotation.
  const at = world
    ? (x: number, y: number, z: number): V => {
      const u = x - p.len / 2, d = inner + z;
      return [p.nx * d - p.ny * u, p.ny * d + p.nx * u, g.plate + y];
    }
    : (x: number, y: number, z: number): V => [x, y, z];
  cells(T, p.nu, nv, solid, X, Y, 0, g.t, at, -1);
  return T;
}

const circle = (x: number, y: number, r: number, n = 40) =>
  Array.from({ length: n }, (_, i) => new Vector2(x + r * Math.cos(2 * Math.PI * i / n), y + r * Math.sin(2 * Math.PI * i / n)));
export const rect = (x0: number, y0: number, x1: number, y1: number) => [new Vector2(x0, y0), new Vector2(x1, y0), new Vector2(x1, y1), new Vector2(x0, y1)];
function arc(x: number, y: number, r: number, start: number, end: number, n: number) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = start + (end - start) * i / n;
    return new Vector2(x + r * Math.cos(a), y + r * Math.sin(a));
  });
}
/** Ø9.5 mm entry with the 4.5 mm slot above it: the lamp hangs on two screw heads. */
function keyhole(x: number, y: number) {
  const a = Math.acos(2.25 / 4.75);
  return [...arc(x, y, 4.75, a, -Math.PI - a, 44), ...arc(x, y + 10, 2.25, Math.PI, 0, 20)];
}
export { keyholes } from "./hero-lamp.ts";

/** A flat prism with holes between z0 and z1, closed and outward facing. */
export function prism(T: Tris, outer: Vector2[], holes: Vector2[][], z0: number, z1: number, at: (x: number, y: number, z: number) => V = (x, y, z) => [x, y, z]) {
  const o = ShapeUtils.isClockWise(outer) ? [...outer].reverse() : [...outer];
  const hs = holes.map((h) => ShapeUtils.isClockWise(h) ? [...h] : [...h].reverse());
  const faces = ShapeUtils.triangulateShape(o, hs);
  const pts = [o, ...hs].flat();
  for (const [a, b, c] of faces) {
    const A = pts[a], B = pts[b], C = pts[c];
    const ccw = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0;
    const [p, q, r] = ccw ? [A, B, C] : [A, C, B];
    T.tri(at(p.x, p.y, z1), at(q.x, q.y, z1), at(r.x, r.y, z1));
    T.tri(at(r.x, r.y, z0), at(q.x, q.y, z0), at(p.x, p.y, z0));
  }
  for (const loop of [o, ...hs]) loop.forEach((p, i) => {
    const q = loop[(i + 1) % loop.length];
    T.quad(at(p.x, p.y, z0), at(q.x, q.y, z0), at(q.x, q.y, z1), at(p.x, p.y, z1));
  });
}

/**
 * The floor of the box, lying on the battery tray: a 3 mm slab with the wire hole, a 2 mm
 * ridge that locates the panels, and the hollow post. Printed slab down (see `lowered`).
 */
export function baseTris(m: Hero, T = new Tris()) {
  const g = heroGrid(m.lamp), w = g.W / 2, h = g.H / 2;
  prism(T, rect(-w, -h, w, h), [circle(0, 0, g.bore, 24)], g.tray, g.plate);
  const a = g.Dx - .25, b = g.Dy - .25;
  prism(T, rect(-a, -b, a, b), [rect(-a + 2, -b + 2, a - 2, b - 2)], g.plate, g.plate + g.foot);
  prism(T, circle(0, 0, g.post, 40), [circle(0, 0, g.bore, 24)], g.plate, g.L);
  return T;
}

/**
 * One colour of the floor picture: the cells of that rank, 0.8 mm proud of the black floor,
 * so every colour is thick enough to hide the black beneath it. Rank 0 is the floor itself.
 */
export function photoTris(m: Hero, rank: number, T = new Tris()) {
  const g = heroGrid(m.lamp), p = g.photo;
  if (!m.art || floorGrid(m.lamp, g) !== p) return T;
  const art = new Uint8Array(m.art.length);
  for (let i = 0; i < art.length; i++) art[i] = m.art[i] === rank ? 255 : 0;
  const top = p.y0 + p.ny * p.cell;
  cells(T, p.nx, p.ny, (i, j) => i >= 0 && j >= 0 && i < p.nx && j < p.ny && art[j * p.nx + i] !== 0 && !inPost(g, i, j),
    (i) => p.x0 + i * p.cell, (j) => top - j * p.cell, g.plate, g.plate + .8, (x, y, z) => [x, y, z]);
  return flipped(T);
}

/** The number, 0.8 mm proud of the floor, printed in the second colour. */
export function digitTris(m: Hero, T = new Tris()) {
  const g = heroGrid(m.lamp), d = g.digits;
  if (!m.art || floorGrid(m.lamp, g) !== d) return T;
  const art = m.art.slice();
  solidCorners(art, d.nx, d.ny);
  const top = d.y0 + d.ny * d.cell;
  cells(T, d.nx, d.ny, (i, j) => i >= 0 && j >= 0 && i < d.nx && j < d.ny && art[j * d.nx + i] !== 0,
    (i) => d.x0 + i * d.cell, (j) => top - j * d.cell, g.plate, g.plate + .8, (x, y, z) => [x, y, z]);
  return flipped(T);
}
/**
 * The battery tray between the wall and the floor, printed wall side down. Its back has the
 * keyholes and a hatch for the 2 × AA holder (the lid sits in a rebate, the wall keeps it
 * shut); the bottom wall takes a KCD11 rocker switch. The floor slab is glued on top.
 */
export function trayTris(m: Hero, T = new Tris()) {
  const g = heroGrid(m.lamp), w = g.W / 2, h = g.H / 2, { wall, hatch, switch: sw } = trayParts(g);
  const keys = keyholes(g).map(([x, y]) => keyhole(x, y));
  const opening = (grow: number) => rect(hatch.x - hatch.w / 2 - grow, hatch.y - hatch.h / 2 - grow, hatch.x + hatch.w / 2 + grow, hatch.y + hatch.h / 2 + grow);
  prism(T, rect(-w, -h, w, h), [...keys, opening(hatch.lip)], 0, hatch.rebate);
  prism(T, rect(-w, -h, w, h), [...keys, opening(0)], hatch.rebate, wall);
  const ring = rect(-w, -h, w, h), inner = rect(-w + wall, -h + wall, w - wall, h - wall);
  const z0 = sw.z - sw.h / 2, z1 = sw.z + sw.h / 2, a = sw.x - sw.w / 2, b = sw.x + sw.w / 2;
  prism(T, ring, [inner], wall, z0);
  // Around the switch the ring is open in the bottom wall: one C-shaped outline.
  const open = [[b, -h], [w, -h], [w, h], [-w, h], [-w, -h], [a, -h], [a, -h + wall], [-w + wall, -h + wall], [-w + wall, h - wall], [w - wall, h - wall], [w - wall, -h + wall], [b, -h + wall]]
    .map(([x, y]) => new Vector2(x, y));
  prism(T, open, [], z0, z1);
  prism(T, ring, [inner], z1, g.tray);
  return T;
}
/** The hatch lid: fits the rebate with 0.2 mm play, a finger notch on one long side. */
export function lidTris(m: Hero, T = new Tris()) {
  const { hatch } = trayParts(heroGrid(m.lamp));
  const w = hatch.w / 2 + hatch.lip - .2, h = hatch.h / 2 + hatch.lip - .2, r = 6;
  const outline = [new Vector2(-w, -h), new Vector2(w, -h), new Vector2(w, h), ...arc(0, h, r, 0, -Math.PI, 24).slice(0, 25).map((v) => v), new Vector2(-w, h)];
  prism(T, outline.filter((v, i, list) => i === 0 || v.distanceTo(list[i - 1]) > 1e-6), [], 0, hatch.rebate - .1);
  return T;
}
/** The same triangles moved down by dz: parts that sit on the tray print from z = 0. */
export function lowered(T: Tris, dz: number) {
  const p = T.positions(), out = new Tris();
  for (let k = 0; k < p.length; k += 9) out.tri([p[k], p[k + 1], p[k + 2] - dz], [p[k + 3], p[k + 4], p[k + 5] - dz], [p[k + 6], p[k + 7], p[k + 8] - dz]);
  return out;
}

/** Rows that run down the plate mirror every cell once: reverse the winding back. */
function flipped(T: Tris) {
  const p = T.positions(), out = new Tris();
  for (let k = 0; k < p.length; k += 9) out.tri([p[k], p[k + 1], p[k + 2]], [p[k + 6], p[k + 7], p[k + 8]], [p[k + 3], p[k + 4], p[k + 5]]);
  return out;
}

/** Reflector cup: printed closed end down; on the lamp it covers the LED, open end to the wall. */
export function capTris(m: Hero, world = false, T = new Tris()) {
  const g = heroGrid(m.lamp);
  const top = g.L - 3 + g.capH;
  const at = world ? (x: number, y: number, z: number): V => [x, -y, top - z] : undefined;
  prism(T, circle(0, 0, g.capOut, 48), [], 0, 1.2, at);
  prism(T, circle(0, 0, g.capOut, 48), [circle(0, 0, g.capIn, 48)], 1.2, g.capH, at);
  return T;
}

/** Shelf packing on a 256 mm bed: [plate, x, y] per item, offsets from the bed centre. */
export function heroPlates(sizes: { w: number; h: number }[], bed = 236, gap = 8) {
  const plates: { items: { k: number; x: number; y: number; w: number; h: number }[]; rowY: number; rowH: number; x: number }[] = [];
  const order = sizes.map((s, k) => ({ ...s, k })).sort((a, b) => b.h - a.h);
  for (const s of order) {
    let p = plates.at(-1);
    if (p && p.x + s.w > bed) { p.rowY += p.rowH + gap; p.rowH = 0; p.x = 0; }
    if (!p || p.rowY + s.h > bed) { p = { items: [], rowY: 0, rowH: 0, x: 0 }; plates.push(p); }
    p.items.push({ k: s.k, x: p.x, y: p.rowY, w: s.w, h: s.h });
    p.x += s.w + gap;
    p.rowH = Math.max(p.rowH, s.h);
  }
  const place: [number, number, number][] = [];
  plates.forEach((p, n) => {
    const right = Math.max(...p.items.map((i) => i.x + i.w)), bottom = Math.max(...p.items.map((i) => i.y + i.h));
    for (const i of p.items) place[i.k] = [n, i.x + i.w / 2 - right / 2, bottom / 2 - (i.y + i.h / 2)];
  });
  return { place, count: plates.length };
}

export const heroNames = [...heroPanels, "05-Base", "06-Reflector"] as const;

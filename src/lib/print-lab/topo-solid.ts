// The solids of a relief map for the print files, with manifold-3d (run in scripts/topo-build.mjs, its own process).
// The terrain is one closed block cut to the map's outline (if it has one), then split into one part per filament at
// the layer where the colour changes, plus the heart. Each part goes to its own filament in the Bambu project, so the
// colours show as soon as it opens and the AMS changes filament only between bands (and on the heart's layers).
import type { CrossSection, Manifold, ManifoldToplevel } from "manifold-3d";
import { TOPO_OUT, type PaintModel } from "./model.ts";

export type TopoMesh = { positions: Float32Array; triangles: Uint32Array };
export type TopoPart = { name: string; filament: number; mesh: TopoMesh };

/** Heights for the cut-away points from their inside neighbours, so the land stays level up to the cut. */
function heights(g: PaintModel) {
  const W = g.nx + 1,
    H = g.ny + 1,
    ids = g.ids.slice();
  for (let pass = 0; pass < 3; pass++) {
    const next = ids.slice();
    for (let k = 0; k < ids.length; k++) {
      if (ids[k] !== TOPO_OUT) continue;
      const i = k % W;
      let best = -1;
      for (const n of [i > 0 ? k - 1 : -1, i < W - 1 ? k + 1 : -1, k >= W ? k - W : -1, k < W * (H - 1) ? k + W : -1])
        if (n >= 0 && ids[n] !== TOPO_OUT) best = Math.max(best, ids[n]);
      if (best >= 0) next[k] = best;
    }
    ids.set(next);
  }
  return Float32Array.from(ids, (v) => g.r.z[v === TOPO_OUT ? 0 : v]);
}

/** The full rectangle as one closed, indexed mesh: the terrain on top, four walls and a flat bottom (counter-clockwise outside). */
export function topoBlock(g: PaintModel): TopoMesh {
  const { nx, ny, w, h } = g,
    W = nx + 1,
    H = ny + 1,
    z = heights(g);
  const positions: number[] = [],
    triangles: number[] = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) positions.push((w * i) / nx, (h * (ny - j)) / ny, z[j * W + i]);
  for (let j = 1; j < H; j++)
    for (let i = 0; i < nx; i++) {
      const a = (j - 1) * W + i,
        b = a + 1,
        c = j * W + i,
        d = c + 1;
      // a b (north row) over c d; split along the flatter diagonal, as paintRelief does.
      if (Math.abs(z[a] - z[d]) < Math.abs(z[b] - z[c])) triangles.push(a, c, d, a, d, b);
      else triangles.push(b, a, c, b, c, d);
    }
  // The boundary counter-clockwise from above: south row west → east, east column south → north, and so on.
  const ring: number[] = [];
  for (let i = 0; i < nx; i++) ring.push(ny * W + i);
  for (let j = ny; j > 0; j--) ring.push(j * W + nx);
  for (let i = nx; i > 0; i--) ring.push(i);
  for (let j = 0; j < ny; j++) ring.push(j * W);
  const floor = positions.length / 3;
  for (const k of ring) positions.push(positions[k * 3], positions[k * 3 + 1], 0);
  const mid = positions.length / 3;
  positions.push(w / 2, h / 2, 0);
  ring.forEach((k, n) => {
    const m = (n + 1) % ring.length,
      A = floor + n,
      B = floor + m;
    triangles.push(A, B, ring[m], A, ring[m], k, mid, B, A);
  });
  return { positions: Float32Array.from(positions), triangles: Uint32Array.from(triangles) };
}

/**
 * Marching squares over the points that are kept: closed rings (map millimetres, y up) through the midpoints between
 * kept and cut-away points, so an outline is cut on 45° chamfers rather than in 0.5 mm steps. Every segment keeps the
 * land on its left: outer rings run counter-clockwise and holes clockwise, as manifold's Positive fill rule expects.
 * Points beyond the grid count as cut away; diagonal neighbours stay separate.
 */
export function topoContour(g: PaintModel): [number, number][][] {
  const { nx, ny, w, h, ids } = g,
    W = nx + 1;
  const kept = (i: number, j: number) => i >= 0 && j >= 0 && i <= nx && j <= ny && ids[j * W + i] !== TOPO_OUT;
  // Points on the doubled grid, so every midpoint has integer coordinates.
  const span = 2 * W + 8;
  const key = (x: number, y: number) => (y + 4) * span + (x + 4);
  const next = new Map<number, number>();
  // Corners: 8 north-west, 4 north-east, 2 south-east, 1 south-west. Midpoints of the cell's north, east, south and west sides.
  const table: Record<number, string[]> = {
    1: ["BL"],
    2: ["RB"],
    3: ["RL"],
    4: ["TR"],
    5: ["TR", "BL"],
    6: ["TB"],
    7: ["TL"],
    8: ["LT"],
    9: ["BT"],
    10: ["LT", "RB"],
    11: ["RT"],
    12: ["LR"],
    13: ["BR"],
    14: ["LB"],
  };
  for (let j = -1; j <= ny; j++)
    for (let i = -1; i <= nx; i++) {
      const c = (kept(i, j) ? 8 : 0) | (kept(i + 1, j) ? 4 : 0) | (kept(i + 1, j + 1) ? 2 : 0) | (kept(i, j + 1) ? 1 : 0);
      if (!c || c === 15) continue;
      const at: Record<string, number> = { T: key(2 * i + 1, 2 * j), R: key(2 * i + 2, 2 * j + 1), B: key(2 * i + 1, 2 * j + 2), L: key(2 * i, 2 * j + 1) };
      for (const [a, b] of table[c]) next.set(at[a], at[b]);
    }
  const rings: [number, number][][] = [],
    used = new Set<number>();
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const ring: [number, number][] = [];
    for (let at: number | undefined = start; at !== undefined && !used.has(at); at = next.get(at)) {
      used.add(at);
      const x = (at % span) - 4,
        y = Math.floor(at / span) - 4;
      ring.push([(w * x) / (2 * nx), h - (h * y) / (2 * ny)]);
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

const toManifold = (wasm: ManifoldToplevel, m: TopoMesh) => {
  const solid = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.triangles }));
  if (solid.status() !== "NoError") throw Error("geometry");
  return solid;
};
const toMesh = (m: Manifold): TopoMesh | null => {
  if (m.isEmpty() || !(m.volume() > 1e-6)) return null;
  const g = m.getMesh(),
    n = g.vertProperties.length / g.numProp,
    p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = g.vertProperties[i * g.numProp + k];
  return { positions: p, triangles: new Uint32Array(g.triVerts) };
};

/**
 * The printed parts, bottom band first: one per terrain filament that is used, then the heart. `whole` is the terrain
 * in one piece (for a slicer that takes one STL and filament changes by layer).
 */
export function topoParts(wasm: ManifoldToplevel, g: PaintModel) {
  const { r } = g;
  let terrain = toManifold(wasm, topoBlock(g));
  if (g.map?.outline) {
    const rings = topoContour(g);
    const shape: CrossSection = new wasm.CrossSection(rings).simplify(0.01);
    const prism = shape.extrude(r.z[r.z.length - 1] + 5).translate([0, 0, -1]);
    terrain = terrain.intersect(prism);
  }
  if (terrain.isEmpty()) throw Error("geometry");
  const whole = toMesh(terrain)!;
  // Cut at the top of the last layer of every band but the highest: each slicer layer then belongs to one band.
  const bands = r.bands.filter((b) => b.start <= g.peak);
  const parts: TopoPart[] = [];
  let rest = terrain;
  bands.forEach((b, i) => {
    let piece = rest;
    if (i < bands.length - 1) {
      const [above, below] = rest.splitByPlane([0, 0, 1], b.to);
      piece = below;
      rest = above;
    }
    const mesh = toMesh(piece);
    if (mesh) parts.push({ name: "Band " + (i + 1) + " " + b.hex.toUpperCase(), filament: r.bands.indexOf(b) + 1, mesh });
  });
  let heart: TopoMesh | null = null;
  if (g.heart) {
    const outline = new wasm.CrossSection([g.heart.points]);
    heart = toMesh(outline.extrude(g.heart.z1 - g.heart.z0).translate([0, 0, g.heart.z0]));
    if (!heart) throw Error("geometry");
    parts.push({ name: "Heart " + r.colors[3].toUpperCase(), filament: 4, mesh: heart });
  }
  return { parts, whole, heart };
}

/** Binary STL of an indexed mesh. */
export function topoStl(m: TopoMesh, label: string) {
  const count = m.triangles.length / 3,
    bytes = new Uint8Array(84 + count * 50),
    d = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode(label).subarray(0, 80));
  d.setUint32(80, count, true);
  const p = m.positions;
  for (let t = 0; t < count; t++) {
    const o = 84 + t * 50,
      [a, b, c] = [m.triangles[t * 3] * 3, m.triangles[t * 3 + 1] * 3, m.triangles[t * 3 + 2] * 3];
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2],
      vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      l = Math.hypot(nx, ny, nz) || 1;
    d.setFloat32(o, nx / l, true);
    d.setFloat32(o + 4, ny / l, true);
    d.setFloat32(o + 8, nz / l, true);
    [a, b, c].forEach((v, k) => {
      d.setFloat32(o + 12 + k * 12, p[v], true);
      d.setFloat32(o + 16 + k * 12, p[v + 1], true);
      d.setFloat32(o + 20 + k * 12, p[v + 2], true);
    });
  }
  return bytes;
}

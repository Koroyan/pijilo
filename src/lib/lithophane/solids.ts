import { clearance, type Layout } from "./engine.ts";

export type Vec = [number, number, number];
export type Facet = [Vec, Vec, Vec];
export type Surface = { count: number; facets: () => Generator<Facet> };

// A clipped triangular grid gives oblique edges and true through-holes. The two triangles
// sharing a cut always interpolate from the positive endpoint to keep their vertices identical.
export function flatSurface(g: Layout, field: Float32Array, preview = false): Surface {
  const factor = preview ? Math.min(1, 180 / Math.max(g.nx, g.ny)) : 1;
  const nx = Math.round(g.nx * factor),
    ny = Math.round(g.ny * factor);
  const size = (nx + 1) * (ny + 1);
  const dist = new Float32Array(size);
  const dx = g.width / nx,
    dy = g.height / ny;
  const epsilon = Math.min(dx, dy) * 0.015;
  let count = 0;
  // Zero is classified consistently. Avoid collapsed facets at exact grid intersections.
  for (let y = 0; y <= ny; y++)
    for (let x = 0; x <= nx; x++) {
      const d = clearance(g, dx * x, dy * y);
      dist[y * (nx + 1) + x] = d > 1e-8 ? Math.max(epsilon, d) : Math.min(-epsilon, d);
    }
  const costs = [0, 4, 6, 2];
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const i = y * (nx + 1) + x,
        k = i + nx + 1;
      const m = Number(dist[i + 1] > 0) + Number(dist[k] > 0);
      count += costs[m + Number(dist[i] > 0)] + costs[m + Number(dist[k + 1] > 0)];
    }
  type Node = { face: Vec; back: Vec; d: number };
  const node = (x: number, y: number, t: number, d: number): Node => ({ face: [x, y, t], back: [x, y, 0], d });
  const row = (y: number) =>
    Array.from({ length: nx + 1 }, (_, x) =>
      node(
        x * dx - g.width / 2,
        g.height / 2 - y * dy,
        field[Math.round((y * g.ny) / ny) * (g.nx + 1) + Math.round((x * g.nx) / nx)],
        dist[y * (nx + 1) + x],
      ),
    );
  function cut(a: Node, b: Node) {
    if (a.d < 0) [a, b] = [b, a];
    const t = a.d / (a.d - b.d);
    return node(a.face[0] + (b.face[0] - a.face[0]) * t, a.face[1] + (b.face[1] - a.face[1]) * t, g.rim, 0);
  }
  function* clip(a: Node, b: Node, c: Node): Generator<Facet> {
    const n = Number(a.d > 0) + Number(b.d > 0) + Number(c.d > 0);
    if (n === 0) return;
    if (n === 3) {
      yield [a.face, b.face, c.face];
      yield [c.back, b.back, a.back];
      return;
    }
    if (a.d > 0 === b.d > 0) [a, b, c] = [c, a, b];
    else if (a.d > 0 === c.d > 0) [a, b, c] = [b, c, a];
    const u = cut(a, b),
      v = cut(a, c);
    if (n === 1) {
      yield [a.face, u.face, v.face];
      yield [v.back, u.back, a.back];
      yield [v.face, u.face, u.back];
      yield [v.face, u.back, v.back];
    } else {
      yield [u.face, b.face, c.face];
      yield [u.face, c.face, v.face];
      yield [c.back, b.back, u.back];
      yield [v.back, c.back, u.back];
      yield [u.face, v.face, v.back];
      yield [u.face, v.back, u.back];
    }
  }
  function* facets(): Generator<Facet> {
    let upper = row(0);
    for (let y = 1; y <= ny; y++) {
      const lower = row(y);
      for (let x = 0; x < nx; x++) {
        yield* clip(lower[x], lower[x + 1], upper[x + 1]);
        yield* clip(lower[x], upper[x + 1], upper[x]);
      }
      upper = lower;
    }
  }
  return { count, facets };
}

export function joint(g: Layout) {
  if (!g.base) throw Error("Missing stand");
  const { opening, neck, stand, rise } = g.base;
  // One axis for both parts. The separate wooden base has a 2 mm deep annular seat.
  const light = opening / 2,
    inner = light + 2,
    outer = inner + 2.4;
  const grooveIn = inner - 0.3,
    grooveOut = outer + 0.3;
  const R = g.height / 2 - 2.4;
  const centre = neck + Math.sqrt(R * R - inner * inner);
  const outside = R + 2.4;
  const end = Math.PI - Math.asin(outer / outside);
  const insideEnd = Math.PI - Math.asin(inner / R);
  const baseRadius = stand / 2,
    seating = 2;
  const height = centre + outside;
  return {
    light,
    inner,
    outer,
    grooveIn,
    grooveOut,
    R,
    centre,
    outside,
    end,
    insideEnd,
    baseRadius,
    seating,
    height,
    assembled: height + rise - seating,
  };
}
type Joint = ReturnType<typeof joint>;
export function standProfile(g: Layout): [number, number][] {
  const { light, grooveIn, grooveOut, baseRadius: r, seating } = joint(g);
  const h = g.base!.rise;
  return [
    [light, h],
    [grooveIn, h],
    [grooveIn, h - seating],
    [grooveOut, h - seating],
    [grooveOut, h],
    [r - 1.4, h],
    [r - 0.4, h - 0.55],
    [r, h - 1.5],
    [r, 1.4],
    [r - 1, 0],
    [light, 0],
    [light, h],
  ];
}

function longitude(u: number) {
  const a = 2 * u - 1;
  return (Math.abs(a) <= 2 / 3 ? 0.75 * a : Math.sign(a) * (1.5 * Math.abs(a) - 0.5)) * Math.PI;
}
function ring(radius: number, z: number, n: number): Vec[] {
  return Array.from({ length: n }, (_, i) => [radius * Math.sin(longitude(i / n)), -radius * Math.cos(longitude(i / n)), z]);
}
function* revolved(rows: Iterable<Vec[]>): Generator<Facet> {
  let up: Vec[] | undefined;
  for (const down of rows) {
    if (up) {
      const n = Math.max(up.length, down.length);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        if (down.length > 1) yield [down[i], down[j], up.length === 1 ? up[0] : up[j]];
        if (up.length > 1) yield [down.length === 1 ? down[0] : down[i], up[j], up[i]];
      }
    }
    up = down;
  }
}
export function baseSurface(g: Layout): Surface {
  const profile = standProfile(g);
  const n = 360;
  return { count: (profile.length - 1) * n * 2, facets: () => revolved(profile.map(([r, z]) => ring(r, z, n))) };
}
export function globeVertex(g: Layout, field: Float32Array, j: Joint, u: number, v: number) {
  // Compress the plain rear hemisphere less densely than the portrait, using twice as many
  // samples on the front. Project from the viewing direction to avoid wrapping faces at the sides.
  const phi = v * j.end;
  const theta = longitude(u);
  const s = Math.sin(phi),
    z = Math.cos(phi);
  const x = s * Math.sin(theta),
    y = -s * Math.cos(theta);
  const visibility = Math.min(1, Math.max(0, (-y - 0.12) / 0.24));
  const fade = Math.min(1, (1 - v) * 24, Math.max(0, (z + 0.73) / 0.17), Math.max(0, (0.99 - z) / 0.07));
  const px = Math.min(g.nx, Math.max(0, (0.5 + x * 0.52) * g.nx));
  const py = Math.min(g.ny, Math.max(0, (0.55 - z * 0.58) * g.ny));
  const ix = Math.min(g.nx - 1, Math.floor(px)),
    iy = Math.min(g.ny - 1, Math.floor(py));
  const k = iy * (g.nx + 1) + ix,
    fx = px - ix,
    fy = py - iy;
  const t = (field[k] * (1 - fx) + field[k + 1] * fx) * (1 - fy) + (field[k + g.nx + 1] * (1 - fx) + field[k + g.nx + 2] * fx) * fy;
  const chalk = 1.82 + 0.075 * Math.sin(x * 59 + z * 13) * Math.cos(y * 77 - z * 49) + 0.06 * Math.cos(x * 42 - y * 62);
  const weight = visibility * visibility * (3 - 2 * visibility);
  // Retain a 2.4 mm reference band at the silhouette for the requested outside diameter.
  const silhouette = Math.min(1, Math.abs(y) * 8);
  const thickness = Math.min(j.outside / Math.max(1e-6, Math.abs(x)) - j.R, 2.4 + (chalk + (t - chalk) * weight - 2.4) * fade * silhouette);
  const radius = j.R + thickness;
  return { xyz: [x * radius, y * radius, j.centre + z * radius] as Vec, thickness };
}
// The shell runs from the outer pole to the collar, under its annular foot and back up
// the inside to the inner pole. The light opening stays clear right through the neck.
export function globeSurface(g: Layout, field: Float32Array, preview = false): Surface {
  const j = joint(g);
  const n = preview ? 300 : Math.min(1572, Math.ceil((Math.PI * g.height) / 0.31 / 12) * 12);
  const rows = preview ? 164 : Math.min(865, Math.ceil((j.end * j.outside) / 0.24));
  const inner = preview ? 48 : 100;
  function* paths() {
    yield [[0, 0, j.height]] as Vec[];
    for (let k = 1; k <= rows; k++) yield Array.from({ length: n }, (_, i) => globeVertex(g, field, j, i / n, k / rows).xyz);
    yield ring(j.outer, 0, n);
    yield ring(j.inner, 0, n);
    for (let k = inner; k > 0; k--) {
      const a = (k * j.insideEnd) / inner;
      yield ring(j.R * Math.sin(a), j.centre + j.R * Math.cos(a), n);
    }
    yield [[0, 0, j.centre + j.R]] as Vec[];
  }
  return { count: 2 * n * (rows + inner + 2), facets: () => revolved(paths()) };
}

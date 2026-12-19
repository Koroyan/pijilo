import type { Tris } from "./hero-mesh.ts";

type V = [number, number, number];

/**
 * Extrudes the solid cells of a grid between z0 and z1 as closed, outward-facing solids.
 *
 * Runs of solid cells along a line become one face, so a large picture stays small. Every
 * edge that lies on a line between two rows carries the break points of both rows, so faces
 * meet vertex to vertex (no T-junctions): each edge belongs to exactly two faces, except
 * where two cells touch only at a corner. `X` and `Y` are the cell boundaries (nx + 1 and
 * ny + 1 increasing values). With `columns` the runs go up the columns instead of along the
 * rows: better for tall, narrow strips.
 */
export function extrudeCells(T: Tris, nx: number, ny: number, solid: (i: number, j: number) => boolean,
  X: ArrayLike<number>, Y: ArrayLike<number>, z0: number, z1: number, columns = false) {
  // Work in (u, v): runs along u, one line per v. Columns swap the axes, which mirrors the
  // mesh, so the winding is reversed when the points are written.
  const nu = columns ? ny : nx, nv = columns ? nx : ny, U = columns ? Y : X, Vs = columns ? X : Y;
  const at = (u: number, v: number, z: number): V => columns ? [Vs[v], U[u], z] : [U[u], Vs[v], z];
  const tri = columns ? (a: V, b: V, c: V) => T.tri(a, c, b) : (a: V, b: V, c: V) => T.tri(a, b, c);
  const quad = (a: V, b: V, c: V, d: V) => { tri(a, b, c); tri(a, c, d); };
  const filled = (u: number, v: number) => columns ? solid(v, u) : solid(u, v);

  const runs: Int32Array[] = [];
  for (let v = 0; v < nv; v++) {
    const list: number[] = [];
    for (let u = 0; u < nu; u++) {
      if (!filled(u, v)) continue;
      const a = u;
      while (u + 1 < nu && filled(u + 1, v)) u++;
      list.push(a, u + 1);
    }
    runs.push(Int32Array.from(list));
  }
  const empty = new Int32Array(0);
  // Break points on the line below row v (between v - 1 and v), sorted and unique.
  const breaks = (v: number) => {
    const a = v > 0 ? runs[v - 1] : empty, b = v < nv ? runs[v] : empty, out: number[] = [];
    let i = 0, k = 0;
    while (i < a.length || k < b.length) {
      const next = k >= b.length || (i < a.length && a[i] <= b[k]) ? a[i++] : b[k++];
      if (out[out.length - 1] !== next) out.push(next);
    }
    return out;
  };
  // A walk along one row's runs: does the row cover the span that starts at u? Spans never
  // straddle a run boundary, and u only grows, so the walk stays linear.
  const walker = (list: Int32Array) => {
    let r = 0;
    return (u: number) => {
      while (r < list.length && list[r + 1] <= u) r += 2;
      return r < list.length && u >= list[r];
    };
  };
  // The break points strictly between a and b, with a and b at the ends. Runs come in order.
  const chain = (line: number[], from: { k: number }, a: number, b: number) => {
    while (from.k < line.length && line[from.k] <= a) from.k++;
    const out = [a];
    for (let k = from.k; k < line.length && line[k] < b; k++) out.push(line[k]);
    out.push(b);
    return out;
  };

  let below = breaks(0);
  for (let v = 0; v <= nv; v++) {
    const above = v < nv ? breaks(v + 1) : [];
    // Walls on the line under row v, between consecutive break points.
    const up = walker(v < nv ? runs[v] : empty), down = walker(v > 0 ? runs[v - 1] : empty);
    for (let k = 0; k + 1 < below.length; k++) {
      const p = below[k], q = below[k + 1], over = up(p), under = down(p);
      if (over === under) continue;
      if (over) quad(at(p, v, z0), at(q, v, z0), at(q, v, z1), at(p, v, z1));
      else quad(at(q, v, z0), at(p, v, z0), at(p, v, z1), at(q, v, z1));
    }
    if (v === nv) break;
    const list = runs[v], fromBelow = { k: 0 }, fromAbove = { k: 0 };
    for (let r = 0; r < list.length; r += 2) {
      const a = list[r], b = list[r + 1];
      const bottom = chain(below, fromBelow, a, b), top = chain(above, fromAbove, a, b);
      // Top and bottom: zip the two chains, counter-clockwise seen from above.
      let i = 0, k = 0;
      while (i < bottom.length - 1 || k < top.length - 1) {
        if (k === top.length - 1 || (i < bottom.length - 1 && bottom[i + 1] <= top[k + 1])) {
          tri(at(bottom[i], v, z1), at(bottom[i + 1], v, z1), at(top[k], v + 1, z1));
          tri(at(top[k], v + 1, z0), at(bottom[i + 1], v, z0), at(bottom[i], v, z0));
          i++;
        } else {
          tri(at(bottom[i], v, z1), at(top[k + 1], v + 1, z1), at(top[k], v + 1, z1));
          tri(at(top[k], v + 1, z0), at(top[k + 1], v + 1, z0), at(bottom[i], v, z0));
          k++;
        }
      }
      quad(at(a, v, z0), at(a, v, z1), at(a, v + 1, z1), at(a, v + 1, z0));
      quad(at(b, v, z0), at(b, v + 1, z0), at(b, v + 1, z1), at(b, v, z1));
    }
    below = above;
  }
  return T;
}

/** Edges used by other than two triangles (0 for a closed mesh without corner contacts). */
export function looseEdges(positions: Float32Array) {
  const count = new Map<string, number>();
  const key = (k: number) => positions[k].toFixed(4) + "," + positions[k + 1].toFixed(4) + "," + positions[k + 2].toFixed(4);
  for (let t = 0; t < positions.length; t += 9) {
    const p = [key(t), key(t + 3), key(t + 6)];
    for (let e = 0; e < 3; e++) {
      const a = p[e], b = p[(e + 1) % 3], id = a < b ? a + "|" + b : b + "|" + a;
      count.set(id, (count.get(id) ?? 0) + 1);
    }
  }
  let odd = 0, more = 0;
  for (const n of count.values()) if (n % 2) odd++; else if (n > 2) more++;
  return { odd, more };
}

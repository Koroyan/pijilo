import { point, indexAt, type Layout } from "./engine.ts";
import { flatSurface, globeSurface, baseSurface, type Surface } from "./solids.ts";

type Vec = [number, number, number];
type Point = (x: number, y: number, thickness?: number) => Vec;

// Build the high resolution face one strip at a time. The inside has a straight vertical
// profile: two triangles per column suffice. The end fans share its unsplit vertical edges.
export function stlInfo(g: Layout) {
  const columns = g.nx * g.copies;
  const count = columns * (2 * g.ny + 6) + (g.copies === 1 ? 2 * (g.ny + 1) : 0);
  return { columns, count, bytes: 84 + count * 50 };
}
export function* stl(g: Layout, p: Point) {
  const { columns: n, count } = stlInfo(g);
  yield* encode(count, { g, p, n });
}
function* encode(count: number, source: Surface | { g: Layout; p: Point; n: number }) {
  const header = new Uint8Array(84);
  header.set(new TextEncoder().encode("PIJILO Lithophane v1 | millimetres | Z up"));
  new DataView(header.buffer).setUint32(80, count, true);
  yield header;
  let chunk = new Uint8Array(50 * 8192),
    view = new DataView(chunk.buffer),
    cursor = 0,
    faces = 0;
  function vector(x: number, y: number, z: number) {
    view.setFloat32(cursor, x, true);
    view.setFloat32(cursor + 4, y, true);
    view.setFloat32(cursor + 8, z, true);
    cursor += 12;
  }
  function triangle(a: Vec, b: Vec, c: Vec) {
    const u = b[0] - a[0],
      v = b[1] - a[1],
      w = b[2] - a[2];
    const l = c[0] - a[0],
      m = c[1] - a[1],
      r = c[2] - a[2];
    const x = v * r - w * m,
      y = w * l - u * r,
      z = u * m - v * l;
    const length = Math.sqrt(x * x + y * y + z * z);
    if (!(length > 1e-10)) throw Error("Invalid facet");
    vector(x / length, y / length, z / length);
    vector(a[0], a[1], a[2]);
    vector(b[0], b[1], b[2]);
    vector(c[0], c[1], c[2]);
    cursor += 2;
    faces++;
  }
  function quad(a: Vec, b: Vec, c: Vec, d: Vec) {
    triangle(a, b, c);
    triangle(a, c, d);
  }
  function flush() {
    const data = chunk.subarray(0, cursor);
    cursor = 0;
    chunk = new Uint8Array(50 * 8192);
    view = new DataView(chunk.buffer);
    return data;
  }
  if ("facets" in source) {
    for (const [a, b, c] of source.facets()) {
      if (cursor + 50 > chunk.length) yield flush();
      triangle(a, b, c);
    }
  } else {
    const { g, p, n } = source;
    const { ny } = g;
    const row = (y: number) => Array.from({ length: n + 1 }, (_, x) => p(x, y));
    let lower = row(ny);
    for (let y = ny - 1; y >= 0; y--) {
      const upper = row(y);
      for (let x = 0; x < n; x++) {
        if (cursor + 100 > chunk.length) yield flush();
        quad(lower[x], lower[x + 1], upper[x + 1], upper[x]);
      }
      lower = upper;
    }
    for (let x = 0; x < n; x++) {
      if (cursor + 300 > chunk.length) yield flush();
      const a = p(x, ny, 0),
        b = p(x + 1, ny, 0),
        c = p(x + 1, 0, 0),
        d = p(x, 0, 0);
      quad(a, d, c, b);
      quad(lower[x], lower[x + 1], c, d);
      quad(p(x + 1, ny), p(x, ny), a, b);
    }
    if (g.copies === 1) {
      for (const x of [0, n]) {
        const base = p(x, ny, 0);
        for (let y = ny; y >= 0; y--) {
          if (cursor + 50 > chunk.length) yield flush();
          const a = p(x, y),
            b = y === 0 ? p(x, 0, 0) : p(x, y - 1);
          if (x === 0) triangle(base, a, b);
          else triangle(base, b, a);
        }
      }
    }
  }
  if (faces !== count) throw Error("Incomplete STL");
  if (cursor) yield flush();
}

export function printable(g: Layout, field: Float32Array, part: "model" | "base" = "model") {
  const surface =
    part === "base"
      ? baseSurface(g)
      : g.base
        ? globeSurface(g, field)
        : g.style === "flat" && (g.shape !== "rectangle" || g.hole)
          ? flatSurface(g, field)
          : null;
  if (surface) return { bytes: 84 + surface.count * 50, chunks: encode(surface.count, surface) };
  return { bytes: stlInfo(g).bytes, chunks: stl(g, (x, y, t) => point(g, x, y, t ?? field[indexAt(g, x, y)])) };
}

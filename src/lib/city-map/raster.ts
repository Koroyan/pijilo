/**
 * The ground of a city map as a label image: every pixel is one class (terrain, water, green, sand, road) or outside
 * the frame. Polygons and thick lines are filled by scanline (pixel centres), later classes over earlier ones, so the
 * classes never overlap. Contours trace each class back into polygons for the solids. Pure module: the browser
 * preview and the server's print build rasterise the same plan the same way (only the pixel size differs).
 */

export const OUT = 255;

export type Grid = {
  /** Pixels across and down. */
  nx: number;
  ny: number;
  /** Millimetres per pixel. */
  res: number;
  /** Model coordinates (mm) of the top-left corner of pixel (0, 0); rows run southwards. */
  x0: number;
  y0: number;
  data: Uint8Array;
};

export function makeGrid(w: number, h: number, res: number, fill = 0): Grid {
  const nx = Math.ceil(w / res),
    ny = Math.ceil(h / res);
  return { nx, ny, res, x0: -(nx * res) / 2, y0: (ny * res) / 2, data: new Uint8Array(nx * ny).fill(fill) };
}

/** Fills polygons (rings of flat x, y in mm; even-odd) with `value`, leaving pixels that hold `skip` alone. */
export function fillRings(g: Grid, rings: ArrayLike<number>[], value: number, skip = -1) {
  const edges: number[] = []; // x at row 0, dx per row, first row, last row
  let r0 = Infinity,
    r1 = -Infinity;
  for (const ring of rings) {
    const n = ring.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      // Rows are sampled at pixel centres: row r is at y = y0 - (r + 0.5) res.
      const ax = (ring[2 * j] - g.x0) / g.res,
        ay = (g.y0 - ring[2 * j + 1]) / g.res - 0.5,
        bx = (ring[2 * i] - g.x0) / g.res,
        by = (g.y0 - ring[2 * i + 1]) / g.res - 0.5;
      if (ay === by) continue;
      const top = Math.min(ay, by),
        bottom = Math.max(ay, by);
      const first = Math.max(0, Math.ceil(top)),
        last = Math.min(g.ny - 1, Math.ceil(bottom) - 1);
      if (first > last) continue;
      const slope = (bx - ax) / (by - ay);
      edges.push(ax + (first - ay) * slope, slope, first, last);
      r0 = Math.min(r0, first);
      r1 = Math.max(r1, last);
    }
  }
  if (!edges.length) return;
  // Bucket the edges by their first row; keep an active list while sweeping down.
  const count = edges.length / 4;
  const order = Array.from({ length: count }, (_, k) => k).sort((a, b) => edges[4 * a + 2] - edges[4 * b + 2]);
  let next = 0;
  let active: number[] = [];
  const xs: number[] = [];
  for (let r = r0; r <= r1; r++) {
    while (next < count && edges[4 * order[next] + 2] <= r) active.push(order[next++]);
    active = active.filter((k) => edges[4 * k + 3] >= r);
    xs.length = 0;
    for (const k of active) xs.push(edges[4 * k] + (r - edges[4 * k + 2]) * edges[4 * k + 1]);
    xs.sort((a, b) => a - b);
    const row = r * g.nx;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      // Pixel c is covered when its centre c + 0.5 lies in [xs[k], xs[k + 1]).
      const c0 = Math.max(0, Math.ceil(xs[k] - 0.5)),
        c1 = Math.min(g.nx - 1, Math.ceil(xs[k + 1] - 0.5) - 1);
      if (skip < 0) g.data.fill(value, row + c0, row + c1 + 1);
      else for (let c = c0; c <= c1; c++) if (g.data[row + c] !== skip) g.data[row + c] = value;
    }
  }
}

/** A polyline (flat x, y in mm) drawn `width` mm wide with round ends and joins, leaving pixels that hold `skip` alone. */
export function strokeLine(g: Grid, pts: ArrayLike<number>, width: number, value: number, skip = OUT) {
  const r = width / 2 / g.res;
  const n = pts.length / 2;
  for (let s = 0; s < Math.max(1, n - 1); s++) {
    const ax = (pts[2 * s] - g.x0) / g.res - 0.5,
      ay = (g.y0 - pts[2 * s + 1]) / g.res - 0.5;
    const e = Math.min(n - 1, s + 1);
    const bx = (pts[2 * e] - g.x0) / g.res - 0.5,
      by = (g.y0 - pts[2 * e + 1]) / g.res - 0.5;
    // The capsule around segment a-b, row by row: the x-interval of all points within r of the segment.
    const rowA = Math.max(0, Math.ceil(Math.min(ay, by) - r)),
      rowB = Math.min(g.ny - 1, Math.floor(Math.max(ay, by) + r));
    const dx = bx - ax,
      dy = by - ay,
      len2 = dx * dx + dy * dy;
    // The end caps and edge normals are constant across all rows.
    const ends = [[ax, ay], [bx, by]];
    const factor = len2 > 1e-12 ? r / Math.sqrt(len2) : 0;
    const sx = -dy * factor, sy = dx * factor;
    const quad = [
      [ax + sx, ay + sy],
      [bx + sx, by + sy],
      [bx - sx, by - sy],
      [ax - sx, ay - sy],
    ];
    for (let row = rowA; row <= rowB; row++) {
      let lo = Infinity,
        hi = -Infinity;
      for (const [cx, cy] of ends) {
        const d = r * r - (row - cy) ** 2;
        if (d >= 0) {
          const q = Math.sqrt(d);
          lo = Math.min(lo, cx - q);
          hi = Math.max(hi, cx + q);
        }
      }
      if (len2 > 1e-12) {
        // The band |cross| <= r·len between the two end normals, cut by this row: a convex quad.
        for (let k = 0; k < 4; k++) {
          const [px, py] = quad[k],
            [qx, qy] = quad[(k + 1) % 4];
          if ((py <= row && qy >= row) || (qy <= row && py >= row)) {
            const x = py === qy ? Math.min(px, qx) : px + ((row - py) * (qx - px)) / (qy - py);
            const x2 = py === qy ? Math.max(px, qx) : x;
            lo = Math.min(lo, x);
            hi = Math.max(hi, x2);
          }
        }
      }
      if (lo > hi) continue;
      const c0 = Math.max(0, Math.ceil(lo)),
        c1 = Math.min(g.nx - 1, Math.floor(hi));
      const base = row * g.nx;
      for (let c = c0; c <= c1; c++) if (g.data[base + c] !== skip) g.data[base + c] = value;
    }
  }
}

/**
 * Removes the parts of class `value` narrower than 2·radius + 1 pixels (morphological opening with a square), giving
 * them to `to`. Slivers a 0.4 mm nozzle cannot draw would otherwise leave holes in the top skin.
 */
export function openClass(g: Grid, value: number, radius: number, to: number) {
  const { nx, ny, data } = g;
  if (!data.includes(value)) return;
  const a = new Uint8Array(nx * ny),
    b = new Uint8Array(nx * ny);
  for (let i = 0; i < a.length; i++) a[i] = data[i] === value ? 1 : 0;
  // Separable erosion then dilation (running windows along rows, then columns).
  const pass = (src: Uint8Array, dst: Uint8Array, erode: boolean, horizontal: boolean) => {
    const lines = horizontal ? ny : nx,
      len = horizontal ? nx : ny;
    const at = (line: number, k: number) => (horizontal ? line * nx + k : k * nx + line);
    const near = new Int32Array(len);
    for (let line = 0; line < lines; line++) {
      // Distance to the nearest 0 (erode) or 1 (dilate) on either side, by two sweeps.
      let last = -1e9;
      for (let k = 0; k < len; k++) {
        if (src[at(line, k)] === (erode ? 0 : 1)) last = k;
        near[k] = k - last;
      }
      last = 1e9;
      for (let k = len - 1; k >= 0; k--) {
        if (src[at(line, k)] === (erode ? 0 : 1)) last = k;
        near[k] = Math.min(near[k], last - k);
      }
      for (let k = 0; k < len; k++) dst[at(line, k)] = erode ? (near[k] > radius ? 1 : 0) : near[k] <= radius ? 1 : 0;
    }
  };
  pass(a, b, true, true);
  pass(b, a, true, false);
  pass(a, b, false, true);
  pass(b, a, false, false);
  for (let i = 0; i < a.length; i++) if (data[i] === value && !a[i]) data[i] = to;
}

/**
 * The outlines of the pixels holding `value`, as closed rings in mm (flat x, y). Marching squares through the pixel
 * centres, so edges cut corners at 45°; diagonal neighbours join. Even-odd nesting gives the holes.
 */
export function contours(g: Grid, value: number): number[][] {
  const { nx, ny, data, res, x0, y0 } = g;
  if (!data.includes(value)) return [];
  const inside = (c: number, r: number) => c >= 0 && r >= 0 && c < nx && r < ny && data[r * nx + c] === value;
  // Cell (c, r) spans pixel centres (c-1…c, r-1…r) for c in 0…nx, r in 0…ny (a ring of empty cells pads the edge).
  // Edge points: horizontal edge between centres (c-1, r) and (c, r) → id 2·(r·W + c); vertical between (c, r-1)
  // and (c, r) → id 2·(r·W + c) + 1, with W = nx + 1.
  const W = nx + 1;
  const nextOf = new Map<number, number>();
  const link = (a: number, b: number) => nextOf.set(a, b);
  for (let r = 0; r <= ny; r++)
    for (let c = 0; c <= nx; c++) {
      const tl = inside(c - 1, r - 1),
        tr = inside(c, r - 1),
        br = inside(c, r),
        bl = inside(c - 1, r);
      const k = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
      if (k === 0 || k === 15) continue;
      const top = 2 * ((r - 1) * W + c),
        bottom = 2 * (r * W + c),
        left = 2 * (r * W + (c - 1)) + 1,
        right = 2 * (r * W + c) + 1;
      // Each segment runs with the inside on its left (in image coordinates, rows down).
      switch (k) {
        case 1: link(bottom, left); break;
        case 2: link(right, bottom); break;
        case 3: link(right, left); break;
        case 4: link(top, right); break;
        case 5: link(top, left); link(bottom, right); break;
        case 6: link(top, bottom); break;
        case 7: link(top, left); break;
        case 8: link(left, top); break;
        case 9: link(bottom, top); break;
        case 10: link(left, bottom); link(right, top); break;
        case 11: link(right, top); break;
        case 12: link(left, right); break;
        case 13: link(bottom, right); break;
        case 14: link(left, bottom); break;
      }
    }
  const point = (id: number): [number, number] => {
    const v = id & 1,
      cell = id >> 1,
      r = Math.floor(cell / W),
      c = cell - r * W;
    // Pixel centre (c, r) is at x0 + (c + 0.5) res, y0 - (r + 0.5) res.
    const px = v ? c + 0.5 : c,
      py = v ? r : r + 0.5;
    return [x0 + px * res, y0 - py * res];
  };
  const rings: number[][] = [];
  for (const start of nextOf.keys()) {
    if (!nextOf.has(start)) continue;
    const ring: number[] = [];
    let id = start;
    let px = NaN,
      py = NaN,
      dirx = NaN,
      diry = NaN;
    for (let guard = 0; guard < 1e8; guard++) {
      const nxt = nextOf.get(id);
      if (nxt === undefined) break;
      nextOf.delete(id);
      const [x, y] = point(id);
      // Drop points in the middle of a straight run.
      if (ring.length >= 2) {
        const ddx = x - px,
          ddy = y - py;
        if (Math.abs(ddx * diry - ddy * dirx) < 1e-9 && ddx * dirx + ddy * diry > 0) {
          ring[ring.length - 2] = x;
          ring[ring.length - 1] = y;
          px = x;
          py = y;
          id = nxt;
          continue;
        }
      }
      if (ring.length >= 2) {
        dirx = x - ring[ring.length - 2];
        diry = y - ring[ring.length - 1];
      }
      ring.push(x, y);
      px = x;
      py = y;
      id = nxt;
      if (id === start) break;
    }
    if (ring.length >= 6) rings.push(ring);
  }
  return rings;
}

/** Pixel counts per class (a quick look at what a map holds). */
export function census(g: Grid) {
  const n = new Map<number, number>();
  for (const v of g.data) n.set(v, (n.get(v) ?? 0) + 1);
  return n;
}

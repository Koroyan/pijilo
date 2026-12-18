/**
 * What a city map is made of, read from open data: OpenMapTiles vector tiles (OpenFreeMap: water, parks, sand, roads,
 * buildings with heights; © OpenStreetMap contributors), Overture Maps buildings with their parts and roof shapes
 * (through our server, z14 only; where a tile is missing the base map's buildings stand in) and Terrarium elevation
 * tiles (AWS Terrain Tiles). Fetching is injected (the browser loads tiles itself; tests pass their own), so this
 * module is pure.
 *
 * `loadCity` keeps everything in ground metres around the centre (x east, y north) for a square of `span` metres,
 * whatever the frame: changing the shape, size or road detail needs no new download. `cityPlan` turns it into the
 * model's millimetres for one spec; the plan is what an order carries and what the solids are built from.
 */
import { polygons, readTile, type MvtValue } from "./mvt.ts";
import { ROOFS, type BuildingTile, type RoofCode } from "./overture.ts";
import { frameSize, metresPerMm, type CityRoads, type CitySpec } from "./spec.ts";

export type CityIO = {
  /** Raw MVT bytes of a vector tile (null if the tile does not exist). */
  vector: (z: number, x: number, y: number) => Promise<Uint8Array | null>;
  /** Elevations of a 256 × 256 Terrarium tile in metres, row by row. */
  terrain: (z: number, x: number, y: number) => Promise<Float32Array>;
  /** Overture's 3D buildings of a z14 tile (null or a rejection: use the vector tile's buildings). */
  buildings?: (x: number, y: number) => Promise<BuildingTile | null>;
};

/** The 3D shape of a building beyond its outline (Overture buildings only). */
export type BuildingShape = {
  /** Height where it starts (m): a part standing on another, or a bridge between buildings. */
  b?: number;
  /** Roof shape, roof height (m), the bearing a single slope faces (°) and 1 if the ridge runs across the building. */
  r?: RoofCode;
  rh?: number;
  rd?: number;
  ro?: 1;
  /** 1: a building part; 2: an outline whose parts carry the shape (only what they leave uncovered prints). */
  k?: 1 | 2;
};

type Ring = number[]; // flat x, y
type Line = { kind: string; pts: number[] };
export type CitySource = {
  lat: number;
  lon: number;
  span: number;
  /** Ground metres; polygons are lists of rings (first the outline, then its holes). */
  water: Ring[][];
  waterLines: Line[];
  green: Ring[][];
  sand: Ring[][];
  roads: Line[];
  buildings: ({ h: number; rings: Ring[] } & BuildingShape)[];
  /** Elevation in metres on a square grid over the span, north row first. */
  dem: { n: number; step: number; z: Float32Array };
  zoom: number;
};

export type PlanLine = { w: number; p: number[] };
export type PlanBuilding = { h: number; p: number[][] } & BuildingShape;
/** One order's map in model millimetres (centre 0, 0, north +y), clipped to the frame. */
export type CityPlan = {
  v: 1;
  w: number;
  h: number;
  /** Ground metres per millimetre. */
  scale: number;
  water: number[][][];
  waterLines: PlanLine[];
  green: number[][][];
  sand: number[][][];
  roads: PlanLine[];
  buildings: PlanBuilding[];
  /** Elevation in decimetres at (nx + 1) × (ny + 1) points over the frame, north row first. */
  dem: { nx: number; ny: number; z: number[] };
};

const R = 6378137;
const WORLD = 2 * Math.PI * R;

/** Road classes: real width (m), narrowest printed width (mm), and the detail level that shows them. */
const roadClass: Record<string, [number, number, number]> = {
  motorway: [14, 0.9, 0],
  trunk: [13, 0.9, 0],
  primary: [12, 0.8, 0],
  secondary: [10, 0.7, 0],
  tertiary: [9, 0.65, 0],
  rail: [3, 0.45, 0],
  minor: [7, 0.55, 1],
  service: [4, 0.5, 1],
  raceway: [7, 0.55, 1],
  busway: [7, 0.55, 1],
  track: [3.5, 0.45, 2],
  path: [2.5, 0.45, 2],
};
const railKinds = new Set(["rail", "light_rail", "narrow_gauge", "funicular", "monorail", "preserved"]);
const pathSkip = new Set(["corridor", "platform", "elevator", "escalator"]);
const greenCover = new Set(["wood", "grass", "wetland"]);
const greenUse = new Set(["cemetery", "park", "garden", "grass"]);
const waterSkip = new Set(["swimming_pool"]);
const levelOf: Record<CityRoads, number> = { main: 0, all: 1, paths: 2 };

/** Sutherland–Hodgman: a ring clipped to the box [x0, x1] × [y0, y1] (flat x, y). */
function clipRing(ring: Ring, x0: number, y0: number, x1: number, y1: number): Ring {
  // Most features in a detail view are wholly outside the selection. Also
  // avoid four copies of each footprint already inside the clipping box.
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    left = Math.min(left, ring[i]);
    right = Math.max(right, ring[i]);
    bottom = Math.min(bottom, ring[i + 1]);
    top = Math.max(top, ring[i + 1]);
  }
  if (right <= x0 || left >= x1 || top <= y0 || bottom >= y1) return [];
  if (left >= x0 && right <= x1 && bottom >= y0 && top <= y1) return ring;
  let pts = ring;
  const edges: [number, number, boolean][] = [
    [0, x0, true],
    [0, x1, false],
    [1, y0, true],
    [1, y1, false],
  ];
  for (const [axis, v, low] of edges) {
    const n = pts.length / 2;
    if (!n) break;
    const out: number[] = [];
    const inside = (k: number) => (low ? pts[2 * k + axis] >= v : pts[2 * k + axis] <= v);
    for (let i = 0; i < n; i++) {
      const j = (i + n - 1) % n;
      const a = inside(j),
        b = inside(i);
      if (a !== b) {
        const t = (v - pts[2 * j + axis]) / (pts[2 * i + axis] - pts[2 * j + axis]);
        const x = pts[2 * j] + t * (pts[2 * i] - pts[2 * j]),
          y = pts[2 * j + 1] + t * (pts[2 * i + 1] - pts[2 * j + 1]);
        out.push(axis === 0 ? v : x, axis === 1 ? v : y);
      }
      if (b) out.push(pts[2 * i], pts[2 * i + 1]);
    }
    pts = out;
  }
  return pts.length >= 6 ? pts : [];
}

/** A polyline cut to the box (Liang–Barsky per segment): the runs inside it. */
function clipLine(pts: number[], x0: number, y0: number, x1: number, y1: number): number[][] {
  const runs: number[][] = [];
  let run: number[] = [];
  const n = pts.length / 2;
  const flush = () => {
    if (run.length >= 4) runs.push(run);
    run = [];
  };
  for (let i = 0; i + 1 < n; i++) {
    const ax = pts[2 * i],
      ay = pts[2 * i + 1],
      dx = pts[2 * i + 2] - ax,
      dy = pts[2 * i + 3] - ay;
    let t0 = 0,
      t1 = 1;
    let inside = true;
    for (const [p, q] of [
      [-dx, ax - x0],
      [dx, x1 - ax],
      [-dy, ay - y0],
      [dy, y1 - ay],
    ]) {
      if (p === 0) {
        if (q < 0) inside = false;
        continue;
      }
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
    if (!inside || t0 > t1) {
      flush();
      continue;
    }
    const sx = ax + t0 * dx,
      sy = ay + t0 * dy;
    if (!run.length || t0 > 0) {
      flush();
      run.push(sx, sy);
    }
    run.push(ax + t1 * dx, ay + t1 * dy);
    if (t1 < 1) flush();
  }
  flush();
  return runs;
}

const area = (r: Ring) => {
  let a = 0;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) a += r[2 * j] * r[2 * i + 1] - r[2 * i] * r[2 * j + 1];
  return a / 2;
};

/** Tiles at zoom z covering the ground square of half-size `half` metres around the centre (mercator units). */
function cover(lat: number, lon: number, half: number, z: number) {
  const n = 2 ** z;
  const cos = Math.cos((lat * Math.PI) / 180);
  const u = (lon + 180) / 360,
    rad = (lat * Math.PI) / 180,
    v = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
  const du = half / cos / WORLD;
  const x0 = Math.floor((u - du) * n),
    x1 = Math.floor((u + du) * n),
    y0 = Math.max(0, Math.floor((v - du) * n)),
    y1 = Math.min(n - 1, Math.floor((v + du) * n));
  return { u, v, cos, x0, x1, y0, y1, n };
}

/** The shape fields of an Overture building, checked (the tile came over the network). */
function shapeOf(t: Record<string, unknown>): { h: number } & BuildingShape {
  const num = (v: unknown, min: number, max: number) => (typeof v === "number" && v >= min && v <= max ? v : undefined);
  const out: { h: number } & BuildingShape = { h: 5 };
  const base = num(t.b, 0.1, 999) ?? 0,
    floors = num(t.f, 1, 300),
    rh = num(t.rh, 0.1, 300);
  const r = ROOFS.includes(t.r as RoofCode) ? (t.r as RoofCode) : undefined;
  // Mapped heights are to the top of the roof; floors count the walls only.
  out.h = num(t.h, 0.5, 1000) ?? (floors ? base + floors * 3 + (r && rh ? rh : 0) : base + 5);
  out.h = Math.min(1000, Math.max(1, out.h));
  if (base && base < out.h - 0.5) out.b = base;
  if (r) {
    out.r = r;
    if (rh) out.rh = Math.min(rh, out.h - base);
    const rd = num(t.rd, 0, 360);
    if (r === "s" && rd !== undefined) out.rd = rd;
    if (t.ro === 1) out.ro = 1;
  }
  if (t.k === 1 || t.k === 2) out.k = t.k;
  return out;
}

/** Prefer mapped metres, then the tile's computed height, then a floor estimate. */
function buildingHeight(props: Record<string, MvtValue>) {
  const metres = (value: MvtValue) => {
    if (typeof value === "number") return value;
    if (typeof value !== "string") return 0;
    const match = /^\s*(\d+(?:[.,]\d+)?)\s*(m|ft|feet|')?\s*$/i.exec(value);
    if (!match) return 0;
    return Number(match[1].replace(",", ".")) * (match[2] && match[2].toLowerCase() !== "m" ? 0.3048 : 1);
  };
  for (const h of [metres(props.height), metres(props.render_height), Number(props["building:levels"] ?? props.levels) * 3]) {
    if (Number.isFinite(h) && h > 0) return Math.min(1000, Math.max(1, h));
  }
  return 5;
}

export const vectorZoom = (span: number) => span <= 4200 ? 14 : span <= 14500 ? 13 : Math.max(8, Math.floor(Math.log2(64000000 / span)));

/** Downloads and decodes everything inside the square of `span` metres around (lat, lon). */
export async function loadCity(
  frame: Pick<CitySpec, "lat" | "lon" | "span">,
  io: CityIO,
  progress?: (done: number, total: number) => void,
): Promise<CitySource> {
  const { lat, lon, span } = frame;
  const half = span / 2 + span * 0.04;
  // District outlines can cover a whole city. Bound tile count even near the poles.
  let z = vectorZoom(span);
  let c = cover(lat, lon, half, z);
  while (z > 6 && (c.x1-c.x0+1)*(c.y1-c.y0+1) > (z === 13 ? 25 : 16)) c = cover(lat, lon, half, --z);
  const list: [number, number][] = [];
  for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) list.push([x, y]);
  // Elevation: about one sample per 1 % of the span, from a zoom that has that detail, 16 tiles at most.
  const step = span / 200;
  let tz = Math.max(8, Math.min(14, Math.ceil(Math.log2((WORLD * c.cos) / (256 * step)))));
  const tcount = (zz: number) => {
    const t = cover(lat, lon, half, zz);
    return (t.x1 - t.x0 + 1) * (t.y1 - t.y0 + 1);
  };
  while (tz > 6 && tcount(tz) > 16) tz--;
  const tc = cover(lat, lon, half, tz);
  const tlist: [number, number][] = [];
  for (let y = tc.y0; y <= tc.y1; y++) for (let x = tc.x0; x <= tc.x1; x++) tlist.push([x, y]);
  // Overture's tiles share the z14 grid with the base map's.
  const extra = z === 14 && io.buildings ? list : [];
  const total = list.length + tlist.length + extra.length;
  let done = 0;
  const tick = <T>(p: Promise<T>) =>
    p.then((v) => {
      progress?.(++done, total);
      return v;
    });
  const [vectors, terrains, shapes] = await Promise.all([
    Promise.all(list.map(([x, y]) => tick(io.vector(z, ((x % c.n) + c.n) % c.n, y)))),
    Promise.all(tlist.map(([x, y]) => tick(io.terrain(tz, ((x % tc.n) + tc.n) % tc.n, y)))),
    // A building tile that fails falls back to the base map's buildings: never a reason to fail the map.
    Promise.all(extra.map(([x, y]) => tick(io.buildings!(((x % c.n) + c.n) % c.n, y).catch(() => null)))),
  ]);

  const out: CitySource = { lat, lon, span, water: [], waterLines: [], green: [], sand: [], roads: [], buildings: [], dem: { n: 0, step: 0, z: new Float32Array() }, zoom: z };
  const lim = half;
  // Give browser input and loading indicators time between dense tiles.
  let yieldAt = performance.now() + 12;
  for (let k = 0; k < list.length; k++) {
    if (performance.now() >= yieldAt) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      yieldAt = performance.now() + 12;
    }
    const bytes = vectors[k];
    const [tx, ty] = list[k];
    const got = shapes[k];
    const shaped = got && Array.isArray(got.f) && Number.isInteger(got.e) && got.e >= 256 ? got : null;
    const layers = bytes ? readTile(bytes, ["water", "waterway", "landcover", "landuse", "transportation", ...(shaped ? [] : ["building"])]) : {};
    const sources: { name: string; extent: number; features: { type: number; props: Record<string, MvtValue>; geometry: [number, number][][] }[] }[] =
      Object.values(layers);
    if (shaped) sources.push({ name: "overture", extent: shaped.e, features: [] });
    for (const layer of sources) {
      const e = layer.extent;
      // Tile units → ground metres around the centre (mercator scaled by cos(lat)).
      const toX = (px: number) => ((tx + px / e) / c.n - c.u) * WORLD * c.cos,
        toY = (py: number) => -((ty + py / e) / c.n - c.v) * WORLD * c.cos;
      // Clip once in tile coordinates to the intersection of the selection
      // and the unbuffered tile. Adjacent tiles share the same edge.
      const units = (c.n * e) / (WORLD * c.cos);
      const cx = (c.u * c.n - tx) * e, cy = (c.v * c.n - ty) * e;
      const x0 = Math.max(0, cx - lim * units), x1 = Math.min(e, cx + lim * units);
      const y0 = Math.max(0, cy - lim * units), y1 = Math.min(e, cy + lim * units);
      const ring = (r: [number, number][]) => {
        const flat: number[] = [];
        for (const [x, y] of r) flat.push(x, y);
        const clipped = clipRing(flat, x0, y0, x1, y1);
        for (let i = 0; i < clipped.length; i += 2) {
          clipped[i] = toX(clipped[i]);
          clipped[i + 1] = toY(clipped[i + 1]);
        }
        return clipped;
      };
      const line = (l: [number, number][]) => {
        const m: number[] = [];
        for (const [px, py] of l) m.push(toX(px), toY(py));
        // Lines keep their buffer: the overlap is drawn twice, which changes nothing.
        return clipLine(m, Math.max(-lim, toX(-64)), Math.max(-lim, toY(e + 64)), Math.min(lim, toX(e + 64)), Math.min(lim, toY(-64)));
      };
      const polys = (f: (typeof layer.features)[number]) =>
        polygons(f.geometry)
          .map((p) => p.map(ring))
          .filter((p) => p[0].length && Math.abs(area(p[0])) > (span <= 300 ? 0.08 : 1))
          .map((p) => p.filter((r) => r.length));
      if (layer.name === "overture" && shaped) {
        for (const t of shaped.f) {
          if (!Array.isArray(t?.p) || !t.p.length || t.p.length > 5000) continue;
          const rings: [number, number][][] = [];
          for (const r of t.p) {
            if (!Array.isArray(r) || r.length < 6 || r.length % 2) break;
            const pts: [number, number][] = [];
            for (let i = 0; i < r.length; i += 2) if (Number.isFinite(r[i]) && Number.isFinite(r[i + 1])) pts.push([r[i], r[i + 1]]);
            rings.push(pts);
          }
          if (rings.length !== t.p.length) continue;
          const shape = shapeOf(t as unknown as Record<string, unknown>);
          for (const p of polys({ type: 3, props: {}, geometry: rings })) out.buildings.push({ ...shape, rings: p });
        }
        continue;
      }
      for (const f of layer.features) {
        const cls = String(f.props.class ?? ""),
          sub = String(f.props.subclass ?? ""),
          brunnel = String(f.props.brunnel ?? "");
        if (layer.name === "building") {
          // hide_3d marks the parent outline when individual building
          // parts supply the roofline. Some tiles encode false as "0".
          if (f.type !== 3 || /^(1|yes|true)$/i.test(String(f.props.hide_3d))) continue;
          const h = buildingHeight(f.props);
          for (const p of polys(f)) out.buildings.push({ h, rings: p });
        } else if (layer.name === "water") {
          if (f.type !== 3 || waterSkip.has(cls) || brunnel === "tunnel") continue;
          out.water.push(...polys(f));
        } else if (layer.name === "landcover") {
          if (f.type !== 3) continue;
          if (greenCover.has(cls)) out.green.push(...polys(f));
          else if (cls === "sand") out.sand.push(...polys(f));
        } else if (layer.name === "landuse") {
          if (f.type === 3 && greenUse.has(cls)) out.green.push(...polys(f));
        } else if (layer.name === "waterway") {
          if (f.type !== 2 || brunnel === "tunnel" || !["river", "canal", "stream"].includes(cls)) continue;
          for (const l of f.geometry) for (const pts of line(l)) out.waterLines.push({ kind: cls, pts });
        } else if (layer.name === "transportation") {
          if (f.type !== 2 || brunnel === "tunnel") continue;
          let kind = cls;
          if (cls === "rail" || cls === "transit") {
            if (!railKinds.has(sub)) continue;
            kind = "rail";
          } else if (cls === "path" && pathSkip.has(sub)) continue;
          if (!roadClass[kind]) continue;
          for (const l of f.geometry) for (const pts of line(l)) out.roads.push({ kind, pts });
        }
      }
    }
  }

  // Elevation on a 201 × 201 grid over the square, bilinear from the Terrarium tiles, then lightly smoothed.
  const N = 200,
    dstep = (2 * half) / N;
  const tn = tc.n * 256;
  const tcols = tc.x1 - tc.x0 + 1;
  const sample = (gx: number, gy: number) => {
    // Clamp before addressing a tile so a sample just outside the loaded
    // grid never wraps to the opposite edge of the nearest elevation tile.
    gx = Math.max(tc.x0 * 256, Math.min((tc.x1 + 1) * 256 - 1, Math.floor(gx)));
    gy = Math.max(tc.y0 * 256, Math.min((tc.y1 + 1) * 256 - 1, Math.floor(gy)));
    const tx = Math.floor(gx / 256),
      ty = Math.floor(gy / 256);
    const t = terrains[(ty - tc.y0) * tcols + tx - tc.x0];
    const px = gx - tx * 256, py = gy - ty * 256;
    return t ? t[py * 256 + px] : 0;
  };
  const raw = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const mx = -half + i * dstep,
        my = half - j * dstep;
      const gx = (tc.u + mx / c.cos / WORLD) * tn - 0.5,
        gy = (tc.v - my / c.cos / WORLD) * tn - 0.5;
      const fx = Math.floor(gx),
        fy = Math.floor(gy),
        a = gx - fx,
        b = gy - fy;
      raw[j * (N + 1) + i] =
        (sample(fx, fy) * (1 - a) + sample(fx + 1, fy) * a) * (1 - b) + (sample(fx, fy + 1) * (1 - a) + sample(fx + 1, fy + 1) * a) * b;
    }
  out.dem = { n: N, step: dstep, z: smooth(raw, N + 1, 2) };
  return out;
}

/** Passes of a 1-2-1 blur: removes pixel noise and terrace steps from the elevation tiles. */
function smooth(src: Float32Array, n: number, passes: number) {
  let a = src;
  for (let p = 0; p < passes; p++) {
    const b = new Float32Array(a.length);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        let sum = 0,
          w = 0;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const ii = i + di,
              jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
            const k = (di ? 1 : 2) * (dj ? 1 : 2);
            sum += a[jj * n + ii] * k;
            w += k;
          }
        b[j * n + i] = sum / w;
      }
    a = b;
  }
  return a;
}

const q = (v: number) => Math.round(v * 100) / 100;

/** Douglas–Peucker on a flat open polyline or ring (tolerance in the same units). */
function simplify(pts: number[], tol: number, closed: boolean): number[] {
  const n = pts.length / 2;
  if (n <= (closed ? 4 : 2)) return pts;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  if (closed) {
    // Split a ring at its farthest point from the first so both halves are open runs.
    let far = 0,
      best = -1;
    for (let i = 1; i < n; i++) {
      const d = (pts[2 * i] - pts[0]) ** 2 + (pts[2 * i + 1] - pts[1]) ** 2;
      if (d > best) {
        best = d;
        far = i;
      }
    }
    keep[far] = 1;
    stack.length = 0;
    stack.push([0, far], [far, n - 1]);
  }
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = pts[2 * a],
      ay = pts[2 * a + 1],
      bx = pts[2 * b],
      by = pts[2 * b + 1];
    const dx = bx - ax,
      dy = by - ay,
      len = Math.hypot(dx, dy) || 1e-12;
    let far = -1,
      best = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[2 * i] - ax) * dy - (pts[2 * i + 1] - ay) * dx) / len;
      if (d > best) {
        best = d;
        far = i;
      }
    }
    if (far >= 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[2 * i], pts[2 * i + 1]);
  return out;
}

/** The order's plan: the source in model millimetres for this spec's frame, scale and road detail. */
export function cityPlan(src: CitySource, spec: Pick<CitySpec, "span" | "size" | "shape" | "outline" | "roads">): CityPlan {
  const { w, h } = frameSize(spec);
  const scale = metresPerMm(spec);
  const m = 1.5;
  const x0 = -w / 2 - m,
    x1 = w / 2 + m,
    y0 = -h / 2 - m,
    y1 = h / 2 + m;
  const mm = (r: Ring) => r.map((v) => v / scale);
  const tol = scale <= 2 ? 0.01 : scale > 50 ? 0.14 : 0.03;
  const poly = (list: Ring[][]) =>
    list
      .map((p) =>
        p
          .map((r) => simplify(clipRing(mm(r), x0, y0, x1, y1), tol, true).map(q))
          .filter((r) => r.length >= 6),
      )
      .filter((p) => p.length && Math.abs(area(p[0])) > 0.04);
  const lines = (list: Line[], width: (kind: string) => number | null) => {
    const out: PlanLine[] = [];
    for (const l of list) {
      const wd = width(l.kind);
      if (wd === null) continue;
      for (const run of clipLine(mm(l.pts), x0 - 2, y0 - 2, x1 + 2, y1 + 2)) out.push({ w: q(wd), p: simplify(run, tol, false).map(q) });
    }
    return out;
  };
  const level = levelOf[spec.roads];
  // Only roads that can remain separate at the print scale. Keep major
  // roads visible even on a whole-city outline.
  const minRoad = scale > 140 ? 12 : scale > 80 ? 10 : scale > 45 ? 7 : 0;
  const roads = lines(src.roads, (kind) => {
    const [real, min, lv] = roadClass[kind];
    return lv > level || real < minRoad ? null : Math.min(4, Math.max(min, real / scale));
  });
  // Main roads last, so they are drawn over side streets where they cross.
  const rank = (wd: number) => wd;
  roads.sort((a, b) => rank(a.w) - rank(b.w));
  // Water polygons already carry the actual banks. Keep centreline
  // strokes within the same printable width limit enforced by readPlan.
  const waterLines = lines(src.waterLines, (kind) => {
    if (kind === "river") return Math.min(4, Math.max(0.9, 25 / scale));
    if (kind === "canal") return Math.min(4, Math.max(0.7, 12 / scale));
    return scale <= 9 ? 0.5 : null;
  });
  const buildings: PlanBuilding[] = [];
  for (const b of src.buildings) {
    const rings = b.rings.map((r) => simplify(clipRing(mm(r), -w / 2, -h / 2, w / 2, h / 2), tol, true).map(q)).filter((r) => r.length >= 6);
    // Too small to print as a block of its own.
    if (!rings.length || Math.abs(area(rings[0])) < 0.3) continue;
    const { rings: _, ...shape } = b;
    buildings.push({ ...shape, p: rings });
  }
  // Elevation over the frame at 1 mm spacing (at most 200 cells a side), bilinear from the source grid.
  const nx = Math.max(10, Math.min(200, Math.round(w))),
    ny = Math.max(10, Math.min(200, Math.round(h)));
  const z: number[] = [];
  const { n, step, z: dz } = src.dem;
  const half = (n * step) / 2;
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const mx = (-w / 2 + (i * w) / nx) * scale,
        my = (h / 2 - (j * h) / ny) * scale;
      const gx = Math.max(0, Math.min(n - 1e-6, (mx + half) / step)),
        gy = Math.max(0, Math.min(n - 1e-6, (half - my) / step));
      const fx = Math.floor(gx),
        fy = Math.floor(gy),
        a = gx - fx,
        b = gy - fy;
      const at = (ii: number, jj: number) => dz[Math.min(n, jj) * (n + 1) + Math.min(n, ii)];
      const v = (at(fx, fy) * (1 - a) + at(fx + 1, fy) * a) * (1 - b) + (at(fx, fy + 1) * (1 - a) + at(fx + 1, fy + 1) * a) * b;
      z.push(Math.round(v * 10));
    }
  return {
    v: 1,
    w,
    h,
    scale: Math.round(scale * 1e4) / 1e4,
    water: poly(src.water),
    waterLines,
    green: poly(src.green),
    sand: poly(src.sand),
    roads,
    buildings,
    dem: { nx, ny, z },
  };
}

/** A checked copy of an uploaded plan for this spec, or null. Bounds every count so a plan cannot exhaust the build. */
export function readPlan(input: unknown, spec: Pick<CitySpec, "span" | "size" | "shape" | "outline">): CityPlan | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const { w, h } = frameSize(spec);
  if (o.v !== 1 || o.w !== w || o.h !== h || typeof o.scale !== "number" || !Number.isFinite(o.scale) || o.scale <= 0 || Math.abs(o.scale - metresPerMm(spec)) > 0.01) return null;
  let points = 0;
  const lim = Math.max(w, h) / 2 + 6;
  const coords = (a: unknown, closed: boolean) => {
    if (!Array.isArray(a) || a.length % 2 || a.length < (closed ? 6 : 2)) return null;
    points += a.length / 2;
    if (points > 3e6) return null;
    for (const v of a) if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > lim) return null;
    return a as number[];
  };
  const polys = (a: unknown) => {
    if (!Array.isArray(a) || a.length > 200000) return null;
    const out: number[][][] = [];
    for (const p of a) {
      if (!Array.isArray(p) || !p.length || p.length > 5000) return null;
      const rings = p.map((r) => coords(r, true));
      if (rings.some((r) => !r)) return null;
      out.push(rings as number[][]);
    }
    return out;
  };
  const lines = (a: unknown) => {
    if (!Array.isArray(a) || a.length > 300000) return null;
    const out: PlanLine[] = [];
    for (const l of a) {
      const v = l as Record<string, unknown>;
      const p = coords(v?.p, false);
      if (!p || typeof v.w !== "number" || !(v.w >= 0.3 && v.w <= 4)) return null;
      out.push({ w: v.w, p });
    }
    return out;
  };
  const water = polys(o.water),
    green = polys(o.green),
    sand = polys(o.sand),
    roads = lines(o.roads),
    waterLines = lines(o.waterLines);
  if (!water || !green || !sand || !roads || !waterLines || !Array.isArray(o.buildings) || o.buildings.length > 120000) return null;
  const buildings: PlanBuilding[] = [];
  const optional = (v: unknown, min: number, max: number) => v === undefined || (typeof v === "number" && v >= min && v <= max);
  for (const b of o.buildings as unknown[]) {
    const v = b as Record<string, unknown>;
    if (typeof v?.h !== "number" || !(v.h >= 1 && v.h <= 1000)) return null;
    const p = polys([v.p]);
    if (!p) return null;
    if (!optional(v.b, 0.1, v.h) || !optional(v.rh, 0.1, v.h) || !optional(v.rd, 0, 360)) return null;
    if ((v.r !== undefined && !ROOFS.includes(v.r as RoofCode)) || (v.ro !== undefined && v.ro !== 1) || (v.k !== undefined && v.k !== 1 && v.k !== 2)) return null;
    const out: PlanBuilding = { h: v.h, p: p[0] };
    for (const key of ["b", "r", "rh", "rd", "ro", "k"] as const) if (v[key] !== undefined) (out as Record<string, unknown>)[key] = v[key];
    buildings.push(out);
  }
  const d = o.dem as Record<string, unknown> | undefined;
  if (!d || typeof d.nx !== "number" || typeof d.ny !== "number" || !Number.isInteger(d.nx) || !Number.isInteger(d.ny)) return null;
  if (d.nx < 10 || d.ny < 10 || d.nx > 200 || d.ny > 200 || !Array.isArray(d.z) || d.z.length !== (d.nx + 1) * (d.ny + 1)) return null;
  for (const v of d.z) if (!Number.isInteger(v) || Math.abs(v) > 100000) return null;
  return { v: 1, w, h, scale: o.scale, water, waterLines, green, sand, roads, buildings, dem: { nx: d.nx, ny: d.ny, z: d.z as number[] } };
}

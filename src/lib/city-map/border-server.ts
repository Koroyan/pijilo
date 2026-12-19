import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "@/lib/server/db";
import { polygons, readTile } from "./mvt";
import { fitContour, OUTLINE_MAX, type Contour, type Point } from "./spec";

/**
 * Borders of any place, straight from OpenStreetMap (Overpass): the areas that contain the
 * point (towns, villages, districts, municipalities, and a village's built-up area where it has
 * no boundary of its own), and the ring of the one asked for, simplified at print scale.
 * Answers are cached on disk: borders change rarely, and a print keeps the shape it was ordered with.
 */
const ENDPOINTS = ["https://overpass-api.de/api/interpreter"];
const NOMINATIM = "https://nominatim.openstreetmap.org";
const AGENT = "city-map-borders/1.0";
const cacheRoot = join(dataDir, "cache", "borders");
const MAX_KM = 100;

export type BorderKind = "place" | "admin" | "residential";
export type BorderOption = { osm: string; name: string; kind: BorderKind; km: number };
export type FoundBorder = Contour & { osm: string; name: string };

type Tags = Record<string, string>;
type Bounds = { minlat: number; minlon: number; maxlat: number; maxlon: number };
type Element = { type: "node" | "way" | "relation"; id: number; tags?: Tags; bounds?: Bounds; geometry?: { lat: number; lon: number }[]; members?: { type: string; role: string; geometry?: { lat: number; lon: number }[] }[] };

async function overpass(query: string): Promise<Element[]> {
  let last: unknown;
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, { method: "POST", body: new URLSearchParams({ data: query }), headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(28000), cache: "no-store" });
      const body = res.ok ? await res.text() : "";
      if (body.startsWith("{")) return (JSON.parse(body) as { elements: Element[] }).elements;
      last = res.status;
    } catch (e) {
      last = e;
    }
  }
  throw Error("overpass: " + String(last));
}

// Nominatim allows one request a second: calls wait their turn.
let slot = 0;
type Found = { osm_type?: string; osm_id?: number; category?: string; type?: string; name?: string; display_name?: string; boundingbox?: string[]; namedetails?: Tags; geojson?: { type: string; coordinates: unknown } };
async function nominatim(path: string, params: Record<string, string>): Promise<Found[]> {
  const now = Date.now(), wait = Math.max(0, slot - now);
  slot = Math.max(now, slot) + 1100;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const url = new URL(NOMINATIM + path);
  for (const [k, v] of Object.entries({ ...params, format: "jsonv2", polygon_geojson: "1", polygon_threshold: "0.00005", namedetails: "1" })) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (!res.ok) throw Error("nominatim: " + res.status);
  const data = (await res.json()) as Found | Found[];
  return Array.isArray(data) ? data : [data];
}
/** The outer rings of a GeoJSON polygon or multipolygon. */
const outers = (g: Found["geojson"]): LonLat[][] =>
  g?.type === "Polygon" ? [(g.coordinates as LonLat[][])[0]] : g?.type === "MultiPolygon" ? (g.coordinates as LonLat[][][]).map((p) => p[0]) : [];
const biggest = (list: LonLat[][]) => list.map((r) => (same(r[0], r[r.length - 1]) ? r.slice(0, -1) : r)).filter((r) => r.length >= 3).map((r) => ({ r, a: area(plane(r)) })).sort((a, b) => b.a - a.a)[0]?.r;

/** The areas Nominatim knows at the point (village, town, municipality) and by name: each comes with its shape, kept for later. */
async function nominatimOptions(lat: number, lon: number, name: string, locale: string) {
  const found: Found[] = [];
  for (const zoom of ["14", "12", "10"]) found.push(...await nominatim("/reverse", { lat: String(lat), lon: String(lon), zoom, "accept-language": locale }).catch(() => []));
  const q = name.split(",")[0].trim(), d = .25;
  if (q) found.push(...await nominatim("/search", { q, limit: "3", bounded: "1", viewbox: [lon - d, lat + d, lon + d, lat - d].join(","), "accept-language": locale }).catch(() => []));
  const want = fold(q), options: (BorderOption & { match: boolean })[] = [];
  for (const f of found) {
    const ring = biggest(outers(f.geojson)), b = f.boundingbox?.map(Number);
    if (!ring || !f.osm_type || !f.osm_id || !b) continue;
    const osm = f.osm_type[0].toUpperCase() + f.osm_id, size = km({ minlat: b[0], maxlat: b[1], minlon: b[2], maxlon: b[3] });
    const label = f.name || (f.display_name ?? "").split(",")[0] || q;
    // The same place under several ids (a city that is also its own district) shows once.
    if (osm[0] === "N" || size < .05 || size > MAX_KM || options.some((o) => o.osm === osm || (o.name === label && Math.abs(o.km - size) < .05))) continue;
    const shape = contour(ring);
    if (!shape) continue;
    await cached(["shape", osm].join("|"), async () => shape);
    const kind: BorderKind = f.category === "boundary" ? "admin" : f.category === "landuse" ? "residential" : "place";
    options.push({ osm, name: label, kind, km: +size.toFixed(2), match: !!want && [label, ...Object.values(f.namedetails ?? {})].some((n) => fold(n) === want) });
  }
  return options.sort((a, b) => +b.match - +a.match || a.km - b.km);
}
/* ─────────────── A built-up area from the map tiles ─────────────── */

const TILEJSON = "https://tiles.openfreemap.org/planet", TZ = 13, CELLS = 256;
let template: { url: Promise<string>; at: number } | null = null;
const tileUrl = () => {
  if (!template || Date.now() - template.at > 6 * 3600_000)
    template = { at: Date.now(), url: fetch(TILEJSON, { signal: AbortSignal.timeout(10000) }).then((r) => r.json()).then((j: { tiles: string[] }) => j.tiles[0]) };
  return template.url;
};
export const tileId = (lat: number, lon: number) => "T" + Math.round((lat + 90) * 1e4) + "x" + Math.round((lon + 180) * 1e4);

/**
 * The residential area around a point (the town or village as it is built), from the same
 * OpenFreeMap tiles the studio draws: 3 × 3 tiles painted on a grid, so pieces cut at tile edges
 * join again; the patch at the point is filled and its outline traced.
 */
async function tileRing(lat: number, lon: number): Promise<LonLat[] | null> {
  const n = 2 ** TZ, xt = (lon + 180) / 360 * n, yt = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n;
  const tx = Math.floor(xt), ty = Math.floor(yt), G = 3 * CELLS, grid = new Uint8Array(G * G), url = await tileUrl(), places: Point[] = [];
  await Promise.all([-1, 0, 1].flatMap((dy) => [-1, 0, 1].map(async (dx) => {
    const res = await fetch(url.replace("{z}", String(TZ)).replace("{x}", String(tx + dx)).replace("{y}", String(ty + dy)), { signal: AbortSignal.timeout(12000) });
    if (!res.ok) return;
    const tile = readTile(new Uint8Array(await res.arrayBuffer()), ["landuse", "place"]), layer = tile.landuse, ox = (dx + 1) * CELLS, oy = (dy + 1) * CELLS;
    for (const f of tile.place?.features ?? []) {
      const at = f.geometry[0]?.[0], e = tile.place!.extent;
      if (f.type === 1 && at && at[0] >= 0 && at[1] >= 0 && at[0] < e && at[1] < e && /^(city|town|village|hamlet|suburb|quarter|neighbourhood)$/.test(String(f.props.class)))
        places.push([ox + at[0] * CELLS / e, oy + at[1] * CELLS / e]);
    }
    if (!layer) return;
    const k = CELLS / layer.extent;
    for (const f of layer.features) {
      if (f.type !== 3 || f.props.class !== "residential") continue;
      for (const poly of polygons(f.geometry)) {
        const rings = poly.map((r) => r.map(([x, y]): Point => [ox + x * k, oy + y * k]));
        // Even–odd scanlines through the cell centres.
        for (let y = 0; y < G; y++) {
          const cy = y + .5, xs: number[] = [];
          for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
            const [x1, y1] = r[j], [x2, y2] = r[i];
            if ((y1 > cy) !== (y2 > cy)) xs.push(x1 + (cy - y1) / (y2 - y1) * (x2 - x1));
          }
          xs.sort((a, b) => a - b);
          for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.ceil(xs[i] - .5)); x <= Math.min(G - 1, Math.floor(xs[i + 1] - .5)); x++) grid[y * G + x] = 1;
        }
      }
    }
  })));
  // Start in the cell of the point, or the nearest built cell within about 300 m.
  const px = Math.floor((xt - tx + 1) * CELLS), py = Math.floor((yt - ty + 1) * CELLS);
  let start = -1;
  for (let r = 0; r <= 20 && start < 0; r++) for (let y = py - r; y <= py + r && start < 0; y++) for (let x = px - r; x <= px + r; x++)
    if (x >= 0 && y >= 0 && x < G && y < G && grid[y * G + x]) { start = y * G + x; break; }
  if (start < 0) return null;
  // Built-up areas of neighbouring places often touch: each cell belongs to its nearest place.
  const others = places.filter(([x, y]) => Math.hypot(x - px, y - py) > 4);
  const mine = (c: number) => {
    const x = c % G + .5, y = (c - c % G) / G + .5, own = (x - px) ** 2 + (y - py) ** 2;
    return others.every(([ax, ay]) => (x - ax) ** 2 + (y - ay) ** 2 >= own);
  };
  const mask = new Uint8Array(G * G), stack = [start];
  mask[start] = 1;
  while (stack.length) {
    const c = stack.pop()!, x = c % G, y = (c - x) / G;
    for (const d of [x > 0 ? c - 1 : -1, x < G - 1 ? c + 1 : -1, y > 0 ? c - G : -1, y < G - 1 ? c + G : -1])
      if (d >= 0 && grid[d] && !mask[d] && mine(d)) { mask[d] = 1; stack.push(d); }
  }
  // Trace the outer edge, keeping the area on the right: corners of the cells, clockwise on screen.
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < G && y < G && mask[y * G + x] === 1;
  const sides: [number, number, number, number][] = [[0, 0, 0, -1], [-1, 0, 0, 0], [-1, -1, -1, 0], [0, -1, -1, -1]]; // right cell, left cell per direction
  const step = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const ok = (x: number, y: number, d: number) => on(x + sides[d][0], y + sides[d][1]) && !on(x + sides[d][2], y + sides[d][3]);
  let first = 0;
  while (!mask[first]) first++;
  const x0 = first % G, y0 = (first - x0) / G, corners: Point[] = [];
  let x = x0, y = y0, d = 0;
  for (let guard = 0; guard < 4 * G * G; guard++) {
    x += step[d][0];
    y += step[d][1];
    if (x === x0 && y === y0) break;
    const next = [(d + 1) % 4, d, (d + 3) % 4, (d + 2) % 4].find((e) => ok(x, y, e))!;
    if (next !== d) corners.push([x, y]);
    d = next;
  }
  corners.push([x0, y0]);
  if (corners.length < 4) return null;
  return corners.map(([gx, gy]): LonLat => {
    const X = tx - 1 + gx / CELLS, Y = ty - 1 + gy / CELLS;
    return [X / n * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * Y / n))) * 180 / Math.PI];
  });
}

/** The built-up area at a point as a border option, its shape kept for the click that follows. */
async function tileOption(lat: number, lon: number, name: string): Promise<(BorderOption & { match: boolean }) | null> {
  const ring = await tileRing(lat, lon), shape = ring && contour(ring);
  if (!shape) return null;
  const osm = tileId(lat, lon);
  await cached(["shape", osm].join("|"), async () => shape);
  return { osm, name: name.split(",")[0].trim(), kind: "residential", km: +(shape.span / 1000).toFixed(2), match: false };
}

const plain = (list: (BorderOption & { match?: boolean })[]) => list.slice(0, 6).map(({ osm, name, kind, km }) => ({ osm, name, kind, km }));

const cacheFile = (key: string) => join(cacheRoot, createHash("sha1").update(key).digest("hex") + ".json");
async function cached<T>(key: string, make: () => Promise<T>, store = true): Promise<T> {
  const file = cacheFile(key);
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {}
  const value = await make();
  if (!store) return value;
  await mkdir(cacheRoot, { recursive: true });
  await writeFile(file, JSON.stringify(value)).catch(() => {});
  return value;
}

const km = (b: Bounds) => Math.max((b.maxlat - b.minlat) * 111.32, (b.maxlon - b.minlon) * 111.32 * Math.cos(((b.minlat + b.maxlat) / 2) * Math.PI / 180));
const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const nameOf = (t: Tags, locale: string) => t["name:" + locale] || t.name || t["int_name"] || t["name:en"] || "";
const kindOf = (t: Tags): BorderKind | null =>
  t.boundary === "administrative" && +t.admin_level >= 4 ? "admin"
    : t.place && /^(city|town|village|hamlet|suburb|quarter|neighbourhood|borough|isolated_dwelling|island|islet|municipality)$/.test(t.place) ? "place"
      : t.landuse === "residential" ? "residential" : null;

/** The areas around a point, smallest first, with the best match for `name` first of all. */
const flying = new Map<string, Promise<{ options: BorderOption[]; partial: boolean }>>();
/** The areas at a place; `partial` when Overpass was too busy to add a village's built-up area. */
export function borderOptions(lat: number, lon: number, name: string, locale: string) {
  const key = ["options", lat.toFixed(4), lon.toFixed(4), fold(name), locale].join("|");
  // A prefetch and the click that follows share one lookup.
  let job = flying.get(key);
  if (!job) {
    job = lookOptions(key, lat, lon, name, locale).finally(() => flying.delete(key));
    flying.set(key, job);
  }
  return job;
}
async function lookOptions(key: string, lat: number, lon: number, name: string, locale: string) {
  const kept = await cached<BorderOption[] | null>(key, async () => null, false);
  if (kept) return { options: kept, partial: false };
  // Overpass knows every area, a village's built-up area too, but queues when busy; Nominatim
  // answers in seconds for named places. Both start; a quick Overpass answer wins, otherwise a
  // good Nominatim one (the name itself, or a small area), otherwise Overpass after all. Only
  // Overpass's full answer is kept, so a busy moment never hides a village's outline for good.
  const fromOverpass = overpassOptions(lat, lon, name, locale).catch(() => null);
  const fromNominatim = nominatimOptions(lat, lon, name, locale).catch(() => []);
  const fromTiles = tileOption(lat, lon, name).catch(() => null);
  const store = (options: BorderOption[]) => mkdir(cacheRoot, { recursive: true }).then(() => writeFile(cacheFile(key), JSON.stringify(options))).catch(() => {});
  const keep = async (list: (BorderOption & { match?: boolean })[]) => { const options = plain(list); await store(options); return { options, partial: false }; };
  const quick = await Promise.race([fromOverpass, new Promise<"late">((r) => setTimeout(() => r("late"), 9000))]);
  if (quick && quick !== "late" && quick.length) return keep(quick);
  // Without Overpass: the named areas, and the built-up area from the tiles (unless a named place covers it).
  const named = await fromNominatim, built = await fromTiles;
  const mixed = [...named, ...(built && !named.some((o) => o.match && o.kind !== "admin") ? [built] : [])]
    .sort((a, b) => +b.match - +a.match || (a.kind === "residential" ? 0 : 1) - (b.kind === "residential" ? 0 : 1) || a.km - b.km);
  if (built || named.some((o) => o.match || o.km < 10)) {
    // Overpass's exact areas are kept for next time when it gets there.
    if (quick === "late") void fromOverpass.then((late) => { if (late?.length) void store(plain(late)); });
    return { options: plain(mixed), partial: false };
  }
  const late = quick === "late" ? await fromOverpass : quick;
  return late ? keep(late.length ? late : named) : { options: plain(named), partial: true };
}

async function overpassOptions(lat: number, lon: number, name: string, locale: string) {
  {
    // Every area's name and box; the small ones (built-up areas, place outlines) with their shape too.
    const elements = await overpass(`[out:json][timeout:25];
is_in(${lat},${lon})->.a;
(way(pivot.a);relation(pivot.a);)->.all;
.all out tags bb;
(way.all[landuse=residential];way.all[place];way(around:250,${lat},${lon})[landuse=residential];);
out tags bb geom;`);
    for (const e of elements) {
      if (e.type !== "way" || !e.geometry) continue;
      const ring = biggest(rings([e.geometry.map((g): LonLat => [g.lon, g.lat])]));
      const shape = ring && contour(ring);
      if (shape) await cached(["shape", "W" + e.id].join("|"), async () => shape);
    }
    const want = fold(name.split(",")[0] ?? ""), seen = new Set<string>();
    const options: (BorderOption & { match: boolean })[] = [];
    for (const e of elements) {
      const t = e.tags ?? {}, kind = kindOf(t), osm = (e.type === "way" ? "W" : "R") + e.id;
      if (!kind || !e.bounds || seen.has(osm) || e.type === "node") continue;
      const size = km(e.bounds);
      if (size < .05 || size > MAX_KM) continue;
      seen.add(osm);
      const names = [t.name, t["name:ka"], t["name:en"], t["name:ru"], t["int_name"], t["official_name"]].filter(Boolean).map((v) => fold(v!));
      const match = !!want && names.some((n) => n === want || n.startsWith(want + " "));
      options.push({ osm, name: nameOf(t, locale) || name.split(",")[0].trim(), kind, km: +size.toFixed(2), match });
    }
    // A named match wins; then the place itself (its built-up area) before the wider units around it.
    options.sort((a, b) => +b.match - +a.match || (a.kind === "residential" ? 0 : 1) - (b.kind === "residential" ? 0 : 1) || a.km - b.km);
    return options;
  }
}

/* ─────────────── One border's ring ─────────────── */

type LonLat = [number, number];
const same = (a: LonLat, b: LonLat) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;

/** Closed rings from a boundary's member ways, joined end to end. */
function rings(parts: LonLat[][]) {
  const pool = parts.filter((p) => p.length > 1).map((p) => p.slice()), out: LonLat[][] = [];
  while (pool.length) {
    let ring = pool.shift()!;
    for (let guard = 0; !same(ring[0], ring[ring.length - 1]) && guard < 20000; guard++) {
      const end = ring[ring.length - 1], i = pool.findIndex((p) => same(p[0], end) || same(p[p.length - 1], end));
      if (i < 0) break;
      const p = pool.splice(i, 1)[0];
      ring = ring.concat(same(p[0], end) ? p.slice(1) : p.slice(0, -1).reverse());
    }
    if (ring.length >= 4 && same(ring[0], ring[ring.length - 1])) out.push(ring.slice(0, -1));
  }
  return out;
}

/** Metres on a local plane around the ring. */
function plane(ring: LonLat[]) {
  const lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length, kx = 111320 * Math.cos(lat0 * Math.PI / 180);
  return ring.map(([x, y]): Point => [x * kx, y * 110574]);
}
const area = (p: Point[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0)) / 2;

/** Douglas–Peucker on a closed ring, split at its two farthest points. */
function simplify(ring: LonLat[], xy: Point[], tolerance: number) {
  const keep = new Uint8Array(ring.length);
  const far = (i: number) => { let best = 0, j = i; xy.forEach((p, k) => { const d = Math.hypot(p[0] - xy[i][0], p[1] - xy[i][1]); if (d > best) { best = d; j = k; } }); return j; };
  const a = 0, b = far(0);
  const walk = (from: number, to: number) => {
    const span = (to - from + ring.length) % ring.length;
    if (span < 2) return;
    const [x1, y1] = xy[from], [x2, y2] = xy[to], len = Math.hypot(x2 - x1, y2 - y1) || 1;
    let best = -1, at = -1;
    for (let s = 1; s < span; s++) {
      const k = (from + s) % ring.length, [x, y] = xy[k];
      const d = Math.abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / len;
      if (d > best) { best = d; at = k; }
    }
    if (best > tolerance) { keep[at] = 1; walk(from, at); walk(at, to); }
  };
  keep[a] = keep[b] = 1;
  walk(a, b);
  walk(b, a);
  return ring.filter((_, i) => keep[i]);
}

/** The ring as a print outline: simplified until it fits the outline's rules (at most a few hundred points, no crossings). */
function contour(ring: LonLat[]): Contour | null {
  const xy = plane(ring), size = Math.max(...xy.map((p) => p[0])) - Math.min(...xy.map((p) => p[0])) + Math.max(...xy.map((p) => p[1])) - Math.min(...xy.map((p) => p[1]));
  for (let tolerance = size / 3000; tolerance < size / 20; tolerance *= 1.35) {
    const points = simplify(ring, xy, tolerance);
    if (points.length > OUTLINE_MAX - 20) continue;
    const fitted = fitContour(points);
    if (fitted) return fitted;
  }
  return null;
}

/** The border of an OSM way or relation (`W123`, `R123`), or null when it isn't an area that prints. */
export async function borderShape(osm: string, name: string): Promise<FoundBorder | null> {
  const shape = await cached(["shape", osm].join("|"), async (): Promise<Contour | null> => {
    if (osm[0] === "T") {
      const [a, b] = osm.slice(1).split("x").map(Number), ring = await tileRing(a / 1e4 - 90, b / 1e4 - 180);
      return ring && contour(ring);
    }
    const id = osm.slice(1);
    // A boundary relation comes faster, already joined, from Nominatim; a way (a built-up area) from Overpass.
    if (osm[0] === "R") {
      const ring = biggest(outers((await nominatim("/lookup", { osm_ids: osm }).catch(() => []))[0]?.geojson));
      if (ring) return contour(ring);
    }
    const elements = await overpass(`[out:json][timeout:40];${osm[0] === "W" ? "way" : "relation"}(${id});out geom;`);
    const e = elements[0];
    if (!e) return null;
    const parts: LonLat[][] = e.type === "way"
      ? [(e.geometry ?? []).map((g): LonLat => [g.lon, g.lat])]
      : (e.members ?? []).filter((m) => m.type === "way" && m.role !== "inner" && m.geometry).map((m) => m.geometry!.map((g): LonLat => [g.lon, g.lat]));
    // The biggest piece is the place (islands and exclaves are left out).
    const best = rings(parts).map((r) => ({ r, a: area(plane(r)) })).sort((a, b) => b.a - a.a)[0];
    return best ? contour(best.r) : null;
  });
  return shape && { ...shape, osm, name };
}

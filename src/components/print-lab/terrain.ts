// Elevation for a relief map, read in the browser from the open Terrain Tiles (Terrarium PNG, AWS Open Data).
// Each pixel stores metres as R·256 + G + B/256 − 32768. The bucket allows cross-origin reads.
import { topoLayout, type TopoSpec } from "@/lib/print-lab/model";

const SOURCE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/";
const WORLD = 40075016.686; // Earth's circumference at the equator, metres
const tiles = new Map<string, Promise<Float32Array>>();

function tile(z: number, x: number, y: number) {
  const n = 2 ** z;
  const key = z + "/" + (((x % n) + n) % n) + "/" + y;
  let job = tiles.get(key);
  if (!job) {
    job = new Promise<Float32Array>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = c.height = 256;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0);
        const p = ctx.getImageData(0, 0, 256, 256).data,
          out = new Float32Array(256 * 256);
        for (let i = 0; i < out.length; i++) out[i] = p[4 * i] * 256 + p[4 * i + 1] + p[4 * i + 2] / 256 - 32768;
        resolve(out);
      };
      img.onerror = () => reject(Error("terrain"));
      img.src = SOURCE + key + ".png";
    });
    job.catch(() => tiles.delete(key));
    tiles.set(key, job);
  }
  return job;
}

export type Terrain = { elevation: Float32Array; nx: number; ny: number; w: number; h: number; zoom: number };

/** Elevation at every 0.5 mm grid point of the map, north row first, sampled bilinearly from the finest useful zoom. */
export async function loadTerrain(s: Pick<TopoSpec, "lat" | "lon" | "span" | "size" | "aspect">): Promise<Terrain> {
  const g = topoLayout(s);
  const wide = (s.span * 1000 * g.w) / Math.max(g.w, g.h),
    tall = (s.span * 1000 * g.h) / Math.max(g.w, g.h);
  const cos = Math.cos((s.lat * Math.PI) / 180);
  const spacing = wide / g.nx;
  // Ground metres per tile pixel at zoom z: WORLD · cos(lat) / (256 · 2^z). No finer than the grid, at most 25 tiles.
  let zoom = Math.max(5, Math.min(13, Math.ceil(Math.log2((WORLD * cos) / (256 * spacing)))));
  const ground = (z: number) => (WORLD * cos) / (256 * 2 ** z);
  const count = (z: number) => (Math.ceil(wide / ground(z) / 256) + 1) * (Math.ceil(tall / ground(z) / 256) + 1);
  while (zoom > 5 && count(zoom) > 25) zoom--;
  const scale = 256 * 2 ** zoom;
  const cx = ((s.lon + 180) / 360) * scale,
    rad = (s.lat * Math.PI) / 180,
    cy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * scale;
  const px = ground(zoom);
  const x0 = cx - wide / px / 2,
    y0 = cy - tall / px / 2,
    dx = wide / px / g.nx,
    dy = tall / px / g.ny;
  const tx0 = Math.floor((x0 - 1) / 256),
    ty0 = Math.floor((y0 - 1) / 256),
    tx1 = Math.floor((x0 + wide / px + 1) / 256),
    ty1 = Math.floor((y0 + tall / px + 1) / 256);
  const cols = tx1 - tx0 + 1;
  const grid = await Promise.all(
    Array.from({ length: (ty1 - ty0 + 1) * cols }, (_, k) => {
      const ty = ty0 + Math.floor(k / cols);
      return ty < 0 || ty >= 2 ** zoom ? Promise.resolve(new Float32Array(256 * 256)) : tile(zoom, tx0 + (k % cols), ty);
    }),
  );
  const at = (x: number, y: number) => {
    const tx = Math.floor(x / 256) - tx0,
      ty = Math.floor(y / 256) - ty0;
    const t = grid[Math.max(0, Math.min(ty1 - ty0, ty)) * cols + Math.max(0, Math.min(cols - 1, tx))];
    return t[(Math.floor(y) - Math.floor(y / 256) * 256) * 256 + (Math.floor(x) - Math.floor(x / 256) * 256)];
  };
  const W = g.nx + 1,
    H = g.ny + 1,
    raw = new Float32Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const x = x0 + i * dx - 0.5,
        y = y0 + j * dy - 0.5;
      const fx = Math.floor(x),
        fy = Math.floor(y),
        u = x - fx,
        v = y - fy;
      raw[j * W + i] = (at(fx, fy) * (1 - u) + at(fx + 1, fy) * u) * (1 - v) + (at(fx, fy + 1) * (1 - u) + at(fx + 1, fy + 1) * u) * v;
    }
  // One light 1-2-1 pass: removes pixel noise and stair-stepping, keeps ridges.
  const elevation = new Float32Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      let sum = 0,
        n = 0;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const ii = i + a,
            jj = j + b;
          if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
          const k = (a ? 1 : 2) * (b ? 1 : 2);
          sum += raw[jj * W + ii] * k;
          n += k;
        }
      elevation[j * W + i] = sum / n;
    }
  return { elevation, nx: g.nx, ny: g.ny, w: g.w, h: g.h, zoom };
}

/** Moves a centre by a drag of (dx, dy) map millimetres on a map whose long side is `span` km and `long` mm. */
export function shift(lat: number, lon: number, dxMm: number, dyMm: number, span: number, long: number) {
  const metres = (span * 1000) / long;
  const nlat = Math.max(-80, Math.min(80, lat + (dyMm * metres) / 110574));
  const nlon = lon - (dxMm * metres) / (111320 * Math.cos((lat * Math.PI) / 180));
  return { lat: Math.round(nlat * 1e5) / 1e5, lon: Math.round((((nlon + 540) % 360) - 180) * 1e5) / 1e5 };
}

/** "42.66, 44.59", "42.66 44.59" or a Google Maps link with "@42.66,44.59". */
export function parseCoords(text: string) {
  const m = /(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)/.exec(text.replace(/°/g, ""));
  if (!m) return null;
  const lat = Number(m[1]),
    lon = Number(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 80 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

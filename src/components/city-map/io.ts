// Browser access to the open map data: OpenFreeMap vector tiles and AWS Terrarium elevation tiles (both allow
// cross-origin reads), and Overture's 3D buildings through our server. Tiles are cached for the session, so moving the
// frame a little only loads the new edge.
import type { BuildingTile } from "@/lib/city-map/overture";
import type { CityIO } from "@/lib/city-map/source";

const STYLE = "https://tiles.openfreemap.org/planet";
const request = (url: string) => fetch(url, { signal: AbortSignal.timeout(12000) });
let template: Promise<string> | null = null;
function tileUrl() {
  return (template ??= request(STYLE)
    .then((r) => (r.ok ? r.json() : Promise.reject(Error("tiles"))))
    .then((j: { tiles: string[] }) => j.tiles[0])
    .catch((e) => {
      template = null;
      throw e;
    }));
}

// Keep recent edges when panning, without retaining every tile of every city.
function tiles<T>(limit: number, load: (key: string) => Promise<T>) {
  const cache = new Map<string, Promise<T>>();
  return (z: number, x: number, y: number) => {
    const key = [z, x, y].join("/");
    let task = cache.get(key);
    if (task) cache.delete(key);
    else {
      task = load(key).catch(async () => {
        await new Promise((r) => setTimeout(r, 350));
        return load(key);
      });
      task.catch(() => { if (cache.get(key) === task) cache.delete(key); });
    }
    cache.set(key, task);
    if (cache.size > limit) cache.delete(cache.keys().next().value!);
    return task;
  };
}

const buildingTiles = tiles(64, async (key) => {
  const [, x, y] = key.split("/");
  // The server may first have to read the tile from Overture's archive: allow it longer than a plain tile.
  const res = await fetch("/api/city-map/buildings?x=" + x + "&y=" + y, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw Error("buildings");
  return (await res.json()) as BuildingTile;
});

export const browserIO: CityIO = {
  buildings: (x, y) => buildingTiles(14, x, y),
  vector: tiles(64, async (key) => {
    const [z, x, y] = key.split("/");
    const res = await request((await tileUrl()).replace("{z}", z).replace("{x}", x).replace("{y}", y));
    if (res.status === 404 || res.status === 204) return null;
    if (!res.ok) throw Error("tiles");
    return new Uint8Array(await res.arrayBuffer());
  }),
  terrain: tiles(32, async (key) => {
    const res = await request("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/" + key + ".png");
    if (!res.ok) throw Error("terrain");
    const img = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none" });
    try {
      const ctx = new OffscreenCanvas(256, 256).getContext("2d", { willReadFrequently: true });
      if (!ctx) throw Error("terrain");
      ctx.drawImage(img, 0, 0);
      const p = ctx.getImageData(0, 0, 256, 256).data;
      const out = new Float32Array(256 * 256);
      // Terrarium encodes elevation in the raw RGB channels.
      for (let i = 0; i < out.length; i++) out[i] = p[4 * i] * 256 + p[4 * i + 1] + p[4 * i + 2] / 256 - 32768;
      return out;
    } finally {
      img.close();
    }
  }),
};

export type Place = { name: string; detail: string; lat: number; lon: number; extent?: [number, number, number, number] };

/** An area around a place that has a border on OpenStreetMap: the place itself, its district, its municipality… */
export type BorderOption = { osm: string; name: string; kind: "place" | "admin" | "residential"; km: number };
export type FoundBorder = { lat: number; lon: number; span: number; outline: [number, number][]; osm: string; name: string };
/** A border from our server (OpenStreetMap): by place, with the other areas there, or one area by its id. */
export async function findBorder(p: { lat?: number; lon?: number; name: string; osm?: string; locale: string }, signal?: AbortSignal) {
  const url = new URL("/api/city-map/border", location.origin);
  url.searchParams.set("v", "2");
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  const res = await fetch(url, { signal });
  if (!res.ok) throw Error("border");
  return (await res.json()) as { border: FoundBorder | null; options: BorderOption[] | null; partial?: boolean };
}

/** Place search (Photon, OpenStreetMap data). Georgian, Latin and Cyrillic names all work. */
export async function searchPlaces(q: string, near?: { lat: number; lon: number }, signal?: AbortSignal): Promise<Place[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", q);
  url.searchParams.set("limit", "7");
  if (near) {
    url.searchParams.set("lat", String(near.lat));
    url.searchParams.set("lon", String(near.lon));
  }
  const res = await fetch(url, { signal });
  if (!res.ok) throw Error("search");
  const data = (await res.json()) as {
    features: { geometry: { coordinates: [number, number] }; properties: Record<string, string | number[] | undefined> }[];
  };
  return data.features.map((f) => {
    const p = f.properties;
    const name = String(p.name ?? p.street ?? p.city ?? "");
    const detail = [p.housenumber && p.street ? p.street + " " + p.housenumber : "", p.district, p.city, p.state, p.country]
      .filter((v) => v && v !== name)
      .slice(0, 3)
      .join(", ");
    const e = p.extent as number[] | undefined;
    return {
      name,
      detail,
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
      ...(e && e.length === 4 ? { extent: [e[0], e[1], e[2], e[3]] as [number, number, number, number] } : {}),
    };
  });
}

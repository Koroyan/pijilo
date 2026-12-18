import "server-only";
import { gunzipSync, gzipSync } from "node:zlib";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { dataDir } from "@/lib/server/db";
import { readTile } from "./mvt.ts";
import { buildingSchema, compactBuildings, type BuildingTile } from "./overture.ts";
import { findEntry, readDirectory, readHeader, tileId, type PmEntry, type PmHeader } from "./pmtiles.ts";

/**
 * Overture's buildings archive (PMTiles on Amazon S3, read by byte ranges), reduced to the compact tiles the city map
 * needs (overture.ts) and kept on disk per release. Each release is deleted after 60 days, so the current one is found
 * in Overture's release catalogue and checked again twice a day; the files of older releases are then removed.
 */
const CATALOG = "https://stac.overturemaps.org/catalog.json";
const TILES = "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/";
export const BUILDING_ZOOM = 14;
const cacheRoot = join(dataDir, "cache", "overture");

type Archive = { release: string; url: string; header: PmHeader; root: PmEntry[] };
type State = {
  archive: Promise<Archive> | null;
  opened: number;
  leaves: Map<string, Promise<PmEntry[]>>;
  tiles: Map<string, Promise<Buffer>>;
};
// One state across code reloads of the dev server.
const g = globalThis as unknown as { __pjOverture?: State };
const state: State = (g.__pjOverture ??= { archive: null, opened: 0, leaves: new Map(), tiles: new Map() });

async function range(url: string, start: number, length: number) {
  if (!(length > 0) || length > 64 * 1024 * 1024) throw Error("overture");
  const res = await fetch(url, {
    headers: { Range: `bytes=${start}-${start + length - 1}` },
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  });
  // A 200 would be the whole archive (hundreds of gigabytes): never read it.
  if (res.status !== 206) {
    await res.body?.cancel();
    throw Error(res.status === 403 || res.status === 404 ? "gone" : "overture");
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length !== length) throw Error("overture");
  return bytes;
}

function inflate(bytes: Uint8Array, compression: number) {
  if (compression === 1) return bytes;
  if (compression === 2) return new Uint8Array(gunzipSync(bytes));
  throw Error("overture");
}

async function open(): Promise<Archive> {
  const res = await fetch(CATALOG, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw Error("overture");
  const release = String(((await res.json()) as { latest?: unknown }).latest ?? "");
  if (!/^\d{4}-\d{2}-\d{2}\.\d{1,3}$/.test(release)) throw Error("overture");
  const url = TILES + release + "/buildings.pmtiles";
  const head = await range(url, 0, 16384);
  const header = readHeader(head);
  if (!header || header.tileType !== 1 || header.maxZoom < BUILDING_ZOOM || header.minZoom > BUILDING_ZOOM) throw Error("overture");
  const part = (offset: number, length: number) =>
    offset + length <= head.length ? Promise.resolve(head.subarray(offset, offset + length)) : range(url, offset, length);
  const metadata = JSON.parse(new TextDecoder().decode(inflate(await part(header.metadataOffset, header.metadataLength), header.internalCompression)));
  if (!buildingSchema(metadata)) throw Error("schema");
  const root = readDirectory(inflate(await part(header.rootOffset, header.rootLength), header.internalCompression));
  // Files of earlier releases are no longer needed (best effort).
  void readdir(cacheRoot)
    .then((names) => Promise.all(names.filter((n) => n !== release).map((n) => rm(join(cacheRoot, n), { recursive: true, force: true }))))
    .catch(() => {});
  return { release, url, header, root };
}

function archive() {
  if (!state.archive || Date.now() - state.opened > 12 * 3600_000) {
    const previous = state.archive;
    state.opened = Date.now();
    state.archive = open().catch((e) => {
      // Keep serving the release that worked until the catalogue answers again (retry in five minutes).
      state.opened = Date.now() - 12 * 3600_000 + 5 * 60_000;
      if (previous) return previous;
      state.archive = null;
      throw e;
    });
  }
  return state.archive;
}

/** The byte range of tile z/x/y, through at most three levels of leaf directories, or null if the tile is empty. */
async function locate(a: Archive, z: number, x: number, y: number) {
  const id = tileId(z, x, y);
  let entries = a.root;
  for (let depth = 0; depth < 4; depth++) {
    const e = findEntry(entries, id);
    if (!e) return null;
    if (e.run > 0) return { offset: a.header.dataOffset + e.offset, length: e.length };
    const key = a.release + ":" + e.offset;
    let leaf = state.leaves.get(key);
    if (!leaf) {
      leaf = range(a.url, a.header.leafOffset + e.offset, e.length).then((b) => readDirectory(inflate(b, a.header.internalCompression)));
      leaf.catch(() => state.leaves.delete(key));
      state.leaves.set(key, leaf);
      if (state.leaves.size > 200) state.leaves.delete(state.leaves.keys().next().value!);
    }
    entries = await leaf;
  }
  return null;
}

async function build(a: Archive, x: number, y: number): Promise<Buffer> {
  const file = join(cacheRoot, a.release, `${BUILDING_ZOOM}-${x}-${y}.json.gz`);
  const cached = await readFile(file).catch(() => null);
  if (cached) return cached;
  const at = await locate(a, BUILDING_ZOOM, x, y);
  let tile: BuildingTile | null = { v: 1, e: 4096, f: [] };
  if (at) tile = compactBuildings(readTile(inflate(await range(a.url, at.offset, at.length), a.header.tileCompression), ["building", "building_part"]));
  if (!tile) throw Error("schema");
  const gz = gzipSync(JSON.stringify(tile), { level: 6 });
  await mkdir(join(cacheRoot, a.release), { recursive: true });
  const tmp = file + "." + process.pid + ".tmp";
  await writeFile(tmp, gz);
  await rename(tmp, file).catch(() => rm(tmp, { force: true }));
  return gz;
}

/** The compact buildings of z14 tile x/y as gzipped JSON (BuildingTile), with the release it came from. */
export async function buildingTile(x: number, y: number): Promise<{ release: string; gz: Buffer }> {
  const a = await archive();
  const key = a.release + ":" + x + ":" + y;
  let task = state.tiles.get(key);
  if (!task) {
    task = build(a, x, y).finally(() => state.tiles.delete(key));
    state.tiles.set(key, task);
  }
  try {
    return { release: a.release, gz: await task };
  } catch (e) {
    // The release was deleted early or moved: find the current one on the next request.
    if ((e as Error).message === "gone" && state.archive) state.opened = 0;
    throw e;
  }
}

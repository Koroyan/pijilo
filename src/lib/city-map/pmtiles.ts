/**
 * Reading a PMTiles v3 archive by byte ranges (github.com/protomaps/PMTiles, spec/v3): the header, the root and leaf
 * directories, and the Hilbert ids of the tiles. Pure: the caller fetches the bytes and inflates compressed parts.
 */

export type PmHeader = {
  rootOffset: number;
  rootLength: number;
  metadataOffset: number;
  metadataLength: number;
  leafOffset: number;
  dataOffset: number;
  /** 1 none, 2 gzip, 3 brotli, 4 zstd. */
  internalCompression: number;
  tileCompression: number;
  /** 1 = Mapbox Vector Tiles. */
  tileType: number;
  minZoom: number;
  maxZoom: number;
};
/** A directory entry: tiles `id` … `id + run − 1` share the bytes at `offset`, or (run 0) a leaf directory there. */
export type PmEntry = { id: number; offset: number; length: number; run: number };

/** The fixed 127-byte header at the start of the archive, or null if it is not PMTiles v3. */
export function readHeader(b: Uint8Array): PmHeader | null {
  if (b.length < 127 || String.fromCharCode(...b.subarray(0, 7)) !== "PMTiles" || b[7] !== 3) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u64 = (o: number) => v.getUint32(o, true) + v.getUint32(o + 4, true) * 2 ** 32;
  return {
    rootOffset: u64(8),
    rootLength: u64(16),
    metadataOffset: u64(24),
    metadataLength: u64(32),
    leafOffset: u64(40),
    dataOffset: u64(56),
    internalCompression: b[97],
    tileCompression: b[98],
    tileType: b[99],
    minZoom: b[100],
    maxZoom: b[101],
  };
}

/** An inflated directory: varint counts, delta-coded ids, run lengths, lengths, then offsets (0 = right after the previous). */
export function readDirectory(b: Uint8Array): PmEntry[] {
  let pos = 0;
  const varint = () => {
    let value = 0,
      scale = 1;
    for (;;) {
      if (pos >= b.length || scale > 2 ** 49) throw Error("pmtiles");
      const c = b[pos++];
      value += (c & 0x7f) * scale;
      if (c < 0x80) return value;
      scale *= 128;
    }
  };
  const n = varint();
  if (n > 5e6) throw Error("pmtiles");
  const entries: PmEntry[] = new Array(n);
  let id = 0;
  for (let i = 0; i < n; i++) {
    id += varint();
    entries[i] = { id, offset: 0, length: 0, run: 0 };
  }
  for (let i = 0; i < n; i++) entries[i].run = varint();
  for (let i = 0; i < n; i++) entries[i].length = varint();
  for (let i = 0; i < n; i++) {
    const o = varint();
    entries[i].offset = o === 0 && i > 0 ? entries[i - 1].offset + entries[i - 1].length : o - 1;
  }
  return entries;
}

/** The archive-wide id of tile z/x/y: all tiles of lower zooms first, then the Hilbert curve position. */
export function tileId(z: number, x: number, y: number) {
  const n = 2 ** z;
  if (z < 0 || z > 26 || x < 0 || y < 0 || x >= n || y >= n) throw Error("pmtiles");
  let d = 0;
  for (let s = n / 2; s >= 1; s /= 2) {
    const rx = (x & s) > 0 ? 1 : 0,
      ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) {
        x = s - 1 - x;
        y = s - 1 - y;
      }
      [x, y] = [y, x];
    }
  }
  return (4 ** z - 1) / 3 + d;
}

/** The entry of a sorted directory that holds tile `id`: the tile's bytes (run > 0) or the leaf directory to read next. */
export function findEntry(entries: PmEntry[], id: number): PmEntry | null {
  let lo = 0,
    hi = entries.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    const c = id - entries[m].id;
    if (c > 0) lo = m + 1;
    else if (c < 0) hi = m - 1;
    else return entries[m];
  }
  if (hi < 0) return null;
  const e = entries[hi];
  return e.run === 0 || id - e.id < e.run ? e : null;
}

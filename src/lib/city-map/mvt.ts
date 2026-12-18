/**
 * A small Mapbox Vector Tile (MVT 2.1) reader: protobuf → layers → features with decoded geometry and properties.
 * Pure module (browser and Node). Only what the city map needs: polygons, lines, and their tags.
 */

export type MvtValue = string | number | boolean;
export type MvtFeature = {
  /** 1 point, 2 line, 3 polygon. */
  type: number;
  props: Record<string, MvtValue>;
  /** Rings or lines in tile units (0…extent, y down). Polygons: exterior rings positive area, holes negative. */
  geometry: [number, number][][];
};
export type MvtLayer = { name: string; extent: number; features: MvtFeature[] };

class Reader {
  pos = 0;
  buf: Uint8Array;
  end: number;
  constructor(buf: Uint8Array) {
    this.buf = buf;
    this.end = buf.length;
  }
  varint(): number {
    let result = 0,
      shift = 0,
      b: number;
    do {
      b = this.buf[this.pos++];
      // Bitwise below 2^28, arithmetic above: keeps 32-bit values positive.
      if (shift < 28) result |= (b & 0x7f) << shift;
      else result += (b & 0x7f) * 2 ** shift;
      shift += 7;
    } while (b & 0x80 && this.pos < this.end);
    return result;
  }
  svarint() {
    const n = this.varint();
    return n % 2 === 1 ? (n + 1) / -2 : n / 2;
  }
  bytes() {
    const len = this.varint();
    const start = this.pos;
    this.pos += len;
    return this.buf.subarray(start, start + len);
  }
  skip(wire: number) {
    if (wire === 0) this.varint();
    else if (wire === 1) this.pos += 8;
    else if (wire === 2) this.bytes();
    else if (wire === 5) this.pos += 4;
    else throw Error("mvt");
  }
}

const utf8 = new TextDecoder();

function readValue(buf: Uint8Array): MvtValue {
  const r = new Reader(buf);
  let v: MvtValue = "";
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  while (r.pos < r.end) {
    const tag = r.varint(),
      field = tag >> 3,
      wire = tag & 7;
    if (field === 1) v = utf8.decode(r.bytes());
    else if (field === 2) {
      v = view.getFloat32(r.pos, true);
      r.pos += 4;
    } else if (field === 3) {
      v = view.getFloat64(r.pos, true);
      r.pos += 8;
    } else if (field === 4 || field === 5) v = r.varint();
    else if (field === 6) v = r.svarint();
    else if (field === 7) v = !!r.varint();
    else r.skip(wire);
  }
  return v;
}

function packed(buf: Uint8Array) {
  const r = new Reader(buf),
    out: number[] = [];
  while (r.pos < r.end) out.push(r.varint());
  return out;
}

function decodeGeometry(buf: Uint8Array, type: number) {
  // Read coordinates directly from protobuf. A packed number[] per feature
  // used to duplicate every coordinate of a dense tile during decoding.
  const r = new Reader(buf);
  const lines: [number, number][][] = [];
  let x = 0,
    y = 0,
    line: [number, number][] | null = null;
  while (r.pos < r.end) {
    const c = r.varint(),
      id = c & 7,
      count = c >> 3;
    if (id === 1 || id === 2) {
      for (let k = 0; k < count && r.pos + 1 < r.end; k++) {
        x += r.svarint();
        y += r.svarint();
        if (id === 1) {
          line = [];
          lines.push(line);
        }
        line?.push([x, y]);
      }
    } else if (id === 7) {
      if (line && line.length) line.push([line[0][0], line[0][1]]);
    } else break;
  }
  return type === 1 ? lines : lines.filter((l) => l.length >= (type === 3 ? 4 : 2));
}

function readLayer(buf: Uint8Array, want?: Set<string>): MvtLayer | null {
  const r = new Reader(buf);
  let name = "",
    extent = 4096;
  const keys: string[] = [],
    values: MvtValue[] = [],
    raw: Uint8Array[] = [];
  while (r.pos < r.end) {
    const tag = r.varint(),
      field = tag >> 3,
      wire = tag & 7;
    if (field === 1) {
      name = utf8.decode(r.bytes());
      if (want && !want.has(name)) return null;
    } else if (field === 2) raw.push(r.bytes());
    else if (field === 3) keys.push(utf8.decode(r.bytes()));
    else if (field === 4) values.push(readValue(r.bytes()));
    else if (field === 5) extent = r.varint();
    else r.skip(wire);
  }
  const features: MvtFeature[] = [];
  for (const f of raw) {
    const fr = new Reader(f);
    let type = 0,
      tags: number[] = [],
      geom: Uint8Array | undefined;
    while (fr.pos < fr.end) {
      const tag = fr.varint(),
        field = tag >> 3,
        wire = tag & 7;
      if (field === 2) tags = packed(fr.bytes());
      else if (field === 3) type = fr.varint();
      else if (field === 4) geom = fr.bytes();
      else fr.skip(wire);
    }
    if (!geom) continue;
    const props: Record<string, MvtValue> = {};
    for (let k = 0; k + 1 < tags.length; k += 2) if (keys[tags[k]] !== undefined) props[keys[tags[k]]] = values[tags[k + 1]];
    features.push({ type, props, geometry: decodeGeometry(geom, type) });
  }
  return { name, extent, features };
}

/** Decodes a tile. `layers` limits decoding to the named layers (others are skipped cheaply). */
export function readTile(buf: Uint8Array, layers?: string[]): Record<string, MvtLayer> {
  const want = layers ? new Set(layers) : undefined;
  const r = new Reader(buf);
  const out: Record<string, MvtLayer> = {};
  while (r.pos < r.end) {
    const tag = r.varint(),
      field = tag >> 3,
      wire = tag & 7;
    if (field === 3) {
      const layer = readLayer(r.bytes(), want);
      if (layer) out[layer.name] = layer;
    } else r.skip(wire);
  }
  return out;
}

/** Signed ring area in tile units (y down): positive for MVT exterior rings. */
export function ringArea(ring: [number, number][]) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  return a / 2;
}

/** Splits a polygon feature's rings into polygons: each exterior ring with the holes that follow it. */
export function polygons(rings: [number, number][][]) {
  const out: [number, number][][][] = [];
  for (const ring of rings) {
    const a = ringArea(ring);
    if (a === 0) continue;
    if (a > 0 || !out.length) out.push([ring]);
    else out[out.length - 1].push(ring);
  }
  return out;
}

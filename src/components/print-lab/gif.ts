/**
 * Animated GIFs for the living photo. A small decoder that works in every browser (Safari on
 * iPhone has no ImageDecoder): it plays the frames onto one screen the way browsers do (frame
 * offsets, transparency, disposal) and keeps frames as canvases at working size, each with the
 * time it starts.
 */
export type GifMovie = { frames: HTMLCanvasElement[]; times: number[]; duration: number; w: number; h: number };

type Frame = {
  x: number; y: number; w: number; h: number; interlaced: boolean; palette: Uint8Array | null;
  transparent: number; disposal: number; delay: number; min: number; start: number;
};

const u16 = (b: Uint8Array, p: number) => b[p] | (b[p + 1] << 8);
const grey = Uint8Array.from({ length: 768 }, (_, i) => Math.floor(i / 3));

/** Past a run of sub-blocks (a zero length ends it). */
function skip(b: Uint8Array, p: number) {
  while (p < b.length) {
    const n = b[p++];
    if (!n) break;
    p += n;
  }
  return p;
}

/** The images in file order, each with the graphic control that came before it. */
function* images(b: Uint8Array): Generator<Frame> {
  const flags = b[10];
  let p = 13, global: Uint8Array | null = null;
  if (flags & 0x80) {
    const n = 3 << ((flags & 7) + 1);
    global = b.subarray(p, p + n);
    p += n;
  }
  let transparent = -1, disposal = 0, delay = 0;
  while (p < b.length) {
    const kind = b[p++];
    if (kind === 0x3b) return;
    if (kind === 0x21) {
      const label = b[p++];
      if (label === 0xf9 && b[p] >= 4) {
        const packed = b[p + 1];
        disposal = (packed >> 2) & 7;
        delay = u16(b, p + 2);
        transparent = packed & 1 ? b[p + 4] : -1;
      }
      p = skip(b, p);
      continue;
    }
    // Anything else past the images is damage: keep what came before it.
    if (kind !== 0x2c || p + 10 > b.length) return;
    const x = u16(b, p), y = u16(b, p + 2), w = u16(b, p + 4), h = u16(b, p + 6), f = b[p + 8];
    p += 9;
    let palette = global;
    if (f & 0x80) {
      const n = 3 << ((f & 7) + 1);
      palette = b.subarray(p, p + n);
      p += n;
    }
    const min = b[p++], start = p;
    p = skip(b, p);
    if (w && h && min >= 1 && min <= 11) yield { x, y, w, h, interlaced: !!(f & 0x40), palette, transparent, disposal, delay, min, start };
    transparent = -1;
    disposal = 0;
    delay = 0;
  }
}

/** The image's data sub-blocks as one run of bytes. */
function joined(b: Uint8Array, start: number) {
  let total = 0, q = start;
  while (q < b.length && b[q]) { total += b[q]; q += b[q] + 1; }
  const out = new Uint8Array(total);
  let o = 0;
  q = start;
  while (q < b.length && b[q]) {
    const n = b[q], part = b.subarray(q + 1, q + 1 + n);
    out.set(part, o);
    o += part.length;
    q += n + 1;
  }
  return out;
}

/** Variable-length LZW as GIF uses it: `count` colour indices (missing ones stay 0). */
function lzw(min: number, data: Uint8Array, count: number) {
  const out = new Uint8Array(count), prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
  const clear = 1 << min, end = clear + 1;
  for (let c = 0; c < clear; c++) suffix[c] = c;
  let size = min + 1, mask = (1 << size) - 1, avail = clear + 2, old = -1, first = 0;
  let datum = 0, bits = 0, p = 0, top = 0, o = 0;
  while (o < count) {
    if (top === 0) {
      while (bits < size) {
        if (p >= data.length) return out;
        datum |= data[p++] << bits;
        bits += 8;
      }
      let code = datum & mask;
      datum >>>= size;
      bits -= size;
      if (code === clear) {
        size = min + 1;
        mask = (1 << size) - 1;
        avail = clear + 2;
        old = -1;
        continue;
      }
      if (code === end || code > avail) break;
      if (old === -1) {
        stack[top++] = suffix[code];
        old = code;
        first = code;
        continue;
      }
      const read = code;
      if (code === avail) {
        stack[top++] = first;
        code = old;
      }
      while (code > clear) {
        stack[top++] = suffix[code];
        code = prefix[code];
      }
      first = suffix[code];
      stack[top++] = first;
      if (avail < 4096) {
        prefix[avail] = old;
        suffix[avail] = first;
        avail++;
        if ((avail & mask) === 0 && avail < 4096) {
          size++;
          mask += avail;
        }
      }
      old = read;
    }
    out[o++] = stack[--top];
  }
  return out;
}

/** Image rows in the order an interlaced GIF sends them. */
function interlace(h: number) {
  const rows: number[] = [];
  for (const [from, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let r = from; r < h; r += step) rows.push(r);
  return rows;
}

/**
 * Every frame of the GIF on white, at most `max` px on its long side (smaller still for very long
 * GIFs, and at most 120 frames kept, evenly), with start times in seconds.
 */
export function decodeGif(b: Uint8Array, max = 720): GifMovie {
  if (b.length < 14 || b[0] !== 0x47 || b[1] !== 0x49 || b[2] !== 0x46) throw Error("gif");
  const W = u16(b, 6), H = u16(b, 8);
  if (!W || !H || W > 4096 || H > 4096) throw Error("gif");
  // Browsers show delays under 0.02 s as 0.1 s.
  const delays = [...images(b)].map((f) => (f.delay > 1 ? f.delay / 100 : .1));
  if (!delays.length) throw Error("gif");
  const step = Math.max(1, Math.ceil(delays.length / 120)), kept = Math.ceil(delays.length / step);
  const k = Math.min(1, max / Math.max(W, H), Math.sqrt(40e6 / (W * H * 4 * kept)));
  const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
  const full = Object.assign(document.createElement("canvas"), { width: W, height: H }), fd = full.getContext("2d")!;
  const screen = new ImageData(W, H), px = screen.data;
  const frames: HTMLCanvasElement[] = [], times: number[] = [];
  let n = 0, t = 0;
  for (const f of images(b)) {
    const prior = f.disposal === 3 ? px.slice() : null;
    const indices = lzw(f.min, joined(b, f.start), f.w * f.h), rows = f.interlaced ? interlace(f.h) : null;
    const pal = f.palette ?? grey;
    for (let r = 0; r < f.h; r++) {
      const y = f.y + (rows ? rows[r] : r);
      if (y >= H) continue;
      for (let c = 0; c < f.w && f.x + c < W; c++) {
        const i = indices[r * f.w + c];
        if (i === f.transparent || 3 * i + 2 >= pal.length) continue;
        const q = 4 * (y * W + f.x + c);
        px[q] = pal[3 * i];
        px[q + 1] = pal[3 * i + 1];
        px[q + 2] = pal[3 * i + 2];
        px[q + 3] = 255;
      }
    }
    if (n % step === 0) {
      fd.putImageData(screen, 0, 0);
      const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), d = c.getContext("2d", { willReadFrequently: true })!;
      d.fillStyle = "#fff";
      d.fillRect(0, 0, w, h);
      d.imageSmoothingQuality = "high";
      d.drawImage(full, 0, 0, w, h);
      frames.push(c);
      times.push(t);
    }
    // What the next frame starts from.
    if (f.disposal === 2) {
      for (let y = f.y; y < Math.min(H, f.y + f.h); y++) px.fill(0, 4 * (y * W + f.x), 4 * (y * W + Math.min(W, f.x + f.w)));
    } else if (prior) px.set(prior);
    t += delays[n];
    n++;
  }
  return { frames, times, duration: t, w, h };
}

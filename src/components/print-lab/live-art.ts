import { liveClean, liveColors, liveLayout, livePicks, liveRibs, liveSlits, liveStrip, type LiveModel, type LiveSpec, type LiveTones } from "@/lib/print-lab/live";
import { decodeGif, type GifMovie } from "./gif";
import { createSegmenter } from "./shadow-portrait";

const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const MAX = 720;

/** A clip's frames at working size (≤ 720 px), all the same size. */
export type Clip = { frames: HTMLCanvasElement[]; w: number; h: number };
/** Per frame and pixel, how much it belongs to the picture (0…1). */
export type Values = Float32Array[];
/** The part of the frames that fills the picture, in frame pixels. */
export type Crop = { x: number; y: number; w: number; h: number };
export type Framing = { zoom: number; x: number; y: number };
export const framingDefault: Framing = { zoom: 100, x: 0, y: 0 };

/* ───────────────────────────── Sources ───────────────────────────── */

/** A moving source: a video file (played by the browser) or a GIF (decoded here). */
export type Video = { kind: "video"; video: HTMLVideoElement; url: string; duration: number } | ({ kind: "gif" } & GifMovie);

export const isGif = (file: File) => file.type === "image/gif" || /\.gif$/i.test(file.name);
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** The media element's next `name` event; fails on its error event or after `ms`. */
function once(el: HTMLMediaElement, name: string, ms: number) {
  return new Promise<void>((resolve, reject) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      el.removeEventListener(name, yes);
      el.removeEventListener("error", no);
      if (ok) resolve(); else reject(Error("video"));
    };
    const yes = () => done(true), no = () => done(false), timer = setTimeout(no, ms);
    el.addEventListener(name, yes);
    el.addEventListener("error", no);
  });
}

/** A GIF's bytes as a movie. */
export async function openGif(file: Blob): Promise<Video> {
  if (!file.size || file.size > 40 * 1024 * 1024) throw Error("gif");
  try {
    return { kind: "gif", ...decodeGif(new Uint8Array(await file.arrayBuffer()), MAX) };
  } catch {
    throw Error("gif");
  }
}

/**
 * A video file or a GIF. iPhone videos (MOV, HEVC, HDR, rotated) work wherever the browser plays
 * them; the file itself never leaves the device.
 */
export async function openVideo(file: File): Promise<Video> {
  if (isGif(file)) return openGif(file);
  if ((!file.type.startsWith("video/") && !/\.(mp4|m4v|mov|qt|webm|3gp|3g2|mkv)$/i.test(file.name)) || !file.size) throw Error("video");
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = video.defaultMuted = true;
  video.playsInline = true;
  video.preload = "auto";
  for (const a of ["muted", "playsinline", "webkit-playsinline"]) video.setAttribute(a, "");
  // Safari on iPhone decodes pictures only for a video that is in the page: keep it there, unseen.
  video.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1";
  document.body.append(video);
  try {
    const meta = once(video, "loadedmetadata", 30000);
    video.src = url;
    video.load();
    await meta;
    // Safari loads no picture before playback starts: a muted inline start, stopped at once, wakes the decoder.
    if (video.readyState < 2) {
      const data = once(video, "loadeddata", 15000);
      await video.play().catch(() => {});
      video.pause();
      await data.catch(() => {});
    }
    let duration = video.duration;
    // A few recorders leave the length open: a seek past the end settles it.
    if (!Number.isFinite(duration)) {
      const seeked = once(video, "seeked", 8000);
      video.currentTime = 1e6;
      await seeked.catch(() => {});
      duration = video.duration;
    }
    if (!video.videoWidth || !video.videoHeight || !Number.isFinite(duration) || duration <= 0) throw Error("video");
    return { kind: "video", video, url, duration };
  } catch {
    video.remove();
    URL.revokeObjectURL(url);
    throw Error("video");
  }
}
export function closeVideo(v?: Video) {
  if (!v || v.kind !== "video") return;
  v.video.pause();
  v.video.removeAttribute("src");
  v.video.load();
  v.video.remove();
  URL.revokeObjectURL(v.url);
}

/** Seeks and waits for that moment's picture (Safari can report "seeked" a frame early). */
async function seek(v: HTMLVideoElement, t: number) {
  if (Math.abs(v.currentTime - t) < 1e-3 && v.readyState >= 2) return;
  const rv = v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
  const shown = rv.requestVideoFrameCallback ? new Promise<void>((resolve) => rv.requestVideoFrameCallback!(() => resolve())) : null;
  const seeked = once(v, "seeked", 15000);
  v.currentTime = t;
  await seeked;
  if (v.readyState < 2) await once(v, "canplay", 5000).catch(() => {});
  if (shown) await Promise.race([shown, wait(250)]);
}

/** n frames spread evenly from `start` over `length` seconds (a GIF wraps round, as it loops). */
export async function videoFrames(v: Video, start: number, length: number, n: number): Promise<Clip> {
  if (v.kind === "gif") {
    const frames = Array.from({ length: n }, (_, i) => {
      const t = (start + length * i / n) % v.duration;
      let k = 0;
      while (k + 1 < v.times.length && v.times[k + 1] <= t + 1e-6) k++;
      const c = canvas(v.w, v.h);
      c.getContext("2d", { willReadFrequently: true })!.drawImage(v.frames[k], 0, 0);
      return c;
    });
    return { frames, w: v.w, h: v.h };
  }
  const { video, duration } = v;
  const k = Math.min(1, MAX / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.max(1, Math.round(video.videoWidth * k)), h = Math.max(1, Math.round(video.videoHeight * k));
  const frames: HTMLCanvasElement[] = [];
  for (let i = 0; i < n; i++) {
    await seek(video, Math.max(0, Math.min(duration - .03, start + length * i / n)));
    const c = canvas(w, h), d = c.getContext("2d", { willReadFrequently: true })!;
    d.fillStyle = "#fff";
    d.fillRect(0, 0, w, h);
    d.drawImage(video, 0, 0, w, h);
    frames.push(c);
  }
  return { frames, w, h };
}

/** Photos as frames, in the order given, fitted on one canvas size (the first photo's). */
export async function photoFrames(files: File[]): Promise<Clip> {
  const images = await Promise.all(files.map(async (file) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 25 * 1024 * 1024) throw Error("photo");
    const bitmap = await createImageBitmap(file).catch(() => { throw Error("photo"); });
    return bitmap;
  }));
  const first = images[0], k = Math.min(1, MAX / Math.max(first.width, first.height));
  const w = Math.round(first.width * k), h = Math.round(first.height * k);
  const frames = images.map((b) => {
    const c = canvas(w, h), d = c.getContext("2d", { willReadFrequently: true })!, s = Math.max(w / b.width, h / b.height);
    d.fillStyle = "#fff";
    d.fillRect(0, 0, w, h);
    d.drawImage(b, (w - b.width * s) / 2, (h - b.height * s) / 2, b.width * s, b.height * s);
    b.close();
    return c;
  });
  return { frames, w, h };
}

/**
 * The sample: a runner as a bold pictogram, one stride over the frames. For four colours in
 * greys that fall on the palette's tones: far limbs, shirt and shadow lighter than the rest.
 */
export function sampleClip(n: number, colors: LiveTones = 2): Clip {
  const w = 480, h = 640;
  const frames = Array.from({ length: n }, (_, i) => {
    const c = canvas(w, h), d = c.getContext("2d", { willReadFrequently: true })!;
    d.fillStyle = "#fff";
    d.fillRect(0, 0, w, h);
    runner(d, w, h, i / n * Math.PI * 2, colors === 4);
    return c;
  });
  return { frames, w, h };
}
function runner(d: CanvasRenderingContext2D, w: number, h: number, phase: number, tonal: boolean) {
  const u = h / 10, ground = h * .9, lean = .2;
  const bob = Math.abs(Math.cos(phase)) * u * .22;
  const hip: [number, number] = [w * .47, ground - 3.15 * u - bob];
  const ink = (grey: string) => { d.fillStyle = d.strokeStyle = tonal ? grey : "#000"; };
  d.lineCap = d.lineJoin = "round";
  if (tonal) {
    ink("#b4b4b4");
    d.beginPath();
    d.ellipse(w * .5, ground + .12 * u, (1.5 - .25 * Math.abs(Math.cos(phase))) * u, .16 * u, 0, 0, Math.PI * 2);
    d.fill();
  }
  const limb = (from: [number, number], a: number, l1: number, b: number, l2: number, width: number) => {
    const knee: [number, number] = [from[0] + Math.sin(a) * l1, from[1] + Math.cos(a) * l1];
    const end: [number, number] = [knee[0] + Math.sin(b) * l2, knee[1] + Math.cos(b) * l2];
    d.lineWidth = width;
    d.beginPath();
    d.moveTo(...from);
    d.lineTo(...knee);
    d.lineTo(...end);
    d.stroke();
  };
  const shoulder: [number, number] = [hip[0] + Math.sin(lean) * 2.25 * u, hip[1] - Math.cos(lean) * 2.25 * u];
  const side = (k: number) => {
    const p = phase + k * Math.PI;
    const thigh = .62 * Math.sin(p), bend = .2 + 1.15 * Math.max(0, Math.sin(p + 1.25));
    limb(hip, thigh, 1.62 * u, thigh - bend, 1.62 * u, .5 * u);
    const arm = -.85 * Math.sin(p);
    limb([shoulder[0] - Math.sin(lean) * .25 * u, shoulder[1] + .25 * u], arm, 1.15 * u, arm + 1.45, 1.05 * u, .38 * u);
  };
  // Far limbs, body and head, then the near limbs in front.
  ink("#777777");
  side(0);
  ink("#b0b0b0");
  d.lineWidth = .78 * u;
  d.beginPath();
  d.moveTo(...hip);
  d.lineTo(...shoulder);
  d.stroke();
  ink("#222222");
  d.beginPath();
  d.arc(shoulder[0] + Math.sin(lean) * .95 * u, shoulder[1] - Math.cos(lean) * .95 * u, .58 * u, 0, Math.PI * 2);
  d.fill();
  side(1);
}

/* ───────────────────────────── Masks ───────────────────────────── */

/** The people in every frame (AI), as probabilities. Null when a frame has nobody in it. */
export async function personValues(clip: Clip): Promise<Values | null> {
  const segmenter = await createSegmenter();
  try {
    const out: Values = [];
    for (const frame of clip.frames) {
      let values: Float32Array | null = null;
      segmenter.segment(frame, (result) => {
        const masks = result.confidenceMasks;
        const mask = masks?.[1] ?? masks?.[0];
        if (!mask) return;
        const prob = mask.getAsFloat32Array(), v = new Float32Array(clip.w * clip.h);
        for (let y = 0; y < clip.h; y++) for (let x = 0; x < clip.w; x++)
          v[y * clip.w + x] = prob[Math.min(mask.height - 1, Math.floor(y * mask.height / clip.h)) * mask.width + Math.min(mask.width - 1, Math.floor(x * mask.width / clip.w))];
        values = v;
      });
      if (!values) return null;
      out.push(values);
    }
    let found = 0;
    for (const v of out) {
      let count = 0;
      for (let i = 0; i < v.length; i++) count += v[i] > .5 ? 1 : 0;
      if (count > v.length * .01) found++;
    }
    return found >= Math.ceil(out.length / 2) ? out : null;
  } finally {
    segmenter.close();
  }
}

/** Darkness of every pixel (0 white … 1 black), for pictures without people. */
export function toneValues(clip: Clip): Values {
  return clip.frames.map((frame) => {
    const data = frame.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, clip.w, clip.h).data, v = new Float32Array(clip.w * clip.h);
    for (let i = 0; i < v.length; i++) v[i] = 1 - (.2126 * data[4 * i] + .7152 * data[4 * i + 1] + .0722 * data[4 * i + 2]) / 255;
    return v;
  });
}

function sample(v: Float32Array, w: number, h: number, x: number, y: number) {
  x -= .5;
  y -= .5;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= w || j >= h ? 0 : v[j * w + i]);
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}
/**
 * A strip stands for its frame over a whole period (the other frames' strips lie between), so it
 * takes the mean across that span: no flicker from detail finer than the slits can show.
 */
function sampleSpan(v: Float32Array, w: number, h: number, x: number, y: number, span: number) {
  return (sample(v, w, h, x - .375 * span, y) + sample(v, w, h, x - .125 * span, y) + sample(v, w, h, x + .125 * span, y) + sample(v, w, h, x + .375 * span, y)) / 4;
}

/**
 * Where the picture sits in the frames: around everything that moves (all frames together),
 * at the picture's shape, then zoomed and shifted by the customer.
 */
export function cropFor(spec: LiveSpec, clip: Clip, values: Values, cut: number, invert: boolean, f: Framing): Crop {
  const g = liveLayout(spec), aspect = g.W / g.H;
  let x0 = clip.w, y0 = clip.h, x1 = -1, y1 = -1;
  const step = Math.max(1, Math.round(Math.max(clip.w, clip.h) / 240));
  for (const v of values) for (let y = 0; y < clip.h; y += step) for (let x = 0; x < clip.w; x += step) {
    if ((v[y * clip.w + x] >= cut) === invert) continue;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  let cx = clip.w / 2, cy = clip.h / 2, cw = clip.w, ch = clip.h;
  if (x1 > x0 && y1 > y0 && !invert) {
    cx = (x0 + x1) / 2; cy = (y0 + y1) / 2;
    cw = (x1 - x0) * 1.16; ch = (y1 - y0) * 1.12;
  }
  if (cw / ch > aspect) ch = cw / aspect; else cw = ch * aspect;
  const k = 100 / f.zoom;
  cw *= k; ch *= k;
  // Stay on the frames where the crop fits; where it does not, a subject cut by the frame's edge
  // (a portrait's shoulders) keeps that edge, so the picture has no empty band past it.
  const edge = 2 * step, found = x1 > x0 && y1 > y0 && !invert;
  const place = (c: number, size: number, full: number, lo: number, hi: number) =>
    size <= full ? Math.max(size / 2, Math.min(full - size / 2, c))
      : found && hi >= full - edge && lo > edge ? full - size / 2
        : found && lo <= edge && hi < full - edge ? size / 2 : c;
  cx = place(cx, cw, clip.w, x0, x1);
  cy = place(cy, ch, clip.h, y0, y1);
  cx += f.x / 100 * cw; cy += f.y / 100 * ch;
  return { x: cx - cw / 2, y: cy - ch / 2, w: cw, h: ch };
}

/** The woven picture in two colours: strip c is frame c mod n, ink where its value passes `cut`. */
export function weave(spec: LiveSpec, clip: Clip, values: Values, crop: Crop, cut: number, invert: boolean) {
  const g = liveLayout(spec), cells = new Uint8Array(g.cols * g.rows), span = crop.w * g.n / g.cols;
  for (let c = 0; c < g.cols; c++) {
    const v = values[c % g.n % values.length], x = crop.x + (c + .5) / g.cols * crop.w;
    for (let j = 0; j < g.rows; j++) {
      const y = crop.y + (j + .5) / g.rows * crop.h;
      cells[j * g.cols + c] = (sampleSpan(v, clip.w, clip.h, x, y, span) >= cut) !== invert ? 1 : 0;
    }
  }
  return liveClean(cells, g.cols, g.rows);
}

/**
 * The woven picture in four colours, poster style. With people the background is paper and the
 * person takes the three tones by darkness; without, the whole frame takes all four. Darkness
 * is stretched a little over the picture (all frames together, so frames match), then `bias`
 * (−0.4…0.4) makes it darker or lighter.
 */
export function weaveTones(spec: LiveSpec, clip: Clip, tones: Values, people: Values | null, crop: Crop, bias: number) {
  const g = liveLayout(spec), count = g.cols * g.rows, span = crop.w * g.n / g.cols;
  const dark = new Float32Array(count), inside = new Uint8Array(count), hist = new Uint32Array(256);
  for (let c = 0; c < g.cols; c++) {
    const f = c % g.n, t = tones[f % tones.length], p = people?.[f % people.length], x = crop.x + (c + .5) / g.cols * crop.w;
    for (let j = 0; j < g.rows; j++) {
      const y = crop.y + (j + .5) / g.rows * crop.h, q = j * g.cols + c;
      if (p && sampleSpan(p, clip.w, clip.h, x, y, span) < .5) continue;
      const d = sampleSpan(t, clip.w, clip.h, x, y, span);
      dark[q] = d;
      inside[q] = 1;
      hist[Math.max(0, Math.min(255, Math.round(d * 255)))]++;
    }
  }
  let total = 0;
  for (const v of hist) total += v;
  const at = (share: number) => {
    let sum = 0;
    for (let i = 0; i < 256; i++) if ((sum += hist[i]) >= share * total) return i / 255;
    return 1;
  };
  // A gentle stretch: a dull clip gains contrast, a crisp one (a cartoon GIF) keeps its tones.
  const lo = total ? Math.min(at(.01), .3) : 0, hi = total ? Math.max(at(.995), .7) : 1;
  const cells = new Uint8Array(count);
  for (let q = 0; q < count; q++) {
    if (!inside[q]) continue;
    const d = Math.max(0, Math.min(1, (dark[q] - lo) / (hi - lo))) + bias;
    cells[q] = people ? (d < 1 / 3 ? 1 : d < 2 / 3 ? 2 : 3) : d < .25 ? 0 : d < .5 ? 1 : d < .75 ? 2 : 3;
  }
  return liveClean(cells, g.cols, g.rows);
}

/* ───────────────────────────── Drawing ───────────────────────────── */

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const dim = (hex: string, k: number) => "#" + rgbOf(hex).map((v) => Math.round(v * k).toString(16).padStart(2, "0")).join("");

/** Display colours: a light frame a touch darker than the paper it is printed in. */
export function frameShade(m: Pick<LiveModel, "spec">) {
  const s = m.spec;
  if (s.frame === "black") return liveColors.black;
  if (s.colors === 4) return dim(livePicks(s)[0], .95);
  return s.frame === "white" ? "#F1EEE6" : liveColors[s.frame];
}

/** One pixel per cell, in its colour. */
export function cellsImage(m: LiveModel) {
  const c = canvas(m.cols, m.rows), d = c.getContext("2d")!, img = d.createImageData(m.cols, m.rows);
  const colors = livePicks(m.spec).map(rgbOf);
  for (let i = 0; i < m.cells.length; i++) img.data.set([...colors[m.cells[i]], 255], 4 * i);
  d.putImageData(img, 0, 0);
  return c;
}

/** Frame f alone, as the eye sees it through the slits (each strip stretched over its period). */
export function frameImage(m: LiveModel, f: number) {
  const w = m.cols / m.n, c = canvas(w, m.rows), d = c.getContext("2d")!, img = d.createImageData(w, m.rows);
  const colors = livePicks(m.spec).map(rgbOf);
  for (let j = 0; j < m.rows; j++) for (let i = 0; i < w; i++) img.data.set([...colors[m.cells[j * m.cols + i * m.n + f]], 255], 4 * (j * w + i));
  d.putImageData(img, 0, 0);
  return c;
}

export type Scene = { scale: number; x0: number; y0: number };
/** Millimetres to canvas pixels, a strip a whole number of pixels wide, centred. */
export function sceneFor(el: HTMLCanvasElement, m: LiveModel): Scene {
  const spanX = m.gw + m.travel + 16, spanY = m.fh + 16;
  const fit = Math.min(el.width / spanX, el.height / spanY);
  const strip = Math.max(1, Math.floor(fit * liveStrip));
  const scale = strip / liveStrip;
  return { scale, x0: Math.round(el.width / 2), y0: Math.round(el.height / 2) };
}

/**
 * The frame as it stands: body, picture, the grille slid `offset` mm to the right, bezels.
 * Without the grille the picture shows its woven strips.
 */
export function drawLive(el: HTMLCanvasElement, m: LiveModel, image: HTMLCanvasElement, offset: number, grille: boolean) {
  const d = el.getContext("2d")!, s = sceneFor(el, m);
  const X = (mm: number) => Math.round(s.x0 + mm * s.scale), Y = (mm: number) => Math.round(s.y0 - mm * s.scale);
  d.clearRect(0, 0, el.width, el.height);
  const shade = frameShade(m);
  // Body with a soft shadow on the table behind it.
  d.save();
  d.shadowColor = "#2a1d1440";
  d.shadowBlur = 26 * s.scale;
  d.shadowOffsetY = 7 * s.scale;
  d.fillStyle = shade;
  roundRect(d, X(-m.fw / 2), Y(m.fh / 2), X(m.fw / 2) - X(-m.fw / 2), Y(-m.fh / 2) - Y(m.fh / 2), 3 * s.scale);
  d.fill();
  d.restore();
  d.imageSmoothingEnabled = false;
  d.drawImage(image, X(-m.W / 2), Y(m.H / 2), X(m.W / 2) - X(-m.W / 2), Y(-m.H / 2) - Y(m.H / 2));
  if (grille) {
    const o = Math.round(offset * s.scale) / s.scale;
    const left = X(-m.gw / 2 + o), right = X(m.gw / 2 + o), top = Y(m.gh / 2), bottom = Y(-m.gh / 2);
    // Bars between the slits; margins, ribs and the finger tabs are solid.
    d.fillStyle = liveColors.black;
    const slits = liveSlits(m);
    let x = left;
    const bandTop = Y(m.H / 2 + .5), bandBottom = Y(-m.H / 2 - .5);
    d.fillRect(left, top, right - left, bandTop - top);
    d.fillRect(left, bandBottom, right - left, bottom - bandBottom);
    for (const [a, b] of slits) {
      const sa = X(a + o);
      d.fillRect(x, bandTop, sa - x, bandBottom - bandTop);
      x = X(b + o);
    }
    d.fillRect(x, bandTop, right - x, bandBottom - bandTop);
    for (const y of liveRibs(m)) d.fillRect(left, Y(y + .3), right - left, Math.max(1, Y(y - .3) - Y(y + .3)));
    // A sheen on the plastic and grip lines on both tabs.
    const sheen = d.createLinearGradient(0, top, 0, bottom);
    sheen.addColorStop(0, "#ffffff1c");
    sheen.addColorStop(.5, "#ffffff00");
    sheen.addColorStop(1, "#00000022");
    d.fillStyle = sheen;
    d.fillRect(left, top, right - left, bottom - top);
    d.strokeStyle = "#ffffff26";
    d.lineWidth = Math.max(1, .5 * s.scale);
    for (const side of [-1, 1]) for (let k = 0; k < 3; k++) {
      const gx = X(side * (m.gw / 2 - m.tab / 2 + (k - 1) * 2.2) + o);
      d.beginPath();
      d.moveTo(gx, Y(m.H * .18));
      d.lineTo(gx, Y(-m.H * .18));
      d.stroke();
    }
  }
  // Bezels over the rails, with the lip's shadow on the grille.
  for (const side of [1, -1]) {
    const inner = side * (m.H / 2 + m.margin - m.lip), outer = side * m.fh / 2;
    const y0 = Y(Math.max(inner, outer)), y1 = Y(Math.min(inner, outer));
    d.fillStyle = "#00000024";
    d.fillRect(X(-m.fw / 2), side > 0 ? y1 : y0 - Math.max(1, s.scale * .6), X(m.fw / 2) - X(-m.fw / 2), Math.max(1, s.scale * .6));
    d.fillStyle = shade;
    d.fillRect(X(-m.fw / 2), y0, X(m.fw / 2) - X(-m.fw / 2), y1 - y0);
  }
  return s;
}

function roundRect(d: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  d.beginPath();
  d.moveTo(x + r, y);
  d.arcTo(x + w, y, x + w, y + h, r);
  d.arcTo(x + w, y + h, x, y + h, r);
  d.arcTo(x, y + h, x, y, r);
  d.arcTo(x, y, x + w, y, r);
  d.closePath();
}

/** Which frame the slits show with the grille at `offset` mm. */
export function shownFrame(m: LiveModel, offset: number) {
  const first = liveSlits(m)[0][0] + offset + m.W / 2;
  return ((Math.floor(first / liveStrip + 1e-6) % m.n) + m.n) % m.n;
}

/** A still of the first frame for the order (the clip itself is never sent). */
export function stillFile(clip: Clip): Promise<File> {
  const src = clip.frames[0], k = Math.max(1, 640 / Math.min(src.width, src.height));
  const c = canvas(Math.round(src.width * k), Math.round(src.height * k));
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(new File([b], "frame.jpg", { type: "image/jpeg" })) : reject(Error("photo"))), "image/jpeg", .9));
}

/** The grille offset (mm) whose slits sit exactly on frame f's strips, nearest the middle. */
export function offsetFor(m: LiveModel, f: number) {
  const o = f * liveStrip - liveSlits(m)[0][0] - m.W / 2;
  return o - m.period * Math.round(o / m.period);
}

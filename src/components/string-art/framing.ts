// Where the String Art crop starts: on the face (or faces), found in the customer's browser.
// String art lives or dies by the face filling the frame, and customers often upload a full-length
// photo, so the studio frames the face itself and the customer only fine-tunes.
//
// 1. MediaPipe's face detector (BlazeFace, Apache-2.0), run locally: the photo never leaves the
//    browser. Model and runtime are served by the site (/string-art, /vendor/mediapipe from
//    scripts/copy-vendor.mjs) and loaded only when a photo is chosen.
// 2. Without a face found: a plain backdrop (studio, AI portrait, figurine) gives the person's
//    outline, and the head is the part above the neck, where the outline narrows.
// 3. Otherwise the usual start: a little above the middle.
import type { FaceDetector } from "@mediapipe/tasks-vision";
import { backdrop } from "@/lib/string-art/engine";

export type Crop = { zoom: number; x: number; y: number };
export const defaultCrop: Crop = { zoom: 1.25, x: 0.5, y: 0.45 };
/** A face, in photo pixels. */
export type Box = { x: number; y: number; w: number; h: number };

const runtime = "/vendor/mediapipe";
let detector: Promise<FaceDetector> | null = null;

/** The crop to start from and the faces in it (none when framed by the outline). */
export async function findCrop(img: HTMLImageElement): Promise<{ crop: Crop; faces: Box[] } | null> {
  const W = img.naturalWidth,
    H = img.naturalHeight;
  try {
    const found = await withTimeout(faces(img), 12000);
    if (found.length) return frameFaces(found, W, H);
  } catch {
    // No detector (offline, missing runtime, old browser): fall back to the outline.
  }
  const crop = plainHead(img);
  return crop && { crop, faces: [] };
}

/**
 * The faces as focus points of a crop (0..1 across the square crop, radius as a share of its
 * side), for prepare(): the detector's box runs from the brows to the chin, so the point sits a
 * little higher and reaches over the hair.
 */
export function focusPoints(faces: Box[], img: HTMLImageElement, crop: Crop) {
  const W = img.naturalWidth,
    H = img.naturalHeight;
  const side = Math.min(W, H) / crop.zoom;
  const sx = Math.min(W - side, Math.max(0, crop.x * W - side / 2));
  const sy = Math.min(H - side, Math.max(0, crop.y * H - side / 2));
  return faces.map((b) => ({ x: (b.x + b.w / 2 - sx) / side, y: (b.y + b.h * 0.4 - sy) / side, r: (Math.max(b.w, b.h) * 0.58) / side }));
}

async function faces(img: HTMLImageElement): Promise<Box[]> {
  detector ??= (async () => {
    const { FilesetResolver, FaceDetector } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks(runtime);
    return quietly(() =>
      FaceDetector.createFromOptions(files, {
        baseOptions: { modelAssetPath: "/string-art/face-detector.tflite", delegate: "CPU" },
        runningMode: "IMAGE",
        minDetectionConfidence: 0.5,
      }),
    );
  })();
  let d: FaceDetector;
  try {
    d = await detector;
  } catch (e) {
    detector = null;
    throw e;
  }
  const W = img.naturalWidth,
    H = img.naturalHeight;
  // The detector sees a small picture, so a face in a full-length photo can be too small for it:
  // after the whole photo, look again at its upper square (portrait) or middle square (landscape).
  const regions: Box[] = [{ x: 0, y: 0, w: W, h: H }];
  if (H > W * 1.15) regions.push({ x: 0, y: 0, w: W, h: W });
  if (W > H * 1.15) regions.push({ x: (W - H) / 2, y: 0, w: H, h: H });
  for (const r of regions) {
    const scale = Math.min(1, 1024 / Math.max(r.w, r.h));
    const c = document.createElement("canvas");
    c.width = Math.round(r.w * scale);
    c.height = Math.round(r.h * scale);
    c.getContext("2d")!.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
    const boxes = (await quietly(() => d.detect(c))).detections
      .filter((f) => f.boundingBox && (f.categories[0]?.score ?? 0) >= 0.5)
      .map((f) => {
        const b = f.boundingBox!;
        return { x: r.x + b.originX / scale, y: r.y + b.originY / scale, w: b.width / scale, h: b.height / scale };
      });
    if (boxes.length) return boxes;
  }
  return [];
}

/** All faces of a similar size (a couple, a family) with room for hair, ears and chin. */
function frameFaces(boxes: Box[], W: number, H: number): { crop: Crop; faces: Box[] } {
  const big = Math.max(...boxes.map((b) => Math.max(b.w, b.h)));
  const keep = boxes.filter((b) => Math.max(b.w, b.h) >= big * 0.45);
  const x0 = Math.min(...keep.map((b) => b.x)),
    x1 = Math.max(...keep.map((b) => b.x + b.w)),
    y0 = Math.min(...keep.map((b) => b.y)),
    y1 = Math.max(...keep.map((b) => b.y + b.h));
  const face = keep.reduce((s, b) => s + Math.max(b.w, b.h), 0) / keep.length;
  // The detector's box runs from the brows to the chin; hair sits above it. Tight on purpose: the
  // face should fill the frame, and clothes below the chin pull thread away from it.
  return { crop: toCrop((x0 + x1) / 2, (y0 + y1) / 2 - face * 0.14, Math.max(x1 - x0, y1 - y0) + face * 0.75, W, H), faces: keep };
}

/** On a plain backdrop: the head is the outline above the first narrowing (the neck). */
function plainHead(img: HTMLImageElement): Crop | null {
  const W = img.naturalWidth,
    H = img.naturalHeight;
  const s = Math.min(1, 256 / Math.max(W, H));
  const w = Math.max(8, Math.round(W * s)),
    h = Math.max(8, Math.round(H * s));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
  const bg = backdrop(lum, w, h);
  if (!bg) return null;
  const width = new Float32Array(h),
    sumX = new Float32Array(h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!bg[y * w + x]) {
        width[y]++;
        sumX[y] += x;
      }
  let top = 0;
  while (top < h && width[top] < Math.max(3, w * 0.02)) top++;
  if (top > h - 10) return null;
  let max = 0,
    neck = -1;
  for (let y = top; y < h && neck < 0; y++) {
    max = Math.max(max, width[y]);
    if (y - top > max * 0.6 && width[y] < max * 0.8) {
      neck = y;
      for (let k = y; k < Math.min(h, y + max * 0.4); k++) if (width[k] < width[neck]) neck = k;
    }
  }
  if (neck < 0) return null;
  let sx = 0,
    n = 0;
  for (let y = top; y <= neck; y++) {
    sx += sumX[y];
    n += width[y];
  }
  const side = Math.max(neck - top, max) * 1.35;
  return toCrop(sx / n / s, (top + (neck - top) / 2 + side * 0.04) / s, side / s, W, H);
}

function toCrop(cx: number, cy: number, side: number, W: number, H: number): Crop {
  const short = Math.min(W, H);
  side = Math.min(short, Math.max(short / 4, side));
  const hx = side / 2 / W,
    hy = side / 2 / H;
  return {
    zoom: Math.round((short / side) * 100) / 100,
    x: Math.min(1 - hx, Math.max(hx, cx / W)),
    y: Math.min(1 - hy, Math.max(hy, cy / H)),
  };
}

/** The runtime prints routine start-up notes (TensorFlow Lite, OpenGL) as console errors. */
async function quietly<T>(work: () => T | Promise<T>): Promise<T> {
  const { error, warn } = console;
  const routine = (a: unknown) => typeof a === "string" && /^(INFO: |[IW]\d{4} )/.test(a);
  console.error = (...a: unknown[]) => void (routine(a[0]) || error(...a));
  console.warn = (...a: unknown[]) => void (routine(a[0]) || warn(...a));
  try {
    return await work();
  } finally {
    console.error = error;
    console.warn = warn;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

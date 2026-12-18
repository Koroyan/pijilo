import {
  dualLayout,
  dualTones,
  paintLayout,
  paintIds,
  paintTexture,
  recipe,
  type DualMesh,
  type DualSpec,
  type PaintModel,
  type PaintSpec,
  type Tone,
} from "@/lib/print-lab/model";

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const grey = (data: Uint8ClampedArray, i: number) => 0.2126 * data[4 * i] + 0.7152 * data[4 * i + 1] + 0.0722 * data[4 * i + 2];

export type Picture = { image: HTMLImageElement | HTMLCanvasElement; file?: File; thumbnail: string };
export const sampleUrl = "/print-lab/sample.webp";

/** Decodes a photo (or the sample) and keeps a bounded working copy on a white background. */
export function loadPicture(file?: File, sample = sampleUrl): Promise<Picture> {
  if (file && (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > 12 * 1024 * 1024))
    return Promise.reject(Error("photo"));
  const image = new Image();
  const url = file ? URL.createObjectURL(file) : sample;
  image.src = url;
  return image
    .decode()
    .then(() => {
      const { naturalWidth: w, naturalHeight: h } = image;
      if ((file && Math.min(w, h) < 300) || w * h > 48000000) throw Error("photo");
      const factor = Math.min(1, 2800 / Math.max(w, h));
      const work = canvas(Math.round(w * factor), Math.round(h * factor));
      const c = work.getContext("2d")!;
      c.fillStyle = "#fff";
      c.fillRect(0, 0, work.width, work.height);
      c.imageSmoothingQuality = "high";
      c.drawImage(image, 0, 0, work.width, work.height);
      const mini = canvas(96, 96),
        side = Math.min(work.width, work.height);
      mini.getContext("2d")!.drawImage(work, (work.width - side) / 2, (work.height - side) / 2, side, side, 0, 0, 96, 96);
      return { image: work, file, thumbnail: mini.toDataURL("image/jpeg", 0.84) };
    })
    .finally(() => {
      if (file) URL.revokeObjectURL(url);
    });
}

export function rotatePicture(p: Picture): Picture {
  const src = p.image,
    out = canvas(src.height, src.width),
    c = out.getContext("2d")!;
  c.translate(out.width, 0);
  c.rotate(Math.PI / 2);
  c.drawImage(src, 0, 0);
  return { ...p, image: out };
}

/* ───────────────────────────── Dual portrait ───────────────────────────── */

/** A square crop: centre as a fraction of the photo, zoom in percent (100 = the whole short side). */
export type Pose = { x: number; y: number; zoom: number };
export const poseCentre: Pose = { x: 0.5, y: 0.5, zoom: 100 };
export const samplePoses: [Pose, Pose] = [
  { x: 0.316, y: 0.248, zoom: 226 },
  { x: 0.673, y: 0.364, zoom: 252 },
];

/** The visible square of the photo in pixels, with the centre kept inside the picture. */
export function square(p: Picture, pose: Pose) {
  const iw = p.image.width,
    ih = p.image.height,
    view = Math.min(iw, ih) / (pose.zoom / 100);
  const cx = clamp(pose.x * iw, view / 2, iw - view / 2),
    cy = clamp(pose.y * ih, view / 2, ih - view / 2);
  return { view, cx, cy, iw, ih };
}

export function dualCrop(p: Picture, pose: Pose) {
  const out = canvas(512, 512),
    c = out.getContext("2d")!;
  const { view, cx, cy } = square(p, pose);
  c.fillStyle = "#fff";
  c.fillRect(0, 0, 512, 512);
  c.imageSmoothingQuality = "high";
  c.drawImage(p.image, cx - view / 2, cy - view / 2, view, view, 0, 0, 512, 512);
  return out;
}

/** Both photos → the mesh the server will print. Every face is projected from its own square crop. */
export function dualMesh(spec: DualSpec, crops: [HTMLCanvasElement, HTMLCanvasElement]) {
  const g = dualLayout(spec);
  const sides = crops.map((crop) => {
    const t = canvas(g.n, g.m + 1);
    const c = t.getContext("2d", { willReadFrequently: true })!;
    c.imageSmoothingQuality = "high";
    c.drawImage(crop, 0, 0, t.width, t.height);
    const data = c.getImageData(0, 0, t.width, t.height).data;
    const values = new Float32Array(g.n * (g.m + 1));
    for (let i = 0; i < values.length; i++) values[i] = grey(data, i);
    return dualTones(values, g, spec.contrast);
  });
  const mesh: DualMesh = { ...g, left: sides[0].tones, right: sides[1].tones };
  return { mesh, blank: [sides[0].blank, sides[1].blank] as [boolean, boolean] };
}

/** The panel seen from `angle` degrees (−45 shows A, +45 shows B), far away or as a close-up of the ridges. */
export function drawDual(ctx: CanvasRenderingContext2D, mesh: DualMesh, angleDeg: number, near: boolean) {
  const { n, m, w, h, base, left, right } = mesh;
  const angle = (angleDeg * Math.PI) / 180,
    cs = Math.cos(angle),
    sn = Math.sin(angle);
  const t = clamp((1 - Math.tan(angle)) / 2);
  const W = ctx.canvas.width,
    H = ctx.canvas.height;
  const scale = (near ? 1.5 : 1) * Math.min((W * 0.865) / w, (H * 0.675) / h);
  const panelW = scale * w * cs,
    panelH = scale * h,
    px = panelW / n,
    dy = panelH / m;
  const leftEdge = (W - panelW) / 2,
    top = (H - panelH) / 2 - H * 0.015;
  const lean = Math.tan(angle) * 0.077;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(leftEdge, top - (lean * panelW) / 2);
  ctx.transform(1, lean, 0, 1, 0, 0);
  ctx.fillStyle = "#15231f";
  ctx.shadowColor = "#050f0d99";
  ctx.shadowBlur = 58;
  ctx.shadowOffsetX = scale * 2;
  ctx.shadowOffsetY = scale * 5;
  ctx.fillRect(0, 0, panelW, panelH);
  ctx.shadowColor = "transparent";
  const path = (points: number[][], color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  };
  const side = sn > 0 ? panelW : 0,
    d = base * sn * scale;
  if (Math.abs(d) > 0.001)
    path(
      [
        [side, 0],
        [side + d, -0.4],
        [side + d, panelH],
        [side, panelH],
      ],
      sn < 0 ? "#b8b5a3" : "#a6a499",
    );
  const smooth = canvas(n, m + 1);
  const bc = smooth.getContext("2d")!,
    data = bc.createImageData(n, m + 1);
  for (let i = 0; i < left.length; i++) {
    const v = t * left[i] + (1 - t) * right[i];
    const lum = (1 - v) * 231 + v * 19;
    data.data[i * 4] = lum * 1.03;
    data.data[i * 4 + 1] = lum * 1.02;
    data.data[i * 4 + 2] = lum * 0.98;
    data.data[i * 4 + 3] = 255;
  }
  bc.putImageData(data, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(smooth, 0, 0, panelW, panelH);
  // Far: the average tone of each pair of visible faces. Near: the projected black wedge of every ridge.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, panelW, panelH);
  ctx.clip();
  const mask = canvas(Math.max(1, Math.ceil(panelW)), Math.max(1, Math.ceil(panelH)));
  const b = mask.getContext("2d")!;
  b.fillStyle = "#f2eee4";
  b.fillRect(0, 0, mask.width, mask.height);
  for (let i = 0; i < n; i++) {
    const peak = (i + t) * px,
      L = t * px,
      R = px - L;
    b.fillStyle = "#e5e3d7";
    b.fillRect(peak, 0, R, panelH);
    b.beginPath();
    for (let j = 0; j <= m; j++) {
      const x = peak - L * left[j * n + i];
      if (!j) b.moveTo(x, 0);
      else b.lineTo(x, j * dy);
    }
    for (let j = m; j >= 0; j--) b.lineTo(peak + R * right[j * n + i], j * dy);
    b.closePath();
    b.fillStyle = "#141919";
    b.fill();
  }
  ctx.globalAlpha = near ? 1 : 0.16;
  ctx.drawImage(mask, 0, 0);
  ctx.restore();
  ctx.restore();
}

/* ───────────────────────────── Filament painting ───────────────────────────── */

export type Frame = { x: number; y: number; zoom: number };
export const frameCentre: Frame = { x: 0.5, y: 0.5, zoom: 100 };
export type PaintScene = PaintModel & { fw: number; fh: number; sw: number; sh: number; cx: number; cy: number; blank: boolean };

/** Photo, crop and tones → one colour rank per grid point of the relief (see paintIds). */
export function paintScene(p: Picture, spec: PaintSpec, frame: Frame, tone: Tone): PaintScene {
  const r = recipe(spec);
  const g = paintLayout(spec);
  const { w, h, nx, ny } = g,
    W = nx + 1,
    H = ny + 1;
  const photo = p.image,
    gap = spec.edge,
    sw = w - 2 * gap,
    sh = h - 2 * gap;
  const px = (Math.max(sw / photo.width, sh / photo.height) * frame.zoom) / 100;
  const fw = sw / px,
    fh = sh / px;
  const cx = clamp(frame.x * photo.width, fw / 2, photo.width - fw / 2),
    cy = clamp(frame.y * photo.height, fh / 2, photo.height - fh / 2);
  const pad = canvas(W, H),
    ctx = pad.getContext("2d", { willReadFrequently: true })!;
  const dx = (nx * gap) / w,
    dy = (ny * gap) / h;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, cx - fw / 2, cy - fh / 2, fw, fh, dx, dy, W - 2 * dx, H - 2 * dy);
  const bytes = ctx.getImageData(0, 0, W, H).data,
    gray = new Float32Array(W * H);
  const bx = Math.ceil(dx),
    by = Math.ceil(dy);
  for (let j = by; j < H - by; j++) for (let i = bx; i < W - bx; i++) gray[j * W + i] = grey(bytes, j * W + i);
  const { ids, peak, low } = paintIds(gray, g, bx, by, tone, r.map);
  return { w, h, nx, ny, r, ids, peak: r.base + peak, fw, fh, sw, sh, cx, cy, blank: peak === low };
}

export type View = "photo" | "print" | "relief";
export type Transform = { t: number; q: number; u: number; scale: number };

/** The painting as printed up to `level`, flat or tilted with the true relief heights. Returns the transform for dragging. */
export function drawPaint(d: CanvasRenderingContext2D, g: PaintScene, photo: Picture, mode: View, level: number): Transform {
  const { r, w, h } = g,
    raw = mode === "photo",
    tilt = mode === "relief",
    W = d.canvas.width,
    H = d.canvas.height;
  const scale = Math.min((W * 0.84) / (w + (tilt ? 0.27 * h : 0)), (H * 0.7) / (h * (tilt ? 0.78 : 1) + (tilt ? 0.14 * w : 0)));
  const pw = w * scale,
    ph = h * scale;
  const t = tilt ? -0.255 : 0,
    q = tilt ? 0.14 : 0,
    u = tilt ? 0.78 : 1;
  d.setTransform(1, 0, 0, 1, 0, 0);
  d.clearRect(0, 0, W, H);
  d.save();
  d.setTransform(1, q, t, u, W * 0.5 - (pw + t * ph) * 0.5, H * 0.488 - (q * pw + u * ph) * 0.5);
  d.fillStyle = r.colors[0];
  d.shadowBlur = 52;
  d.shadowOffsetX = 16;
  d.shadowOffsetY = 36;
  d.shadowColor = "#071713b8";
  d.fillRect(0, 0, pw, ph);
  d.shadowColor = "transparent";
  if (raw) {
    const x = g.sw * scale,
      y = g.sh * scale;
    d.imageSmoothingQuality = "high";
    d.drawImage(photo.image, g.cx - g.fw / 2, g.cy - g.fh / 2, g.fw, g.fh, (pw - x) * 0.5, (ph - y) * 0.5, x, y);
  } else {
    const tex = paintTexture(g, level, tilt);
    const plate = canvas(tex.width, tex.height);
    plate.getContext("2d")!.putImageData(new ImageData(tex.rgba, tex.width, tex.height), 0, 0);
    const depth = Math.max(2, Math.min(r.bands[0].to, r.init + (level - 1) * r.step) * scale * (tilt ? 1 : 0.36));
    d.fillStyle = r.colors[0];
    for (let j = Math.ceil(depth); j >= 0; j--) d.fillRect(0, j, pw, ph);
    d.imageSmoothingEnabled = true;
    d.imageSmoothingQuality = "high";
    d.drawImage(plate, 0, 0, pw, ph);
    if (tilt) {
      // Draw the actual height at each grid row, projected onto the tilted surface.
      const px = pw / g.nx,
        py = ph / g.ny,
        cap = clamp(level - r.base, 0, r.lut.length - 1);
      const Z = (k: number) => (r.z[Math.min(g.ids[k], cap)] - r.z[0]) * scale * 0.77;
      const rgb = tex.rgba;
      const buffer = canvas(Math.ceil(pw), Math.ceil(ph + scale * 4)),
        ctx = buffer.getContext("2d")!;
      const im = ctx.createImageData(buffer.width, buffer.height),
        p = im.data,
        off = Math.floor(scale * 3);
      for (let x = 0; x < buffer.width; x++) {
        const i = Math.min(g.nx - 1, Math.floor(x / px)),
          f = clamp(x / px - i);
        let y2 = 0;
        for (let j = 0; j <= g.ny; j++) {
          const k = j * (g.nx + 1) + i;
          const y1 = y2;
          y2 = Math.round(off + j * py - Z(k) * (1 - f) - Z(k + 1) * f);
          if (!j) continue;
          for (let y = Math.max(0, y1); y <= Math.min(buffer.height - 1, y2); y++) {
            const v = clamp((y - y1) / Math.max(1, y2 - y1));
            let dest = 4 * (y * buffer.width + x);
            for (let ch = 0; ch < 3; ch++) {
              const a = k * 4 + ch,
                b = a - (g.nx + 1) * 4;
              p[dest++] = v * ((1 - f) * rgb[a] + f * rgb[a + 4]) + (1 - v) * ((1 - f) * rgb[b] + f * rgb[b + 4]);
            }
            p[dest] = 255;
          }
        }
      }
      ctx.putImageData(im, 0, 0);
      d.drawImage(buffer, 0, -off);
    }
  }
  d.restore();
  return { t, q, u, scale };
}

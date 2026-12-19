/**
 * PIJILO Print Lab. Printable designs made from photos and maps, shared by the browser preview and the server's print files.
 *
 * Dual portrait: a white panel with vertical ridges. Every ridge carries a black wedge whose width follows one photo on
 * its left face and the other photo on its right face, so the panel shows photo A from −45° and photo B from +45°.
 *
 * Filament painting: one relief printed in four filaments. Colours change at fixed layers (dark at the bottom, light on
 * top) and the height of every point chooses which mix of filaments shows through.
 *
 * No DOM or Node APIs here: the module also runs in tests and scripts (`node file.ts`).
 */

import { frontBytes } from "./wall-front.ts";
import { wallGrid } from "./wall-lamp.ts";
import { heroBytes } from "./hero-lamp.ts";
import { lampLayout, lampSizes, readShadow, shadowModel, type ShadowModel, type ShadowSpec } from "./shadow.ts";
import { liveBytes, liveModel, liveSizes, readLive, type LiveModel, type LiveSpec } from "./live.ts";
import { mirrorBytes, mirrorModel, mirrorSizes, readMirror, type MirrorModel, type MirrorSpec } from "./mirror.ts";
import { invisibleBytes, invisibleModel, invisibleShapes, readInvisible, type InvisibleModel, type InvisibleSpec } from "./invisible.ts";

export type Vec = [number, number, number];
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const mm = (n: number) => Number(n).toFixed(2);

/** Binary STL with an exact triangle count. Throws on a degenerate facet or a wrong count. */
export function writer(count: number, label: string) {
  const bytes = new Uint8Array(84 + count * 50),
    d = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode(label).subarray(0, 80));
  d.setUint32(80, count, true);
  let k = 84;
  function vector(x: number, y: number, z: number) {
    d.setFloat32(k, x, true);
    d.setFloat32(k + 4, y, true);
    d.setFloat32(k + 8, z, true);
    k += 12;
  }
  function tri(a: Vec, b: Vec, c: Vec) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z);
    if (!(l > 1e-7)) throw Error("facet");
    vector(x / l, y / l, z / l);
    vector(...a);
    vector(...b);
    vector(...c);
    k += 2;
  }
  function quad(a: Vec, b: Vec, c: Vec, e: Vec) {
    tri(a, b, c);
    tri(a, c, e);
  }
  function finish() {
    if (k !== bytes.length) throw Error("length");
    return bytes;
  }
  return { tri, quad, finish };
}

/* ───────────────────────────── Dual portrait ───────────────────────────── */

export const dualWidths = [96, 144, 192] as const;
export const dualPitches = [3.2, 2.4] as const;
export type DualSpec = { product: "dual"; width: (typeof dualWidths)[number]; pitch: (typeof dualPitches)[number]; contrast: number };
export const dualDefaults: DualSpec = { product: "dual", width: 192, pitch: 3.2, contrast: 18 };

export function readDual(raw: unknown): DualSpec | null {
  const s = raw as Partial<DualSpec> | null;
  if (!s || typeof s !== "object" || s.product !== "dual") return null;
  if (!dualWidths.includes(s.width as never) || !dualPitches.includes(s.pitch as never)) return null;
  if (!Number.isInteger(s.contrast) || s.contrast! < -30 || s.contrast! > 75) return null;
  return { product: "dual", width: s.width!, pitch: s.pitch!, contrast: s.contrast! };
}

/** Panel 24 : 17, one ridge per pitch, a row of geometry every 0.8 mm. */
export function dualLayout(s: DualSpec) {
  const step = s.pitch,
    w = s.width,
    h = (w * 17) / 24;
  const n = Math.round(w / step),
    m = Math.round(h / 0.8);
  // The black wedge is at least 0.24 mm wide and leaves 0.24 mm of white on either side.
  return { n, m, w, h, step, base: 1.44, depth: step / 2, limit: 0.24 / (step / 2) };
}
export type DualLayout = ReturnType<typeof dualLayout>;
export type DualMesh = DualLayout & { left: Float32Array; right: Float32Array };
export const dualCells = (g: DualLayout) => g.n * (g.m + 1);

/** Grey (0–255, n × (m + 1), row-major from the top) → width of the black wedge on one face. */
export function dualTones(grey: Float32Array, g: DualLayout, contrast: number) {
  const { n, m, step } = g;
  const hist = new Uint32Array(256);
  for (let i = 0; i < grey.length; i++) hist[Math.round(clamp(grey[i], 0, 255))]++;
  function percentile(k: number) {
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc > grey.length * k) return i;
    }
    return 255;
  }
  const lo = percentile(0.014),
    hi = percentile(0.986);
  const blank = hi - lo < 8;
  const gain = (1 + contrast / 100) / Math.max(130, hi - lo);
  const mid = hi - lo < 100 ? 128 : (lo + hi) * 0.5;
  const limit = 0.24 / (step / 2);
  const out = new Float32Array(grey.length);
  for (let j = 0; j <= m; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const blur =
        (grey[j * n + Math.max(i - 1, 0)] + grey[j * n + Math.min(n - 1, i + 1)] + grey[Math.max(j - 2, 0) * n + i] + grey[Math.min(j + 2, m) * n + i]) / 4;
      const tone = clamp(0.5 + (grey[k] + clamp((grey[k] - blur) * 0.55, -16, 16) - mid) * gain);
      out[k] = limit + (1 - limit * 2) * (1 - tone);
    }
  return { tones: out, blank };
}

/** True when every tone is a value the slicer can print (used to check uploaded fields). */
export function validTones(g: DualLayout, tones: Float32Array) {
  if (tones.length !== dualCells(g)) return false;
  for (let i = 0; i < tones.length; i++) if (!(tones[i] >= g.limit - 1e-4 && tones[i] <= 1 - g.limit + 1e-4)) return false;
  return true;
}

// The print lies with its back on Z = 0 and the top of the photo toward +Y.
// Both material volumes follow exactly the same internal triangle diagonals.
export function dualParts(g: DualMesh): [Uint8Array, Uint8Array] {
  const { n, m, step, h, base, depth, left, right } = g;
  const white = writer(n * (20 * m + 20) + 4 * m, "PIJILO / DUAL / WHITE / millimetres / print as one object");
  const black = writer(n * (10 * m + 6), "PIJILO / DUAL / BLACK / millimetres / print as one object");
  type Row = { top: Vec[]; floor: Vec[]; peak: Vec };
  function row(i: number, j: number): Row {
    const at = j * n + i,
      y = h * (1 - j / m),
      x = (i + 0.5) * step;
    const a = step * 0.5 * left[at],
      b = step * 0.5 * right[at];
    const crest = base + depth;
    const top: Vec[] = [
      [i * step, y, base],
      [x - a, y, crest - a],
      [x - 0.2, y, base - 0.16],
      [x + 0.2, y, base - 0.16],
      [x + b, y, crest - b],
      [(i + 1) * step, y, base],
    ];
    return { top, floor: top.map(([xx]) => [xx, y, 0] as Vec), peak: [x, y, crest] };
  }
  function cap({ top: t, floor: f, peak: p }: Row, north: boolean) {
    for (let k = 0; k < 5; k++) {
      if (north) white.quad(t[k], t[k + 1], f[k + 1], f[k]);
      else white.quad(t[k], f[k], f[k + 1], t[k + 1]);
    }
    const fans: [Vec, Vec, Vec][] = [
      [t[1], p, t[2]],
      [t[2], p, t[3]],
      [p, t[4], t[3]],
    ];
    for (const [a, b, c] of fans) {
      if (north) black.tri(a, b, c);
      else black.tri(a, c, b);
    }
  }
  for (let i = 0; i < n; i++) {
    let r = row(i, 0);
    cap(r, true);
    for (let j = 1; j <= m; j++) {
      const s = row(i, j);
      const a = r.top,
        b = s.top,
        c = r.floor,
        d = s.floor;
      for (let k = 0; k < 5; k++) {
        white.quad(a[k], b[k], b[k + 1], a[k + 1]);
        white.quad(c[k], c[k + 1], d[k + 1], d[k]);
        if (k > 0 && k < 4) black.quad(a[k], a[k + 1], b[k + 1], b[k]);
      }
      if (!i) white.quad(a[0], c[0], d[0], b[0]);
      if (i === n - 1) white.quad(a[5], b[5], d[5], c[5]);
      black.quad(a[1], b[1], s.peak, r.peak);
      black.quad(r.peak, s.peak, b[4], a[4]);
      r = s;
    }
    cap(r, false);
  }
  return [white.finish(), black.finish()];
}

/** Standard 3MF core package: one assembly, two meshes with a shared origin. Returns the files to zip. */
export function dualPackage(white: Uint8Array, black: Uint8Array): Record<string, string> {
  const prefix = '<?xml version="1.0" encoding="UTF-8"?>';
  function meshXML(raw: Uint8Array, id: number, name: string, material: number) {
    const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const vertices: string[] = [],
      faces: string[] = [],
      index = new Map<string, number>();
    function ix(k: number) {
      const x = v.getFloat32(k, true),
        y = v.getFloat32(k + 4, true),
        z = v.getFloat32(k + 8, true);
      const key = x + " " + y + " " + z;
      let n = index.get(key);
      if (n === undefined) {
        n = index.size;
        index.set(key, n);
        vertices.push('<vertex x="' + x + '" y="' + y + '" z="' + z + '"/>');
      }
      return n;
    }
    for (let k = 96; k < raw.length; k += 50) faces.push('<triangle v1="' + ix(k) + '" v2="' + ix(k + 12) + '" v3="' + ix(k + 24) + '"/>');
    return (
      '<object id="' +
      id +
      '" type="model" name="' +
      name +
      '" pid="1" pindex="' +
      material +
      '"><mesh><vertices>' +
      vertices.join("") +
      "</vertices><triangles>" +
      faces.join("") +
      "</triangles></mesh></object>"
    );
  }
  const body =
    prefix +
    '<model xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" unit="millimeter" xml:lang="en-US">' +
    '<metadata name="Title">PIJILO Dual Portrait</metadata><resources><basematerials id="1"><base name="White PLA" displaycolor="#FFFFFF"/><base name="Black PLA" displaycolor="#141414"/></basematerials>' +
    meshXML(white, 2, "01 WHITE Base", 0) +
    meshXML(black, 3, "02 BLACK Ridges", 1) +
    '<object id="4" type="model" name="PIJILO Dual Portrait"><components><component objectid="2"/><component objectid="3"/></components></object></resources><build><item objectid="4"/></build></model>';
  return {
    "[Content_Types].xml":
      prefix +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    "_rels/.rels":
      prefix +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>',
    "3D/3dmodel.model": body,
  };
}

/**
 * What the panel shows from −45° (side 0, photo A) or +45° (side 1, photo B), seen from afar: the average tone of
 * every ridge plus a faint trace of the black and white faces. RGBA, n·k × (m + 1).
 */
export function dualView(g: DualMesh, side: 0 | 1, k = 6) {
  const { n, m } = g,
    width = n * k,
    height = m + 1;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const tones = side ? g.right : g.left;
  for (let j = 0; j < height; j++)
    for (let i = 0; i < n; i++) {
      const v = tones[j * n + i],
        lum = (1 - v) * 231 + v * 19;
      for (let s = 0; s < k; s++) {
        const f = (s + 0.5) / k;
        const dark = side ? f < v : f > 1 - v;
        const mark = dark ? [20, 25, 25] : side ? [229, 227, 215] : [242, 238, 228];
        const p = (j * width + i * k + s) * 4;
        rgba[p] = lum * 1.03 * 0.84 + mark[0] * 0.16;
        rgba[p + 1] = lum * 1.02 * 0.84 + mark[1] * 0.16;
        rgba[p + 2] = lum * 0.98 * 0.84 + mark[2] * 0.16;
        rgba[p + 3] = 255;
      }
    }
  return { rgba, width, height };
}

export function dualNote(g: DualLayout, reference = "") {
  return [
    "PIJILO  /  ორი პორტრეტი" + (reference ? "  /  " + reference : ""),
    "",
    "ზომა    " + g.w + " × " + g.h + " × " + (g.base + g.depth).toFixed(2) + " მმ",
    "ვერტიკალური წიბოები    " + g.n + " ცალი, ბიჯი " + g.step + " მმ",
    "ხედები    −45° (A) და +45° (B)",
    "",
    "გახსენი Dual-Portrait.3mf როგორც ერთი მრავალნაწილიანი მოდელი. შეამოწმე, რომ ორივე ნაწილი ცალ-ცალკე ჩანს Objects-ში და მიუთითე ფერები. ეს ფაილი შეიცავს გეომეტრიას და მასალების სახელებს. პრინტერის პროფილი და AMS-ის სლოტები შენ უნდა აირჩიო.",
    "თუ ნაწილები არ ჩანს ან გასწორება დაირღვა, გამოიყენე მხოლოდ ორი STL ქვემოთ მოცემული წესით. ორივე ფორმატის ერთად ჩატვირთვა მოდელს გააორმაგებს.",
    "",
    "1. ამოიღე ორივე STL ერთ საქაღალდეში. მონიშნე ორივე ერთად და ერთდროულად გადაიტანე Bambu Studio-ში.",
    "2. აირჩიე ერთი ობიექტი რამდენიმე ნაწილით. თითოეული ნაწილის ცალ-ცალკე გასწორება ან ავტომატურად დალაგება მათ აცდენს.",
    "3. Objects სიაში WHITE ნაწილს მიაბი თეთრი PLA, BLACK ნაწილს შავი PLA. ორივე ნაწილი ერთი და იმავე პრინტში იბეჭდება.",
    "4. ბრტყელი მხარე უნდა იდოს მაგიდაზე, წიბოები უნდა იყოს ზემოთ. Preview-ში შრეების მიხედვით გადაამოწმე ორივე ფერის ხაზები და მასალის ცვლილებები.",
    "5. დაბეჭდილი პანელი დადგი ვერტიკალურად, წიბოებით ზემოდან ქვემოთ. დააკვირდი მარცხნიდან და მარჯვნიდან დაახლოებით 45°-ზე. პირდაპირ ხედში ორი გამოსახულება გადაიკვეთება.",
    "",
    "საცდელი კონსტრუქციაა. ფერის გარჩევადობა დამოკიდებულია მასალაზე, შრის სიმაღლეზე, დაკალიბრებასა და განათებაზე. გამოსცადე მცირე ზომა. სტენდი არ შედის.",
    "",
    "Load BOTH STL files together as one object with two parts. Assign the filaments by filename. Keep their original alignment. Print flat, ridges up. Experimental model, no stand.",
  ].join("\r\n");
}

/* ───────────────────────────── Filament painting ───────────────────────────── */

export const paintSizes = [80, 120, 160, 200] as const;
export const paintSteps = [0.08, 0.12, 0.16] as const;
export const paintEdges = [0, 1.6, 3.2] as const;
export const palettes = {
  amber: ["#211b20", "#995032", "#efac56", "#fff9e6"],
  mono: ["#18191c", "#65676b", "#afb0b3", "#fafafa"],
  teal: ["#101d2a", "#136669", "#63cba7", "#fff8df"],
  rose: ["#22142e", "#932955", "#ee8b86", "#fff0d6"],
  aqua: ["#0c1636", "#294995", "#6cbae5", "#f6f8ff"],
} as const;
export type PaletteName = keyof typeof palettes;
export const firstLayer = 0.16;
export type PaintSpec = {
  product: "paint";
  /** Long side in mm. */
  size: (typeof paintSizes)[number];
  /** Width / height of the panel. */
  aspect: number;
  edge: (typeof paintEdges)[number];
  step: (typeof paintSteps)[number];
  colors: string[];
  counts: number[];
  /** Simulated coverage of one 0.08 mm layer over the colour below, in percent. The first filament is opaque. */
  opacity: number[];
};
export const paintDefaults: PaintSpec = {
  product: "paint",
  size: 80,
  aspect: 1,
  edge: 1.6,
  step: 0.08,
  colors: [...palettes.amber],
  counts: [8, 5, 5, 5],
  opacity: [100, 32, 34, 38],
};
export const countRange = (i: number) => (i ? [2, 9] : [5, 13]);

export function readPaint(raw: unknown): PaintSpec | null {
  const s = raw as Partial<PaintSpec> | null;
  if (!s || typeof s !== "object" || s.product !== "paint") return null;
  if (!paintSizes.includes(s.size as never) || !paintEdges.includes(s.edge as never) || !paintSteps.includes(s.step as never)) return null;
  if (typeof s.aspect !== "number" || !(s.aspect >= 0.2 && s.aspect <= 5)) return null;
  const four = (a: unknown) => Array.isArray(a) && a.length === 4;
  if (!four(s.colors) || !four(s.counts) || !four(s.opacity)) return null;
  if (!s.colors!.every((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c))) return null;
  if (!s.counts!.every((c, i) => Number.isInteger(c) && c >= countRange(i)[0] && c <= countRange(i)[1])) return null;
  if (!s.opacity!.every((o, i) => Number.isInteger(o) && (i ? o >= 8 && o <= 100 : o === 100))) return null;
  const spec: PaintSpec = {
    product: "paint",
    size: s.size!,
    aspect: Math.round(s.aspect * 1e4) / 1e4,
    edge: s.edge!,
    step: s.step!,
    colors: s.colors!.map((c) => c.toLowerCase()),
    counts: [...s.counts!],
    opacity: [...s.opacity!],
  };
  const g = paintLayout(spec);
  return Math.min(g.w, g.h) >= 16 ? spec : null;
}

export function paintLayout(s: Pick<PaintSpec, "size" | "aspect" | "edge">) {
  const { size, aspect } = s;
  const w = aspect > 1 ? size : Math.max(1, Math.round(size * aspect)),
    h = aspect < 1 ? size : Math.max(1, Math.round(size / aspect));
  const nx = Math.round(w / 0.32),
    ny = Math.round(h / 0.32);
  return { w, h, nx, ny, gap: s.edge };
}
export type PaintLayout = ReturnType<typeof paintLayout>;

const rgb = (s: string) => s.match(/[a-f0-9]{2}/gi)!.map((hex) => parseInt(hex, 16));
export const luminance = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export const hexLuminance = (hex: string) => luminance(rgb(hex));

/** Layers and simulated colours: one colour per height step above the first filament. */
export function recipe(s: Pick<PaintSpec, "step" | "colors" | "counts" | "opacity">) {
  const step: number = s.step,
    init = firstLayer,
    colors: string[] = [],
    lut: number[][] = [];
  const bands: { hex: string; start: number; end: number; count: number; opacity: number; from: number; to: number }[] = [];
  let end = 0,
    prev: number[] = [];
  for (let i = 0; i < 4; i++) {
    const hex = s.colors[i],
      color = rgb(hex),
      start = end + 1;
    const count = s.counts[i];
    end += count;
    colors.push(hex);
    const opacity = s.opacity[i] / 100;
    const alpha = 1 - Math.pow(1 - opacity, step / 0.08);
    bands.push({ hex, start, end, count, opacity, from: start === 1 ? 0 : +mm(init + (start - 2) * step), to: +mm(init + (end - 1) * step) });
    if (!i) {
      prev = color;
      lut.push(color);
      continue;
    }
    for (let j = 0; j < count; j++) {
      prev = color.map((v, k) => v * alpha + prev[k] * (1 - alpha));
      lut.push(prev);
    }
  }
  const y = lut.map(luminance),
    sorted = colors.every((c, i) => !i || hexLuminance(c) > hexLuminance(colors[i - 1]) + 3);
  const map = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const target = y[0] + (i * (y[y.length - 1] - y[0])) / 255;
    let best = 0;
    for (let j = 1; j < y.length; j++) if (Math.abs(y[j] - target) < Math.abs(y[best] - target)) best = j;
    map[i] = sorted ? best : Math.round((i / 255) * (y.length - 1));
  }
  const base = bands[0].count;
  return { step, init, colors, bands, lut, sorted, map, base, top: end, z: lut.map((_, i) => +mm(init + (base - 1 + i) * step)) };
}
export type Recipe = ReturnType<typeof recipe>;
export type PaintModel = { w: number; h: number; nx: number; ny: number; r: Recipe; ids: Uint8Array; peak: number; strip?: boolean; map?: TopoPlace; heart?: TopoHeart };

export type Tone = { auto: boolean; contrast: number; exposure: number; detail: number };
export const toneDefaults: Tone = { auto: true, contrast: 6, exposure: 0, detail: 60 };

/**
 * Grey (0–255, W × H = (nx + 1) × (ny + 1)) → colour rank of every grid point. The frame of width bx / by keeps rank 0,
 * the first (darkest) filament.
 */
export function paintIds(gray: Float32Array, g: PaintLayout, bx: number, by: number, tone: Tone, map: Uint8Array) {
  const { nx, ny } = g,
    W = nx + 1,
    H = ny + 1;
  const hist = new Uint32Array(256),
    total = (W - 2 * bx) * (H - 2 * by);
  for (let j = by; j < H - by; j++) for (let i = bx; i < W - bx; i++) hist[Math.round(clamp(gray[j * W + i], 0, 255))]++;
  function pct(x: number) {
    let n = 0;
    for (let i = 0; i < 256; i++) {
      n += hist[i];
      if (n > total * x) return i;
    }
    return 255;
  }
  const a = pct(0.009),
    b = pct(0.991),
    auto = tone.auto && b - a > 14;
  const mid = auto ? (a + b) / 2 : 127.5;
  const gain = (1 + tone.contrast / 100) / (auto ? Math.max(56, b - a) : 255),
    add = tone.exposure / 100;
  const edge = tone.detail / 100,
    ids = new Uint8Array(W * H);
  let peak = 0,
    low = 255;
  for (let j = by; j < H - by; j++)
    for (let i = bx; i < W - bx; i++) {
      const k = j * W + i,
        v = gray[k];
      let blur = 0;
      for (let t = -1; t <= 1; t++)
        for (let s = -1; s <= 1; s++) blur += gray[clamp(j + t, by, ny - by) * W + clamp(i + s, bx, nx - bx)] * (s ? 1 : 2) * (t ? 1 : 2);
      blur /= 16;
      const broad =
        (gray[j * W + Math.max(bx, i - 2)] + gray[j * W + Math.min(nx - bx, i + 2)] + gray[Math.max(by, j - 2) * W + i] + gray[Math.min(ny - by, j + 2) * W + i]) *
        0.25;
      const value = v + (blur - v) * 0.42 + clamp((blur - broad) * edge, -25, 25);
      const rank = map[Math.round(255 * clamp(0.5 + (value - mid) * gain + add))];
      ids[k] = rank;
      peak = Math.max(peak, rank);
      low = Math.min(low, rank);
    }
  return { ids, peak, low };
}

export function validIds(g: Pick<PaintLayout, "nx" | "ny">, r: Recipe, ids: Uint8Array) {
  if (ids.length !== (g.nx + 1) * (g.ny + 1)) return false;
  for (let i = 0; i < ids.length; i++) if (ids[i] >= r.lut.length) return false;
  return true;
}
export const paintModel = (s: PaintSpec, ids: Uint8Array): PaintModel => {
  const g = paintLayout(s),
    r = recipe(s);
  let top = 0;
  for (let i = 0; i < ids.length; i++) if (ids[i] > top) top = ids[i];
  return { w: g.w, h: g.h, nx: g.nx, ny: g.ny, r, ids, peak: r.base + top };
};

/** Test strip: one 4 mm step per simulated colour, 14 mm deep. */
export function paintStrip(r: Recipe): PaintModel {
  const w = 4 * r.lut.length,
    h = 14,
    nx = w * 4,
    ny = 2;
  const ids = new Uint8Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) ids[j * (nx + 1) + i] = Math.min(r.lut.length - 1, Math.floor(i / 16));
  return { r, w, h, nx, ny, ids, peak: r.top, strip: true };
}

// At bed level all four edges share their coordinates with a common bottom fan.
// Upward-facing triangles interpolate the quantized height field continuously.
export function paintRelief(g: PaintModel) {
  const { nx, ny, w, h, ids, r } = g,
    stride = nx + 1;
  const out = writer(2 * nx * ny + 6 * (nx + ny), "PIJILO / PRINT / RELIEF / millimetres");
  const point = (i: number, j: number): Vec => [(w * i) / nx, (h * (ny - j)) / ny, r.z[ids[j * stride + i]]];
  let above = Array.from({ length: stride }, (_, i) => point(i, 0));
  for (let j = 1; j <= ny; j++) {
    const below = Array.from({ length: stride }, (_, i) => point(i, j));
    for (let i = 0; i < nx; i++) {
      const a = above[i],
        b = above[i + 1],
        c = below[i],
        d = below[i + 1];
      if (Math.abs(a[2] - d[2]) < Math.abs(b[2] - c[2])) out.quad(a, c, d, b);
      else out.quad(b, a, c, d);
    }
    above = below;
  }
  const ring: Vec[] = [],
    mid: Vec = [w * 0.5, h * 0.5, 0];
  for (let i = 0; i < nx; i++) ring.push(point(i, ny));
  for (let j = ny; j > 0; j--) ring.push(point(nx, j));
  for (let i = nx; i > 0; i--) ring.push(point(i, 0));
  for (let j = 0; j < ny; j++) ring.push(point(0, j));
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length],
      A: Vec = [a[0], a[1], 0],
      B: Vec = [b[0], b[1], 0];
    out.quad(A, B, b, a);
    out.tri(mid, B, A);
  });
  return out.finish();
}

/**
 * Simulated colours up to `level` (1 … r.top), optionally shaded as a raking light on the relief. RGBA, (nx + 1) × (ny + 1).
 * A map's cut-away points are transparent and its heart is drawn in its own filament.
 */
export function paintTexture(g: PaintModel, level = g.r.top, shaded = false) {
  const { nx, ny, r, ids } = g,
    W = nx + 1,
    H = ny + 1,
    cap = clamp(level - r.base, 0, r.lut.length - 1);
  const p = new Uint8ClampedArray(W * H * 4);
  const Z = (k: number, own: number) => (ids[k] === TOPO_OUT ? own : r.z[Math.min(cap, ids[k])]);
  const heart = g.heart && rgb(r.colors[3]);
  const box = g.heart && { x0: g.heart.x - g.heart.size / 2, x1: g.heart.x + g.heart.size / 2, y0: g.heart.y - g.heart.size / 2, y1: g.heart.y + g.heart.size / 2 };
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (ids[k] === TOPO_OUT) continue;
      let clr = r.lut[Math.min(cap, ids[k])];
      let f = 1;
      if (shaded) {
        const z = Z(k, 0);
        const sx = ((Z(i < nx ? k + 1 : k, z) - Z(i ? k - 1 : k, z)) * nx) / (2 * g.w);
        const sy = ((Z(j < ny ? k + W : k, z) - Z(j ? k - W : k, z)) * ny) / (2 * g.h);
        f = clamp((0.57 + (0.43 * (1 + 0.65 * sx + 0.92 * sy)) / Math.hypot(1, sx, sy)) as number, 0.48, 1.27);
      }
      const px = (g.w * i) / nx,
        py = (g.h * (ny - j)) / ny;
      if (heart && box && level >= r.top && px >= box.x0 && px <= box.x1 && py >= box.y0 && py <= box.y1 && inHeart(g.heart!, px, py)) (clr = heart), (f = 1.05);
      for (let t = 0; t < 3; t++) p[k * 4 + t] = clr[t] * f;
      p[k * 4 + 3] = 255;
    }
  return { rgba: p, width: W, height: H };
}

export function paintRows(g: PaintModel) {
  const { r, peak } = g;
  return r.bands
    .filter((b) => b.start <= peak)
    .map((b, i) => ({
      n: i + 1,
      hex: b.hex.toUpperCase(),
      first: b.start,
      last: Math.min(peak, b.end),
      bottom: mm(b.from),
      top: mm(r.init + (Math.min(peak, b.end) - 1) * r.step),
      opacity: Math.round(100 * b.opacity),
    }));
}
export const paintHeight = (g: PaintModel) => mm(g.r.init + (g.peak - 1) * g.r.step);

export function paintNote(g: PaintModel, reference = "") {
  const { r, peak, w, h } = g;
  const rows = paintRows(g);
  return [
    "PIJILO  /  " + (g.strip ? "საცდელი ზოლი" : "ოთხფერიანი რელიეფი") + (reference ? "  /  " + reference : ""),
    "ზომა   " + w + " × " + h + " × " + paintHeight(g) + " მმ",
    "პირველი ფენა 0.16 მმ   |   მომდევნო ფენები " + mm(r.step) + " მმ   |   სულ " + peak + " ფენა",
    "საცდელი პროფილი  ·  0.4 მმ საქშენი  ·  PLA  ·  100% შევსება  ·  ფიქსირებული სიმაღლე  ·  ზედაპირის გაუთოების გარეშე",
    "",
    ...rows.map((x) => x.n + "   " + x.hex + "    ფენები " + x.first + "–" + x.last + "    სიმაღლე " + x.bottom + "–" + x.top + " მმ"),
    "",
    "Bambu Lab (P2S) — მზა პროექტი:",
    "1. გახსენი " + (g.strip ? "Swatch" : "Painting") + ".3mf Bambu Studio-ში (File → Open Project). ფერები, ფენების სიმაღლე, 100% შევსება და ფილამენტის ცვლა უკვე ჩაწერილია.",
    "2. AMS-ში ჩადე ფილამენტები ზემოთ მოცემული რიგით (1 — ყველაზე მუქი) და Device-ზე დაუკავშირე სლოტებს.",
    "3. Slice plate → Preview: ფერები აქ გამოჩნდება. Prepare-ის 3D ხედში მოდელი ერთ ფერად ჩანს — ეს ნორმალურია, ფერი ფენებით იცვლება.",
    "4. Print plate. ფილამენტს AMS თავად შეცვლის " + rows.slice(1).map((x) => x.first).join(", ") + " ფენებზე.",
    "",
    "სხვა პრინტერი / სლაისერი — STL ხელით:",
    "1. STL ჩატვირთე. ბრტყელი მხარე მაგიდაზე უნდა იდოს. ზომა და სიმაღლე არ შეცვალო. დააყენე ზემოთ მოცემული ფენის სიმაღლეები და 100% შევსება.",
    "2. Preview-ში ახალი ფერის პირველ ფენაზე დაამატე ფილამენტის ცვლა (Change Filament / M600):",
    ...rows.slice(1).map((x) => "   ფენა " + x.first + "   →   ფილამენტი " + x.n + "   " + x.hex),
    "",
    g.strip
      ? "დაბალი კიდიდან მაღლისკენ თითოეული 4 მმ ზოლი წინა ზოლზე ერთი ფენით მაღალია. თითო საფეხური სიმულაციის ერთ ტონს შეესაბამება."
      : "ნათელი უბნები მაღლაა, მუქი უბნები დაბლა. სამაგრი და სადგამი არ შედის.",
    "ფერის ცვლა STL-ში არ ინახება (ამიტომ ჩანს ერთ ფერად) — 3MF-ში ინახება. PNG მიახლოებითი სიმულაციაა. HEX აღნიშნავს ეკრანის ფერებს. ტონი დამოკიდებულია კონკრეტულ PLA-ზე.",
    "ფაილი პროგრამულად შეიქმნა. ბეჭდვამდე შეამოწმე დაჭრილი ფენები.",
    "",
    "PLA / flat back on bed / initial 0.16 mm / fixed " + mm(r.step) + " mm thereafter / 100% infill / no ironing.",
    "Bambu Studio: open the .3mf project, filament changes are set. Other slicers: start with filament 1; first layer of each subsequent filament: " +
      rows
        .slice(1)
        .map((x) => x.first)
        .join(", ") +
      ".",
  ].join("\r\n");
}

export function paintCsv(g: PaintModel) {
  if (g.map) {
    const h = g.heart;
    return [
      "filament,hex,first_layer,last_layer,bottom_z_mm,top_z_mm,part",
      ...paintRows(g).map((x) => [x.n, x.hex, x.first, x.last, x.bottom, x.top, "terrain"].join(",")),
      ...(h ? [[4, g.r.colors[3].toUpperCase(), Math.round(h.z0 / topoStep) + 1, Math.round(h.z1 / topoStep), mm(h.z0), mm(h.z1), "heart"].join(",")] : []),
    ].join("\r\n");
  }
  return [
    "filament,hex,first_layer,last_layer,bottom_z_mm,top_z_mm,simulated_opacity_at_0.08mm_pct",
    ...paintRows(g).map((x) => [x.n, x.hex, x.first, x.last, x.bottom, x.top, x.opacity].join(",")),
  ].join("\r\n");
}

/* ───────────────────────────── Relief map ───────────────────────────── */

export const topoSizes = [120, 160, 200] as const;
export const topoAspects = [1, 1.5, 0.75] as const;
export const topoPalettes = {
  nature: ["#3e6b3a", "#8f9c58", "#8b6a4b", "#f4f3ef"],
  coast: ["#2f6d9a", "#4f7f3c", "#a07d55", "#f4f3ef"],
  stone: ["#2a2b2e", "#6d6f73", "#b4b5b8", "#f7f7f5"],
  gold: ["#1d2a44", "#3e6485", "#c8a35d", "#f6efdd"],
} as const;
export type TopoPaletteName = keyof typeof topoPalettes;
/** With a heart on the map the terrain keeps three filaments and the heart takes the fourth (one AMS holds four). */
export const topoHeartColor = "#c8102e";
export const topoHeartPalettes: Record<TopoPaletteName, readonly string[]> = {
  nature: ["#3e6b3a", "#8b6a4b", "#f4f3ef", topoHeartColor],
  coast: ["#2f6d9a", "#4f7f3c", "#a07d55", topoHeartColor],
  stone: ["#2a2b2e", "#8e9094", "#f7f7f5", topoHeartColor],
  gold: ["#1d2a44", "#c8a35d", "#f6efdd", topoHeartColor],
};
/** Layer height, and layers of the solid base under the lowest point (2.4 mm). */
export const topoStep = 0.2;
export const topoBase = 12;
export const topoRelief = [15, 90] as const;
/** The heart stands this many layers above the ground under it. */
export const topoHeartLayers = 8;
/** Grid value of a point that is cut away: outside the outline, or open sea along an outlined coast. */
export const TOPO_OUT = 255;
/** `outline`: the id of a place in public/maps/outlines.json; the map is then cut to its shape. */
export type TopoPlace = { place: string; lat: number; lon: number; span: number; outline?: string };
/** Where the heart stands on the ground. */
export type TopoMarker = { lat: number; lon: number };
export type TopoSpec = TopoPlace & {
  product: "topo";
  /** Long side in mm. */
  size: (typeof topoSizes)[number];
  /** Width / height: one of topoAspects, or the proportions of an outline (0.4 … 2.5). */
  aspect: number;
  /** Layers between the lowest and the highest point. */
  relief: number;
  /** Last relief layer (0 … relief) of every terrain filament but the top one: three, or two with a heart. */
  splits: number[];
  /** Four filaments: the terrain's from low to high, then the heart's when there is one. */
  colors: string[];
  marker?: TopoMarker;
};
/** The heart and what it stands on, in map millimetres (y up, as in the relief). */
export type TopoHeart = TopoMarker & { x: number; y: number; size: number; z0: number; z1: number; points: [number, number][] };

export function readTopo(raw: unknown): TopoSpec | null {
  const s = raw as Partial<TopoSpec> | null;
  if (!s || typeof s !== "object" || s.product !== "topo") return null;
  const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
  const outline = typeof s.outline === "string" && /^[a-z][a-z-]{1,23}$/.test(s.outline) ? s.outline : undefined;
  if (s.outline !== undefined && !outline) return null;
  // A free map is square, 3:2 or 3:4; an outlined one takes the proportions of its place.
  if (!topoSizes.includes(s.size as never) || !(outline ? num(s.aspect, 0.4, 2.5) : topoAspects.includes(s.aspect as never))) return null;
  if (!num(s.lat, -80, 80) || !num(s.lon, -180, 180) || !num(s.span, 2, 700)) return null;
  if (!Number.isInteger(s.relief) || !num(s.relief, topoRelief[0], topoRelief[1])) return null;
  const relief = s.relief!;
  const marker = s.marker === undefined ? undefined : num(s.marker?.lat, -85, 85) && num(s.marker?.lon, -180, 180) ? s.marker : null;
  if (marker === null) return null;
  const bands = marker ? 2 : 3;
  if (!Array.isArray(s.splits) || s.splits.length !== bands || !s.splits.every((v, i) => Number.isInteger(v) && v >= (i ? s.splits![i - 1] + 1 : 0) && v < relief)) return null;
  if (!Array.isArray(s.colors) || s.colors.length !== 4 || !s.colors.every((c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c))) return null;
  const place = typeof s.place === "string" ? s.place.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) : "";
  const spec: TopoSpec = {
    product: "topo",
    place,
    lat: Math.round(s.lat! * 1e5) / 1e5,
    lon: Math.round(s.lon! * 1e5) / 1e5,
    span: Math.round(s.span! * 10) / 10,
    size: s.size!,
    aspect: outline ? Math.round(s.aspect! * 100) / 100 : s.aspect!,
    relief,
    splits: [...s.splits],
    colors: s.colors.map((c) => c.toLowerCase()),
    ...(outline && { outline }),
    ...(marker && { marker: { lat: Math.round(marker.lat * 1e5) / 1e5, lon: Math.round(marker.lon * 1e5) / 1e5 } }),
  };
  // The heart stands fully on the map.
  if (spec.marker) {
    const g = topoLayout(spec),
      [x, y] = topoProject(spec)(spec.marker.lat, spec.marker.lon),
      half = topoHeartSize(g) / 2 + 1;
    if (x < half || x > g.w - half || y < half || y > g.h - half) return null;
  }
  return spec;
}

/** A 0.5 mm grid: (nx + 1) × (ny + 1) heights. */
export function topoLayout(s: Pick<TopoSpec, "size" | "aspect">) {
  const w = s.aspect >= 1 ? s.size : Math.round(s.size * s.aspect),
    h = s.aspect >= 1 ? Math.round(s.size / s.aspect) : s.size;
  return { w, h, nx: Math.round(w / 0.5), ny: Math.round(h / 0.5), gap: 0 };
}
export const topoHeartSize = (g: { w: number; h: number }) => Math.round(clamp(Math.max(g.w, g.h) * 0.07, 8, 14) * 10) / 10;

/* Web Mercator, the projection of the terrain tiles: x and y as fractions of the world. */
const WORLD = 40075016.686;
const mercX = (lon: number) => (lon + 180) / 360;
const mercY = (lat: number) => {
  const r = (lat * Math.PI) / 180;
  return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
};
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
/** World fraction per map millimetre, and the centre. The same frame as loadTerrain (terrain.ts). */
function frame(s: Pick<TopoSpec, "lat" | "lon" | "span" | "size" | "aspect">) {
  const g = topoLayout(s);
  const unit = (s.span * 1000) / Math.max(g.w, g.h) / (WORLD * Math.cos((s.lat * Math.PI) / 180));
  return { g, unit, cx: mercX(s.lon), cy: mercY(s.lat) };
}
/** Ground → map millimetres, x from the west edge and y from the north edge. */
export function topoProject(s: Pick<TopoSpec, "lat" | "lon" | "span" | "size" | "aspect">) {
  const { g, unit, cx, cy } = frame(s);
  return (lat: number, lon: number): [number, number] => [(mercX(lon) - cx) / unit + g.w / 2, (mercY(lat) - cy) / unit + g.h / 2];
}
/** Map millimetres (x from the west edge, y from the north edge) → ground. */
export function topoUnproject(s: Pick<TopoSpec, "lat" | "lon" | "span" | "size" | "aspect">) {
  const { g, unit, cx, cy } = frame(s);
  return (x: number, y: number): TopoMarker => ({
    lat: Math.round(latOf(cy + (y - g.h / 2) * unit) * 1e5) / 1e5,
    lon: Math.round(((cx + (x - g.w / 2) * unit) * 360 - 180) * 1e5) / 1e5,
  });
}
/** Centre, area and proportions that fit an outline (rings of lon, lat pairs) with a little room around it. */
export function topoFit(rings: number[][]) {
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const ring of rings)
    for (let i = 0; i < ring.length; i += 2) {
      const x = mercX(ring[i]),
        y = mercY(ring[i + 1]);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  const lat = latOf((y0 + y1) / 2),
    lon = ((x0 + x1) / 2) * 360 - 180;
  const metres = WORLD * Math.cos((lat * Math.PI) / 180);
  const wide = (x1 - x0) * metres,
    tall = (y1 - y0) * metres;
  return {
    lat: Math.round(lat * 1e5) / 1e5,
    lon: Math.round(lon * 1e5) / 1e5,
    span: Math.min(700, Math.max(2, Math.ceil((Math.max(wide, tall) * 1.06) / 100) / 10)),
    aspect: Math.round(clamp(wide / Math.max(1, tall), 0.4, 2.5) * 100) / 100,
  };
}

/**
 * Grid points inside an outline (rings of lon, lat pairs, even–odd), 1 = inside. With `elevation`, open sea is cut
 * away too: points at or below sea level that connect to water outside the outline or at the edge of the map (an
 * administrative border runs out to sea). Pieces smaller than 2 % of the largest are dropped.
 */
export function topoMask(s: Pick<TopoSpec, "lat" | "lon" | "span" | "size" | "aspect">, rings: number[][], elevation?: Float32Array) {
  const P = topoProject(s),
    g = topoLayout(s);
  const W = g.nx + 1,
    H = g.ny + 1,
    mask = new Uint8Array(W * H);
  const edges: number[][] = [];
  for (const ring of rings) {
    const pts: [number, number][] = [];
    for (let i = 0; i < ring.length; i += 2) {
      const [x, y] = P(ring[i + 1], ring[i]);
      pts.push([(x * g.nx) / g.w, (y * g.ny) / g.h]);
    }
    pts.forEach((a, i) => edges.push([...a, ...pts[(i + 1) % pts.length]]));
  }
  for (let j = 0; j < H; j++) {
    const xs: number[] = [];
    for (const [ax, ay, bx, by] of edges) if ((ay <= j && by > j) || (by <= j && ay > j)) xs.push(ax + ((j - ay) * (bx - ax)) / (by - ay));
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.max(0, Math.ceil(xs[k])); i <= Math.min(g.nx, Math.floor(xs[k + 1])); i++) mask[j * W + i] = 1;
  }
  const next = (k: number) => {
    const i = k % W,
      out: number[] = [];
    if (i > 0) out.push(k - 1);
    if (i < W - 1) out.push(k + 1);
    if (k >= W) out.push(k - W);
    if (k < W * (H - 1)) out.push(k + W);
    return out;
  };
  if (elevation) {
    const sea = (k: number) => elevation[k] <= 0;
    const queue: number[] = [],
      seen = new Uint8Array(W * H);
    for (let k = 0; k < W * H; k++) {
      const i = k % W,
        edge = i === 0 || i === W - 1 || k < W || k >= W * (H - 1);
      if (sea(k) && (!mask[k] || edge)) (seen[k] = 1), queue.push(k);
    }
    while (queue.length) {
      const k = queue.pop()!;
      mask[k] = 0;
      for (const n of next(k)) if (!seen[n] && sea(n)) (seen[n] = 1), queue.push(n);
    }
  }
  // Connected pieces; keep the ones that print as more than a speck.
  const piece = new Int32Array(W * H).fill(-1),
    sizes: number[] = [];
  for (let k = 0; k < W * H; k++) {
    if (!mask[k] || piece[k] >= 0) continue;
    const id = sizes.length,
      stack = [k];
    piece[k] = id;
    let n = 0;
    while (stack.length) {
      const q = stack.pop()!;
      n++;
      for (const m of next(q)) if (mask[m] && piece[m] < 0) (piece[m] = id), stack.push(m);
    }
    sizes.push(n);
  }
  const big = Math.max(0, ...sizes);
  for (let k = 0; k < W * H; k++) if (mask[k] && sizes[piece[k]] < big * 0.02) mask[k] = 0;
  return mask;
}

/** Opaque colour bands by height: the same shape as a painting recipe, so the preview and print-file code is shared. */
export function topoRecipe(s: Pick<TopoSpec, "relief" | "splits" | "colors">): Recipe {
  const step = topoStep,
    init = topoStep,
    base = topoBase;
  const ends = [...s.splits, s.relief];
  const lut: number[][] = [],
    bands: Recipe["bands"] = [];
  ends.forEach((end, i) => {
    const first = i ? ends[i - 1] + 1 : 0,
      start = i ? base + first : 1,
      last = base + end,
      color = rgb(s.colors[i]);
    for (let k = first; k <= end; k++) lut.push(color);
    bands.push({ hex: s.colors[i], start, end: last, count: last - start + 1, opacity: 1, from: start === 1 ? 0 : +mm(init + (start - 2) * step), to: +mm(init + (last - 1) * step) });
  });
  return {
    step,
    init,
    colors: [...s.colors],
    bands,
    lut,
    sorted: true,
    map: new Uint8Array(256),
    base,
    top: base + s.relief,
    z: lut.map((_, i) => +mm(init + (base - 1 + i) * step)),
  };
}

/** The outline of a heart `size` mm wide, centred on its bounding box, counter-clockwise (y up). */
export function heartPoints(size: number, n = 72): [number, number][] {
  const raw: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = (-i / n) * 2 * Math.PI;
    raw.push([16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]);
  }
  const ys = raw.map((p) => p[1]),
    mid = (Math.min(...ys) + Math.max(...ys)) / 2,
    k = size / 32;
  return raw.map(([x, y]) => [+(x * k).toFixed(4), +((y - mid) * k).toFixed(4)]);
}
function insidePolygon(pts: [number, number][], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i],
      [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function polygonDistance(pts: [number, number][], x: number, y: number) {
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j],
      [bx, by] = pts[i];
    const dx = bx - ax,
      dy = by - ay,
      t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}
export const inHeart = (h: Pick<TopoHeart, "points">, x: number, y: number) => insidePolygon(h.points, x, y);

/**
 * Levels the ground under the heart and 0.8 mm around it to its highest point (a small plinth, so the heart prints
 * flat), and returns the heart; null when any of that ground is cut away.
 */
function placeHeart(s: TopoSpec, ids: Uint8Array): TopoHeart | null {
  const g = topoLayout(s),
    r = topoRecipe(s),
    marker = s.marker!;
  const [mx, my] = topoProject(s)(marker.lat, marker.lon);
  const size = topoHeartSize(g),
    x = mx,
    y = g.h - my,
    margin = 0.8;
  const points = heartPoints(size).map(([px, py]) => [+(x + px).toFixed(4), +(y + py).toFixed(4)] as [number, number]);
  const W = g.nx + 1,
    cover: number[] = [];
  let hi = 0;
  const reach = size / 2 + margin + 0.5;
  for (let j = Math.max(0, Math.floor(((g.h - y - reach) * g.ny) / g.h)); j <= Math.min(g.ny, Math.ceil(((g.h - y + reach) * g.ny) / g.h)); j++)
    for (let i = Math.max(0, Math.floor(((x - reach) * g.nx) / g.w)); i <= Math.min(g.nx, Math.ceil(((x + reach) * g.nx) / g.w)); i++) {
      const px = (g.w * i) / g.nx,
        py = (g.h * (g.ny - j)) / g.ny;
      if (!insidePolygon(points, px, py) && polygonDistance(points, px, py) > margin) continue;
      const k = j * W + i;
      if (ids[k] === TOPO_OUT) return null;
      cover.push(k);
      hi = Math.max(hi, ids[k]);
    }
  for (const k of cover) ids[k] = hi;
  const z0 = r.z[hi];
  return { ...marker, x, y, size, z0, z1: +mm(z0 + topoHeartLayers * topoStep), points };
}

/** The model of a map: its relief layers (with TOPO_OUT where it is cut away) and the heart. Null if the heart does not fit. */
export function topoModel(s: TopoSpec, raw: Uint8Array): PaintModel | null {
  const g = topoLayout(s),
    ids = raw.slice();
  const heart = s.marker ? placeHeart(s, ids) : undefined;
  if (heart === null) return null;
  let top = 0;
  for (const v of ids) if (v !== TOPO_OUT && v > top) top = v;
  return {
    w: g.w,
    h: g.h,
    nx: g.nx,
    ny: g.ny,
    r: topoRecipe(s),
    ids,
    peak: topoBase + top,
    map: { place: s.place, lat: s.lat, lon: s.lon, span: s.span, ...(s.outline && { outline: s.outline }) },
    ...(heart && { heart }),
  };
}

/**
 * Elevations in metres (grid order, north row first) → relief layer of every grid point, 0 … relief, scaled to the
 * points inside `mask` (the others become TOPO_OUT). Sea is level: below 0 counts as 0.
 */
export function topoIds(elevation: Float32Array, relief: number, mask?: Uint8Array) {
  let lo = Infinity,
    hi = -Infinity;
  elevation.forEach((e, i) => {
    if (mask && !mask[i]) return;
    const v = Math.max(0, e);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  });
  if (!(hi >= lo)) lo = hi = 0;
  const range = Math.max(1, hi - lo),
    ids = new Uint8Array(elevation.length);
  for (let i = 0; i < ids.length; i++) ids[i] = mask && !mask[i] ? TOPO_OUT : Math.round(((Math.max(0, elevation[i]) - lo) / range) * relief);
  return { ids, lo, hi };
}
/** Field check: every point a relief layer, cut-away points only on an outlined map, and some land left. */
export function validTopo(s: TopoSpec, ids: Uint8Array) {
  const g = topoLayout(s);
  if (ids.length !== (g.nx + 1) * (g.ny + 1)) return false;
  let inside = 0;
  for (const v of ids)
    if (v === TOPO_OUT) {
      if (!s.outline) return false;
    } else if (v > s.relief) return false;
    else inside++;
  return inside >= ids.length * 0.01;
}
/** True when the land of a map is level (no relief to print). */
export function topoFlat(ids: Uint8Array) {
  let first = -1;
  for (const v of ids)
    if (v !== TOPO_OUT) {
      if (first < 0) first = v;
      else if (v !== first) return false;
    }
  return true;
}
/** Height of the whole print, the heart included. */
export const topoHeight = (g: PaintModel) => (g.heart ? mm(Math.max(+paintHeight(g), g.heart.z1)) : paintHeight(g));
export const topoLayers = (g: PaintModel) => Math.round(Number(topoHeight(g)) / topoStep);

export const topoCoords = (m: Pick<TopoPlace, "lat" | "lon">) =>
  Math.abs(m.lat).toFixed(4) + "° " + (m.lat < 0 ? "S" : "N") + ", " + Math.abs(m.lon).toFixed(4) + "° " + (m.lon < 0 ? "W" : "E");

/** Instructions for the ZIP. `parts`: the band and heart STLs in the ZIP's Parts folder, in filament order. */
export function topoNote(g: PaintModel, reference = "", parts: string[] = []) {
  const { r, w, h } = g,
    m = g.map!;
  const rows = paintRows(g);
  const heart = g.heart;
  return [
    "PIJILO  /  რელიეფური რუკა" + (reference ? "  /  " + reference : ""),
    (m.place ? m.place + "  ·  " : "") + topoCoords(m) + "  ·  " + m.span + " კმ გრძელ გვერდზე" + (m.outline ? "  ·  საზღვრის ფორმით" : ""),
    "ზომა   " + w + " × " + h + " × " + topoHeight(g) + " მმ   (ჩრდილოეთი ზემოთ, Y ღერძის მიმართულებით)",
    "ფენა " + mm(r.step) + " მმ (პირველიც " + mm(r.init) + " მმ)   |   სულ " + topoLayers(g) + " ფენა   |   ფუძე " + mm(r.init + (r.base - 1) * r.step) + " მმ",
    "Bambu P2S  ·  0.4 მმ საქშენი  ·  PLA  ·  15% შევსება (grid)  ·  საყრდენების გარეშე",
    "",
    ...rows.map((x) => x.n + "   " + x.hex + "    ფენები " + x.first + "–" + x.last + "    სიმაღლე " + x.bottom + "–" + x.top + " მმ"),
    ...(heart
      ? [
          "4   " + r.colors[3].toUpperCase() + "    გული  ·  " + heart.size + " მმ  ·  სიმაღლე " + mm(heart.z0) + "–" + mm(heart.z1) + " მმ  ·  " + topoCoords(heart),
        ]
      : []),
    "",
    "Bambu Lab (P2S) — მზა პროექტი:",
    "1. გახსენი Relief-Map.3mf Bambu Studio-ში (File → Open Project). ფერები უკვე ჩანს Prepare-შიც: თითო ფერი ცალკე ნაწილია (part) თავისი ფილამენტით.",
    "2. AMS-ში ჩადე ფილამენტები ზემოთ მოცემული რიგით და Device-ზე დაუკავშირე სლოტებს.",
    "3. Slice plate → Print. ფერი თითო სიმაღლეზე ერთხელ იცვლება" +
      (heart ? ". გულისა და რელიეფის საერთო ფენებზე AMS ფილამენტს დამატებით ცვლის." : "."),
    "",
    "სხვა პრინტერი / სლაისერი:",
    "• მრავალფეროვანი: ჩატვირთე Parts/ საქაღალდის ფაილები ერთად, როგორც ერთი ობიექტის ნაწილები (" + parts.join(", ") + "), და თითოს მიანიჭე თავისი ფილამენტი.",
    "• ან Relief-Map.stl ერთ ობიექტად და ფილამენტის ცვლა (M600) ფენებზე:",
    ...rows.slice(1).map((x) => "   ფენა " + x.first + "   →   ფილამენტი " + x.n + "   " + x.hex),
    ...(heart ? ["   Heart.stl — გული ცალკე ფერით (Parts-ში იგივე ფაილია)."] : []),
    "",
    "სიმაღლე გაზვიადებულია, რომ რელიეფი კარგად ჩანდეს. ზღვა და ტბები ბრტყელია" + (m.outline ? "; საზღვრის ფორმის რუკაზე ღია ზღვა მოჭრილია." : "."),
    "რელიეფის მონაცემები: Terrain Tiles (AWS Open Data; SRTM, GMTED, ETOPO1 და სხვ.)" + (m.outline ? ". საზღვრები: © OpenStreetMap contributors (ODbL)" : "") + ".",
    "ფაილი პროგრამულად შეიქმნა — ბეჭდვამდე შეამოწმე დაჭრილი ფენები.",
    "",
    "PLA / flat side on bed / " + mm(r.step) + " mm layers / 15% grid infill / no supports. The 3MF holds one part per colour. Single-STL filament changes at layers " +
      rows
        .slice(1)
        .map((x) => x.first)
        .join(", ") +
      ".",
  ].join("\r\n");
}

/* ───────────────────────────── Orders ───────────────────────────── */

export type PrintSpec = DualSpec | PaintSpec | TopoSpec | ShadowSpec | LiveSpec | MirrorSpec | InvisibleSpec;
export const readSpec = (raw: unknown): PrintSpec | null => readDual(raw) ?? readPaint(raw) ?? readTopo(raw) ?? readShadow(raw) ?? readLive(raw) ?? readMirror(raw) ?? readInvisible(raw);
export const priceKey = (s: PrintSpec) => (s.product === "dual" ? "dual-" + s.width : s.product === "invisible" ? "invisible-" + s.shape : s.product === "live" && s.colors === 4 ? "live4-" + s.size : (s.product === "shadow" && s.mount ? s.mount : s.product) + "-" + s.size);
export const priceKeys = [...lampSizes.map((s) => "hero-" + s), ...lampSizes.map((s) => "wall-" + s),...lampSizes.map((s) => "shadow-" + s), ...dualWidths.map((w) => "dual-" + w), ...paintSizes.map((s) => "paint-" + s), ...topoSizes.map((s) => "topo-" + s), ...liveSizes.map((s) => "live-" + s), ...liveSizes.map((s) => "live4-" + s), ...mirrorSizes.map((s) => "mirror-" + s), ...invisibleShapes.map((s) => "invisible-" + s)];
export const priceFor = (prices: Record<string, number | null>, s: PrintSpec) => prices[priceKey(s)] ?? null;

/** Byte length of the field the browser sends with an order: Float32 tones (A then B) or one colour rank per grid point. */
export function fieldBytes(s: PrintSpec) {
  if (s.product === "shadow") {
    if (s.mount === "hero") return heroBytes(s);
    if (s.mount === "wall") {
      const { nu, nv } = wallGrid(s);
      return 4 * nu * nv + frontBytes(s);
    }
    const { cols, rows } = lampLayout(s);
    return cols * rows;
  }
  if (s.product === "dual") return dualCells(dualLayout(s)) * 2 * 4;
  if (s.product === "live") return liveBytes(s);
  if (s.product === "mirror") return mirrorBytes(s);
  if (s.product === "invisible") return invisibleBytes(s);
  const g = s.product === "topo" ? topoLayout(s) : paintLayout(s);
  return (g.nx + 1) * (g.ny + 1);
}
/** Checks a field received from the browser and returns the model it describes, or null. */
export type PrintModel = DualMesh | PaintModel | ShadowModel | LiveModel | MirrorModel | InvisibleModel;
export function readField(s: PrintSpec, bytes: Uint8Array): PrintModel | null {
  if (bytes.length !== fieldBytes(s)) return null;
  if (s.product === "shadow") return shadowModel(s, bytes.slice());
  if (s.product === "live") return liveModel(s, bytes.slice());
  if (s.product === "mirror") return mirrorModel(s, bytes.slice());
  if (s.product === "invisible") return invisibleModel(s, bytes.slice());
  if (s.product === "dual") {
    const g = dualLayout(s),
      cells = dualCells(g);
    const all = new Float32Array(bytes.slice().buffer);
    const left = all.slice(0, cells),
      right = all.slice(cells);
    if (!validTones(g, left) || !validTones(g, right)) return null;
    return { ...g, left, right };
  }
  const ids = bytes.slice();
  if (s.product === "topo") return validTopo(s, ids) ? topoModel(s, ids) : null;
  const g = paintLayout(s);
  if (!validIds(g, recipe(s), ids)) return null;
  return paintModel(s, ids);
}
/** True when a side has no visible picture: every value is (almost) the same. */
export function flat(values: ArrayLike<number>, tolerance: number) {
  for (let i = 1; i < values.length; i++) if (Math.abs(values[i] - values[0]) > tolerance) return false;
  return true;
}


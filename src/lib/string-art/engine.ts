/**
 * PIJILO String Art engine: turns a photo into one continuous thread path between numbered pins.
 *
 * Pure and deterministic, with no imports and no DOM. The same file runs in the browser (the live
 * preview), in the Next server and in scripts/string-art-mesh.mjs (Node strips the types). So the
 * customer's preview, the owner's winding instructions and the printed frame always agree.
 *
 * Method: greedy error minimisation, the approach used across string-art research and open-source
 * tools, with refinements measured on test portraits:
 *   - a plain background (studio photos, AI portraits) is found and left without thread, so every
 *     line goes to the person;
 *   - the target is close to linear light (threads mix with the wall by area, photos are
 *     gamma-encoded), so mid-tones get the thread they need instead of a washed-out face;
 *   - threads overlap like real ones (coverage c ← c + w·(1 − c)) and diagonals cover √2 more;
 *   - each chord is scored by its total drop in squared error, so pixels that are already dark
 *     enough count against it;
 *   - errors on outlines (eyes, lips, nose) weigh more, keeping the features crisp;
 *   - the walk is planned for a line budget (density) rather than for the thread's exact darkness.
 *     A face drawn with ~2500 lines reads far better than the ~1000 an exact tone match allows: the
 *     finished piece is a little darker than the photo, the way professional string art is.
 * From the current pin every allowed chord is scored, the best is taken and the walk continues from
 * its far pin. Chords between near neighbours and repeated chords are not allowed; the walk stops
 * when no chord would still improve the picture.
 */

export type Shape = "circle" | "square" | "heart";
export const shapes: Shape[] = ["circle", "square", "heart"];
/**
 * Outer frame size in mm. 200 prints in one piece; larger frames print in four interlocking parts on a
 * 256 mm bed (450 is the largest whose quarters, joints included, still fit). Portraits need room: a
 * face reads well from 400 mm (professional pieces are 400–700 mm).
 */
export const sizes = [200, 300, 400, 450];
export const pinCounts = [160, 200, 240, 288, 320, 360, 400];
/** Working resolution of the darkness map, in px across the pin outline. */
export const RES = 500;

/**
 * The printed frame, in mm: a band with upright pins near its inner edge. The thread (0.18 mm, a fine
 * polyester sewing thread, the usual choice for string-art portraits) is wound by hand.
 */
export const frame = { band: 14, thick: 5, inset: 4, pinD: 3.2, pinH: 12, width: 0.18 };
/**
 * Dense pin rows (finer detail) use metal nails instead of printed pins: 1.2 × 20 mm brass or steel
 * nails pressed into printed holes in a thicker band. Printed pins need ≥ 5.2 mm from pin to pin;
 * nails need ≥ 2.95 mm, the spacing professional string art uses.
 */
export const nail = { d: 1.2, hole: 1.25, thick: 7, length: 20 };
export type PinStyle = "printed" | "nail";
const perimeters = new Map<Shape, number>();
/** Length of the pin line (mm). */
export function pinPerimeter(shape: Shape, size: number): number {
  return pinPerimeterAt(shape, pinSpan(size));
}
/** Length of a pin line `span` mm across. */
export function pinPerimeterAt(shape: Shape, span: number): number {
  if (!perimeters.has(shape)) {
    const pts = outline(shape);
    let len = 0;
    for (let k = 0; k < pts.length; k++) {
      const [ax, ay] = pts[k],
        [bx, by] = pts[(k + 1) % pts.length];
      len += Math.hypot(bx - ax, by - ay);
    }
    perimeters.set(shape, len);
  }
  return (perimeters.get(shape)! * span) / 2;
}
/** How the pins are made for this frame, or null when that many pins don't fit. */
export function pinStyle(shape: Shape, size: number, n: number): PinStyle | null {
  const pitch = pinPerimeter(shape, size) / n;
  return pitch >= 5.2 ? "printed" : pitch >= 2.95 ? "nail" : null;
}
/**
 * Lines for density steps 1–5 on a 40 cm frame. Other sizes scale with the frame, so every size looks
 * equally dense (a thread is relatively twice as wide on a 20 cm frame). Winding takes roughly an
 * hour per 500–700 lines.
 */
const lineSteps = [1600, 2100, 2600, 3100, 3600];
export const linesFor = (density: number, size = 400) =>
  Math.round((lineSteps[Math.min(4, Math.max(0, Math.round(density) - 1))] * size) / 400 / 10) * 10;
/** Size of the pin outline (mm): the frame minus the band outside the pins. */
export const pinSpan = (size: number) => size - 2 * (frame.band - frame.inset);
/** How much darkness one thread adds to a pixel it crosses (0..1), from its real width. */
export const weightFor = (size: number) => Math.min(1, Math.max(0.05, (frame.width / (pinSpan(size) / RES)) * 0.9));
/**
 * Printed String Art: the printer draws the threads itself, no thread and no winding. It prints a rim
 * with a small pin at every point, then stretches each line through the air from pin to pin as a
 * strand about 0.1 mm thick (a fast move with very little plastic, cooled at once, at a lower nozzle
 * temperature), bonds it on the pin, and finally prints cover rings over the pins to lock every strand.
 * The same technique as stringart3d.com; a standard 0.4 mm nozzle and PLA, one piece up to 25 cm on a
 * 256 mm bed (scripts/string-art-print.mjs writes a ready Bambu Lab P2S .gcode.3mf).
 */
export type Kind = "thread" | "print";
export const printSizes = [150, 200, 250];
/**
 * Anchor points along the rim. Physical pins stand 1.22 mm apart (each ~1.1 mm wide); with more
 * anchors than that, neighbouring anchors share a pin, as on stringart3d.com (its 800-point setting
 * on a 12 cm ring has ~300 pins). More anchors give the walk finer angles to choose from.
 */
export const printPins = [300, 500, 800];
/** mm: rim width, pin line distance from the rim's inner edge, rim height, pin height, strand. */
export const printFrame = { band: 5, pinIn: 1.8, ring: 2.4, pin: 0.6, strand: 0.1 };
/** The physical pins printed for `n` anchors. */
export const physicalPins = (shape: Shape, size: number, n: number) => Math.min(n, Math.floor(pinPerimeterAt(shape, spanOf("print", size)) / 1.22));
/** A 25 cm square would reach the P2S's excluded front-left corner (the nozzle wiper): squares stop at 20 cm. */
export const printFits = (shape: Shape, size: number, n: number) => printPins.includes(n) && !(shape === "square" && size > 200);
/**
 * Strands for density 1–5 (stringart3d.com offers 700/950/1450). Bambu Studio's preview stalls on
 * much more than ~1500 air strands, so the file would not open: 1450 is the ceiling.
 */
const printSteps = [600, 800, 1000, 1200, 1450];
/** Size of the line area (mm): across the pin line. */
export const spanOf = (kind: Kind, size: number) => (kind === "print" ? size - 2 * (printFrame.band - printFrame.pinIn) : pinSpan(size));
/** How much darkness one real line adds to a pixel it crosses: thread, or a printed strand. */
export function realWeight(kind: Kind, size: number): number {
  return kind === "print" ? Math.min(1, (printFrame.strand / (spanOf("print", size) / RES)) * 0.9) : weightFor(size);
}
export function budget(kind: Kind, density: number, size: number): number {
  if (kind === "thread") return linesFor(density, size);
  const step = printSteps[Math.min(4, Math.max(0, Math.round(density) - 1))];
  return step;
}
/** Average chord length (× RES) the walk ends up using, measured per shape. */
const chordLength: Record<Shape, number> = { circle: 0.9, square: 1, heart: 0.69 };
/**
 * The darkness one line is planned with, so that the walk uses about `lines` lines: the picture's
 * total darkness over what one line lays down (0.65: overlaps and pixels already dark enough, measured
 * on portraits). Never heavier than the real line, never so light the piece turns black (¼).
 */
export function planWeight(shape: Shape, real: number, lines: number, target: Uint8Array): number {
  const inside = mask(shape);
  let ink = 0;
  for (let i = 0; i < RES * RES; i++) if (inside[i]) ink += target[i] / 255;
  return Math.min(real, Math.max(real * 0.25, ink / (0.65 * chordLength[shape] * RES * lines)));
}
/** The walk for a piece and density: planned weight and a line cap 30 % above the budget. */
export function problem(o: { shape: Shape; pins: number; size: number; density: number; target: Uint8Array; kind?: Kind }): Problem {
  const kind = o.kind ?? "thread";
  const lines = budget(kind, o.density, o.size);
  const weight = planWeight(o.shape, realWeight(kind, o.size), lines, o.target);
  // Printed strands stop at the budget: Bambu Studio's preview stalls on much over ~1500 strands.
  return { shape: o.shape, pins: o.pins, lines: kind === "print" ? lines : Math.round(lines * 1.3), weight, target: o.target };
}
/** Chords between pins closer than this (around the outline) add nothing but clutter at the edge. */
export const minSkip = (n: number) => Math.max(8, Math.round(n * 0.15));

/** A dense outline in normalised coordinates (fits [-1,1]², y down), from the top centre, clockwise. */
export function outline(shape: Shape): number[][] {
  const pts: number[][] = [];
  const n = 2400;
  if (shape === "circle") {
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n;
      pts.push([Math.sin(a), -Math.cos(a)]);
    }
  } else if (shape === "square") {
    const corners = [
      [0, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
      [0, -1],
    ];
    for (let c = 0; c < corners.length - 1; c++) {
      const [ax, ay] = corners[c],
        [bx, by] = corners[c + 1];
      const steps = Math.round((Math.hypot(bx - ax, by - ay) / 8) * n);
      for (let k = 0; k < steps; k++) pts.push([ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps]);
    }
  } else {
    // The classic heart curve, upright (lobes at the top), starting at the cleft between the lobes.
    const raw: number[][] = [];
    for (let k = 0; k < n; k++) {
      const t = (2 * Math.PI * k) / n;
      raw.push([16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
    }
    let y0 = Infinity,
      y1 = -Infinity;
    for (const [, y] of raw) {
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const yc = (y0 + y1) / 2;
    for (const [x, y] of raw) pts.push([x / 16, (y - yc) / 16]);
  }
  return pts;
}

/** n pins evenly spaced along the outline (by arc length), pin 0 at the top, numbered clockwise. */
export function pins(shape: Shape, n: number): number[][] {
  const pts = outline(shape);
  const cum = [0];
  for (let k = 1; k <= pts.length; k++) {
    const [ax, ay] = pts[k - 1],
      [bx, by] = pts[k % pts.length];
    cum.push(cum[k - 1] + Math.hypot(bx - ax, by - ay));
  }
  const total = cum[pts.length];
  const out: number[][] = [];
  let seg = 0;
  for (let i = 0; i < n; i++) {
    const s = (total * i) / n;
    while (cum[seg + 1] < s) seg++;
    const t = (s - cum[seg]) / (cum[seg + 1] - cum[seg] || 1);
    const [ax, ay] = pts[seg],
      [bx, by] = pts[(seg + 1) % pts.length];
    out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
  }
  return out;
}

/** Feature emphasis in the error: outlines (eyes, lips, nose, jaw) count 4× a flat area at most. */
const IMPORTANCE = 3;

/** Normalised → working pixel coordinates. */
const toPx = (v: number) => ((v + 1) / 2) * (RES - 1);

/** 1 inside the shape, 0 outside (scanline fill of the outline). */
export function mask(shape: Shape): Uint8Array {
  const m = new Uint8Array(RES * RES);
  const poly = outline(shape).map(([x, y]) => [toPx(x), toPx(y)]);
  const xs: number[] = [];
  for (let row = 0; row < RES; row++) {
    const y = row + 0.5;
    xs.length = 0;
    for (let k = 0; k < poly.length; k++) {
      const [ax, ay] = poly[k],
        [bx, by] = poly[(k + 1) % poly.length];
      if (ay <= y !== by <= y) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let col = Math.max(0, Math.ceil(xs[k] - 0.5)); col <= Math.min(RES - 1, Math.floor(xs[k + 1] - 0.5)); col++)
        m[row * RES + col] = 1;
  }
  return m;
}

export type Adjust = {
  /** -0.3 … 0.3 */
  brightness: number;
  /** 0.5 … 2 */
  contrast: number;
  /** 0 … 1: how strongly outlines and features are emphasised. */
  detail: number;
  /** Light thread on a dark board: light parts of the photo get thread. */
  invert: boolean;
  /**
   * 0 … 1: fades the photo toward the frame's edge so the thread gathers on the subject. String art
   * cannot afford to spend thousands of lines on a busy background; this matters most for portraits.
   */
  focus: number;
  /** Leave a plain background (white wall, studio or AI portrait) without thread. */
  background?: boolean;
};
export const defaultAdjust: Adjust = { brightness: 0, contrast: 1.3, detail: 0.5, invert: false, focus: 0.5, background: true };

/**
 * A plain background, found by flooding in from the photo's edge through pixels close to the edge's
 * usual tone without crossing an outline: 1 on the subject, 0 on the background, softened at the
 * border. Null when the edge is busy (a real room, a street): then nothing is removed.
 */
export function subject(lum: Float32Array): Float32Array | null {
  const bg = backdrop(lum, RES, RES);
  if (!bg) return null;
  const m = new Float32Array(RES * RES);
  for (let i = 0; i < m.length; i++) m[i] = bg[i] ? 0 : 1;
  return boxBlur(boxBlur(m));
}
/** The backdrop pixels (1) of a w×h luminance picture, or null when its edge is not plain. */
export function backdrop(lum: Float32Array, w: number, h: number): Uint8Array | null {
  const n = w * h;
  const ring: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) ring.push(y * w + x);
  const ref = ring.map((i) => lum[i]).sort((a, b) => a - b)[ring.length >> 1];
  const TOL = 0.1,
    STEP = 0.05;
  let near = 0;
  for (const i of ring) if (Math.abs(lum[i] - ref) < TOL) near++;
  if (near < ring.length * 0.45) return null;
  const bg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0,
    tail = 0;
  for (const i of ring)
    if (!bg[i] && Math.abs(lum[i] - ref) < TOL) {
      bg[i] = 1;
      queue[tail++] = i;
    }
  while (head < tail) {
    const i = queue[head++],
      x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
      if (j >= 0 && j < n && !bg[j] && Math.abs(lum[j] - ref) < TOL && Math.abs(lum[j] - lum[i]) < STEP) {
        bg[j] = 1;
        queue[tail++] = j;
      }
  }
  // A "background" that swallowed most of the picture is a pale photo, not a backdrop.
  return tail > n * 0.85 ? null : bg;
}

/** A face in the crop: centre and radius as shares of the crop's side. */
export type FocusPoint = { x: number; y: number; r: number };
/**
 * Luminance (RES×RES, 0..1) → darkness target (0..255). Auto-levels first (over the subject when the
 * background is plain), so every photo starts from its full tonal range, then the customer's
 * brightness and contrast, then feature emphasis (local contrast plus edges), the parts string art
 * needs most to stay recognisable. `subj` (from subject()) leaves the background without thread.
 * `faces` (centres and radii as shares of the crop, from the browser's face finder) make "focus"
 * fade away from the faces instead of from the frame's centre, so a couple both stay sharp.
 */
export function prepare(lum: Float32Array, adj: Adjust, subj?: Float32Array | null, faces?: FocusPoint[]): Uint8Array {
  const n = RES * RES;
  const hist = new Uint32Array(256);
  let count = 0;
  for (let i = 0; i < n; i++)
    if (!subj || subj[i] > 0.5) {
      hist[Math.min(255, Math.max(0, Math.round(lum[i] * 255)))]++;
      count++;
    }
  const level = (q: number) => {
    let acc = 0;
    for (let b = 0; b < 256; b++) {
      acc += hist[b];
      if (acc >= q * count) return b / 255;
    }
    return 1;
  };
  const lo = level(0.01),
    hi = Math.max(lo + 0.05, level(0.99));
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = (lum[i] - lo) / (hi - lo);
    v[i] = Math.min(1, Math.max(0, (s - 0.5) * adj.contrast + 0.5 + adj.brightness));
  }
  // Local contrast: a 5×5 box blur (two passes of a 3-tap box) as the base.
  const blur = boxBlur(boxBlur(v));
  const out = new Uint8Array(n);
  for (let y = 0; y < RES; y++)
    for (let x = 0; x < RES; x++) {
      const i = y * RES + x;
      const xm = x > 0 ? i - 1 : i,
        xp = x < RES - 1 ? i + 1 : i,
        ym = y > 0 ? i - RES : i,
        yp = y < RES - 1 ? i + RES : i;
      const gx = v[xp] - v[xm],
        gy = v[yp] - v[ym];
      const edge = Math.min(1, Math.hypot(gx, gy) * 2.2);
      const sharp = Math.min(1, Math.max(0, v[i] + adj.detail * 1.4 * (v[i] - blur[i])));
      // Threads mix with the wall by area, i.e. in linear light, while photo values are gamma-encoded:
      // a mid-grey (0.5) reflects only ~22 % of the light. 1.6 rather than the full 2.2 keeps skin
      // lighter than the features, which measured clearer on portraits.
      const light = sharp ** 1.6;
      let dark = adj.invert ? light : 1 - light;
      // Outlines drawn as extra thread: dark lines suit black thread (a sketch). With light thread they
      // would draw bright rims round the eyes and the face, like an X-ray: there the local contrast
      // above carries the features.
      if (!adj.invert) dark += adj.detail * 0.45 * edge;
      // Focus: full strength on the faces (or the middle), fading smoothly away from them.
      let s: number;
      if (faces?.length) {
        let d = Infinity;
        for (const f of faces) d = Math.min(d, Math.hypot((x / (RES - 1) - f.x) / f.r, (y / (RES - 1) - f.y) / (f.r * 1.2)));
        s = Math.min(1, Math.max(0, (d - 0.8) / 0.7));
      } else {
        const r = Math.hypot(x - (RES - 1) / 2, y - (RES - 1) / 2) / (RES / 2);
        s = Math.min(1, Math.max(0, (r - 0.42) / 0.58));
      }
      dark *= 1 - (adj.focus ?? 0) * s * s * (3 - 2 * s);
      if (subj) dark *= subj[i];
      out[i] = Math.round(Math.min(1, Math.max(0, dark)) * 255);
    }
  return out;
}
function boxBlur(src: Float32Array): Float32Array {
  const tmp = new Float32Array(src.length),
    out = new Float32Array(src.length);
  for (let y = 0; y < RES; y++)
    for (let x = 0; x < RES; x++) {
      const i = y * RES + x;
      tmp[i] = (src[x > 0 ? i - 1 : i] + src[i] + src[x < RES - 1 ? i + 1 : i]) / 3;
    }
  for (let y = 0; y < RES; y++)
    for (let x = 0; x < RES; x++) {
      const i = y * RES + x;
      out[i] = (tmp[y > 0 ? i - RES : i] + tmp[i] + tmp[y < RES - 1 ? i + RES : i]) / 3;
    }
  return out;
}

export type Problem = {
  shape: Shape;
  pins: number;
  /** Maximum number of chords. */
  lines: number;
  /** Darkness one thread is planned with (planWeight; weightFor is the real thread's). */
  weight: number;
  /** RES×RES darkness, 0..255 (prepare). */
  target: Uint8Array;
};
export type Result = {
  /** Pin numbers in winding order, starting at pin 0. */
  sequence: number[];
  /** Why the walk ended. */
  stopped: "lines" | "complete";
};

/**
 * The greedy walk. A generator: it yields the number of chords placed every `chunk` chords, so the
 * browser can stay responsive and show progress; the server just runs it to the end.
 */
export function* solve(p: Problem, chunk = 60): Generator<number, Result, void> {
  const n = p.pins,
    R = RES;
  const pp = pins(p.shape, n);
  const px = new Float64Array(n),
    py = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = toPx(pp[i][0]);
    py[i] = toPx(pp[i][1]);
  }
  const inside = mask(p.shape);
  // The wanted darkness. Outside the frame's shape any thread is clutter: a negative target.
  const want = new Float32Array(R * R);
  for (let i = 0; i < R * R; i++) want[i] = inside[i] ? p.target[i] / 255 : -0.3;
  // Thread coverage so far. Threads overlap like real ones: each covers what is still uncovered,
  // c ← c + w·(1 − c), so dark areas need many crossings and never "overflow".
  const cover = new Float32Array(R * R);
  // Importance: errors on the picture's outlines (eyes, lips, nose, jaw) weigh more than on flat areas.
  const imp = new Float32Array(R * R).fill(1);
  for (let y = 1; y < R - 1; y++)
    for (let x = 1; x < R - 1; x++) {
      const i = y * R + x;
      const gx = want[i + 1] - want[i - 1],
        gy = want[i + R] - want[i - R];
      imp[i] = 1 + IMPORTANCE * Math.min(1, Math.hypot(gx, gy) * 2.5);
    }
  const used = new Uint8Array(n * n);
  const skip = minSkip(n);
  const w = p.weight;
  const sequence = [0];
  let cur = 0;
  for (let line = 0; line < p.lines; line++) {
    let best = -1,
      bestScore = -Infinity;
    const x0 = px[cur],
      y0 = py[cur];
    for (let q = 0; q < n; q++) {
      const d = q > cur ? q - cur : cur - q;
      if ((d < n - d ? d : n - d) < skip || used[cur * n + q]) continue;
      const dx = px[q] - x0,
        dy = py[q] - y0;
      const steps = Math.ceil(Math.max(dx < 0 ? -dx : dx, dy < 0 ? -dy : dy));
      const sx = dx / steps,
        sy = dy / steps;
      // A diagonal thread runs up to √2 longer through each pixel it visits, covering more of it.
      const wl = Math.min(1, (w * Math.hypot(dx, dy)) / steps);
      let x = x0,
        y = y0,
        sum = 0;
      // Total drop in (importance-weighted) squared error if this thread is added: a·(2(t − c) − a)
      // per pixel. Pixels already dark enough count against the chord, so it is a true greedy step.
      for (let k = 0; k <= steps; k++) {
        const i = (y | 0) * R + (x | 0);
        const c = cover[i],
          a = wl * (1 - c);
        sum += imp[i] * a * (2 * (want[i] - c) - a);
        x += sx;
        y += sy;
      }
      const score = sum;
      if (score > bestScore) {
        bestScore = score;
        best = q;
      }
    }
    // No chord makes the picture closer to the photo any more.
    if (best < 0 || bestScore <= 1e-4) return { sequence, stopped: "complete" };
    const dx = px[best] - x0,
      dy = py[best] - y0;
    const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
    const sx = dx / steps,
      sy = dy / steps;
    const wl = Math.min(1, (w * Math.hypot(dx, dy)) / steps);
    let x = x0,
      y = y0;
    for (let k = 0; k <= steps; k++) {
      const i = (y | 0) * R + (x | 0);
      cover[i] += wl * (1 - cover[i]);
      x += sx;
      y += sy;
    }
    used[cur * n + best] = used[best * n + cur] = 1;
    sequence.push(best);
    cur = best;
    if ((line + 1) % chunk === 0) yield line + 1;
  }
  return { sequence, stopped: "lines" };
}

/** Runs the walk to the end (server, scripts). */
export function solveAll(p: Problem): Result {
  const it = solve(p, 1_000_000);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/** Thread needed, in metres: every chord plus half a turn around each pin, plus 10 % for knots and waste. */
export function threadMetres(shape: Shape, n: number, sequence: number[], size: number): number {
  const pp = pins(shape, n);
  const half = pinSpan(size) / 2;
  let mm = 0;
  for (let k = 1; k < sequence.length; k++) {
    const [ax, ay] = pp[sequence[k - 1]],
      [bx, by] = pp[sequence[k]];
    mm += Math.hypot(bx - ax, by - ay) * half + (Math.PI * 2.2) / 2;
  }
  return Math.round((mm * 1.1) / 100) / 10;
}

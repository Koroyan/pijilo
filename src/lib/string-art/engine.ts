/**
 * PIJILO String Art engine: turns a photo into one continuous thread path between numbered pins.
 *
 * Pure and deterministic, with no imports and no DOM. The same file runs in the browser (the live
 * preview), in the Next server and in scripts/string-art-mesh.mjs (Node strips the types). So the
 * customer's preview, the owner's winding instructions and the printed frame always agree.
 *
 * Each step maximises mean residual contrast along a feasible strand.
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
 * Resolution presets are capped at the physical capacity of each frame.
 */
export const printPins = [300, 500, 800];
/** mm: rim width, pin line distance from the rim's inner edge, rim height, pin height, strand. */
export const printFrame = { band: 5, pinIn: 1.8, ring: 2.4, pin: 0.6, strand: 0.1 };
/** The physical pins printed for `n` anchors. */
export function physicalPins(shape: Shape, size: number, n: number) {
  const max = Math.floor(pinPerimeterAt(shape, spanOf("print", size)) / (shape === "heart" ? 1.25 : 1.221));
  // A pin at each corner prevents two pins on adjacent edges crowding one another.
  const multiple = shape === "square" ? 8 : shape === "heart" ? 2 : 1;
  return Math.floor(Math.min(n, max) / multiple) * multiple;
}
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
/** Count and sample the real pins, including when a size cannot fit the requested preset. */
export function printLayout(shape: Shape, size: number, requested: number) {
  const centres = pins(shape, physicalPins(shape, size, requested));
  const n = centres.length,
    inset = (0.53 * 2) / spanOf("print", size);
  // Clockwise outline in image coordinates. The print writer reflects y into bed coordinates.
  const launches = centres.map(([x, y], i) => {
    const [ax, ay] = centres[(i + n - 1) % n],
      [bx, by] = centres[(i + 1) % n];
    const factor = inset / Math.hypot(bx - ax, by - ay);
    return [x - (by - ay) * factor, y + (bx - ax) * factor];
  });
  return { centres, launches };
}
export const strandWidth = (length: number) => printFrame.strand + 0.02 * Math.min(1, Math.max(0, (length - 110) / 130));

/** Estimate the ink budget in the visible area, in units of one working pixel. */
export function planWeight(shape: Shape, real: number, lines: number, target: Uint8Array, inside = mask(shape)): number {
  let ink = 0;
  for (let i = 0; i < RES * RES; i++) if (inside[i]) ink += target[i] / 255;
  return Math.min(real, Math.max(real * 0.25, ink / (0.76 * RES * lines)));
}
export function problem(o: { shape: Shape; pins: number; size: number; density: number; target: Uint8Array; kind?: Kind }): Problem {
  const kind = o.kind ?? "thread";
  const lines = budget(kind, o.density, o.size);
  const inside = mask(o.shape);
  const weight = planWeight(o.shape, realWeight(kind, o.size), lines, o.target, inside);
  const points = kind === "print" ? printLayout(o.shape, o.size, o.pins).launches : pins(o.shape, o.pins);
  return { shape: o.shape, pins: points.length, lines, weight, inside, points, target: o.target };
}
export const minSkip = (n: number) => Math.max(8, Math.round(n * 0.08));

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
    // Two mirrored lobes with rounded transitions. The analytic heart has two
    // cusps where otherwise well-spaced pins almost coincide across the tip.
    const side = [
      [
        [0, -0.59],
        [0.09, -0.59],
        [0.16, -0.9],
        [0.47, -0.9],
      ],
      [
        [0.47, -0.9],
        [0.8, -0.9],
        [1, -0.67],
        [1, -0.37],
      ],
      [
        [1, -0.37],
        [1, 0.12],
        [0.37, 0.58],
        [0.12, 0.84],
      ],
      [
        [0.12, 0.84],
        [0.04, 0.92],
        [0.04, 0.92],
        [0, 0.92],
      ],
    ];
    for (const [a, b, c, d] of side)
      for (let k = 0; k < n / 8; k++) {
        const t = (k * 8) / n,
          u = 1 - t;
        pts.push([0, 1].map((j) => u * u * u * a[j] + 3 * u * u * t * b[j] + 3 * u * t * t * c[j] + t * t * t * d[j]));
      }
    for (let k = pts.length; k > 0; k--) {
      const [x, y] = pts[k] ?? [0, 0.92];
      pts.push([-x, y]);
    }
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
      for (let col = Math.max(0, Math.ceil(xs[k] - 0.5)); col <= Math.min(RES - 1, Math.floor(xs[k + 1] - 0.5)); col++) m[row * RES + col] = 1;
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
export const defaultAdjust: Adjust = { brightness: 0, contrast: 1.22, detail: 0.7, invert: false, focus: 0.6, background: true };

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
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) ring.push(y * w + x);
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
    hi = level(0.99);
  const out = new Uint8Array(n);
  if (!count) return out;
  const v = new Float32Array(n);
  // Preserve very pale and ink-on-white drawings when the percentiles coincide.
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  for (let i = 0; i < n; i++) {
    const light = hi - lo < 0.12 ? lum[i] : clamp((lum[i] - lo) / (hi - lo));
    v[i] = adj.invert ? light : 1 - light;
  }
  // Separate dark marks (eyebrows, eyelids, nostrils, lips) from broader shadows. A
  // small denoising pass keeps grain from competing for the same limited strands.
  const fine = boxBlur(v),
    mid = average(fine, 6),
    broad = average(mid, 26);
  for (let y = 0; y < RES; y++)
    for (let x = 0; x < RES; x++) {
      const i = y * RES + x;
      const accent = (fine[i] - mid[i]) * 1.2 + (fine[i] - broad[i]) * 1.0;
      const tone = (fine[i] - 0.5) * adj.contrast + 0.5 + (adj.invert ? 1 : -1) * adj.brightness;
      let dark = clamp(0.94 * tone + adj.detail * accent * 0.48) ** 1.48;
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
/** Box mean with clipped borders, constant work per pixel for any radius. */
function average(src: Float32Array, radius: number) {
  const n = RES + 1,
    table = new Float64Array(n * n),
    out = new Float32Array(src.length);
  for (let y = 0; y < RES; y++) {
    let row = 0;
    for (let x = 0; x < RES; x++) {
      row += src[y * RES + x];
      table[(y + 1) * n + x + 1] = row + table[y * n + x + 1];
    }
  }
  for (let y = 0; y < RES; y++) {
    const a = Math.max(0, y - radius),
      b = Math.min(RES, y + radius + 1);
    for (let x = 0; x < RES; x++) {
      const l = Math.max(0, x - radius),
        r = Math.min(RES, x + radius + 1);
      out[y * RES + x] = (table[b * n + r] - table[a * n + r] - table[b * n + l] + table[a * n + l]) / ((b - a) * (r - l));
    }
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
  inside: Uint8Array;
  points: number[][];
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

/** The same admissibility rules protect both the solver and the production import.
 * Only indices into this frame's pin list may be supplied by a customer. */
function pathRules(p: Problem) {
  const n = p.pins,
    R = RES;
  const px = p.points.map((v) => toPx(v[0])),
    py = p.points.map((v) => toPx(v[1]));
  const inside = p.inside;
  const used = new Uint8Array(n * n),
    visits = new Uint16Array(n);
  const skip = minSkip(n),
    cap = Math.ceil((3.3 * p.lines) / n) + 2;
  // Reject strands spanning the open cleft of a heart. Cache visibility in
  // both directions. Mask samples near the two endpoints can be on the rim.
  const blocked = new Uint8Array(n * n);
  function allowed(cur: number, q: number) {
    const d = Math.abs(q - cur);
    if (Math.min(d, n - d) < skip || used[cur * n + q]) return false;
    if (p.shape === "circle") return true;
    const key = cur * n + q;
    if (!blocked[key]) {
      const dx = px[q] - px[cur],
        dy = py[q] - py[cur];
      let clear = true;
      if (p.shape === "square") {
        const mx = (px[q] + px[cur]) / 2,
          my = (py[q] + py[cur]) / 2;
        clear = Math.min(mx, my, R - 1 - mx, R - 1 - my) > 6;
      } else {
        // Visit every grid cell intersected by the segment. Equidistant
        // samples can jump diagonally across a narrow gap near the notch.
        let x = Math.floor(px[cur]),
          y = Math.floor(py[cur]);
        const xEnd = Math.floor(px[q]),
          yEnd = Math.floor(py[q]);
        const sx = Math.sign(dx),
          sy = Math.sign(dy);
        const dtX = dx === 0 ? Infinity : Math.abs(1 / dx),
          dtY = dy === 0 ? Infinity : Math.abs(1 / dy);
        let tX = dx === 0 ? Infinity : (x + (dx > 0 ? 1 : 0) - px[cur]) / dx;
        let tY = dy === 0 ? Infinity : (y + (dy > 0 ? 1 : 0) - py[cur]) / dy;
        while (x !== xEnd || y !== yEnd) {
          if (y === yEnd || (x !== xEnd && tX < tY)) {
            x += sx;
            tX += dtX;
          } else {
            y += sy;
            tY += dtY;
          }
          // Hand-wound pin centres lie on the outline, not inside the picture.
          if (
            !inside[y * R + x] &&
            (x !== xEnd || y !== yEnd) &&
            Math.abs(x - Math.floor(px[cur])) + Math.abs(y - Math.floor(py[cur])) > 1 &&
            Math.abs(x - xEnd) + Math.abs(y - yEnd) > 1
          ) {
            clear = false;
            break;
          }
        }
      }
      blocked[key] = blocked[q * n + cur] = clear ? 1 : 2;
    }
    return blocked[key] === 1;
  }
  return { px, py, used, allowed, cap, visits };
}

export function validSequence(p: Problem, sequence: unknown): sequence is number[] {
  if (!Array.isArray(sequence) || sequence[0] !== 0 || sequence.length !== p.lines + 1) return false;
  const { used, allowed, cap, visits } = pathRules(p),
    n = p.pins;
  for (let i = 1; i < sequence.length; i++) {
    const a = sequence[i - 1],
      b = sequence[i];
    if (!Number.isInteger(b) || b < 0 || b >= n || visits[b] >= cap || !allowed(a, b)) return false;
    used[a * n + b] = used[b * n + a] = 1;
    visits[b]++;
  }
  return true;
}

/**
 * Progress reserves 30% for two refinement passes after the greedy walk.
 */
export function* solve(p: Problem, chunk = 60): Generator<number, Result, void> {
  const n = p.pins,
    R = RES;
  const { px, py, used, allowed, cap, visits } = pathRules(p);
  const inside = p.inside;
  const remaining = new Float32Array(R * R);
  let ink = 0;
  for (let i = 0; i < remaining.length; i++) {
    if (inside[i]) ink += remaining[i] = p.target[i] / 255;
  }
  // Weight local detail rather than a uniform shadow. This also works for pets
  // and for subjects where the browser didn't detect a face.
  const field = average(remaining, 24);
  const soft = average(remaining, 8);
  const importance = new Float32Array(R * R);
  const texture = average(
    Float32Array.from(remaining, (v, i) => Math.abs(v - soft[i])),
    13,
  );
  for (let i = 0; i < remaining.length; i++) {
    const d = Math.hypot((i % R) / R - 0.5, Math.floor(i / R) / R - 0.5);
    const imp = (importance[i] = 0.032 + Math.min(1, Math.max(0, (0.49 - d) * 6)) * (0.2 + texture[i] * 6 + field[i] * 1.0) ** 1.4);
    remaining[i] = (remaining[i] + 0.36 * (remaining[i] - soft[i]) + 0.36 * (remaining[i] - field[i])) * imp;
  }
  const sequence = [0];
  if (!ink) return { sequence, stopped: "complete" };
  // A chord necessarily crosses lighter areas to reach the intended marks.
  // Budget for about 65% of the width carrying the useful contrast. Very faint
  // inputs still need a minimum penalty to prevent concentrated bundles.
  const weight = Math.max(p.weight, ink / (R * p.lines * 0.65));
  // A signed residual with a soft line footprint discourages both crossings in
  // highlights and aligned bundles which miss the intended contour by a pixel.
  const stride = R;
  const kernel = Float32Array.from({ length: 5 }, (_, i) => Math.exp((-i * i) / 3.2768) / 1.28 / 2.5066);
  // Coarse orientation bins keep long, nearly parallel crossings from
  // hiding both eyes under a single band.
  const directions = new Float32Array(16 * 4096);
  const angle = (dx: number, dy: number) => (Math.round((16 * Math.atan2(dy, dx)) / Math.PI) + 16) % 16;
  function subtract(a: number, b: number, direction = 1) {
    const dx = px[b] - px[a],
      dy = py[b] - py[a];
    const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
    const sx = dx / steps,
      sy = dy / steps;
    const delta = (direction * weight * Math.hypot(dx, dy)) / steps;
    const offset = Math.abs(dx) > Math.abs(dy) ? stride : 1;
    let x = px[a],
      y = py[a];
    const theta = angle(dx, dy);
    for (let k = 0; k <= steps; k++) {
      const i = Math.round(y) * stride + Math.round(x);
      const tile = ((Math.round(y) >> 3) * 64 + (Math.round(x) >> 3)) * 16;
      const debt = (direction * weight * 0.8) / 64;
      directions[tile + theta] += debt;
      directions[tile + ((theta + 1) % 16)] += debt * 0.5;
      directions[tile + ((theta + 15) % 16)] += debt * 0.5;
      remaining[i] -= delta * kernel[0] * importance[i];
      for (let j = 1; j < kernel.length; j++) {
        const w = delta * kernel[j];
        if (offset === 1 ? x + 0.5 + j < R : i + j * offset < remaining.length) remaining[i + j * offset] -= w * importance[i + j * offset];
        if (offset === 1 ? x + 0.5 >= j : i >= j * offset) remaining[i - j * offset] -= w * importance[i - j * offset];
      }
      x += sx;
      y += sy;
    }
  }
  function score(cur: number, q: number) {
    const x0 = px[cur],
      y0 = py[cur],
      dx = px[q] - x0,
      dy = py[q] - y0;
    const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
    const sx = dx / steps,
      sy = dy / steps;
    let x = x0 + 0.5,
      y = y0 + 0.5,
      sum = 0;
    const theta = angle(dx, dy);
    for (let k = 0; k <= steps; k++) {
      const i = (y | 0) * R + (x | 0);
      sum += remaining[i] - directions[((y >> 3) * 64 + (x >> 3)) * 16 + theta] * importance[i];
      x += sx;
      y += sy;
    }
    return sum / (steps + 1);
  }
  let cur = 0;
  for (let line = 0; line < p.lines; line++) {
    let best = -1,
      bestScore = -Infinity;
    for (let q = 0; q < n; q++) {
      if (!allowed(cur, q) || visits[q] >= cap) continue;
      const value = score(cur, q);
      if (value > bestScore) {
        bestScore = value;
        best = q;
      }
    }
    if (best < 0) return { sequence, stopped: "complete" };
    subtract(cur, best);
    used[cur * n + best] = used[best * n + cur] = 1;
    visits[best]++;
    sequence.push(best);
    cur = best;
    if ((line + 1) % chunk === 0) yield Math.floor((line + 1) * 0.7);
  }
  // Refine both sides of an interior pin together, keeping one continuous walk.
  // Test nearby angles as well as wider moves to break out of dense bundles.
  for (let pass = 0; pass < 2; pass++)
    for (let line = 1; line < sequence.length - 1; line++) {
      const a = sequence[line - 1],
        b = sequence[line],
        c = sequence[line + 1];
      subtract(a, b, -1);
      subtract(b, c, -1);
      used[a * n + b] = used[b * n + a] = used[b * n + c] = used[c * n + b] = 0;
      visits[b]--;
      let best = b,
        bestValue = -Infinity;
      for (let j = -12; j <= 28; j++) {
        const q = (b + n + (j <= 12 ? j : Math.round((n * (j - 12)) / 17))) % n;
        if (visits[q] >= cap || !allowed(a, q) || !allowed(c, q)) continue;
        const value = score(a, q) + score(c, q);
        if (value > bestValue) {
          bestValue = value;
          best = q;
        }
      }
      sequence[line] = best;
      visits[best]++;
      used[a * n + best] = used[best * n + a] = used[c * n + best] = used[best * n + c] = 1;
      subtract(a, best);
      subtract(best, c);
      if (line % chunk === 0) yield Math.floor((0.7 + 0.15 * pass) * p.lines + line * 0.15);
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
/** Draw the same launch-to-launch strands at any resolution. No source photo is blended in.
 * Pixels are area samples, with independent coverage at crossings and a solid rim. */
export function printPreview(shape: Shape, size: number, requested: number, sequence: number[], white = false, side = 1400) {
  const scale = side / (size + 4),
    half = spanOf("print", size) / 2;
  const px = ([x, y]: number[]) => [side / 2 + x * scale * half, side / 2 + y * scale * half];
  const anchors = printLayout(shape, size, requested).launches.map(px);
  const ink = new Float32Array(side * side);
  for (let i = 1; i < sequence.length; i++) {
    let [x0, y0] = anchors[sequence[i - 1]],
      [x1, y1] = anchors[sequence[i]];
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    if (steep) [x0, y0, x1, y1] = [y0, x0, y1, x1];
    if (x0 > x1) [x0, y0, x1, y1] = [x1, y1, x0, y0];
    const g = (y1 - y0) / (x1 - x0);
    const length = Math.hypot(x1 - x0, y1 - y0);
    const a = Math.min(1, (strandWidth(length / scale) * scale * length) / (x1 - x0));
    const end = Math.round(x1),
      plus = steep ? 1 : side;
    for (let x = Math.round(x0); x <= end; x++) {
      const y = y0 + g * (x - x0),
        row = Math.floor(y),
        f = y - row,
        j = steep ? x * side + row : row * side + x;
      ink[j] += (1 - ink[j]) * a * (1 - f);
      ink[j + plus] += (1 - ink[j + plus]) * a * f;
    }
  }
  // Distance to the pin outline. The inner and outer rim margins are different.
  const path = outline(shape).map(px);
  const centre = (printFrame.band / 2 - printFrame.pinIn) * scale;
  const radius = (printFrame.band / 2) * scale;
  for (let k = 0; k < path.length; k++) {
    const [x0, y0] = path[k],
      [x1, y1] = path[(k + 1) % path.length];
    const dx = x1 - x0,
      dy = y1 - y0,
      L = Math.hypot(dx, dy);
    if (!L) continue;
    const cx = x0 + (centre * dy) / L,
      cy = y0 - (centre * dx) / L,
      rad = Math.ceil(radius + L);
    for (let y = Math.max(0, Math.floor(cy - rad)); y <= Math.min(side - 1, cy + rad); y++)
      for (let x = Math.max(0, Math.floor(cx - rad)); x <= Math.min(side - 1, cx + rad); x++) {
        const t = Math.min(1, Math.max(0, ((x - cx) * dx + (y - cy) * dy) / (L * L)));
        const d2 = (x - cx - t * dx) ** 2 + (y - cy - t * dy) ** 2;
        if (d2 < (radius + 0.5) ** 2) {
          const j = y * side + x;
          ink[j] = Math.max(ink[j], d2 <= (radius - 0.5) ** 2 ? 1 : radius + 0.5 - Math.sqrt(d2));
        }
      }
  }
  const bg = white ? [27, 29, 31] : [251, 249, 245],
    fg = white ? [241, 241, 236] : [21, 21, 23];
  const pixels = new Uint8ClampedArray(4 * ink.length);
  for (let i = 0; i < ink.length; i++) {
    for (let j = 0; j < 3; j++) pixels[i * 4 + j] = bg[j] + (fg[j] - bg[j]) * ink[i];
    pixels[4 * i + 3] = 255;
  }
  return pixels;
}

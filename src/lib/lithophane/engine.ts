/** Deterministic monochrome PLA relief in millimetres. V1 orders stay readable. */
export const styles = ["flat", "arc", "lantern", "globe"] as const;
export const heights = [100, 120, 150] as const;
export const shapes = ["rectangle", "square", "circle", "heart", "hexagon", "oval", "arch", "diamond"] as const;
export type Shape = (typeof shapes)[number];
export const aspects = { portrait: 0.8, square: 1, landscape: 1.25 } as const;
export const ranges = { soft: [0.8, 2.6], classic: [0.8, 3.2], deep: [1, 3.6] } as const;
export type Spec = {
  style: (typeof styles)[number];
  height: number;
  aspect: keyof typeof aspects;
  frame: number;
  range: keyof typeof ranges;
  shape?: Shape;
  width?: number;
  hole?: number;
  edge?: number;
  hanger?: "left" | "center" | "right";
  panels?: number;
  separate?: boolean;
  faceted?: boolean;
  diameter?: number;
  opening?: number;
  neck?: number;
  stand?: number;
  rise?: number;
  wood?: "oak" | "walnut";
};
export const initial: Spec = { style: "arc", height: 120, aspect: "square", frame: 3, range: "classic" };
export type Tone = { exposure: number; contrast: number; detail: number; auto: boolean };
export const defaults: Tone = { exposure: 0, contrast: 4, detail: 35, auto: true };
/** Characters a preset caption may use: letters, digits and common punctuation. Anything else is dropped as it is typed. */
export const captionLetters = /[^\p{L}\p{N} .,!?'’‘"“”&+\-–—:;()/№#*♥·]/gu;
export const cleanCaption = (s: string) => s.replace(captionLetters, "");
export const lockedWidth = (shape?: Shape) => shape === "circle" || shape === "square" || shape === "heart" || shape === "diamond";
export const limits = (style: Spec["style"]) => (style === "globe" ? [70, 190] : style === "flat" ? [28, 210] : [45, 200]);
export const maxLight = (diameter: number) => Math.floor(0.6 * diameter);
export const maxBore = (height: number, width: number) => Math.min(8, Math.floor(Math.min(height, width) / 4));
export const standDefaults = { opening: 44, neck: 10, stand: 94, rise: 21, wood: "oak" as const };
export const shapeNames = {
  rectangle: "მართკუთხედი",
  square: "კვადრატი",
  circle: "წრე",
  heart: "გული",
  hexagon: "ექვსკუთხედი",
  oval: "ოვალი",
  arch: "თაღი",
  diamond: "რომბი",
};
const valid = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
export function readSpec(value: unknown): Spec | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Spec;
  const { style, height, aspect, frame, range } = v;
  const [min, max] = limits(style);
  if (
    !styles.includes(style) ||
    !valid(height, min, max) ||
    typeof aspect !== "string" ||
    !Object.hasOwn(aspects, aspect) ||
    !valid(frame, 2, 6) ||
    typeof range !== "string" ||
    !Object.hasOwn(ranges, range)
  )
    return null;
  const out: Spec = { style, height, aspect, frame, range };
  if (style === "flat" || style === "arc") {
    if (v.width !== undefined) {
      if (!valid(v.width, min, 210)) return null;
      out.width = v.width;
    } else if (height * aspects[aspect] > 210 || height * aspects[aspect] < min) return null;
    if (style === "flat") {
      if (v.shape !== undefined) {
        if (!shapes.includes(v.shape)) return null;
        out.shape = v.shape;
        if (lockedWidth(v.shape) && (v.width ?? height * aspects[aspect]) !== height) return null;
      }
      if (v.hole !== undefined) {
        if (typeof v.hole !== "number") return null;
        if (v.hole !== 0 && (!Number.isInteger(v.hole * 2) || v.hole < 2 || v.hole > maxBore(height, v.width ?? height * aspects[aspect])))
          return null;
        out.hole = v.hole;
        if (v.edge !== undefined && !valid(v.edge, 2, 5)) return null;
        if (v.hole) out.edge = v.edge ?? 3;
        if (v.hole && v.shape === "heart") {
          if (v.hanger !== undefined && !["left", "center", "right"].includes(v.hanger)) return null;
          out.hanger = v.hanger ?? "center";
        }
      }
    }
  }
  if (style === "lantern") {
    if (v.panels !== undefined || v.diameter !== undefined || v.separate !== undefined || v.faceted !== undefined) {
      if (!valid(v.panels!, 2, 6) || !valid(v.diameter!, 55, 190) || typeof v.separate !== "boolean") return null;
      if ((v.faceted !== undefined && typeof v.faceted !== "boolean") || (v.faceted && v.panels! < 3)) return null;
      if (v.faceted) out.faceted = true;
      Object.assign(out, { panels: v.panels, diameter: v.diameter, separate: v.separate });
    } else if (!heights.some((n) => n === height)) return null;
  }
  if (style === "globe") {
    const { opening, neck, stand, rise, wood } = { ...standDefaults, ...v };
    if (
      !valid(opening, 18, maxLight(height)) ||
      !valid(neck, 7, 20) ||
      !valid(stand, opening + 20, 220) ||
      !valid(rise, 10, 50) ||
      !["oak", "walnut"].includes(wood)
    )
      return null;
    Object.assign(out, { opening, neck, stand, rise, wood });
  }
  return out;
}
export type Layout = ReturnType<typeof layout>;
export function layout(spec: Spec) {
  const { style, aspect, height, frame } = spec;
  const [min, max] = ranges[spec.range];
  const rim = max + 0.4;
  const copies = style === "lantern" ? (spec.panels ?? 3) : 1;
  const images = style === "lantern" && spec.separate ? copies : 1;
  const angle = style === "arc" ? Math.PI / 2 : style === "lantern" ? (2 * Math.PI) / copies : 0;
  const shape = style === "flat" ? (spec.shape ?? "rectangle") : "rectangle";
  const faceted = style === "lantern" && !!spec.faceted;
  const width =
    style === "globe" || lockedWidth(shape)
      ? height
      : style === "lantern" && spec.diameter
        ? faceted
          ? spec.diameter * Math.sin(angle / 2)
          : (spec.diameter / 2 - rim) * angle
        : (spec.width ?? height * aspects[aspect]);
  const radius = faceted ? spec.diameter! / 2 - rim : angle ? width / angle : 0;
  const span = style === "flat" || style === "globe" ? width : style === "arc" ? 2 * (radius + rim) * Math.sin(angle / 2) : 2 * (radius + rim);
  const depth = style === "flat" ? rim : style === "arc" ? radius * (1 - Math.cos(angle / 2)) + rim : span;
  // Bound the largest cylinder mesh, without reducing the resolution of old 3-panel files.
  const pitch = spec.panels ? Math.max(0.2, Math.sqrt((width * height * copies) / 1650000)) : 0.2;
  const nx = Math.ceil(width / pitch),
    ny = Math.ceil(height / pitch);
  const margin = style === "globe" ? 0 : Math.round(frame / pitch);
  const hole = style === "flat" ? (spec.hole ?? 0) : 0;
  // A centred eyelet bridges the notch of the heart instead of piercing the portrait below it.
  const eyelet = hole / 2 + (spec.edge ?? 3);
  const hanger = shape === "heart" ? (spec.hanger ?? "center") : "center";
  const holeX = width * (hanger === "left" ? 0.25 : hanger === "right" ? 0.75 : 0.5);
  let holeY = eyelet;
  if (shape === "heart" && hanger === "center") holeY = Math.max(eyelet, height / 4 - Math.sqrt((height / 4) * eyelet));
  if (shape === "diamond") holeY *= Math.SQRT2;
  if (shape === "oval" && eyelet * height > (width * width) / 2)
    holeY = height / 2 - Math.sqrt((height * height - width * width) * (0.25 - (eyelet * eyelet) / (width * width)));
  if (shape === "hexagon") holeY = Math.max(holeY, height * (eyelet * Math.hypot(2 / width, 1 / height) - 0.5));
  const base =
    style === "globe"
      ? {
          ...standDefaults,
          opening: spec.opening ?? Math.min(44, maxLight(height)),
          neck: spec.neck ?? 10,
          rise: spec.rise ?? 21,
          stand: spec.stand ?? 94,
          wood: spec.wood ?? "oak",
        }
      : null;
  return {
    style,
    shape,
    height,
    width,
    nx,
    ny,
    margin,
    copies,
    images,
    faceted,
    angle,
    radius,
    min,
    max,
    rim,
    span,
    depth,
    frame,
    hole,
    eyelet,
    holeX,
    holeY,
    base,
    cols: nx - 2 * margin + 1,
    rows: ny - 2 * margin + 1,
  };
}
export function priceFor(prices: Record<string, number | null>, spec: Spec) {
  const { height, style, width, aspect } = spec;
  const standard =
    style === "globe"
      ? spec.opening === standDefaults.opening && spec.wood === "oak" && spec.neck === 10 && spec.rise === 21 && spec.stand === 94
      : style === "lantern"
        ? !spec.panels || (spec.panels === 3 && !spec.separate && !spec.faceted && spec.diameter === height)
        : (!width || width === height * aspects[aspect]) && (!spec.shape || spec.shape === "rectangle" || spec.shape === "square") && !spec.hole;
  return standard ? (prices[style + "-" + height] ?? null) : null;
}
// Signed clearance in the plane. A positive value denotes printable material.
export function outline(g: Layout, x: number, y: number) {
  const w = g.width,
    h = g.height;
  const ax = Math.abs(x - w / 2),
    ay = Math.abs(y - h / 2);
  const a = (ax * 2) / w,
    b = (ay * 2) / h;
  const r = Math.min(w, h) / 2;
  switch (g.shape) {
    case "circle":
    case "oval":
      return (1 - Math.hypot(a, b)) * r;
    case "diamond":
      return ((1 - a - b) * r) / Math.SQRT2;
    case "hexagon":
      return Math.min(h / 2 - ay, (1 - a - b * 0.5) / Math.hypot(2 / w, 1 / h));
    case "arch": {
      const rise = Math.min(w / 2, h * 0.62);
      return y < rise ? (1 - Math.hypot(a, 1 - y / rise)) * Math.min(w / 2, rise) : Math.min(w / 2 - ax, h - y);
    }
    case "heart": {
      if (y <= h / 4) {
        const lobe = h / 4 - Math.hypot(ax - w / 4, y - h / 4);
        return g.hole && g.holeX === w / 2 ? Math.max(lobe, g.eyelet - Math.hypot(ax, Math.max(0, g.holeY - y))) : lobe;
      }
      const t = (y / h - 0.25) / 0.75;
      return ((1 - a - t ** 1.55) * r) / Math.hypot(1, (1.55 / 1.5) * t ** 0.55);
    }
    default:
      return Math.min(w / 2 - ax, h / 2 - ay);
  }
}
export function clearance(g: Layout, x: number, y: number) {
  const edge = outline(g, x, y);
  return g.hole ? Math.min(edge, Math.hypot(x - g.holeX, y - g.holeY) - g.hole / 2) : edge;
}
const clamp = (v: number) => Math.max(0, Math.min(1, v));

// Preserve midtones by using robust percentiles. A small unsharp mask sharpens detail without
// outlining high-contrast edges. Input and output are both top-down, limited to the photo area.
export function prepare(rgba: Uint8ClampedArray, g: Layout, tone: Tone) {
  const { cols: w, rows: h } = g;
  if (rgba.length !== w * h * 4) throw Error("crop");
  const grey = new Float32Array(w * h);
  const hist = new Uint32Array(256);
  for (let i = 0; i < grey.length; i++) {
    const k = i * 4;
    const v = 0.2126 * rgba[k] + 0.7152 * rgba[k + 1] + 0.0722 * rgba[k + 2];
    grey[i] = v;
    hist[Math.round(v)]++;
  }
  function percentile(p: number) {
    let count = 0;
    for (let i = 0; i < 256; i++) if ((count += hist[i]) >= grey.length * p) return i;
    return 255;
  }
  const low = percentile(0.007),
    high = percentile(0.993);
  const boost = tone.auto ? Math.min(1.65, 245 / Math.max(1, high - low)) : 1;
  const centre = tone.auto && high - low > 35 ? (low + high) / 2 : 127.5;
  const gain = boost * (1 + tone.contrast / 100);
  const bias = 0.5 + tone.exposure / 100;
  const map = new Uint8Array(grey.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = grey[i];
      const blur =
        (grey[y * w + Math.max(0, x - 2)] +
          grey[y * w + Math.min(w - 1, x + 2)] +
          grey[Math.max(0, y - 2) * w + x] +
          grey[Math.min(h - 1, y + 2) * w + x]) /
        4;
      const detail = (Math.max(-24, Math.min(24, v - blur)) * tone.detail) / 100;
      map[i] = Math.round(255 * clamp(((v + detail - centre) * gain) / 255 + bias));
    }
  return map;
}

// Approximate attenuation, not an absolute calibration of a particular spool and light source.
// Match target relative luminance by inverting the transmission curve, then add the sculpted edge.
const absorption = 0.88;
export function relief(g: Layout, map: Uint8Array) {
  const { cols, rows, nx, ny, min, max, rim, margin } = g;
  if (map.length !== cols * rows * g.images) throw Error("map");
  if (g.images > 1) {
    const all = new Float32Array((nx + 1) * (ny + 1) * g.images);
    for (let i = 0; i < g.images; i++)
      all.set(relief({ ...g, images: 1 }, map.subarray(i * cols * rows, (i + 1) * cols * rows)), i * (nx + 1) * (ny + 1));
    return all;
  }
  const floor = Math.exp(-absorption * (max - min));
  const lut = Float32Array.from({ length: 256 }, (_, i) => min - Math.log(floor + ((1 - floor) * i) / 255) / absorption);
  const surface = new Float32Array((nx + 1) * (ny + 1));
  for (let y = 0; y <= ny; y++)
    for (let x = 0; x <= nx; x++) {
      const distance = Math.min(x, nx - x, y, ny - y);
      const i = y * (nx + 1) + x;
      // Taper the inside of the frame towards the image, including the top lip.
      if (distance >= margin) surface[i] = lut[map[(y - margin) * cols + x - margin]];
      else {
        const ax = Math.max(0, Math.min(cols - 1, x - margin)),
          ay = Math.max(0, Math.min(rows - 1, y - margin));
        const edge = lut[map[ay * cols + ax]];
        surface[i] = Math.min(rim, edge + (margin - distance) * 0.25);
      }
    }
  if (g.style === "lantern") for (let y = 0; y <= ny; y++) surface[y * (nx + 1)] = surface[y * (nx + 1) + nx] = rim;
  if (g.style === "flat" && (g.shape !== "rectangle" || g.hole)) {
    for (let y = 0; y <= ny; y++)
      for (let x = 0; x <= nx; x++) {
        const i = y * (nx + 1) + x;
        const px = (x * g.width) / nx,
          py = (y * g.height) / ny;
        const distance = outline(g, px, py);
        const bore = g.hole ? Math.hypot(px - g.holeX, py - g.holeY) - g.hole / 2 : Infinity;
        if (distance < g.frame || bore < 2.3) {
          const weight = clamp(Math.max((g.frame - distance) / 1.7, (2.3 - bore) / 1.3));
          surface[i] += (rim - surface[i]) * weight;
        }
      }
  }
  // Limit abrupt outward ledges in the upward build direction without blurring vertical edges.
  for (let i = nx + 1; i < surface.length; i++) surface[i] = Math.max(surface[i], surface[i - nx - 1] - 0.35);
  return surface;
}
export function brightness(thickness: number) {
  return Math.exp(-absorption * (thickness - 0.8));
}

// Viewer and STL share this parametrization. x runs left to right, y=0 is the TOP of the photo.
// Multiple panels make one continuous tube. The last vertex is bit-identical to the first.
export function point(g: Layout, x: number, y: number, t: number): [number, number, number] {
  const u = (x === g.nx * g.copies && g.copies > 1 ? 0 : x) / g.nx - 0.5;
  const z = g.height * (1 - y / g.ny);
  if (!g.angle) return [g.width * u, -t, z];
  if (g.faceted) {
    // Build each photo between adjacent vertices of the same regular prism. Use the same
    // rays for the inner and outer faces so deep relief cannot cross a neighbouring facet.
    const q = (x % (g.nx * g.copies)) / g.nx;
    const face = Math.floor(q),
      theta = face * g.angle;
    const normal = (g.radius + g.rim) * Math.cos(g.angle / 2) - g.rim + t;
    const tangent = 2 * (q - face - 0.5) * normal * Math.tan(g.angle / 2);
    return [Math.sin(theta) * normal + Math.cos(theta) * tangent, -Math.cos(theta) * normal + Math.sin(theta) * tangent, z];
  }
  const theta = u * g.angle;
  const r = g.radius + t;
  return [Math.sin(theta) * r, (g.copies > 1 ? 0 : g.radius) - Math.cos(theta) * r, z];
}
export function indexAt(g: Layout, x: number, y: number) {
  const panel = Math.max(0, Math.ceil(x / g.nx) - 1) % g.images;
  return (panel * (g.ny + 1) + y) * (g.nx + 1) + (x > 0 && x % g.nx === 0 ? g.nx : x % g.nx);
}

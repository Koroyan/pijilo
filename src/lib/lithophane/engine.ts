/** Deterministic monochrome PLA relief. Coordinates in millimetres. No external service. */
export const styles = ["flat", "arc", "lantern"] as const;
export const heights = [100, 120, 150] as const;
export const aspects = { portrait: 0.8, square: 1, landscape: 1.25 } as const;
export const ranges = { soft: [0.8, 2.6], classic: [0.8, 3.2], deep: [1, 3.6] } as const;
export type Spec = {
  style: (typeof styles)[number];
  height: (typeof heights)[number];
  aspect: keyof typeof aspects;
  frame: 3 | 5;
  range: keyof typeof ranges;
};
export const initial: Spec = { style: "arc", height: 120, aspect: "square", frame: 3, range: "classic" };
export type Tone = { exposure: number; contrast: number; detail: number; auto: boolean };
export const defaults: Tone = { exposure: 0, contrast: 4, detail: 35, auto: true };
export function readSpec(value: unknown): Spec | null {
  if (!value || typeof value !== "object") return null;
  const { style, height, aspect, frame, range } = value as Spec;
  if (
    !styles.includes(style) ||
    !heights.includes(height) ||
    typeof aspect !== "string" ||
    !Object.hasOwn(aspects, aspect) ||
    (frame !== 3 && frame !== 5) ||
    typeof range !== "string" ||
    !Object.hasOwn(ranges, range)
  )
    return null;
  return { style, height, aspect, frame, range };
}
export type Layout = ReturnType<typeof layout>;
export function layout(spec: Spec) {
  const { style, aspect, height, frame } = spec;
  const [min, max] = ranges[spec.range];
  const width = height * aspects[aspect];
  const nx = Math.ceil(width / 0.2),
    ny = height * 5;
  const margin = frame * 5;
  const copies = style === "lantern" ? 3 : 1;
  const angle = style === "flat" ? 0 : style === "arc" ? Math.PI / 2 : (2 * Math.PI) / copies;
  const radius = angle ? width / angle : 0;
  const rim = max + 0.4;
  const span = style === "flat" ? width : style === "arc" ? 2 * (radius + rim) * Math.sin(angle / 2) : 2 * (radius + rim);
  const depth = style === "flat" ? rim : style === "arc" ? radius * (1 - Math.cos(angle / 2)) + rim : span;
  return {
    height,
    width,
    nx,
    ny,
    margin,
    copies,
    angle,
    radius,
    min,
    max,
    rim,
    span,
    depth,
    cols: nx - 2 * margin + 1,
    rows: ny - 2 * margin + 1,
  };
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
  if (map.length !== cols * rows) throw Error("map");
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
  // Limit abrupt outward ledges in the upward build direction without blurring vertical edges.
  for (let i = nx + 1; i < surface.length; i++) surface[i] = Math.max(surface[i], surface[i - nx - 1] - 0.35);
  return surface;
}
export function brightness(thickness: number) {
  return Math.exp(-absorption * (thickness - 0.8));
}

// Viewer and STL share this parametrization. x runs left to right, y=0 is the TOP of the photo.
// Three identical panels make one continuous tube. The last vertex is bit-identical to the first.
export function point(g: Layout, x: number, y: number, t: number): [number, number, number] {
  const u = (x === g.nx * g.copies && g.copies > 1 ? 0 : x) / g.nx - 0.5;
  const z = g.height * (1 - y / g.ny);
  if (!g.angle) return [g.width * u, -t, z];
  const theta = u * g.angle;
  const r = g.radius + t;
  return [Math.sin(theta) * r, (g.copies > 1 ? 0 : g.radius) - Math.cos(theta) * r, z];
}
export function indexAt(g: Layout, x: number, y: number) {
  return y * (g.nx + 1) + (x > 0 && x % g.nx === 0 ? g.nx : x % g.nx);
}

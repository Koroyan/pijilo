import { brightness, clearance, type Layout } from "./engine.ts";
import { globeVertex, joint } from "./solids.ts";

// Front projection for the order proof and for devices without WebGL.
// Multi-photo panels are read in the same order as the STL, left to right, then top to bottom.
export function proof(g: Layout, field: Float32Array, lit = true) {
  const j = g.base && joint(g);
  const across = Math.min(3, g.images),
    down = Math.ceil(g.images / across);
  const stride = g.nx + 1,
    rows = g.ny + 1;
  const scale = j ? Math.min(6, 1050 / Math.max(j.assembled, g.height, j.baseRadius * 2)) : 1;
  const width = j ? Math.ceil(scale * Math.max(g.height, j.baseRadius * 2)) : stride * across;
  const height = j ? Math.ceil(scale * j.assembled) : rows * down;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let t = 0,
        shade = 1;
      if (j && g.base) {
        const a = (x - width / 2) / scale,
          z = (height - y - 0.5) / scale;
        if (z < g.base.rise) {
          if (Math.abs(a) > j.baseRadius) continue;
          const tone =
            (g.base.wood === "oak" ? 1 : 0.61) * (0.76 + 0.25 * Math.cos((a / j.baseRadius) * 1.6) + 0.04 * Math.cos(z * 12 + a * 0.25));
          rgba.set([196 * tone, 131 * tone, 76 * tone, 255], i);
          continue;
        }
        const b = z - (g.base.rise - j.seating + j.centre);
        const d = Math.hypot(a, b) / j.outside;
        if (b < 0 && Math.abs(a) < j.outer && d > 1) {
          t = 2.4;
        } else {
          if (d > 1) continue;
          const v = Math.acos(b / j.outside) / j.end;
          if (v > 1) continue;
          const theta = Math.atan2(a / j.outside, Math.sqrt(1 - d * d));
          t = globeVertex(g, field, j, 0.5 + theta / (1.5 * Math.PI), v).thickness;
          shade = 1 - d * d * 0.28;
        }
      } else {
        const px = x % stride,
          py = y % rows;
        const page = Math.floor(x / stride) + Math.floor(y / rows) * across;
        if (page >= g.images || (g.style === "flat" && clearance(g, (px * g.width) / g.nx, (py * g.height) / g.ny) < 0)) continue;
        t = field[(page * rows + py) * stride + px];
      }
      const v = lit ? Math.min(1, brightness(t) ** 0.85 * 1.1) * shade : (0.98 - t * 0.1) * shade;
      rgba[i] = lit ? 26 + 229 * v : 255 * v;
      rgba[i + 1] = lit ? 12 + 225 * v ** 1.13 : 248 * v;
      rgba[i + 2] = lit ? 6 + 190 * v ** 1.38 : 229 * v;
      rgba[i + 3] = 255;
    }
  return { width, height, rgba };
}

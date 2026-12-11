// Renders the Custom 3D base templates for the studio's picker: public/bust/bases/<base>.webp.
// The geometry comes from scripts/bust-mesh.mjs itself (stand mode, faceless mannequin), so a
// picture always shows exactly the stand a customer will get. Run: npm run bust:stands
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

const bases = {
  // yaw/pitch in degrees: a 3/4 view that shows both the plinth outline and its front.
  museum: { yaw: 24, pitch: 16 },
  classic: { yaw: 28, pitch: 20 },
  block: { yaw: 28, pitch: 20 },
  heart: { yaw: 18, pitch: 38 },
};
const SIZE = 560; // output px (square)
const SS = 2; // supersampling for smooth edges
const ivory = [230, 215, 189];

function readStl(file) {
  const buf = readFileSync(file);
  const n = buf.readUInt32LE(80);
  const tris = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) tris[i * 9 + k] = buf.readFloatLE(84 + i * 50 + 12 + k * 4);
  return tris;
}

// Small z-buffer rasteriser: orthographic, camera at -Y looking +Y, Z up. Transparent background.
async function render(tris, { yaw, pitch }) {
  const S = SIZE * SS;
  const n = tris.length / 9;
  const r = Math.PI / 180;
  const cy = Math.cos(yaw * r),
    sy = Math.sin(yaw * r),
    cp = Math.cos(pitch * r),
    sp = Math.sin(pitch * r);
  const P = new Float32Array(tris.length);
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (let i = 0; i < n * 3; i++) {
    const x = tris[i * 3],
      y = tris[i * 3 + 1],
      z = tris[i * 3 + 2];
    const x1 = x * cy - y * sy,
      y1 = x * sy + y * cy;
    const y2 = y1 * cp - z * sp,
      z2 = y1 * sp + z * cp;
    P[i * 3] = x1;
    P[i * 3 + 1] = y2;
    P[i * 3 + 2] = z2;
    minX = Math.min(minX, x1);
    maxX = Math.max(maxX, x1);
    minY = Math.min(minY, z2);
    maxY = Math.max(maxY, z2);
  }
  const scale = (S * 0.84) / Math.max(maxX - minX, maxY - minY);
  const ox = S / 2 - ((minX + maxX) / 2) * scale,
    oy = S / 2 + ((minY + maxY) / 2) * scale;
  const depth = new Float32Array(S * S).fill(Infinity);
  const img = Buffer.alloc(S * S * 4, 0);
  // Key light from the upper left front, a soft fill, and a satin highlight (Blinn-Phong) like matte PLA.
  const L = [-0.5, -0.7, 0.55],
    ll = Math.hypot(...L);
  const Hv = [L[0] / ll, L[1] / ll - 1, L[2] / ll],
    hl = Math.hypot(...Hv);
  // Where the stand meets the ground, for a soft contact shadow.
  let gx0 = Infinity,
    gx1 = -Infinity,
    gy = -Infinity;
  for (let i = 0; i < n * 3; i++)
    if (tris[i * 3 + 2] < 0.6) {
      gx0 = Math.min(gx0, P[i * 3] * scale + ox);
      gx1 = Math.max(gx1, P[i * 3] * scale + ox);
      gy = Math.max(gy, oy - P[i * 3 + 2] * scale);
    }
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const a = [P[o], P[o + 1], P[o + 2]],
      b = [P[o + 3], P[o + 4], P[o + 5]],
      c = [P[o + 6], P[o + 7], P[o + 8]];
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    let ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    let nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    if (ny > 0.02) continue;
    const key = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / ll);
    const spec = 0.2 * Math.max(0, (nx * Hv[0] + ny * Hv[1] + nz * Hv[2]) / hl) ** 30;
    const shade = Math.min(1.12, 0.32 + 0.6 * key + 0.1 * Math.max(0, nz) + 0.08 * (1 - Math.abs(ny)) + spec);
    const sx = [a[0] * scale + ox, b[0] * scale + ox, c[0] * scale + ox];
    const sz = [oy - a[2] * scale, oy - b[2] * scale, oy - c[2] * scale];
    const area = (sx[1] - sx[0]) * (sz[2] - sz[0]) - (sx[2] - sx[0]) * (sz[1] - sz[0]);
    if (!area) continue;
    const x0 = Math.max(0, Math.floor(Math.min(...sx))),
      x1 = Math.min(S - 1, Math.ceil(Math.max(...sx)));
    const y0 = Math.max(0, Math.floor(Math.min(...sz))),
      y1 = Math.min(S - 1, Math.ceil(Math.max(...sz)));
    for (let py = y0; py <= y1; py++)
      for (let px = x0; px <= x1; px++) {
        const qx = px + 0.5,
          qy = py + 0.5;
        const w0 = ((sx[1] - qx) * (sz[2] - qy) - (sx[2] - qx) * (sz[1] - qy)) / area;
        const w1 = ((sx[2] - qx) * (sz[0] - qy) - (sx[0] - qx) * (sz[2] - qy)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * a[1] + w1 * b[1] + w2 * c[1];
        const k = py * S + px;
        if (z >= depth[k]) continue;
        depth[k] = z;
        img[k * 4] = Math.min(255, ivory[0] * shade);
        img[k * 4 + 1] = Math.min(255, ivory[1] * shade);
        img[k * 4 + 2] = Math.min(255, ivory[2] * shade);
        img[k * 4 + 3] = 255;
      }
  }
  // Soft contact shadow under the plinth, then the model on top.
  const rx = ((gx1 - gx0) / 2) * 1.02,
    cx = (gx0 + gx1) / 2;
  const shadow = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${S * 0.018}"/></filter></defs>` +
      `<ellipse cx="${cx}" cy="${gy - rx * 0.05}" rx="${rx}" ry="${rx * 0.2}" fill="#03100e" fill-opacity="0.55" filter="url(#b)"/></svg>`,
  );
  const model = await sharp(img, { raw: { width: S, height: S, channels: 4 } }).png().toBuffer();
  const composed = await sharp(shadow).composite([{ input: model }]).png().toBuffer();
  return sharp(composed).resize(SIZE, SIZE, { kernel: "lanczos3" });
}

const out = join("public", "bust", "bases");
mkdirSync(out, { recursive: true });
for (const [base, view] of Object.entries(bases)) {
  const dir = mkdtempSync(join(tmpdir(), "pijilo-stand-"));
  try {
    const options = JSON.stringify({ stand: true, count: 1, base, height: 120, inscription: "ანა & გიო" });
    execFileSync(process.execPath, ["scripts/bust-mesh.mjs", dir, options], { stdio: ["ignore", "ignore", "inherit"] });
    await (await render(readStl(join(dir, "stand.stl")), view))
      .webp({ quality: 88, alphaQuality: 90 })
      .toFile(join(out, base + ".webp"));
    console.log("rendered", base);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

import "server-only";
import sharp from "sharp";
import { Vector2 } from "three";
import { bambuProject, type BambuJob } from "./bambu";
import { Tris, prism } from "./hero-mesh.ts";
import { extrudeCells } from "./raster-mesh.ts";
import { invisibleAngles, invisibleLayers, invisibleTones, type InvisibleModel } from "./invisible";

const label = (s: string) => "PIJILO Invisible Photo / " + s;
/** Clear PLA in AMS slot 1 (the colour only labels the slot). */
const clear = "#E8EEF0";
/**
 * Every layer 100 % lines in one direction (0° unless a modifier says otherwise), no solid top or
 * bottom (they would cross the lines), no small-area fallback to solid infill.
 */
export const invisibleSettings = {
  sparse_infill_density: "100%", sparse_infill_pattern: "alignedrectilinear", infill_direction: "0", infill_rotate_step: "0",
  top_shell_layers: "0", bottom_shell_layers: "0", wall_loops: "2", minimum_sparse_infill_area: "0",
};

/** A rounded rectangle round the origin, anticlockwise. */
function rounded(W: number, H: number, r: number, n = 10) {
  const out: Vector2[] = [];
  const corners: [number, number, number][] = [[W / 2 - r, -H / 2 + r, -90], [W / 2 - r, H / 2 - r, 0], [-W / 2 + r, H / 2 - r, 90], [-W / 2 + r, -H / 2 + r, 180]];
  for (const [cx, cy, a0] of corners)
    for (let i = 0; i <= n; i++) {
      const a = (a0 + 90 * i / n) * Math.PI / 180;
      out.push(new Vector2(cx + r * Math.cos(a), cy + r * Math.sin(a)));
    }
  return out;
}

/** The card as one solid, and per tone above the darkest the region its lines turn in (the picture's layers only). */
export function invisibleParts(m: InvisibleModel) {
  const card = new Tris();
  prism(card, rounded(m.W, m.H, m.radius), [], 0, m.thickness);
  const X = Float64Array.from({ length: m.cols + 1 }, (_, i) => -m.W / 2 + i * m.W / m.cols);
  const Y = Float64Array.from({ length: m.rows + 1 }, (_, j) => -m.H / 2 + j * m.H / m.rows);
  // Rows of the field run from the top of the picture down; y runs up.
  const cell = (i: number, j: number) => m.cells[(m.rows - 1 - j) * m.cols + i];
  const tones = invisibleAngles.slice(1).map((_, k) => {
    const T = new Tris();
    extrudeCells(T, m.cols, m.rows, (i, j) => cell(i, j) === k + 1, X, Y, m.z0, m.z1);
    return T;
  });
  return { card, tones };
}

/** One card: the solid in clear PLA and one modifier per tone setting its line angle. */
export function invisibleJob(m: InvisibleModel): BambuJob {
  const { card, tones } = invisibleParts(m), stl = card.stl(label("card"));
  const parts = [
    { name: "01-Card", filament: 1, stl },
    ...tones.flatMap((T, k) => (T.count ? [{
      name: "Lines " + invisibleAngles[k + 1] + "°", filament: 1, stl: T.stl(label("tone " + (k + 1))), modifier: true,
      settings: { infill_direction: String(invisibleAngles[k + 1]) },
    }] : [])),
  ];
  return {
    title: "PIJILO Invisible Photo",
    objects: [{ name: "01-Card", filament: 1, stl, parts, plate: 0, x: 0, y: 0 }],
    plates: ["01"], colors: [clear], layer: invisibleLayers.height, init: invisibleLayers.init, changes: [],
    settings: invisibleSettings,
  };
}
export function invisibleProject(m: InvisibleModel, reference = "", job = invisibleJob(m)) {
  return { name: "PIJILO-" + (reference ? reference + "-" : "") + "Invisible-Photo-All.3mf", data: bambuProject(job), stl: job.objects[0].stl };
}

/** Patches in a row, left to right, and how many of the strip's layers run at 45° in each. */
export const testPatches = [0, 6, 12, 18, 24];
/**
 * The test strip (74 × 16 mm, 28 layers): five patches with 0, 6, 12, 18 and 24 layers at 45° and
 * the rest at 0°. Seen like a card, it shows the colour each thickness gives with this filament.
 */
export function invisibleTest() {
  const L = invisibleLayers, layers = 28, top = +(L.init + (layers - 1) * L.height).toFixed(3), z0 = L.init + (L.bottom - 1) * L.height;
  const strip = new Tris();
  prism(strip, rounded(74, 16, 2), [], 0, top);
  const stl = strip.stl(label("test strip"));
  const parts = [
    { name: "Test-Strip", filament: 1, stl },
    ...testPatches.slice(1).map((n, k) => {
      const T = new Tris(), x0 = -37 + 2 + (k + 1) * 14;
      extrudeCells(T, 1, 1, () => true, [x0, x0 + 12], [-6, 6], z0, +(z0 + n * L.height).toFixed(3));
      return { name: n + " layers at 45°", filament: 1, stl: T.stl(label("patch " + n)), modifier: true, settings: { infill_direction: "45" } };
    }),
  ];
  return bambuProject({
    title: "PIJILO Invisible Photo test strip",
    objects: [{ name: "Test-Strip", filament: 1, stl, parts, plate: 0, x: 0, y: 0 }],
    plates: ["01"], colors: [clear], layer: L.height, init: L.init, changes: [], settings: invisibleSettings,
  });
}

/** Left: the card as it looks; right: the same card on a white screen through a crossed filter. */
export async function invisiblePreview(m: InvisibleModel) {
  const k = 4, width = m.cols * k, height = m.rows * k, n = m.cols * m.rows;
  const seen = Buffer.alloc(n * 3), plain = Buffer.alloc(n * 3), tones = invisibleTones(90);
  for (let q = 0; q < n; q++) {
    seen.set(tones[m.cells[q]], 3 * q);
    // Clear plastic on a white page: the angles barely show, as a faint sheen.
    const v = 233 - m.cells[q];
    plain.set([v, v + 4, v + 6], 3 * q);
  }
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="${m.radius * k / (m.W / m.cols)}" fill="#fff"/></svg>`);
  const card = async (raw: Buffer) => sharp(await sharp(raw, { raw: { width: m.cols, height: m.rows, channels: 3 } }).resize(width, height, { kernel: "nearest" }).png().toBuffer())
    .composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  const pad = 28;
  return sharp({ create: { width: 2 * width + 3 * pad, height: height + 2 * pad, channels: 3, background: "#f4f1ea" } })
    .composite([
      { input: await card(plain), left: pad, top: pad },
      { input: await sharp({ create: { width: width + pad, height: height + 2 * pad, channels: 3, background: "#101012" } }).png().toBuffer(), left: width + 1.5 * pad | 0, top: 0 },
      { input: await card(seen), left: width + 2 * pad, top: pad },
    ])
    .png().toBuffer();
}

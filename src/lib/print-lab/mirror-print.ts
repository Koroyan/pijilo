import "server-only";
import sharp from "sharp";
import { bambuProject, type BambuJob } from "./bambu";
import { liveExtras } from "./live-print";
import { mirrorCell, mirrorPicks, mirrorSlots, mirrorWarp, type MirrorModel } from "./mirror";
import { mirrorPlate } from "./mirror-mesh";

const label = (s: string) => "PIJILO Mirror Portrait / " + s;
export const mirrorParts = ["01-Paper", "01-Ink-1", "01-Ink-2", "01-Ink-3"];

/** One plate, one object: base, the picture's four colours and the black socket as parts. */
export function mirrorJob(m: MirrorModel): BambuJob {
  const slots = mirrorSlots(m.spec), plate = mirrorPlate(m);
  const base = plate.base.stl(label("plate / face up"));
  const parts = [
    { name: "01-Base", filament: slots.cells[0], stl: base },
    ...plate.colors.flatMap((T, k) => (T.count ? [{ name: mirrorParts[k], filament: slots.cells[k], stl: T.stl(label("picture colour " + (k + 1))) }] : [])),
    { name: "01-Socket", filament: slots.socket, stl: plate.socket.stl(label("mirror socket")) },
  ];
  return {
    title: "PIJILO Mirror Portrait " + m.spec.size,
    objects: [{ name: "01-Plate", filament: slots.cells[0], stl: base, parts, plate: 0, x: 0, y: 0 }],
    plates: ["01"],
    colors: slots.colors,
    layer: .2, init: .2, changes: [], flush: "colors",
    settings: { wall_loops: "2", sparse_infill_density: "15%", wall_generator: "arachne" },
  };
}
export function mirrorProject(m: MirrorModel, reference = "", job = mirrorJob(m)) {
  return { name: "PIJILO-" + (reference ? reference + "-" : "") + "Mirror-Portrait-" + m.spec.size + "-All.3mf", data: bambuProject(job) };
}
export const mirrorExtras = liveExtras;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** What the mirror shows: the plate's cells seen through the warp, a square `size` px wide. */
export function mirrorSeen(m: MirrorModel, size = 420) {
  const colors = mirrorPicks(m.spec).map(rgb), out = Buffer.alloc(size * size * 3, 255), seen = new Uint8Array(size * size);
  const { nu, nv, pts } = mirrorWarp(m, 2 * size, 2 * size);
  for (let k = 0; k < (nu + 1) * (nv + 1); k++) {
    const x = pts[4 * k], y = pts[4 * k + 1], u = pts[4 * k + 2], v = pts[4 * k + 3];
    if (Number.isNaN(x) || u < -1 || u > 1 || v < 0 || v > 1) continue;
    const i = Math.floor((x - m.x0) / mirrorCell), j = Math.floor((m.y1 - y) / mirrorCell);
    if (i < 0 || j < 0 || i >= m.cols || j >= m.rows) continue;
    const px = Math.min(size - 1, Math.floor((u + 1) / 2 * size)), py = Math.min(size - 1, Math.floor((1 - v) * size)), q = py * size + px;
    const c = colors[m.cells[j * m.cols + i]];
    out[3 * q] = c[0]; out[3 * q + 1] = c[1]; out[3 * q + 2] = c[2];
    seen[q] = 1;
  }
  return { data: out, seen, size };
}

/** The plate as printed, and beside it the portrait the mirror shows. */
export async function mirrorPreview(m: MirrorModel) {
  const colors = mirrorPicks(m.spec).map(rgb), plate = Buffer.alloc(m.cols * m.rows * 3);
  for (let q = 0; q < m.cells.length; q++) plate.set(colors[m.cells[q]], 3 * q);
  const k = 2, width = m.cols * k, height = m.rows * k;
  const picture = await sharp(plate, { raw: { width: m.cols, height: m.rows, channels: 3 } }).resize(width, height, { kernel: "nearest" }).png().toBuffer();
  const s = mirrorSeen(m, height);
  const seen = await sharp(s.data, { raw: { width: s.size, height: s.size, channels: 3 } }).png().toBuffer();
  const pad = 24;
  return sharp({ create: { width: width + s.size + 3 * pad, height: height + 2 * pad, channels: 3, background: "#eee8dc" } })
    .composite([{ input: picture, left: pad, top: pad }, { input: seen, left: width + 2 * pad, top: pad }])
    .png().toBuffer();
}

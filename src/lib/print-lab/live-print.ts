import "server-only";
import sharp from "sharp";
import { bambuProject, type BambuJob, type BambuObject } from "./bambu";
import { heroPlates } from "./hero-mesh";
import { liveFrame, livePicks, liveSlots, type LiveModel } from "./live";
import { liveBezel, liveGrille, livePicture, liveStand } from "./live-mesh";

const label = (s: string) => "PIJILO Living Photo / " + s;

/** Part names of the picture's colours after the paper: one ink, or three tones. */
export const inkNames = (m: LiveModel) => (m.spec.colors === 2 ? ["01-Ink"] : ["01-Ink-1", "01-Ink-2", "01-Ink-3"]);

/**
 * Five objects: the frame (base, paper, inks, border and rails as parts of one object), the
 * grille, two bezel strips and the foot. Plates come from shelf packing on the P2S bed.
 */
export function liveJob(m: LiveModel): BambuJob {
  const slots = liveSlots(m.spec), pic = livePicture(m), stand = liveStand(m), names = inkNames(m);
  const base = pic.base.stl(label("frame base / face up"));
  const parts = [
    { name: "01-Base", filament: slots.cells[0], stl: base },
    ...(pic.paper.count ? [{ name: "01-Paper", filament: slots.cells[0], stl: pic.paper.stl(label("picture paper")) }] : []),
    ...pic.inks.flatMap((T, k) => (T.count ? [{ name: names[k], filament: slots.cells[k + 1], stl: T.stl(label("picture colour " + (k + 2))) }] : [])),
    { name: "01-Border", filament: slots.frame, stl: pic.border.stl(label("border")) },
    { name: "01-Rails", filament: slots.frame, stl: pic.rails.stl(label("rails")) },
  ];
  const objects: BambuObject[] = [
    { name: "01-Picture", filament: slots.cells[0], stl: base, parts },
    { name: "02-Grille", filament: slots.grille, stl: liveGrille(m).stl(label("grille / flat")) },
    { name: "03-Bezel-Top", filament: slots.frame, stl: liveBezel(m).stl(label("bezel / flat")) },
    { name: "04-Bezel-Bottom", filament: slots.frame, stl: liveBezel(m).stl(label("bezel / flat")) },
    { name: "05-Stand", filament: slots.frame, stl: stand.tris.stl(label("stand / as it stands")) },
  ];
  const sizes = [{ w: m.fw, h: m.fh }, { w: m.gw, h: m.gh }, { w: m.fw, h: m.bw }, { w: m.fw, h: m.bw }, { w: stand.length, h: stand.width }];
  const { place, count } = heroPlates(sizes);
  place.forEach(([plate, x, y], i) => Object.assign(objects[i], { plate, x, y }));
  const plates = Array.from({ length: count }, (_, n) => objects.filter((o) => o.plate === n).map((o) => o.name.slice(0, 2)).join("+"));
  return {
    title: "PIJILO Living Photo " + m.spec.size,
    objects, plates, colors: slots.colors,
    layer: .2, init: .2, changes: [], flush: "colors",
    settings: { wall_loops: "2", sparse_infill_density: "15%", wall_generator: "arachne" },
  };
}

export function liveProject(m: LiveModel, reference = "", job = liveJob(m)) {
  return { name: "PIJILO-" + (reference ? reference + "-" : "") + "Living-Photo-" + m.spec.size + "-All.3mf", data: bambuProject(job) };
}

/** Every part on its own (STL, and a one-object 3MF with its colours). */
export function liveExtras(job: BambuJob) {
  return job.objects.flatMap((o) => {
    const list = o.parts ?? [{ name: o.name, stl: o.stl, filament: o.filament }];
    return [
      ...list.map((p) => ({ name: p.name + ".stl", data: Buffer.from(p.stl.buffer, p.stl.byteOffset, p.stl.byteLength) })),
      { name: o.name + ".3mf", data: bambuProject({ ...job, title: o.name, objects: [{ ...o, plate: 0, x: 0, y: 0 }], plates: undefined }) },
    ];
  });
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function raw(w: number, h: number, values: Uint8Array, colors: number[][]) {
  const out = Buffer.alloc(w * h * 4);
  for (let q = 0; q < w * h; q++) {
    const c = colors[values[q]];
    out[4 * q] = c[0]; out[4 * q + 1] = c[1]; out[4 * q + 2] = c[2]; out[4 * q + 3] = 255;
  }
  return out;
}

/** The woven picture with every frame decoded beneath it, for the order page and the ZIP. */
export async function livePreview(m: LiveModel) {
  const colors = livePicks(m.spec).map(rgb);
  const k = 2, width = m.cols * k, height = Math.round(m.H * k / .6);
  const picture = await sharp(raw(m.cols, m.rows, m.cells, colors), { raw: { width: m.cols, height: m.rows, channels: 4 } })
    .resize(width, height, { fit: "fill", kernel: "nearest" }).png().toBuffer();
  const gap = 16, tw = Math.floor((width - gap * (m.n - 1)) / m.n), th = Math.round(tw * m.H / m.W);
  const thumbs = await Promise.all(Array.from({ length: m.n }, (_, f) => {
    const w = m.cols / m.n;
    return sharp(raw(w, m.rows, liveFrame(m, f), colors), { raw: { width: w, height: m.rows, channels: 4 } })
      .resize(tw, th, { fit: "fill", kernel: "lanczos3" }).png().toBuffer();
  }));
  const pad = 24;
  return sharp({ create: { width: width + 2 * pad, height: height + th + 3 * pad, channels: 3, background: "#eee8dc" } })
    .composite([
      { input: picture, left: pad, top: pad },
      ...thumbs.map((input, f) => ({ input, left: pad + f * (tw + gap), top: height + 2 * pad })),
    ])
    .png().toBuffer();
}

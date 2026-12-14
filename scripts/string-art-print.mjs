// PIJILO Printed String Art: the printer draws the threads itself, no thread and no winding.
//   node scripts/string-art-print.mjs <dir> '<options json>'
// Reads <dir>/target.png (RES×RES darkness, written by the order route). Writes sequence.json,
// preview.png, print.txt and string-art.gcode.3mf: a ready print file for a Bambu Lab P2S with the
// standard 0.4 mm nozzle, PLA and the textured PEI plate. Open it in Bambu Studio and press "Print
// plate" (or copy it to the printer's card). Prints a JSON summary.
//
// What the printer does (the technique of stringart3d.com, values measured on its P2S files):
//   1. a rim, 12 layers of 0.2 mm, concentric lines (strong, no infill pattern);
//   2. pins 0.6 mm tall on the rim, with a concentric support rail outside them;
//   3. at 200 °C with full fan, every line of the walk: it bonds the strand on the pin, rises ~2.3 mm
//      and moves at 62 mm/s to the next pin with very little plastic, drawing a ~0.1 mm strand through
//      the air, then comes down and bonds it on that pin;
//   4. back at 220 °C, three cover rings over the pins lock every strand.
// The start and end G-code are Bambu Studio's own for the P2S (scripts/string-art-print/), with only
// the levelling area and the final lift set for this print.
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { crc32, deflateRawSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import Module from "manifold-3d";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const E = await import(pathToFileURL(join(root, "src", "lib", "string-art", "engine.ts")).href);
const [dir, options] = process.argv.slice(2);
const { shape, size, pins: n, density, threadColor = "black", reference = "" } = JSON.parse(options);
const check = (ok, message) => {
  if (!ok) throw new Error(message);
};
check(E.shapes.includes(shape) && E.printSizes.includes(size) && E.printPins.includes(n) && E.printFits(shape, size, n), "options");
check(["black", "white"].includes(threadColor), "options");
const save = (name, bytes) => {
  writeFileSync(join(dir, name + ".part"), bytes);
  renameSync(join(dir, name + ".part"), join(dir, name));
};

// ---- 1. The lines, from the same engine the customer's browser used. ----
const R = E.RES;
const { data, info } = await sharp(join(dir, "target.png")).greyscale().raw().toBuffer({ resolveWithObject: true });
check(info.width === R && info.height === R, "target size");
const target = new Uint8Array(data.buffer, data.byteOffset, R * R);
const plan = E.problem({ shape, pins: n, size, density, target, kind: "print" });
const approved = join(dir, "approved.json");
// Reproduce the exact path the customer saw, even across JS runtimes.
// Legacy orders and standalone jobs compute from the stored target instead.
const sequence = existsSync(approved) ? JSON.parse(readFileSync(approved, "utf8")) : E.solveAll(plan).sequence;
check(E.validSequence(plan, sequence), "invalid pin sequence");
const lines = sequence.length - 1;
const layout = E.printLayout(shape, size, n);
const P = layout.centres.length;
check(lines >= 50, "no usable strand path");
save(
  "sequence.json",
  JSON.stringify({ kind: "print", shape, size, pins: P, preset: n, threadColor, sequence, printRotation: 180, seam: "portrait-bottom" }),
);

// ---- 2. Geometry, in printer millimetres: bed centre (128, 128), rotate the entire part 180° so the bottom of the portrait is at the back. ----
const F = E.printFrame;
const half = E.spanOf("print", size) / 2;
const C = 128;
const mm = ([x, y]) => [C - x * half, C + y * half];
// Use the very same launch points as the optimiser, without rounding a virtual pin index.
const pin = layout.centres.map(mm);
const launches = layout.launches.map(mm);
// The pin line as a polygon (about 1 mm segments) for the rim's loops.
const outlinePts = E.pins(shape, Math.max(120, Math.round(E.pinPerimeterAt(shape, 2 * half)))).map(mm);
const wasm = await Module();
wasm.setup();
const { CrossSection: CS } = wasm;
const area = (poly) => poly.reduce((a, [x0, y0], i) => a + x0 * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * y0, 0);
const curve = new CS([area(outlinePts) < 0 ? [...outlinePts].reverse() : outlinePts], "NonZero");
const outerEdge = F.band - F.pinIn; // the rim reaches this far outside the pin line
// Manifold returns polygons with arbitrary first vertices, sometimes at opposite sides of the face.
// Split the edge at the bottom centre of the upright artwork, even on a long straight square edge.
function bottomSeam(poly) {
  let end = -1,
    highest = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i],
      [x2, y2] = poly[(i + 1) % poly.length];
    if (x1 <= C === x2 <= C) continue;
    const y = y1 + ((C - x1) * (y2 - y1)) / (x2 - x1);
    if (y > highest) {
      highest = y;
      end = i;
    }
  }
  check(end >= 0 && highest > C, "rim seam missing");
  const seam = [C, highest];
  const rotated = [...poly.slice(end + 1), ...poly.slice(0, end + 1)];
  return [seam, ...rotated.filter(([x, y]) => Math.hypot(x - C, y - highest) > 0.002)];
}
function atOffset(d) {
  const paths = curve
    .offset(d, "Round", 2, 96)
    .simplify(0.01)
    .toPolygons()
    .filter((p) => p.length > 2);
  check(paths.length === 1, "disconnected rim");
  return bottomSeam(paths[0]);
}
/** Concentric loops covering the rim, outermost first, for a line width w. */
function rimLoops(w) {
  const loops = [];
  for (let d = outerEdge - w / 2; d >= -F.pinIn + w / 2 - 1e-6; d -= w) loops.push(atOffset(d));
  return loops;
}
let minX = Infinity,
  minY = Infinity,
  maxX = -Infinity,
  maxY = -Infinity;
for (const poly of curve.offset(outerEdge, "Round", 2, 96).toPolygons())
  for (const [x, y] of poly) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
check(minX >= 1 && minY >= 1 && maxX <= 255 && maxY <= 255, "fits the bed");
// The P2S keeps its front-left corner (x < 18, y < 28 mm) for the nozzle wiper: stay 2 mm clear.
for (const poly of curve.offset(outerEdge, "Round", 2, 96).toPolygons())
  for (const [px, py] of poly) check(!(px < 20 && py < 30), "clear of the excluded corner");

// ---- 3. The G-code body. ----
const FIL = Math.PI * 0.875 * 0.875; // 1.75 mm filament, mm²
const flow = (w, h) => ((w - h) * h + (Math.PI * h * h) / 4) / FIL; // filament mm per mm of line
const strandFlow = (d) => (Math.PI * d * d) / 4 / FIL;
const out = [];
let x = C,
  y = C,
  z = 0,
  seconds = 0,
  filament = 0,
  retracted = false;
// Time marks (output line index → elapsed seconds) for the printer's progress display.
const marks = [];
const progress = () => marks.push([out.length, seconds]);
const f3 = (v) => (Math.round(v * 1000) / 1000).toString();
const f5 = (v) => (Math.round(v * 100000) / 100000).toFixed(5);
function move(nx, ny, nz, e, feed) {
  const d = Math.hypot(nx - x, ny - y, nz - z);
  if (d < 1e-4 && !e) return;
  let s = `${e ? "G1" : "G0"} X${f3(nx)} Y${f3(ny)}`;
  if (Math.abs(nz - z) > 1e-6) s += ` Z${f3(nz)}`;
  if (e) s += ` E${f5(e)}`;
  out.push(s + ` F${Math.round(feed)}`);
  seconds += d / (feed / 60) + (e ? 0.01 : 0.05);
  if (e) filament += e;
  x = nx;
  y = ny;
  z = nz;
}
function retract() {
  if (retracted) return;
  out.push("G1 E-0.8 F1800");
  seconds += 0.5;
  retracted = true;
}
function unretract() {
  if (!retracted) return;
  out.push("G1 E0.8 F1800");
  seconds += 0.5;
  retracted = false;
}
/** Lift, move over, come down (with retraction), ready to print at (px, py, pz). */
function hop(px, py, pz, lift = 0.4) {
  retract();
  const top = Math.max(z, pz) + lift;
  move(x, y, top, 0, 3000);
  move(px, py, top, 0, 30000);
  move(px, py, pz, 0, 3000);
  unretract();
}
let layer = 0;
const layerCount = 12 + 3;
function newLayer(lz, h) {
  progress();
  layer++;
  out.push("; CHANGE_LAYER", `; Z_HEIGHT: ${f3(lz)}`, `; LAYER_HEIGHT: ${f3(h)}`, `; layer num/total_layer_count: ${layer}/${layerCount}`);
  out.push("; update layer progress", `M73 L${layer}`, `M991 S0 P${layer - 1} ;notify layer change`);
}
function loop(poly, lz, w, h, feed, lift = 0.4) {
  const [sx, sy] = poly[0];
  if (Math.hypot(sx - x, sy - y) > 2 || Math.abs(z - lz) > 1e-6) hop(sx, sy, lz, lift);
  else move(sx, sy, lz, 0, 30000);
  const k = flow(w, h);
  for (let i = 1; i <= poly.length; i++) {
    const [px, py] = poly[i % poly.length];
    move(px, py, lz, Math.hypot(px - x, py - y) * k, feed);
  }
}

// 3a. The rim.
const firstLoops = rimLoops(0.5);
const loops = rimLoops(0.42);
for (let i = 1; i <= 12; i++) {
  const lz = i * 0.2;
  newLayer(lz, 0.2);
  if (i === 1) out.push("M106 S0", "M204 S500");
  else if (i === 2) out.push("M106 S127", "M204 S5000");
  else if (i === 3) out.push("M106 S255");
  out.push("; FEATURE: Outer wall", `; LINE_WIDTH: ${i === 1 ? 0.5 : 0.42}`);
  (i === 1 ? firstLoops : loops).forEach((poly, k) => {
    if (k === 1) out.push("; FEATURE: Inner wall");
    loop(poly, lz, i === 1 ? 0.5 : 0.42, 0.2, i === 1 ? 1800 : k === 0 ? 3600 : 7200);
  });
}
// 3b. A narrow rail supports the cover above the outer rim. Leave the launches on the inside clear.
// Previously the outermost cover line was laid in air 1 mm above the flat base.
const rail = [7, 6, 5, 4, 3, 2].map((i) => atOffset(i * 0.42));
const cover = [...rail, atOffset(0.42), atOffset(0)];
const pinLoop = (cx, cy) =>
  Array.from({ length: 12 }, (_, k) => [cx + 0.3 * Math.cos((k * Math.PI) / 6), cy + 0.3 * Math.sin((k * Math.PI) / 6)]);
for (let i = 1; i <= 3; i++) {
  const lz = F.ring + i * 0.2;
  newLayer(lz, 0.2);
  out.push("; FEATURE: Outer wall", "; LINE_WIDTH: 0.42", "M204 S2000");
  out.push("; PIJILO cover support");
  for (const poly of rail) loop(poly, lz, 0.42, 0.2, 2700);
  out.push("; PIJILO pins");
  for (const [px, py] of pin) {
    const poly = pinLoop(px, py);
    hop(poly[0][0], poly[0][1], lz, 0.35);
    const k = flow(0.42, 0.2);
    for (let s = 1; s <= poly.length; s++)
      move(poly[s % 12][0], poly[s % 12][1], lz, Math.hypot(poly[s % 12][0] - x, poly[s % 12][1] - y) * k, 2400);
  }
}
// 3c. The strands.
const top = F.ring + F.pin; // pin tops
const D = 2 * half;
const bondFlow = 0.0084,
  bondFeed = 1267,
  spanFeed = 3726;
const launch = (i) => launches[i];
function bond(i) {
  // Weld the strand onto the pin top: round the pin once, back to the launch point, and once more.
  const [cx, cy] = pin[i];
  const [lx, ly] = launch(i);
  const a0 = Math.atan2(ly - cy, lx - cx);
  for (let s = 0; s <= 11; s++) {
    const a = a0 + ((s - 0.5) * 2 * Math.PI) / 11.5;
    const px = cx + 0.31 * Math.cos(a),
      py = cy + 0.31 * Math.sin(a);
    move(px, py, top, Math.hypot(px - x, py - y) * bondFlow, bondFeed);
  }
  move(lx, ly, top, Math.hypot(lx - x, ly - y) * bondFlow, bondFeed);
}
// Cool to strand temperature away from the pins, so nothing drips on them.
retract();
move(x, y, top + 2.6, 0, 3000);
out.push(
  "; FEATURE: Bridge",
  "; LINE_WIDTH: 0.42",
  "; PIJILO printed string art: strands drawn through the air from pin to pin",
  "M104 S200 ; lower nozzle temperature for strands",
  "M109 S200",
  "M106 S255 ; full fan for strands",
  "M204 S3000",
);
seconds += 25;
{
  const [lx, ly] = launch(sequence[0]);
  hop(lx, ly, top, 2.6);
  bond(sequence[0]);
}
let strandMm = 0;
for (let k = 1; k <= lines; k++) {
  const p = sequence[k - 1],
    q = sequence[k];
  const [ax, ay] = launch(p),
    [bx, by] = launch(q);
  const len = Math.hypot(bx - ax, by - ay);
  check(Number.isFinite(len) && len > 1.6, "invalid strand span");
  const ux = (bx - ax) / len,
    uy = (by - ay) / len;
  // Longer strands run a little higher; longer strands are a little thicker (they carry more).
  const zs = top + 2.2 + 0.3 * Math.min(1, Math.max(0, (len / D - 0.55) / 0.4));
  const kf = strandFlow(E.strandWidth(len));
  move(ax + ux * 0.8, ay + uy * 0.8, zs, Math.hypot(0.8, zs - top) * kf, spanFeed);
  move(bx - ux * 0.8, by - uy * 0.8, zs, (len - 1.6) * kf, spanFeed);
  move(bx, by, top, Math.hypot(0.8, zs - top) * bondFlow, bondFeed);
  bond(q);
  strandMm += len;
  if (k % 25 === 0) progress();
}
// 3d. Cover rings over the pins, back at full temperature.
retract();
move(x, y, top + 3, 0, 3000);
// Move away from the final portrait strand before reheating. Prime over the supported edge.
const [parkX, parkY] = cover[0][0];
move(parkX, parkY, top + 3, 0, 9000);
out.push("; PIJILO cover: portrait bottom, bed rotation 180", "M104 S220 ; back to normal temperature for the cover rings", "M109 S220");
seconds += 20;
// They stay in the last layer (no new layer change): the strands already rose to ~5.5 mm there, and a
// later layer at 3.2 mm makes Bambu Studio's preview hang (it expects layers to climb).
for (let i = 1; i <= 3; i++) {
  const lz = top + i * 0.2;
  progress();
  out.push(`; Z_HEIGHT: ${f3(lz)}`, "; FEATURE: Outer wall", "; LINE_WIDTH: 0.42", "M204 S1200");
  // Start on the rail and settle onto the pins. Do not print unsupported paths inside the pin row.
  cover.forEach((poly, k) => {
    if (k === 1) out.push("; FEATURE: Inner wall");
    out.push(`; PIJILO lock ${i} path ${k}`);
    loop(poly, lz, 0.42, 0.2, i === 1 || k === 0 || k >= rail.length ? 1500 : 2400, 0.4);
  });
}
// Retract, wipe along the just-printed arc and lift straight up. Never drag the tail across the image.
out.push("; PIJILO rim wipe");
retract();
let remaining = 2;
for (const [px, py] of cover.at(-1).slice(1)) {
  const d = Math.hypot(px - x, py - y);
  const t = Math.min(1, remaining / d);
  move(x + (px - x) * t, y + (py - y) * t, z, 0, 1500);
  remaining -= d * t;
  if (remaining < 0.001) break;
}
move(x, y, top + 3, 0, 1800);
out.push("M106 S0", "M106 P2 S0");
const maxZ = Math.max(z, top + 3.4);

// ---- 4. Assemble with Bambu Studio's P2S start and end G-code. ----
// Bambu writes LF line endings; a Windows checkout may turn the templates into CRLF.
const tpl = (name) => readFileSync(join(root, "scripts", "string-art-print", name), "utf8").replace(/\r\n/g, "\n");
const total = seconds;
const minutes = Math.max(1, Math.round(total / 60));
const hhmm = `${Math.floor(total / 3600)}h ${Math.floor((total % 3600) / 60)}m ${Math.round(total % 60)}s`;
const grams = (filament * FIL * 1.26) / 1000;
const colour = threadColor === "white" ? "#FFFFFF" : "#000000";
const fill = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in values ? String(values[k]) : `{{${k}}}`));
const head = fill(tpl("p2s-0.4-head.gcode"), {
  time: hhmm,
  layers: layerCount,
  lengthMm: filament.toFixed(2),
  volume: ((filament * FIL) / 1000).toFixed(2),
  grams: grams.toFixed(2),
  maxZ: maxZ.toFixed(2),
  colour,
  minutes,
  bx: f3(minX),
  by: f3(minY),
  bw: f3(maxX - minX),
  bh: f3(maxY - minY),
});
const tail = fill(tpl("p2s-0.4-tail.gcode"), {
  z04: f3(maxZ + 0.4),
  z10: f3(maxZ + 10),
  zUp: f3(Math.min(256, maxZ + 80 - maxZ / 2)),
  zUp2: f3(Math.min(256, maxZ + 78 - maxZ / 2)),
});
check(!/\{\{\w+\}\}/.test(head + tail), "template placeholders left");
// Progress lines (M73 P% R minutes) at layer changes and every 25 strands.
const body = [];
{
  const at = new Map(marks);
  let lastPct = 0;
  for (let i = 0; i < out.length; i++) {
    if (at.has(i)) {
      const s = at.get(i);
      const pct = Math.min(99, Math.floor((s / total) * 100));
      if (pct > lastPct) {
        body.push(`M73 P${pct} R${Math.max(0, Math.round((total - s) / 60))}`);
        lastPct = pct;
      }
    }
    body.push(out[i]);
  }
}
const gcode = [head, ...body, tail].join("\n") + "\n";

// ---- 5. Preview, thumbnails and the .gcode.3mf. ----
const [wall, ink] = threadColor === "white" ? ["#1b1d1f", "#f1f1ec"] : ["#fbf9f5", "#151517"];
async function render(S, plain = false) {
  const scale = S / 2 / (half + outerEdge + 2);
  const px = ([px0, py0]) => [(S / 2 + (px0 - C) * scale).toFixed(1), (S / 2 - (py0 - C) * scale).toFixed(1)];
  let path = "";
  for (let k = 1; k <= lines; k++) {
    const [ax, ay] = px(launches[sequence[k - 1]]),
      [bx, by] = px(launches[sequence[k]]);
    path += `M${ax},${ay}L${bx},${by}`;
  }
  const rim = curve
    .offset(outerEdge / 2 - F.pinIn / 2, "Round", 2, 96)
    .toPolygons()
    .map((poly) => poly.map((p, i) => `${i ? "L" : "M"}${px(p).join(",")}`).join("") + "Z")
    .join("");
  const width = Math.max(0.35, F.strand * scale);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">` +
    (plain ? "" : `<rect width="${S}" height="${S}" fill="${wall}"/>`) +
    `<path d="${path}" stroke="${ink}" stroke-opacity="${Math.min(1, F.strand * scale * 0.9).toFixed(3)}" stroke-width="${width.toFixed(2)}" fill="none"/>` +
    `<path d="${rim}" fill="none" stroke="${ink}" stroke-width="${(F.band * scale).toFixed(1)}" stroke-linejoin="round"/>` +
    `</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
// Identical strand geometry, coverage and colour in the browser and production files.
const rgb = E.printPreview(shape, size, n, sequence, threadColor === "white");
const big = await sharp(rgb, { raw: { width: 1400, height: 1400, channels: 4 } })
  .png()
  .toBuffer();
save("preview.png", big);
const thumb = await sharp(big).rotate(180).resize(512).png().toBuffer();
const small = await sharp(big).rotate(180).resize(128).png().toBuffer();
const pick = await render(512, true);

const projectConfig = JSON.parse(tpl("p2s-0.4-project.config"));
projectConfig.filament_colour = [colour];
const md5 = createHash("md5").update(gcode).digest("hex").toUpperCase();
const today = new Date().toISOString().slice(0, 10);
const files = [
  [
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n <Default Extension="png" ContentType="image/png"/>\n <Default Extension="gcode" ContentType="text/x.gcode"/>\n</Types>\n`,
  ],
  [
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n <Relationship Target="/Metadata/plate_1.png" Id="rel-2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail"/>\n <Relationship Target="/Metadata/plate_1.png" Id="rel-4" Type="http://schemas.bambulab.com/package/2021/cover-thumbnail-middle"/>\n <Relationship Target="/Metadata/plate_1_small.png" Id="rel-5" Type="http://schemas.bambulab.com/package/2021/cover-thumbnail-small"/>\n</Relationships>\n`,
  ],
  [
    "3D/3dmodel.model",
    `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">\n <metadata name="Application">BambuStudio-02.09.02.62</metadata>\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n <metadata name="CreationDate">${today}</metadata>\n <metadata name="ModificationDate">${today}</metadata>\n <metadata name="Title">PIJILO String Art ${reference}</metadata>\n <metadata name="Thumbnail_Middle">/Metadata/plate_1.png</metadata>\n <metadata name="Thumbnail_Small">/Metadata/plate_1_small.png</metadata>\n <resources>\n </resources>\n <build/>\n</model>\n`,
  ],
  ["Metadata/plate_1.gcode", gcode],
  ["Metadata/plate_1.gcode.md5", md5],
  [
    "Metadata/_rels/model_settings.config.rels",
    `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/Metadata/plate_1.gcode" Id="rel-1" Type="http://schemas.bambulab.com/package/2021/gcode"/>\n</Relationships>\n`,
  ],
  [
    "Metadata/model_settings.config",
    `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <plate>\n    <metadata key="plater_id" value="1"/>\n    <metadata key="plater_name" value=""/>\n    <metadata key="locked" value="false"/>\n    <metadata key="filament_map_mode" value="Auto For Flush"/>\n    <metadata key="filament_maps" value="1"/>\n    <metadata key="filament_volume_maps" value="0"/>\n    <metadata key="gcode_file" value="Metadata/plate_1.gcode"/>\n    <metadata key="thumbnail_file" value="Metadata/plate_1.png"/>\n    <metadata key="thumbnail_no_light_file" value="Metadata/plate_no_light_1.png"/>\n    <metadata key="top_file" value="Metadata/top_1.png"/>\n    <metadata key="pick_file" value="Metadata/pick_1.png"/>\n    <metadata key="pattern_bbox_file" value="Metadata/plate_1.json"/>\n  </plate>\n</config>\n`,
  ],
  [
    "Metadata/slice_info.config",
    `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <header>\n    <header_item key="X-BBL-Client-Type" value="slicer"/>\n    <header_item key="X-BBL-Client-Version" value="02.09.02.62"/>\n  </header>\n  <plate>\n    <metadata key="index" value="1"/>\n    <metadata key="extruder_type" value="0"/>\n    <metadata key="nozzle_volume_type" value="0"/>\n    <metadata key="printer_model_id" value=""/>\n    <metadata key="nozzle_diameters" value="0.4"/>\n    <metadata key="timelapse_type" value="0"/>\n    <metadata key="prediction" value="${Math.round(total)}"/>\n    <metadata key="weight" value="${grams.toFixed(2)}"/>\n    <metadata key="pause_count" value="0"/>\n    <metadata key="outside" value="false"/>\n    <metadata key="support_used" value="false"/>\n    <metadata key="label_object_enabled" value="false"/>\n    <metadata key="filament_maps" value="1"/>\n    <metadata key="limit_filament_maps" value="0"/>\n    <filament id="1" tray_info_idx="GFA00" type="PLA" color="${colour}" used_m="${(filament / 1000).toFixed(2)}" used_g="${grams.toFixed(2)}" group_id="0" nozzle_diameter="0.40" volume_type="Standard" used_for_object="true" used_for_support="false"/>\n    <nozzle id="0" extruder_id="1" nozzle_diameter="0.4" volume_type="Standard"/>\n    <layer_filament_lists>\n      <layer_filament_list filament_list="0" layer_ranges="0 ${layerCount - 1}" />\n    </layer_filament_lists>\n  </plate>\n</config>\n`,
  ],
  [
    "Metadata/plate_1.json",
    JSON.stringify({
      bbox_all: [minX, minY, maxX, maxY],
      bbox_objects: [{ area: 0, bbox: [minX, minY, maxX, maxY], id: 1, layer_height: 0.2, name: "PIJILO String Art" }],
      bed_type: "textured_plate",
      filament_colors: [colour],
      filament_ids: [0],
      first_extruder: 0,
      is_seq_print: false,
      nozzle_diameter: 0.4,
      version: 2,
    }),
  ],
  ["Metadata/project_settings.config", JSON.stringify(projectConfig, null, 4)],
  ["Metadata/plate_1.png", thumb],
  ["Metadata/plate_1_small.png", small],
  ["Metadata/plate_no_light_1.png", thumb],
  ["Metadata/top_1.png", thumb],
  ["Metadata/pick_1.png", pick],
];
save("string-art.gcode.3mf", zip(files.map(([name, d]) => ({ name, data: Buffer.isBuffer(d) ? d : Buffer.from(d, "utf8") }))));

// ---- 6. How to print it. ----
const time = `${Math.floor(total / 3600)} სთ ${Math.round((total % 3600) / 60)} წთ`;
const text = [
  `PIJILO · ბეჭდვადი String Art · ${reference}`,
  `${size / 10} სმ · ${P} ქინძისთავი · ${lines} ძაფი · ≈ ${grams.toFixed(0)} გ PLA · ≈ ${time} (+ პრინტერის მომზადება)`,
  "",
  "ფირფიტაზე პორტრეტი განზრახ 180°-ითაა შეტრიალებული. ჩარჩო პორტრეტის ქვედა ცენტრში იკეტება. მოხსნის შემდეგ მოაბრუნე.",
  "ბეჭდვა: Bambu Lab P2S, საქშენი 0.4 მმ, Textured PEI ფირფიტა.",
  `1. Bambu Studio-ში გახსენი string-art.gcode.3mf და დააჭირე Print plate (ან ჩაწერე ბარათზე). პარამეტრები უკვე ფაილშია.`,
  `2. ფილამენტი: ${threadColor === "white" ? "თეთრი" : "შავი"} PLA (Matte საუკეთესოა). AMS-ში ის სლოტი აირჩიე, სადაც ეს ფერი დევს.`,
  "3. ნუ შეცვლი ტემპერატურას და სიჩქარეს: ძაფები 200°C-ზე, სრული ვენტილატორით იჭიმება.",
  "4. დასრულების შემდეგ დაელოდე გაციებას, მერე ფირფიტა ნელა მოხარე და ჩარჩოთი აიღე (ძაფს ნუ მოქაჩავ).",
  "",
  "The plate is rotated 180 degrees. The seam sits at the bottom centre of the upright portrait. Turn the part after removal.",
  "Print: Bambu Lab P2S, 0.4 mm nozzle, textured PEI plate.",
  "1. Open string-art.gcode.3mf in Bambu Studio and press Print plate (or copy it to the card). All settings are in the file.",
  `2. Filament: ${threadColor} PLA (matte is best). Pick the AMS slot that holds it.`,
  "3. Do not change temperature or speed: the strands are drawn at 200 °C with full fan.",
  "4. Let it cool, flex the plate gently and lift it by the rim (never by the strands).",
  "",
].join("\n");
save("print.txt", Buffer.from("﻿" + text, "utf8"));
console.log(
  JSON.stringify({
    kind: "print",
    lines,
    metres: Math.round(strandMm / 100) / 10,
    grams: Math.round(grams),
    minutes: Math.round(total / 60),
    parts: 1,
    files: ["string-art.gcode.3mf"],
    printRotation: 180,
    seam: "portrait-bottom",
    mm: [Math.round((maxX - minX) * 10) / 10, Math.round((maxY - minY) * 10) / 10, Math.round(maxZ * 10) / 10],
  }),
);

/** Minimal ZIP writer (deflate), as in src/lib/server/zip.ts. */
function zip(entries) {
  const parts = [],
    central = [];
  let offset = 0;
  for (const f of entries) {
    const name = Buffer.from(f.name, "utf8");
    const crc = crc32(f.data);
    const deflated = deflateRawSync(f.data, { level: 6 });
    const useDeflate = deflated.length < f.data.length * 0.95;
    const body = useDeflate ? deflated : f.data;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(useDeflate ? 8 : 0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    parts.push(local, name, body);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(useDeflate ? 8 : 0, 10);
    entry.writeUInt16LE(0x21, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(f.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, name);
    offset += local.length + name.length + body.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

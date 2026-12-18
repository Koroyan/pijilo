// Isolated CPU process for the Maker print files: node scripts/maker-build.mjs <out dir> '<{"spec":…,"qr":"…"}>'
// Writes part-<n>.stl for every printed object and model.json (parts, filament changes, colours, facts). A part that
// changes colour by height is also cut into its colour bands (part-<n>-<k>.stl): the Bambu project prints each band
// as a part in its own filament, so the colours show as soon as it opens.
// The spec is checked again here; nothing in it is evaluated as code.
import { mkdirSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { loadKit, splitHeights } from "./maker-kit.mjs";
import { readMaker } from "../src/lib/maker/spec.ts";
import { buildMaker, partStl } from "../src/lib/maker/build.ts";

const [dir, input] = process.argv.slice(2);
// A design that cannot be built (text too long for the size, a letter no font has) ends with {"ok":false,"error":code}.
const fail = (code) => {
  console.log(JSON.stringify({ ok: false, error: /^[a-z]{2,12}$/.test(code) ? code : "geometry" }));
  process.exit(2);
};
const { spec: raw, qr } = JSON.parse(input);
const spec = readMaker(raw);
if (!spec) fail("spec");
if (qr !== undefined && (typeof qr !== "string" || qr.length > 100)) fail("qr");
const { wasm, fonts } = await loadKit();
let model;
try {
  model = buildMaker(wasm, fonts, spec, { qr });
} catch (e) {
  fail(String(e?.message ?? e).split(":")[0]);
}
mkdirSync(dir, { recursive: true });
const parts = model.parts.map((p, i) => {
  const file = "part-" + (i + 1) + ".stl";
  writeFileSync(join(dir, file + ".tmp"), partStl(p));
  renameSync(join(dir, file + ".tmp"), join(dir, file));
  let pieces;
  if (p.group === model.parts[0].group && model.changes.length) {
    const changes = [...model.changes].sort((a, b) => a.z - b.z);
    const bands = splitHeights(wasm, p.mesh.positions, p.mesh.triangles, changes.map((c) => c.z));
    pieces = bands
      .map((mesh, k) => mesh && { mesh, filament: k ? changes[k - 1].filament : p.filament, file: "part-" + (i + 1) + "-" + k + ".stl" })
      .filter(Boolean)
      .map((q) => {
        writeFileSync(join(dir, q.file), partStl({ name: p.name, mesh: q.mesh }));
        return { file: q.file, filament: q.filament };
      });
  }
  return { name: p.name, group: p.group, filament: p.filament, min: p.min, max: p.max, at: p.at, file, triangles: p.mesh.triangles.length / 3, pieces };
});
const { changes, colors, size, warnings, facts, supports } = model;
writeFileSync(join(dir, "model.json"), JSON.stringify({ parts, changes, colors, size, warnings, facts, supports }));
console.log(JSON.stringify({ ok: true, parts: parts.length, size }));

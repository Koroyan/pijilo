// Isolated CPU process for the 3D city map print files: node scripts/city-build.mjs <dir>
// Reads <dir>/spec.json and <dir>/plan.json (the order's map), checks both again, builds the solids at print quality
// and writes one STL per map layer (part-<n>.stl) and model.json (names, layers, triangle counts, size, swaps).
// Nothing in the input is evaluated as code. Ends with {"ok":false,"error":code} when the map cannot be built.
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { loadKit } from "./maker-kit.mjs";
import { readCity } from "../src/lib/city-map/spec.ts";
import { readPlan } from "../src/lib/city-map/source.ts";
import { citySolids, cityStl, printOptions } from "../src/lib/city-map/solid.ts";

const [dir] = process.argv.slice(2);
const fail = (code) => {
  console.log(JSON.stringify({ ok: false, error: /^[a-z]{2,12}$/.test(code) ? code : "geometry" }));
  process.exit(2);
};
const spec = readCity(JSON.parse(readFileSync(join(dir, "spec.json"), "utf8")));
if (!spec) fail("spec");
const plan = readPlan(JSON.parse(readFileSync(join(dir, "plan.json"), "utf8")), spec);
if (!plan) fail("plan");
const { wasm, fonts } = await loadKit();
let model;
try {
  model = citySolids(wasm, fonts, spec, plan, printOptions);
} catch (e) {
  fail(String(e?.message ?? e).split(":")[0]);
}
const parts = model.parts.map((p, i) => {
  const file = "part-" + (i + 1) + ".stl";
  writeFileSync(join(dir, file + ".tmp"), cityStl(p));
  renameSync(join(dir, file + ".tmp"), join(dir, file));
  return { file, name: p.name, layer: p.layer, triangles: p.mesh.triangles.length / 3 };
});
const { size, swaps, layers, relief, buildings, warnings } = model;
writeFileSync(join(dir, "model.json"), JSON.stringify({ parts, size, swaps, layers, relief, buildings, warnings }));
console.log(JSON.stringify({ ok: true, parts: parts.length, size }));

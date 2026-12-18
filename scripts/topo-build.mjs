// Isolated CPU process for the relief-map print files: node scripts/topo-build.mjs <dir>
// Reads <dir>/spec.json and <dir>/field.bin (the order's relief layers), checks them again and writes one STL per
// printed part (part-<n>.stl: the terrain bands bottom first, then the heart), terrain.stl (the terrain in one piece),
// heart.stl and model.json (part names, filaments and triangle counts). Nothing in the input is evaluated as code.
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import Module from "manifold-3d";
import { readSpec, readField } from "../src/lib/print-lab/model.ts";
import { topoParts, topoStl } from "../src/lib/print-lab/topo-solid.ts";

const [dir] = process.argv.slice(2);
const fail = (code) => {
  console.log(JSON.stringify({ ok: false, error: code }));
  process.exit(2);
};
const spec = readSpec(JSON.parse(readFileSync(join(dir, "spec.json"), "utf8")));
if (!spec || spec.product !== "topo") fail("spec");
const model = readField(spec, new Uint8Array(readFileSync(join(dir, "field.bin"))));
if (!model || "left" in model) fail("field");
const wasm = await Module();
wasm.setup();
let built;
try {
  built = topoParts(wasm, model);
} catch {
  fail("geometry");
}
const write = (file, data) => {
  writeFileSync(join(dir, file + ".tmp"), data);
  renameSync(join(dir, file + ".tmp"), join(dir, file));
};
const parts = built.parts.map((p, i) => {
  const file = "part-" + (i + 1) + ".stl";
  write(file, topoStl(p.mesh, "PIJILO / RELIEF MAP / " + p.name));
  return { file, name: p.name, filament: p.filament, triangles: p.mesh.triangles.length / 3 };
});
write("terrain.stl", topoStl(built.whole, "PIJILO / RELIEF MAP / millimetres"));
if (built.heart) write("heart.stl", topoStl(built.heart, "PIJILO / RELIEF MAP / HEART"));
writeFileSync(join(dir, "model.json"), JSON.stringify({ parts, heart: !!built.heart }));
console.log(JSON.stringify({ ok: true, parts: parts.length }));

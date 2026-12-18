// Copies browser WebAssembly runtimes into /public so they load from the site itself, not a CDN:
//   - the barcode reader for the admin scanner (small, committed);
//   - MediaPipe's vision runtime for the String Art face finder (~19 MB, made here on every install,
//     ignored by git). Runs as postinstall, so `npm ci` in the Dockerfile produces it too.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const from = [
  path.join(root, "node_modules", "zxing-wasm", "dist", "reader", "zxing_reader.wasm"),
  path.join(root, "node_modules", "barcode-detector", "node_modules", "zxing-wasm", "dist", "reader", "zxing_reader.wasm"),
].find(existsSync);
if (from) {
  const to = path.join(root, "public", "vendor", "zxing_reader.wasm");
  mkdirSync(path.dirname(to), { recursive: true });
  copyFileSync(from, to);
}

const vision = path.join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
if (existsSync(vision)) {
  const to = path.join(root, "public", "vendor", "mediapipe");
  mkdirSync(to, { recursive: true });
  for (const name of ["vision_wasm_internal.js", "vision_wasm_internal.wasm", "vision_wasm_nosimd_internal.js", "vision_wasm_nosimd_internal.wasm"])
    if (existsSync(path.join(vision, name))) copyFileSync(path.join(vision, name), path.join(to, name));
}

// manifold-3d (CSG) for the PIJILO Maker preview: the browser builds the same solids as the print files.
const manifold = path.join(root, "node_modules", "manifold-3d");
if (existsSync(path.join(manifold, "manifold.wasm"))) {
  const to = path.join(root, "public", "vendor", "manifold");
  mkdirSync(to, { recursive: true });
  for (const name of ["manifold.js", "manifold.wasm"]) copyFileSync(path.join(manifold, name), path.join(to, name));
}

// MapLibre GL for the 3D city map's area picker. Loaded from /vendor/maplibre at runtime (not bundled), so the
// library finds its worker file beside itself.
const maplibre = path.join(root, "node_modules", "maplibre-gl", "dist");
if (existsSync(path.join(maplibre, "maplibre-gl.mjs"))) {
  const to = path.join(root, "public", "vendor", "maplibre");
  mkdirSync(to, { recursive: true });
  for (const name of ["maplibre-gl.mjs", "maplibre-gl-shared.mjs", "maplibre-gl-worker.mjs", "maplibre-gl.css"])
    if (existsSync(path.join(maplibre, name))) copyFileSync(path.join(maplibre, name), path.join(to, name));
}

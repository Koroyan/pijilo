// Loads what src/lib/maker/build.ts needs in Node: manifold-3d and the site's own 3D-text fonts (public/fonts/maker).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Module from "manifold-3d";
import opentype from "opentype.js";
import { fontFiles } from "../src/lib/maker/text.ts";

export async function loadKit(root = process.cwd()) {
  const wasm = await Module();
  wasm.setup();
  const cache = new Map();
  const font = (file) => {
    if (!cache.has(file)) {
      const b = readFileSync(join(root, "public", "fonts", "maker", file));
      cache.set(file, opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
    }
    return cache.get(file);
  };
  const fonts = Object.fromEntries(Object.entries(fontFiles).map(([key, files]) => [key, files.map(font)]));
  return { wasm, fonts };
}

/**
 * A closed mesh cut into horizontal bands at the heights `cuts` (ascending), bottom band first. Every band is a closed
 * solid of its own; an empty band is null. The colour parts of a print: each band goes to its own filament.
 */
export function splitHeights(wasm, positions, triangles, cuts) {
  let rest = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(positions), triVerts: Uint32Array.from(triangles) }));
  if (rest.status() !== "NoError") throw Error("geometry");
  const bands = [];
  for (const z of cuts) {
    const [above, below] = rest.splitByPlane([0, 0, 1], z);
    bands.push(below);
    rest = above;
  }
  bands.push(rest);
  return bands.map((m) => {
    if (m.isEmpty() || !(m.volume() > 1e-6)) return null;
    const g = m.getMesh();
    const n = g.vertProperties.length / g.numProp,
      p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = g.vertProperties[i * g.numProp + k];
    return { positions: p, triangles: new Uint32Array(g.triVerts) };
  });
}

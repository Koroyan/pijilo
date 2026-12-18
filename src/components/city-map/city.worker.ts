// Builds the city map solids off the main thread with the same code and fonts as the print files (solid.ts).
import opentype from "opentype.js";
import type { ManifoldToplevel } from "manifold-3d";
import { citySolids, previewOptions, type CityModel } from "@/lib/city-map/solid";
import { cityPlan, loadCity, type CityPlan, type CitySource } from "@/lib/city-map/source";
import type { CitySpec } from "@/lib/city-map/spec";
import { fontFiles, type FontSet } from "@/lib/maker/text";

import { browserIO } from "./io";

export type CityJob = { id: number; spec: CitySpec };
export type CityReply =
  | { id: number; progress: [number, number] | null }
  | { id: number; model: CityModel; plan: Blob }
  | { id: number; error: string };

let source: CitySource | undefined;
let cache: { key: string; plan: CityPlan; blob: Blob } | undefined;
async function prepare({ id, spec }: CityJob) {
  const { lat, lon, span, size, shape, roads } = spec;
  const key = JSON.stringify([lat, lon, span, size, shape, roads, spec.outline]);
  if (cache?.key === key) return cache;
  if (!source || source.lat !== lat || source.lon !== lon || source.span !== span) {
    const report = (done: number, total: number) =>
      self.postMessage({ id, progress: [done, total] } satisfies CityReply);
    report(0, 1);
    try {
      source = await loadCity(spec, browserIO, report);
    } catch {
      throw Error("tiles");
    }
    self.postMessage({ id, progress: null } satisfies CityReply);
  }
  const plan = cityPlan(source, spec);
  const blob = new Blob([JSON.stringify(plan)], { type: "application/json" });
  return (cache = { key, plan, blob });
}

type Factory = (arg?: object) => Promise<ManifoldToplevel>;
let factory: Promise<{ make: Factory; compiled: WebAssembly.Module }> | null = null;
let fonts: Promise<FontSet> | null = null;

function runtime() {
  factory ??= (async () => {
    const [{ default: make }, compiled] = await Promise.all([
      import(/* turbopackIgnore: true */ /* webpackIgnore: true */ "/vendor/manifold/manifold.js" as string) as Promise<{ default: Factory }>,
      WebAssembly.compileStreaming(fetch("/vendor/manifold/manifold.wasm")),
    ]);
    return { make, compiled };
  })();
  return factory;
}
function loadFonts() {
  fonts ??= (async () => {
    const cache = new Map<string, Promise<opentype.Font>>();
    const font = (file: string) => {
      if (!cache.has(file))
        cache.set(
          file,
          fetch("/fonts/maker/" + file)
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(Error("font"))))
            .then((b) => opentype.parse(b)),
        );
      return cache.get(file)!;
    };
    const entries = await Promise.all(Object.entries(fontFiles).map(async ([key, files]) => [key, await Promise.all(files.map(font))] as const));
    return Object.fromEntries(entries) as FontSet;
  })();
  return fonts;
}
// A fresh WebAssembly instance for every build: the solids are not freed one by one, the heap goes with the instance.
async function instance() {
  const { make, compiled } = await runtime();
  const w = await make({
    instantiateWasm(imports: WebAssembly.Imports, done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) {
      void WebAssembly.instantiate(compiled, imports).then((i) => done(i, compiled));
      return {};
    },
  });
  w.setup();
  return w;
}

function facingUp(v: Float32Array, t: Uint32Array) {
  const keep = new Uint32Array(t.length);
  let n = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3,
      b = t[i + 1] * 3,
      c = t[i + 2] * 3;
    const ux = v[b] - v[a],
      uy = v[b + 1] - v[a + 1],
      uz = v[b + 2] - v[a + 2],
      wx = v[c] - v[a],
      wy = v[c + 1] - v[a + 1],
      wz = v[c + 2] - v[a + 2];
    const nz = ux * wy - uy * wx;
    const len = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, nz);
    if (len > 0 && nz < -0.2 * len) continue;
    keep[n++] = t[i];
    keep[n++] = t[i + 1];
    keep[n++] = t[i + 2];
  }
  return keep.slice(0, n);
}

self.onmessage = async (event: MessageEvent<CityJob>) => {
  const { id, spec } = event.data;
  try {
    const [{ plan, blob }, w, f] = await Promise.all([
      prepare(event.data), instance(), spec.title || spec.subtitle ? loadFonts() : Promise.resolve(null),
    ]);
    const model = citySolids(w, f, spec, plan, previewOptions);
    // The view never looks from below: faces turned downwards (the undersides of the skins, buildings and frame) are
    // dropped, about a third of the triangles the graphics card would otherwise draw on every frame.
    for (const p of model.parts) p.mesh = { positions: p.mesh.positions, triangles: facingUp(p.mesh.positions, p.mesh.triangles) };
    const transfer = model.parts.flatMap((p) => [p.mesh.positions.buffer, p.mesh.triangles.buffer]);
    (self as unknown as Worker).postMessage({ id, model, plan: blob } satisfies CityReply, transfer);
  } catch (e) {
    const code = String((e as Error)?.message ?? e).split(":")[0];
    self.postMessage({ id, error: /^[a-z]{2,12}$/.test(code) ? code : "geometry" } satisfies CityReply);
  }
};

// Builds PIJILO Maker solids off the main thread with the same code and fonts as the print files (build.ts).
import opentype from "opentype.js";
import type { ManifoldToplevel } from "manifold-3d";
import { buildMaker, type MakerModel } from "@/lib/maker/build";
import { fontFiles, type FontSet } from "@/lib/maker/text";
import type { MakerSpec } from "@/lib/maker/spec";

export type MakerJob = { id: number; spec: MakerSpec; qr?: string };
export type MakerReply = { id: number; model: MakerModel; ms: number } | { id: number; error: string };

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

// A fresh WebAssembly instance for every build (from the compiled module, so it is quick): build.ts frees nothing,
// and the old heap goes with the instance.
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

self.onmessage = async (event: MessageEvent<MakerJob>) => {
  const { id, spec, qr } = event.data;
  try {
    const t = performance.now();
    const [w, f] = await Promise.all([instance(), loadFonts()]);
    const model = buildMaker(w, f, spec, { qr });
    const transfer = model.parts.flatMap((p) => [p.mesh.positions.buffer, p.mesh.triangles.buffer]);
    (self as unknown as Worker).postMessage({ id, model, ms: Math.round(performance.now() - t) } satisfies MakerReply, transfer);
  } catch (e) {
    const code = String((e as Error)?.message ?? e).split(":")[0];
    self.postMessage({ id, error: /^[a-z]{2,12}$/.test(code) ? code : "geometry" } satisfies MakerReply);
  }
};

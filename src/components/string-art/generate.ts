import { prepare, problem, solve, subject, type Adjust, type FocusPoint, type Kind, type Shape } from "@/lib/string-art/engine";

export type Settings = { kind: Kind; shape: Shape; size: number; pins: number; density: number };
export type Generation = Settings & { lum: Float32Array; adj: Adjust; focus: FocusPoint[] };
export type Update =
  | { type: "prepared"; target: Uint8Array; plain: boolean; lowContrast: boolean }
  | { type: "progress"; progress: number }
  | { type: "done"; sequence: number[] };

export function* generate(job: Generation, chunk: number): Generator<Update> {
  const { lum, adj, focus } = job;
  const mask = subject(lum);
  const target = prepare(lum, adj, adj.background === false ? null : mask, focus);
  let sum = 0,
    squares = 0;
  for (const value of lum) {
    sum += value;
    squares += value * value;
  }
  const variance = squares / lum.length - (sum / lum.length) ** 2;
  yield { type: "prepared", target, plain: !!mask, lowContrast: variance < 0.0064 };
  if (variance < 0.00001) {
    yield { type: "done", sequence: [] };
    return;
  }
  const p = problem({ ...job, target });
  const it = solve(p, chunk);
  for (;;) {
    const result = it.next();
    if (result.done) {
      yield { type: "done", sequence: result.value.sequence };
      return;
    }
    yield { type: "progress", progress: result.value / p.lines };
  }
}

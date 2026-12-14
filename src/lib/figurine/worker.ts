import "server-only";
import { run, one, tx } from "@/lib/server/db";
import { ImageFailure, editPortrait } from "@/lib/server/portrait-images";
import { clean, enabled, folder, ttl } from "./jobs";
import { turnaroundPrompt } from "./prompt";
import { filename, original, type Height, type Design } from "./shared";

type Task = { job: string; cm: Height; spec: string; anchor: number };
function claim() {
  // Start with the classic size. Only one sheet for a project may run at a time, including across processes.
  const task = one<Task>(
    `SELECT s.job,s.cm,j.spec,
 EXISTS(SELECT 1 FROM figurine_sheets a WHERE a.job=s.job AND a.cm=20 AND a.state='ready') AS anchor
 FROM figurine_sheets s JOIN figurine_jobs j ON j.id=s.job
 WHERE s.state='queued' AND j.created>? AND j.reference IS NULL AND NOT EXISTS
 (SELECT 1 FROM figurine_sheets b WHERE b.job=s.job AND b.state='running')
 ORDER BY j.created, (s.cm=20) DESC, s.cm LIMIT 1`,
    Date.now() - ttl,
  );
  if (!task) return;
  const started = Date.now();
  run("UPDATE figurine_sheets SET state='running',started=? WHERE job=? AND cm=?", started, task.job, task.cm);
  return { ...task, started };
}
async function generate({ job, cm, spec, anchor, started }: Task & { started: number }) {
  try {
    if (!enabled()) throw new ImageFailure("disabled");
    const design: Design = JSON.parse(spec);
    const images = design.angles.map(original);
    if (anchor) images.push(filename(20));
    const side = process.env.PIJILO_IMAGE_SIZE?.trim() === "1024" ? 1024 : 2048;
    await editPortrait(
      folder(job),
      images,
      filename(cm),
      turnaroundPrompt(design, cm, !!anchor),
      process.env.PIJILO_IMAGE_MODEL?.trim() || "gpt-image-2",
      side,
    );
    run("UPDATE figurine_sheets SET state='ready' WHERE job=? AND cm=? AND state='running' AND started=?", job, cm, started);
  } catch (e) {
    const code = e instanceof ImageFailure ? e.code : "image";
    console.warn("[pijilo] sheet unavailable", job, cm, code);
    // Only the owner can request a new paid attempt. Stop the batch on a credentials or quota error.
    tx(() => {
      run("UPDATE figurine_sheets SET state='failed',problem=? WHERE job=? AND cm=? AND state='running' AND started=?", code, job, cm, started);
      if (["auth", "disabled", "busy", "rejected"].includes(code))
        run("UPDATE figurine_sheets SET state='failed',problem=? WHERE job=? AND state='queued'", code, job);
    });
  }
}
const state = globalThis as typeof globalThis & { __figTimer?: NodeJS.Timeout; __figWorking?: boolean; __figClean?: number };
export async function drainFigurines() {
  if (state.__figWorking) return;
  state.__figWorking = true;
  try {
    if (!state.__figClean || state.__figClean < Date.now() - 60000) {
      await clean();
      state.__figClean = Date.now();
    }
    for (;;) {
      const task = tx(claim);
      if (!task) break;
      await generate(task);
    }
  } catch {
    console.error("[pijilo] queue unavailable");
  } finally {
    state.__figWorking = false;
  }
}
export function startFigurines() {
  if (state.__figTimer) return;
  void drainFigurines();
  state.__figTimer = setInterval(() => void drainFigurines(), 10000);
  state.__figTimer.unref();
}

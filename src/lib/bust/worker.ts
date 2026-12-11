import "server-only";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { writeFile, rename } from "node:fs/promises";
import { run, one, tx } from "@/lib/server/db";
import { cleanup, enabled, folder, remote, toJob, type Row } from "./jobs";
import { views } from "./shared";
import { renderView, submit, query, download } from "./providers";
import { alertProviderProblem } from "./notify";

const exec = promisify(execFile);
const globals = globalThis as unknown as { __bustWorker?: boolean; __bustBusy?: boolean };
async function save(dir: string, file: string, bytes: Buffer) {
  const target = join(dir, file);
  await writeFile(target + ".part", bytes, { mode: 0o600 });
  await rename(target + ".part", target);
}

// One bounded operation per claim. The persisted lease prevents a second process
// from sending the same request while this process waits for a provider.
async function tick() {
  if (globals.__bustBusy) return;
  globals.__bustBusy = true;
  try {
    const now = Date.now(),
      lease = now + 360000;
    const row = tx(() => {
      // Never silently replay a charge with an uncertain outcome after a crash.
      run(
        `UPDATE bust_jobs SET lease=0,stage='failed',problem='interrupted'
        WHERE lease>0 AND lease<? AND stage IN ('views','model','assemble')`,
        now,
      );
      const r = one<Row>(
        `SELECT * FROM bust_jobs WHERE stage IN ('views','model','assemble') AND due<=? AND lease=0 ORDER BY due,created LIMIT 1`,
        now,
      );
      if (r) run("UPDATE bust_jobs SET lease=? WHERE id=?", lease, r.id);
      return r;
    });
    if (!row) return;
    const { id, spec, stage, completed, models } = toJob(row);
    const dir = folder(id);
    const finish = (fields: string, ...args: (string | number | null)[]) =>
      run(`UPDATE bust_jobs SET lease=0,${fields} WHERE id=? AND lease=?`, ...args, id, lease);
    try {
      if (row.created < now - 86400000) throw new Error("timeout");
      if (stage !== "assemble" && !enabled()) throw new Error("disabled");
      if (stage === "views") {
        const i = Math.floor(completed / 4),
          view = views[completed % 4];
        await save(dir, `${i}-${view}.png`, await renderView(dir, spec, i, view));
        finish(
          "completed=completed+1,stage=?,due=?,polling_errors=0",
          completed + 1 === spec.photos.length * 4 ? "proof" : "views",
          Date.now(),
        );
      } else if (stage === "model") {
        if (!row.task) {
          const task = await submit(dir, models);
          finish("task=?,submitted=?,due=?,polling_errors=0", task, Date.now(), Date.now() + 5000);
        } else {
          if (Date.now() - Number(row.submitted) > 45 * 60000) throw new Error("timeout");
          const state = await query(row.task);
          if (state.failed) throw new Error("tripo_failed");
          if (!state.url) {
            remote.set(id, state.progress ?? 0);
            finish("due=?,polling_errors=0", Date.now() + 4000);
            return;
          }
          await save(dir, models + ".glb", await download(state.url));
          remote.delete(id);
          finish(
            "models=models+1,stage=?,task=NULL,submitted=NULL,due=?,polling_errors=0",
            models + 1 === spec.photos.length ? "assemble" : "model",
            Date.now(),
          );
        }
      } else {
        const { stdout } = await exec(
          process.execPath,
          [
            join(/* turbopackIgnore: true */ process.cwd(), "scripts", "bust-mesh.mjs"),
            dir,
            JSON.stringify({
              count: spec.photos.length,
              joint: spec.count === 2 && spec.photos.length === 1,
              base: spec.base,
              height: spec.height,
              inscription: spec.inscription,
              turns: spec.turns,
              sculpted: !!spec.sculpted,
            }),
          ],
          {
            timeout: 120000,
            env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
          },
        );
        const meta = JSON.parse(stdout);
        finish("stage='ready',mm=?,problem=NULL", JSON.stringify(meta.mm));
      }
    } catch (err) {
      remote.delete(id);
      const msg = err instanceof Error ? err.message : "";
      const code = /^(?:asset_\w+|disabled|timeout|tripo_\w+|image_\w+|missing_url|file_token|task_id)$/.test(msg)
        ? msg
        : stage === "assemble"
          ? "mesh_review"
          : stage + "_connection";
      if (stage === "model" && row.task && row.polling_errors < 3 && !["tripo_failed", "timeout", "asset_host"].includes(code)) {
        finish("polling_errors=polling_errors+1,due=?", Date.now() + 15000);
      } else if (stage === "views" && /^image_(429|500|502|503|504)$/.test(code) && row.polling_errors < 4) {
        // A rate limit or a temporary OpenAI fault: nothing was made or charged, so wait and try again
        // (20 s, 40 s, 80 s, 160 s) instead of losing the views already paid for.
        console.error(`[bust] ${code}, retrying view ${completed + 1}`);
        finish("polling_errors=polling_errors+1,due=?", Date.now() + 20000 * 2 ** row.polling_errors);
      } else {
        finish("stage='failed',problem=?", code);
        // An empty provider account: tell the owner straight away (Telegram, at most hourly).
        if (code === "image_quota" || code === "tripo_403") await alertProviderProblem(code).catch(() => {});
      }
    }
  } finally {
    globals.__bustBusy = false;
  }
}
export function startBustWorker() {
  if (globals.__bustWorker) return;
  globals.__bustWorker = true;
  const work = () => void tick().catch(() => console.error("[bust] worker unavailable"));
  const purge = () => void cleanup().catch(() => console.error("[bust] cleanup unavailable"));
  setInterval(work, 2500).unref();
  setInterval(purge, 3600000).unref();
  purge();
}

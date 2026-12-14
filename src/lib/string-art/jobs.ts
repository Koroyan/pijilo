import "server-only";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { mkdtemp, copyFile, readFile, writeFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { one, run, tx } from "@/lib/server/db";
import type { StringOrder } from "./notify";
import { enqueueTelegram, drainTelegram } from "@/lib/server/request-telegram";
import { folder, isReference } from "./server";

const exec = promisify(execFile);
const state = globalThis as typeof globalThis & { __artTimer?: NodeJS.Timeout; __artRunning?: boolean };
type Job = { reference: string; payload: string; attempts: number };
type Payload = Omit<StringOrder, "name" | "phone" | "address" | "reference" | "summary" | "problem"> & { density: number; preset: number };

// Inserted in the same transaction as the request. Contact details stay in the request.
export function enqueue(reference: string, submission: string, payload: Payload) {
  run("INSERT INTO string_art_jobs(reference,submission,payload) VALUES(?,?,?)", reference, submission, JSON.stringify(payload));
}

function claim() {
  const now = Date.now();
  const job = one<Job>(
    "SELECT reference,payload,attempts FROM string_art_jobs WHERE state='pending' AND due<=? ORDER BY due,rowid LIMIT 1",
    now,
  );
  if (!job) return;
  // A lease survives a server restart, with room for the 4-minute subprocess timeout.
  const lease = now + 300_000;
  if (
    !run("UPDATE string_art_jobs SET due=?,attempts=attempts+1 WHERE reference=? AND state='pending' AND due<=?", lease, job.reference, now)
      .changes
  )
    return;
  return { ...job, lease };
}

async function build(dir: string, reference: string, opts: Payload) {
  const { kind, shape, size, preset, density, threadColor } = opts;
  const { stdout } = await exec(
    process.execPath,
    [
      "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
      join(/* turbopackIgnore: true */ process.cwd(), "scripts", kind === "print" ? "string-art-print.mjs" : "string-art-mesh.mjs"),
      dir,
      JSON.stringify({ shape, size, pins: preset, density, threadColor, reference }),
    ],
    {
      timeout: 240_000,
      maxBuffer: 1_000_000,
      env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
    },
  );
  const built = JSON.parse(stdout.trim().split("\n").at(-1) ?? "null");
  if (!built?.files?.length || built.lines < 50) throw Error("Incomplete output");
  return built;
}

// Reprint an archived job from the actual saved walk. Do not replace the old file, enqueue
// notifications or silently solve the image again when an old pin format is incompatible.
export async function reprint(reference: string) {
  if (!isReference(reference)) throw Error("Missing reference");
  const row = one<{ payload: string }>("SELECT payload FROM string_art_jobs WHERE reference=? AND state='ready'", reference);
  if (!row) throw Error("Missing order");
  const options: Payload = JSON.parse(row.payload);
  if (options.kind !== "print") throw Error("Not a printed order");
  const source = folder(reference);
  const walk = JSON.parse(await readFile(join(source, "sequence.json"), "utf8"));
  if (
    walk.kind !== "print" ||
    walk.shape !== options.shape ||
    walk.size !== options.size ||
    walk.preset !== options.preset ||
    !Array.isArray(walk.sequence)
  )
    throw Error("Incompatible archive");
  const temp = await mkdtemp(join(tmpdir(), "pijilo-reprint-"));
  try {
    await copyFile(join(source, "target.png"), join(temp, "target.png"));
    await writeFile(join(temp, "approved.json"), JSON.stringify(walk.sequence), { mode: 0o600 });
    await build(temp, reference, options);
    return await readFile(join(temp, "string-art.gcode.3mf"));
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function processNext() {
  const job = tx(claim);
  if (!job) return false;
  const { reference, lease } = job;
  const opts: Payload = JSON.parse(job.payload);
  const dir = folder(reference);
  let summary: StringOrder["summary"] = null,
    problem = "";
  try {
    const built = await build(dir, reference, opts);
    await writeFile(join(dir, "summary.json.part"), JSON.stringify(built), { mode: 0o600 });
    await rename(join(dir, "summary.json.part"), join(dir, "summary.json"));
    await rm(join(dir, "problem.txt"), { force: true });
    summary = built;
  } catch (error) {
    // Retry a transient local failure once. A broken order must not hold up the queue.
    console.error("[string-art] generation failed", reference, (error as Error).message.slice(-320));
    if (job.attempts === 0) {
      run("UPDATE string_art_jobs SET due=? WHERE reference=? AND due=?", Date.now() + 30000, reference, lease);
      return true;
    }
    problem = "ფაილები ვერ მომზადდა. შეკვეთა შენახულია. ხელახლა სცადე ადმინიდან.";
    await writeFile(join(dir, "problem.txt"), problem).catch(() => {});
  }
  const queued = tx(() => {
    if (!run("UPDATE string_art_jobs SET state=?,due=0 WHERE reference=? AND due=?", summary ? "ready" : "failed", reference, lease).changes)
      return false;
    enqueueTelegram(reference, { ...opts, summary, problem });
    return true;
  });
  if (queued) await drainTelegram();
  return true;
}

export async function drainStringArt() {
  if (state.__artRunning) return;
  state.__artRunning = true;
  try {
    while (await processNext()) {
      /* One local build at a time. */
    }
  } catch (error) {
    console.error("[string-art] queue", error);
  } finally {
    state.__artRunning = false;
  }
}

export function startStringArt() {
  if (state.__artTimer) return;
  void drainStringArt();
  state.__artTimer = setInterval(() => void drainStringArt(), 15_000);
  state.__artTimer.unref();
}

export function retryStringArt(reference: string) {
  if (!isReference(reference)) return;
  run("UPDATE string_art_jobs SET state='pending',due=0,attempts=0 WHERE reference=? AND state='failed'", reference);
}

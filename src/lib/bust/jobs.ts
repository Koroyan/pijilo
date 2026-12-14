import "server-only";
import { enqueueTelegram } from "@/lib/server/request-telegram";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { rm } from "node:fs/promises";
import { all, one, run, tx, uploadsDir } from "@/lib/server/db";
import { getDelivery } from "@/lib/server/settings";
import { active, heights, type Config, type Job, type Spec } from "./shared";

export type Row = Omit<Job, "mm" | "spec" | "elapsed" | "remote"> & {
  owner: string;
  spec: string;
  approved: number | null;
  adjustments: number;
  created: number;
  mm: string | null;
  lease: number;
  due: number;
  submitted: number | null;
  task: string | null;
  polling_errors: number;
};
export const folder = (id: string) => join(/* turbopackIgnore: true */ uploadsDir, "busts", id);
export const jobById = (id: string) => one<Row>("SELECT * FROM bust_jobs WHERE id=?", id);
export const recent = (owner: string) =>
  one<Row>("SELECT * FROM bust_jobs WHERE owner=? AND created>? ORDER BY created DESC LIMIT 1", owner, Date.now() - 86400000);
// Tripo's live 0–100 progress per job. The worker (instrumentation bundle) writes it and the
// route (app bundle) reads it; the two bundles share only globalThis. Not persisted on purpose.
const shared = globalThis as unknown as { __bustRemote?: Map<string, number> };
export const remote = (shared.__bustRemote ??= new Map<string, number>());
// When the current step began. A view's start is when the previous one finished (`due`),
// the model starts on approval, assembly starts when the model was downloaded.
function stepStart(r: Row) {
  if (r.stage === "views") return r.due || r.created;
  if (r.stage === "model") return r.approved || 0;
  if (r.stage === "assemble") return r.due;
  return 0;
}
export const toJob = (r: Row): Job => {
  const since = stepStart(r);
  return {
    id: r.id,
    stage: r.stage,
    completed: r.completed,
    models: r.models,
    reference: r.reference,
    problem: r.problem,
    spec: JSON.parse(r.spec),
    mm: r.mm ? JSON.parse(r.mm) : null,
    price: r.price,
    elapsed: since ? Math.max(0, Date.now() - since) : 0,
    remote: r.stage === "model" ? (remote.get(r.id) ?? null) : null,
  };
};
export const enabled = () =>
  process.env.BUST_AI_ENABLED === "true" && !!process.env.OPENAI_API_KEY?.trim() && !!process.env.TRIPO_API_KEY?.trim();
export function config(): Config {
  const prices: Config["prices"] = {};
  for (const count of [1, 2])
    for (const height of heights) {
      const price = Number(process.env[`BUST_PRICE_${count}_${height}`]);
      prices[count + "-" + height] = Number.isFinite(price) && price >= 0.01 ? Math.round(price * 100) / 100 : null;
    }
  return { enabled: enabled(), prices, delivery: getDelivery() };
}
export const dailyLimit = () => {
  const n = Number(process.env.BUST_DAILY_PORTRAITS || 6);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
};
export function usage() {
  const day = new Date().toISOString().slice(0, 10);
  return { day, used: one<{ portraits: number }>("SELECT portraits FROM bust_usage WHERE day=?", day)?.portraits ?? 0 };
}
// Reserve entire subjects before any paid request, including abandoned jobs.
export function reserve(n: number) {
  const { day, used } = usage();
  if (!enabled() || used + n > dailyLimit()) return false;
  run(
    "INSERT INTO bust_usage(day,portraits) VALUES (?,?) ON CONFLICT(day) DO UPDATE SET portraits=portraits+excluded.portraits",
    day,
    n,
  );
  return true;
}
export function createJob(owner: string, id: string, spec: Spec, manual: boolean) {
  return tx(() => {
    const last = recent(owner);
    if (last && !last.reference) throw new Error("existing");
    const stage = manual ? "manual" : "views";
    if (!manual && !reserve(spec.count)) throw new Error("limit");
    const price = config().prices[spec.count + "-" + spec.height];
    run(
      "INSERT INTO bust_jobs(id,owner,spec,created,stage,price) VALUES (?,?,?,?,?,?)",
      id,
      owner,
      JSON.stringify(spec),
      Date.now(),
      stage,
      price,
    );
    return jobById(id)!;
  });
}
export async function removeDraft(id: string, owner: string) {
  const result = run(
    "DELETE FROM bust_jobs WHERE id=? AND owner=? AND reference IS NULL AND lease=0 AND stage NOT IN ('views','model','assemble')",
    id,
    owner,
  );
  if (result.changes) await rm(folder(id), { recursive: true, force: true });
  return !!result.changes;
}
export async function cleanup() {
  const old = all<Row>(
    "SELECT * FROM bust_jobs WHERE reference IS NULL AND created<? AND lease=0 LIMIT 50",
    Date.now() - 86400000,
  );
  for (const r of old) if (!active(r.stage)) await removeDraft(r.id, r.owner);
}
export function placeOrder(
  id: string,
  owner: string,
  name: string,
  phone: string,
  address: string,
  area: "tbilisi" | "regions",
  color: Spec["color"],
  notes: string,
) {
  return tx(() => {
    const r = jobById(id);
    if (!r || r.owner !== owner) throw new Error("missing");
    if (r.reference) return { reference: r.reference, fresh: false };
    if (!["manual", "ready", "failed"].includes(r.stage)) throw new Error("stage");
    const spec: Spec = JSON.parse(r.spec);
    spec.color = color;
    const photos = spec.photos.flatMap((n, i) => Array.from({ length: n }, (_, k) => `busts/${id}/${i}-ref-${k}.jpg`));
    const reference = "3D-" + randomBytes(6).toString("hex").toUpperCase();
    const now = new Date().toISOString();
    const delivery = getDelivery()[area];
    const line = {
      title: spec.count === 1 ? "Custom 3D • ბიუსტი" : "Custom 3D • წყვილის ბიუსტი",
      variant: `${spec.height / 10} სმ · ${spec.base} · PLA ${color}`,
      qty: 1,
      lineTotal: r.price,
    };
    const details = [
      spec.inscription && "წარწერა: " + spec.inscription,
      spec.instructions && "დიზაინი: " + spec.instructions,
      notes,
      area === "tbilisi" ? "თბილისი" : "რეგიონები",
      r.stage === "ready" ? "საჭიროა STL-ის შემოწმება" : "საჭიროა მოდელის მომზადება",
    ]
      .filter(Boolean)
      .join("\n");
    const items = [line, { title: "მიწოდება", variant: area, qty: 1, lineTotal: delivery }];
    run(
      `INSERT INTO requests(id,created_at,updated_at,status,name,phone,address,notes,items,total,has_quote,photos,locale)
 VALUES (?,?,?,'new',?,?,?,?,?,?,?,?,?)`,
      reference,
      now,
      now,
      name,
      phone,
      address,
      details,
      JSON.stringify(items),
      r.price === null ? null : Math.round((r.price + delivery) * 100) / 100,
      Number(r.price === null),
      JSON.stringify(photos),
      spec.locale,
    );
    run("UPDATE bust_jobs SET reference=?,spec=? WHERE id=?", reference, JSON.stringify(spec), id);
    enqueueTelegram(reference, { kind: "bust", area, notes });
    return { reference, fresh: true };
  });
}

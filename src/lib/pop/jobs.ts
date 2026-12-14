import "server-only";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { all, one, run, tx, uploadsDir } from "@/lib/server/db";
import { getDelivery } from "@/lib/server/settings";
import { enqueueTelegram } from "@/lib/server/request-telegram";
import { rm } from "node:fs/promises";
import { photoName, sizes, type PopSpec, type PopJob, type PopConfig } from "./shared";

export const ttl = 86_400_000;
export const folder = (id: string) => join(/* turbopackIgnore: true */ uploadsDir, "pop", id);
export const enabled = () => Boolean(process.env.OPENAI_API_KEY?.trim()) && !/^(0|false|off)$/i.test(process.env.POP_AI_ENABLED?.trim() ?? "");
export function config(): PopConfig {
  const prices: PopConfig["prices"] = {};
  for (const count of [1, 2])
    for (const height of sizes) {
      const key = count + "_" + height;
      const amount = Number(process.env["POP_PRICE_" + key]);
      prices[key] = Number.isFinite(amount) && amount > 0 && amount <= 100000 ? Math.round(amount * 100) / 100 : null;
    }
  return { enabled: enabled(), prices, delivery: getDelivery() };
}
export type PopRow = Omit<PopJob, "spec"> & { spec: string; owner: string; created: number };
export function latest(owner: string) {
  return one<PopRow>("SELECT * FROM pop_jobs WHERE owner=? AND created>? ORDER BY created DESC,rowid DESC LIMIT 1", owner, Date.now() - ttl);
}
export function publicJob(row?: PopRow): PopJob | null {
  if (!row) return null;
  const { id, spec, stage, price, problem, reference } = row;
  return { id, spec: JSON.parse(spec), stage, price, problem, reference };
}
export function reserve(owner: string, id: string, spec: PopSpec, manual: boolean) {
  return tx(() => {
    const existing = latest(owner);
    if (existing && !existing.reference) return existing;
    if (!manual) {
      const day = new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10);
      const max = Number(process.env.POP_DAILY_PREVIEWS?.trim() || 20);
      if (!Number.isSafeInteger(max) || max < 1) return;
      const used = one<{ n: number }>("SELECT n FROM pop_usage WHERE day=?", day)?.n ?? 0;
      if (used >= max) return;
      run("INSERT INTO pop_usage(day,n) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET n=n+1", day);
    }
    const price = config().prices[spec.count + "_" + spec.height];
    run(
      "INSERT INTO pop_jobs(id,owner,created,spec,price,stage) VALUES(?,?,?,?,?,?)",
      id,
      owner,
      Date.now(),
      JSON.stringify(spec),
      price,
      manual ? "manual" : "queued",
    );
    return latest(owner);
  });
}
export async function discard(id: string, owner: string) {
  const deleted = run("DELETE FROM pop_jobs WHERE id=? AND owner=? AND reference IS NULL AND stage NOT IN ('queued','running')", id, owner);
  if (deleted.changes) await rm(folder(id), { recursive: true, force: true });
  return !!deleted.changes;
}
export async function cleanup() {
  run("UPDATE pop_jobs SET stage='failed',problem='interrupted' WHERE stage='running' AND started<?", Date.now() - 300_000);
  run("UPDATE pop_jobs SET stage='failed',problem='expired' WHERE stage='queued' AND created<?", Date.now() - ttl);
  for (const r of all<PopRow>("SELECT id,owner FROM pop_jobs WHERE reference IS NULL AND created<? LIMIT 50", Date.now() - ttl))
    await discard(r.id, r.owner);
}
export type Order = {
  name: string;
  phone: string;
  address: string;
  notes: string;
  area: "tbilisi" | "regions";
  delivery: number;
  manual: boolean;
};
export function place(id: string, owner: string, o: Order) {
  return tx(() => {
    const r = latest(owner);
    if (!r || r.id !== id) return;
    if (r.reference) return r;
    const approved = r.stage === "ready";
    if (approved ? o.manual : !o.manual || !["manual", "failed"].includes(r.stage)) return;
    const spec: PopSpec = JSON.parse(r.spec);
    const delivery = getDelivery()[o.area];
    if (o.delivery !== delivery) return;
    const price = approved ? r.price : null;
    const reference = "POP-" + randomBytes(6).toString("hex").toUpperCase();
    const now = new Date().toISOString();
    const photos = [...(approved ? ["preview.png"] : []), ...Array.from({ length: spec.photos }, (_, i) => photoName(i))].map(
      (n) => "pop/" + id + "/" + n,
    );
    const items = [
      {
        title: "PIJILO Pop",
        variant: (spec.count === 2 ? "წყვილი ერთ სადგამზე" : "ერთი ფიგურა") + " · " + spec.height / 10 + " სმ",
        qty: 1,
        lineTotal: price,
      },
      { title: "მიწოდება", variant: o.area, qty: 1, lineTotal: delivery },
    ];
    const notes = [
      approved ? "პირველი სურათი — დამკვეთის დადასტურებული AI ესკიზი" : "საჭიროა ესკიზისა და ფასის შეთანხმება",
      spec.inscription && "წარწერა: " + spec.inscription,
      spec.instructions && "დიზაინი: " + spec.instructions,
      o.notes,
    ]
      .filter(Boolean)
      .join("\n");
    run(
      `INSERT INTO requests(id,created_at,updated_at,status,name,phone,address,notes,items,total,has_quote,photos,locale)
    VALUES(?,?,?,'new',?,?,?,?,?,?,?,?,?)`,
      reference,
      now,
      now,
      o.name,
      o.phone,
      o.address,
      notes,
      JSON.stringify(items),
      price === null ? null : Math.round((price + delivery) * 100) / 100,
      Number(price === null),
      JSON.stringify(photos),
      spec.locale,
    );
    run("UPDATE pop_jobs SET reference=? WHERE id=?", reference, id);
    enqueueTelegram(reference, { kind: "pop" });
    return { ...r, reference };
  });
}

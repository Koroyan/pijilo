import "server-only";
import { randomBytes } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { products } from "@/config/products";
import { getDelivery } from "@/lib/server/settings";
import { all, one, run, tx, uploadsDir } from "@/lib/server/db";
import { enqueueTelegram } from "@/lib/server/request-telegram";
import { busy, original, filename, type Design, type Prices, type Project, type Sheet, type Height } from "./shared";

export const ttl = 86400000;
export const folder = (id: string) => join(/* turbopackIgnore: true */ uploadsDir, "pijilo", id);
export const enabled = () => !!process.env.OPENAI_API_KEY?.trim() && !/^(0|false|off)$/i.test(process.env.PIJILO_AI_ENABLED?.trim() ?? "");
function prices(count: 1 | 2): Prices {
  const product = products.find((p) => p.id === (count === 1 ? "individual" : "couple"));
  const at = (n: number) => product?.variants.find((v) => v.id === "s" + n)?.price ?? null;
  return { 15: at(15), 20: at(20), 25: at(25) };
}
export function config() {
  return { enabled: enabled(), prices: { 1: prices(1), 2: prices(2) }, delivery: getDelivery() };
}
type Row = { id: string; spec: string; prices: string; selected: Height | null; reference: string | null; manual: number };
export function latest(owner: string): Project | null {
  const row = one<Row>(
    "SELECT id,spec,prices,selected,reference,manual FROM figurine_jobs WHERE owner=? AND created>? ORDER BY created DESC,rowid DESC LIMIT 1",
    owner,
    Date.now() - ttl,
  );
  if (!row) return null;
  return {
    ...row,
    spec: JSON.parse(row.spec),
    prices: JSON.parse(row.prices),
    manual: !!row.manual,
    sheets: all<Sheet>("SELECT cm,state,problem FROM figurine_sheets WHERE job=? ORDER BY cm", row.id),
  };
}
// Count paid outputs, including failed / interrupted attempts, independently of draft deletion.
function useBudget(n: number) {
  const max = Number(process.env.PIJILO_DAILY_SHEETS?.trim() || 18);
  const day = new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10);
  const used = one<{ n: number }>("SELECT n FROM figurine_usage WHERE day=?", day)?.n ?? 0;
  if (!Number.isSafeInteger(max) || used + n > max) return false;
  run("INSERT INTO figurine_usage(day,n) VALUES(?,?) ON CONFLICT(day) DO UPDATE SET n=n+excluded.n", day, n);
  return true;
}
export function create(owner: string, id: string, spec: Design & { initialCm: Height }, manual: boolean) {
  return tx(() => {
    const current = latest(owner);
    if (current && !current.reference) return current;
    if (!manual && !useBudget(1)) return null;
    run(
      "INSERT INTO figurine_jobs(id,owner,spec,created,prices,manual) VALUES(?,?,?,?,?,?)",
      id,
      owner,
      JSON.stringify(spec),
      Date.now(),
      JSON.stringify(prices(spec.count)),
      Number(manual),
    );
    if (!manual) run("INSERT INTO figurine_sheets(job,cm) VALUES(?,?)", id, spec.initialCm);
    return latest(owner);
  });
}
export function requestSheet(owner: string, id: string, cm: Height, action: "generate" | "retry") {
  return tx(() => {
    const job = latest(owner);
    if (!job || job.id !== id || job.reference || job.manual) return "stage";
    const existing = job.sheets.find((s) => s.cm === cm);
    // A double click or a stale tab must never requeue an existing render, even one that failed.
    if (action === "generate" && existing) return job;
    if (job.sheets.some(busy) || (action === "retry" && existing?.state !== "failed")) return "stage";
    if (!useBudget(1)) return "budget";
    if (action === "generate") run("INSERT INTO figurine_sheets(job,cm) VALUES(?,?)", id, cm);
    else run("UPDATE figurine_sheets SET state='queued',problem=NULL,started=NULL WHERE job=? AND cm=? AND state='failed'", id, cm);
    return latest(owner);
  });
}
export async function discard(id: string, owner: string) {
  const res = run(
    `DELETE FROM figurine_jobs WHERE id=? AND owner=? AND reference IS NULL AND NOT EXISTS
 (SELECT 1 FROM figurine_sheets WHERE job=? AND state IN ('queued','running'))`,
    id,
    owner,
    id,
  );
  if (res.changes) await rm(folder(id), { recursive: true, force: true });
  return !!res.changes;
}
export async function clean() {
  const cutoff = Date.now() - ttl;
  run("UPDATE figurine_sheets SET state='failed',problem='interrupted' WHERE state='running' AND started<?", Date.now() - 300000);
  run(
    "UPDATE figurine_sheets SET state='failed',problem='expired' WHERE state='queued' AND job IN (SELECT id FROM figurine_jobs WHERE created<?)",
    cutoff,
  );
  for (const row of all<{ id: string; owner: string }>(
    "SELECT id,owner FROM figurine_jobs WHERE created<? AND reference IS NULL LIMIT 50",
    cutoff,
  ))
    await discard(row.id, row.owner);
}

type Order = {
  name: string;
  phone: string;
  address: string;
  area: "tbilisi" | "regions";
  delivery: number;
  notes: string;
  cm: Height;
  manual: boolean;
};
export function place(owner: string, id: string, o: Order) {
  return tx(() => {
    const job = latest(owner);
    if (!job || job.id !== id) return;
    if (job.reference) return job;
    const { spec, sheets } = job;
    if (sheets.some(busy)) return;
    const approved = sheets.some((s) => s.cm === o.cm && s.state === "ready");
    const manualAllowed = job.manual || (sheets.some((s) => s.cm === o.cm && s.state === "failed") && !sheets.some((s) => s.state === "ready"));
    if (o.manual ? !manualAllowed : !approved) return;
    const delivery = getDelivery()[o.area];
    if (delivery !== o.delivery) return;
    const price = job.prices[o.cm];
    const ref = "PJ-" + randomBytes(6).toString("hex").toUpperCase();
    const now = new Date().toISOString();
    const photos = [...(approved ? [filename(o.cm)] : []), ...spec.angles.map(original)].map((file) => "pijilo/" + id + "/" + file);
    const items = [
      {
        title: spec.subject === "pet" ? "შინაური ცხოველის ფიგურა" : "PIJILO ფიგურა",
        variant:
          (spec.subject === "pet"
            ? spec.count === 2
              ? "ორი ცხოველი ერთ სადგამზე"
              : "ერთი ცხოველი"
            : spec.count === 2
              ? "წყვილი ერთ სადგამზე"
              : "ერთი ადამიანი") +
          " · " +
          o.cm +
          " სმ",
        qty: 1,
        lineTotal: price,
      },
      { title: "მიწოდება", variant: o.area, qty: 1, lineTotal: delivery },
    ];
    const notes = [
      approved ? "დადასტურებულია ოთხივე ხედი · " + o.cm + " სმ" : "ესკიზი მოსამზადებელია",
      spec.comment && "დიზაინის კომენტარი: " + spec.comment,
      o.notes && "შეკვეთის შენიშვნა: " + o.notes,
    ]
      .filter(Boolean)
      .join("\n");
    run(
      `INSERT INTO requests(id,created_at,updated_at,status,name,phone,address,notes,items,total,has_quote,photos,locale)
  VALUES(?,?,?,'new',?,?,?,?,?,?,?,?,?)`,
      ref,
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
    run("UPDATE figurine_jobs SET reference=?,selected=? WHERE id=?", ref, o.cm, id);
    enqueueTelegram(ref, { kind: "pijilo" });
    return latest(owner);
  });
}

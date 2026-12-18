import { after, NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isAdmin } from "@/lib/admin/auth";
import { settings, folder, cityFiles, describeCity, zipHeaders, CityBuildError } from "@/lib/city-map/server";
import { readCity, cityPrice, type CitySpec } from "@/lib/city-map/spec";
import { readPlan } from "@/lib/city-map/source";
import { isLocale } from "@/i18n/config";
import { allow, ipFrom } from "@/lib/server/rate-limit";
import { normalizePhoto } from "@/lib/server/portrait-images";
import { enqueueTelegram, drainTelegram } from "@/lib/server/request-telegram";
import { validPhone } from "@/lib/order-input";
import { one, run, tx } from "@/lib/server/db";

export const runtime = "nodejs";
export const maxDuration = 300;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
const error = (error: string, status = 400) => Response.json({ error }, { status, headers });
const hash = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");
const PLAN_MAX = 16 * 1024 * 1024;

async function download(spec: CitySpec, plan: Buffer, reference = "", preview?: Buffer | null) {
  try {
    const { name, data } = await cityFiles(spec, plan, reference, preview);
    return new Response(new Uint8Array(data), { headers: zipHeaders(name, data.length) });
  } catch (e) {
    return error(e instanceof CityBuildError ? e.message : "save", e instanceof CityBuildError ? 422 : 500);
  }
}

/** Admin: the print files of an order. */
export async function GET(req: NextRequest) {
  const ref = req.nextUrl.searchParams.get("ref") ?? "";
  if (!/^CM-[0-9A-F]{12}$/.test(ref) || !(await isAdmin())) return error("missing", 404);
  const row = one<{ spec: string; plan_hash: string }>("SELECT spec,plan_hash FROM city_map_orders WHERE reference=?", ref);
  if (!row) return error("missing", 404);
  const spec = readCity(JSON.parse(row.spec));
  const plan = await readFile(join(folder(ref), "plan.json")).catch(() => null);
  if (!spec || !plan || hash(plan) !== row.plan_hash) return error("invalid", 409);
  const preview = await readFile(join(folder(ref), "preview.jpg")).catch(() => null);
  return download(spec, plan, ref, preview);
}

async function parse(req: NextRequest) {
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || length > PLAN_MAX + 8 * 1024 * 1024) return null;
  return req.formData().catch(() => null);
}
const specOf = (f: FormData) => {
  const raw = String(f.get("spec") ?? "");
  if (!raw || raw.length > 16000) return null;
  try {
    return readCity(JSON.parse(raw));
  } catch {
    return null;
  }
};
/** The uploaded plan, checked against the spec; returned as its exact bytes (kept and hashed as sent). */
async function planOf(f: FormData, spec: CitySpec) {
  const file = f.get("plan");
  if (!(file instanceof File) || !file.size || file.size > PLAN_MAX) return null;
  const bytes = Buffer.from(await file.arrayBuffer());
  try {
    return readPlan(JSON.parse(bytes.toString("utf8")), spec) ? bytes : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const purpose = req.headers.get("x-pijilo");
  if ((purpose !== "city-map" && purpose !== "city-map-files") || req.headers.get("sec-fetch-site") === "cross-site") return error("origin", 403);
  const f = await parse(req);
  if (!f) return error("size", 413);
  const spec = specOf(f);
  if (!spec) return error("fields");
  const plan = await planOf(f, spec);
  if (!plan) return error("plan");

  // The workshop can download the print files of any design straight from the studio.
  if (purpose === "city-map-files") {
    if (!(await isAdmin())) return error("origin", 403);
    return download(spec, plan);
  }

  const config = settings();
  if (!config.open) return error("closed", 503);
  if (!allow("citymap:" + ipFrom(req.headers), 12, 3600000)) return error("limit", 429);
  const get = (key: string) => String(f.get(key) ?? "").trim();
  const name = get("name"),
    phone = get("phone"),
    area = get("area"),
    address = get("address"),
    notes = get("notes"),
    locale = get("locale");
  if (
    !name ||
    name.length > 80 ||
    phone.length > 32 ||
    !validPhone(phone) ||
    !address ||
    address.length > 180 ||
    notes.length > 500 ||
    !isLocale(locale) ||
    (area !== "tbilisi" && area !== "regions") ||
    get("consent") !== "yes"
  )
    return error("fields");
  const price = cityPrice(config.prices, spec);
  const delivery = config.delivery[area];
  if (get("delivery") !== String(delivery) || get("price") !== String(price ?? "quote")) return error("price", 409);
  const previewInput = f.get("preview");
  const preview = previewInput ? await normalizePhoto(previewInput) : null;
  if (previewInput && !preview) return error("photo");

  const planHash = hash(plan);
  const submission = createHash("sha256")
    .update(JSON.stringify([spec, planHash, name, phone, area, address, notes, price, delivery, locale]))
    .digest("hex");
  const existing = () => one<{ reference: string }>("SELECT reference FROM city_map_orders WHERE submission=?", submission)?.reference;
  const duplicate = existing();
  if (duplicate) return Response.json({ reference: duplicate }, { headers });
  const ref = "CM-" + randomBytes(6).toString("hex").toUpperCase();
  const dir = folder(ref);
  const about = describeCity(spec);
  const details = [...about.details, notes && "კომენტარი: " + notes].filter(Boolean).join("\n");
  const items = [
    { title: about.title, variant: about.variant, qty: 1, lineTotal: price },
    { title: "მიწოდება", variant: area, qty: 1, lineTotal: delivery },
  ];
  const total = price === null ? null : Math.round((price + delivery) * 100) / 100;
  const photos = preview ? ["city-map/" + ref + "/preview.jpg"] : [];
  let saved = false;
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(join(dir, "plan.json"), plan, { mode: 0o600 });
    if (preview) await writeFile(join(dir, "preview.jpg"), preview, { mode: 0o600 });
    const reference = tx(() => {
      const prior = existing();
      if (prior) return prior;
      const now = new Date().toISOString();
      run(
        `INSERT INTO requests(id,created_at,updated_at,status,name,phone,address,notes,items,total,has_quote,photos,locale)
        VALUES(?,?,?,'new',?,?,?,?,?,?,?,?,?)`,
        ref,
        now,
        now,
        name,
        phone,
        address,
        details,
        JSON.stringify(items),
        total,
        Number(price === null),
        JSON.stringify(photos),
        locale,
      );
      run("INSERT INTO city_map_orders(reference,submission,spec,plan_hash) VALUES(?,?,?,?)", ref, submission, JSON.stringify(spec), planHash);
      enqueueTelegram(ref, { kind: "citymap" });
      return ref;
    });
    saved = reference === ref;
    if (saved) after(drainTelegram);
    return Response.json({ reference }, { headers });
  } catch {
    return error("save", 500);
  } finally {
    if (!saved) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

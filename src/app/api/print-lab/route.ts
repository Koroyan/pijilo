import { after, NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { isAdmin } from "@/lib/admin/auth";
import { settings, folder, printFiles, zipHeaders, describe, dualViews, paintPreview, shadowPreview } from "@/lib/print-lab/server";
import { lampProject } from "@/lib/print-lab/lamp-print";
import { isLive } from "@/lib/print-lab/live";
import { isMirror } from "@/lib/print-lab/mirror";
import { mirrorPreview, mirrorProject } from "@/lib/print-lab/mirror-print";
import { isInvisible } from "@/lib/print-lab/invisible";
import { invisiblePreview, invisibleProject } from "@/lib/print-lab/invisible-print";
import { livePreview, liveProject } from "@/lib/print-lab/live-print";
import { readSpec, readField, priceFor, flat, paintStrip, recipe, fieldBytes, topoFlat, type PrintModel, type PrintSpec } from "@/lib/print-lab/model";
import { isLocale } from "@/i18n/config";
import { allow, ipFrom } from "@/lib/server/rate-limit";
import { normalizePhoto } from "@/lib/server/portrait-images";
import { enqueueTelegram, drainTelegram } from "@/lib/server/request-telegram";
import { validPhone } from "@/lib/order-input";
import { one, run, tx } from "@/lib/server/db";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
const error = (error: string, status = 400) => Response.json({ error }, { status, headers });
const hash = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");
const success = (reference: string) => Response.json({ reference }, { headers });
const download = async (model: PrintModel, reference = "", spec?: PrintSpec, combined = false) => {
  if (combined) {
    if (!("lamp" in model) && !isLive(model) && !isMirror(model) && !isInvisible(model)) return error("fields");
    const {name,data}=isInvisible(model) ? invisibleProject(model,reference) : isMirror(model) ? mirrorProject(model,reference) : isLive(model) ? liveProject(model,reference) : lampProject(model,reference);
    return new Response(new Uint8Array(data),{headers:{...zipHeaders(name,data.length),"Content-Type":"model/3mf"}});
  }
  const { name, data } = await printFiles(model, reference, spec);
  return new Response(new Uint8Array(data), { headers: zipHeaders(name, data.length) });
};

/** Admin: the print files of an order. */
export async function GET(req: NextRequest) {
  const ref = req.nextUrl.searchParams.get("ref") ?? "";
  if (!/^PL-[0-9A-F]{12}$/.test(ref) || !(await isAdmin())) return error("missing", 404);
  const row = one<{ spec: string; field_hash: string }>("SELECT spec,field_hash FROM print_lab_orders WHERE reference=?", ref);
  if (!row) return error("missing", 404);
  const spec = readSpec(JSON.parse(row.spec));
  const field = await readFile(join(folder(ref), "field.bin")).catch(() => null);
  if (!field || !spec || hash(field) !== row.field_hash) return error("invalid", 409);
  const model = readField(spec, new Uint8Array(field));
  if (!model) return error("invalid", 409);
  try {
    return await download(model, ref, spec, req.nextUrl.searchParams.get("format")==="3mf");
  } catch {
    return error("save", 500);
  }
}

async function parse(req: NextRequest, limit: number) {
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || length > limit) return null;
  return req.formData().catch(() => null);
}
async function fieldOf(f: FormData, spec: NonNullable<ReturnType<typeof readSpec>>) {
  const input = f.get("field");
  if (!(input instanceof File) || input.size !== fieldBytes(spec)) return null;
  return new Uint8Array(await input.arrayBuffer());
}
const specOf = (f: FormData) => {
  const raw = String(f.get("spec") ?? "");
  if (!raw || raw.length > 800) return null;
  try {
    return readSpec(JSON.parse(raw));
  } catch {
    return null;
  }
};

export async function POST(req: NextRequest) {
  const purpose = req.headers.get("x-pijilo");
  if ((purpose !== "print-lab" && purpose !== "print-lab-files") || req.headers.get("sec-fetch-site") === "cross-site") return error("origin", 403);

  // The workshop can download the print files of any design straight from the studio.
  if (purpose === "print-lab-files") {
    if (!(await isAdmin())) return error("origin", 403);
    const f = await parse(req, 4 * 1024 * 1024);
    const spec = f && specOf(f);
    if (!f || !spec) return error("fields");
    if (f.get("strip") === "1") {
      if (spec.product !== "paint") return error("fields");
      return download(paintStrip(recipe(spec)));
    }
    const field = await fieldOf(f, spec);
    const model = field && readField(spec, field);
    if (!model) return error("fields");
    try {
      return await download(model, "", spec, f.get("format")==="3mf");
    } catch {
      return error("save", 500);
    }
  }

  const config = settings();
  if (!config.open) return error("closed", 503);
  if (!allow("printlab:" + ipFrom(req.headers), 12, 3600000)) return error("limit", 429);
  const f = await parse(req, 30 * 1024 * 1024);
  if (!f) return error("size", 413);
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
  const spec = specOf(f);
  if (!spec) return error("fields");
  const price = priceFor(config.prices, spec);
  const delivery = config.delivery[area];
  if (get("delivery") !== String(delivery) || get("price") !== String(price ?? "quote")) return error("price", 409);
  const field = await fieldOf(f, spec);
  const model = field && readField(spec, field);
  if (!field || !model) return error("photo");
  if (!("lamp" in model) && (isLive(model) || isMirror(model) || isInvisible(model) ? flat(model.cells, 0) : "left" in model ? flat(model.left, 0.01) || flat(model.right, 0.01) : model.map ? topoFlat(model.ids) : flat(model.ids, 0))) return error("flat");
  const files = f.getAll("photo");
  // A living photo sends one still of its clip; the clip itself stays on the customer's device.
  if (files.length !== (spec.product === "dual" || (spec.product === "shadow" && (spec.front?.source === "upload" || spec.inside === "upload")) ? 2 : spec.product === "topo" ? 0 : 1)) return error("photo");
  const sources: Buffer[] = [];
  for (const file of files) {
    const jpg = await normalizePhoto(file);
    if (!jpg) return error("photo");
    sources.push(jpg);
  }
  const fieldHash = hash(field);
  const submission = createHash("sha256")
    .update(JSON.stringify([spec, fieldHash, ...sources.map(hash), name, phone, area, address, notes, price, delivery, locale]))
    .digest("hex");
  const existing = () => one<{ reference: string }>("SELECT reference FROM print_lab_orders WHERE submission=?", submission)?.reference;
  const duplicate = existing();
  if (duplicate) return success(duplicate);
  const ref = "PL-" + randomBytes(6).toString("hex").toUpperCase();
  const dir = folder(ref);
  const about = describe(model);
  const details = [...about.details, notes && "კომენტარი: " + notes].filter(Boolean).join("\n");
  const items = [
    { title: about.title, variant: about.variant, qty: 1, lineTotal: price },
    { title: "მიწოდება", variant: area, qty: 1, lineTotal: delivery },
  ];
  const total = price === null ? null : Math.round((price + delivery) * 100) / 100;
  const filenames = sources.length === 2 ? ["photo-a.jpg", "photo-b.jpg"] : sources.length ? ["photo.jpg"] : [];
  const photos = ["preview.png", ...filenames].map((file) => "print-lab/" + ref + "/" + file);
  let saved = false;
  try {
    const preview = isInvisible(model) ? await invisiblePreview(model) : isMirror(model) ? await mirrorPreview(model) : isLive(model) ? await livePreview(model) : "lamp" in model ? await shadowPreview(model) : "left" in model ? await dualViews(model) : await paintPreview(model, Math.min(6, 1800 / Math.max(model.w, model.h)));
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(join(dir, "preview.png"), preview, { mode: 0o600 });
    for (let i = 0; i < sources.length; i++) await writeFile(join(dir, filenames[i]), sources[i], { mode: 0o600 });
    await writeFile(join(dir, "field.bin"), field, { mode: 0o600 });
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
      run("INSERT INTO print_lab_orders(reference,submission,spec,field_hash) VALUES(?,?,?,?)", ref, submission, JSON.stringify(spec), fieldHash);
      enqueueTelegram(ref, { kind: "printlab" });
      return ref;
    });
    saved = reference === ref;
    if (saved) after(drainTelegram);
    return success(reference);
  } catch {
    return error("save", 500);
  } finally {
    if (!saved) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

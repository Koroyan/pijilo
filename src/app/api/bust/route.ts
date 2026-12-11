import { after, NextRequest, NextResponse } from "next/server";
import { randomBytes, createHash } from "node:crypto";
import { mkdir, rm, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { isAdmin, adminConfigured } from "@/lib/admin/auth";
import { allow, ipFrom } from "@/lib/server/rate-limit";
import { run } from "@/lib/server/db";
import { validPhone } from "@/lib/order-input";
import { bases, colors, heights, namePattern, slots, type Spec, type Filament } from "@/lib/bust/shared";
import { folder, recent, jobById, createJob, placeOrder, removeDraft, toJob, enabled } from "@/lib/bust/jobs";
import { notifyBustOrder } from "@/lib/bust/notify";

export const runtime = "nodejs";
const privateHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" };
const json = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: privateHeaders });
const error = (code: string, status = 400) => json({ error: code }, status);
const cookie = "pj_bust";
const owner = (token: string) => createHash("sha256").update(token).digest("hex");
const day = 86400000;
function own(req: NextRequest) {
  const token = req.cookies.get(cookie)?.value;
  return token ? recent(owner(token)) : undefined;
}
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  if (!q.has("file")) {
    const r = own(req);
    return json({ job: r ? toJob(r) : null });
  }
  const id = q.get("id") || "",
    file = q.get("file") || "";
  const admin = await isAdmin();
  const row = admin ? jobById(id) : own(req);
  if (!row || row.id !== id) return error("missing", 404);
  const view = /^[01]-(front|left|back|right)\.png$/.test(file);
  const preview = file === "preview.stl" && row.stage === "ready";
  const original = admin && (/^[01]\.glb$/.test(file) || (file === "print.stl" && row.stage === "ready"));
  if (!view && !preview && !original) return error("missing", 404);
  try {
    const bytes = await readFile(join(folder(id), file));
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...privateHeaders,
        "Content-Type": view ? "image/png" : file.endsWith("glb") ? "model/gltf-binary" : "model/stl",
        ...(original ? { "Content-Disposition": `attachment; filename="PIJILO-${id}-${file}"` } : {}),
      },
    });
  } catch {
    return error("missing", 404);
  }
}
export async function POST(req: NextRequest) {
  // A non-simple header is required even when an origin is stripped by a proxy.
  if (req.headers.get("x-pijilo") !== "bust" || req.headers.get("sec-fetch-site") === "cross-site") return error("origin", 403);
  const action = req.nextUrl.searchParams.get("action");
  const ip = ipFrom(req.headers);
  if (!allow("bust:" + ip, 40, 600000)) return error("limit", 429);
  const max = action === "start" ? 52 * 1024 * 1024 : 20000;
  if (!req.headers.get("content-length") || Number(req.headers.get("content-length")) > max) return error("size", 413);
  if (action === "start" && !allow("bust-start:" + ip, 5, 3600000)) return error("limit", 429);
  const f = await req.formData().catch(() => null);
  if (!f) return error("fields");
  const get = (k: string) => String(f.get(k) ?? "").trim();
  if (action === "start") {
    if (!adminConfigured()) return error("closed", 503);
    const current = own(req);
    if (current && !current.reference) return json({ job: toJob(current) });
    const count = Number(get("count")),
      height = Number(get("height")),
      base = get("base") as Spec["base"],
      color = get("color") as Filament;
    const inscription = get("inscription").normalize("NFC"),
      instructions = get("instructions"),
      locale = get("locale") as Spec["locale"];
    if (
      get("consent") !== "yes" ||
      (count !== 1 && count !== 2) ||
      !bases.includes(base) ||
      !heights.some((h) => h === height) ||
      !Object.hasOwn(colors, color) ||
      !namePattern.test(inscription) ||
      instructions.length > 500 ||
      !["ka", "en", "ru"].includes(locale)
    )
      return error("fields");
    const manual = get("manual") === "yes";
    if (!manual && !enabled()) return error("disabled", 503);
    // One photo per angle (photo-front, photo-left, …). The front photo is required.
    const picked = slots.flatMap((slot) => {
      const list = f.getAll("photo-" + slot);
      return list.length ? [{ slot, item: list[0], extra: list.length > 1 }] : [];
    });
    if (!picked.length || picked[0].slot !== "front" || picked.some((p) => p.extra)) return error("photos");
    const token = randomBytes(32).toString("hex");
    const id = randomBytes(16).toString("hex"),
      dir = folder(id);
    const spec: Spec = {
      count,
      height,
      base,
      inscription,
      instructions,
      color,
      locale,
      photos: [picked.length],
      slots: picked.map((p) => p.slot),
      consentAt: Date.now(),
      automatic: !manual,
      sculpted: !manual,
      turns: [-90],
    };
    try {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      for (const [n, { item }] of picked.entries()) {
        if (
          !(item instanceof File) ||
          !["image/jpeg", "image/png", "image/webp"].includes(item.type) ||
          !item.size ||
          item.size > 8 * 1024 * 1024
        )
          throw new Error("photos");
        const original = sharp(Buffer.from(await item.arrayBuffer()), { limitInputPixels: 48000000 });
        const meta = await original.metadata();
        if (!["jpeg", "png", "webp"].includes(meta.format ?? "") || Math.min(meta.width || 0, meta.height || 0) < 256)
          throw new Error("photos");
        const clean = await original
          .rotate()
          .resize(2048, 2048, { fit: "inside", withoutEnlargement: true })
          .flatten({ background: "white" })
          .jpeg({ quality: 94 })
          .toBuffer();
        await writeFile(join(dir, `0-ref-${n}.jpg`), clean, { mode: 0o600 });
      }
      const r = createJob(owner(token), id, spec, manual);
      const res = json({ job: toJob(r) });
      res.cookies.set(cookie, token, {
        httpOnly: true,
        sameSite: "strict",
        secure: req.headers.get("origin")?.startsWith("https://") || req.nextUrl.protocol === "https:",
        maxAge: day / 1000,
        path: "/api/bust",
      });
      return res;
    } catch (e) {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      if (e instanceof Error && e.message === "limit") return error("limit", 429);
      if (e instanceof Error && e.message === "existing") return error("existing", 409);
      return error("photos");
    }
  }
  const r = own(req);
  if (!r || r.id !== get("id")) return error("missing", 404);
  if (action === "reset") {
    if (!r.reference && !(await removeDraft(r.id, r.owner))) return error("stage", 409);
    const res = json({ job: null });
    res.cookies.set(cookie, "", { maxAge: 0, path: "/api/bust" });
    return res;
  }
  if (action === "approve") {
    if (!enabled()) return error("disabled", 503);
    if (
      !run(
        "UPDATE bust_jobs SET stage='model',due=0,approved=? WHERE id=? AND stage='proof' AND reference IS NULL",
        Date.now(),
        r.id,
      ).changes
    )
      return error("stage", 409);
    return json({ job: toJob(jobById(r.id)!) });
  }
  if (action === "rotate") {
    // This only rebuilds local geometry from the stored GLB. No provider call.
    const spec = toJob(r).spec;
    const i = Number(get("index"));
    if (!get("index") || !Number.isInteger(i) || i < 0 || i >= spec.photos.length) return error("fields");
    if (r.adjustments >= 12) return error("adjustments", 429);
    spec.turns[i] = (spec.turns[i] + 90) % 360;
    if (
      !run(
        `UPDATE bust_jobs SET spec=?,adjustments=adjustments+1,stage='assemble',problem=NULL,due=0,mm=NULL
        WHERE id=? AND reference IS NULL AND lease=0 AND models=? AND adjustments=? AND (stage='ready' OR (stage='failed' AND problem='mesh_review'))`,
        JSON.stringify(spec),
        r.id,
        spec.photos.length,
        r.adjustments,
      ).changes
    )
      return error("stage", 409);
    return json({ job: toJob(jobById(r.id)!) });
  }
  if (action !== "order") return error("fields");
  const name = get("name"),
    phone = get("phone"),
    address = get("address"),
    color = get("color") as Filament,
    area = get("area"),
    notes = get("notes");
  if (
    !name ||
    name.length > 80 ||
    phone.length > 32 ||
    !validPhone(phone) ||
    !address ||
    address.length > 180 ||
    !Object.hasOwn(colors, color) ||
    !["regions", "tbilisi"].includes(area) ||
    notes.length > 500 ||
    get("confirm") !== "yes"
  )
    return error("fields");
  if (!["ready", "manual", "failed"].includes(r.stage)) return error("stage", 409);
  const { reference, fresh } = placeOrder(r.id, r.owner, name, phone, address, area as "tbilisi" | "regions", color, notes);
  // Details, photos and the print-ready STL go to the owner's Telegram after the response,
  // so the customer never waits for a large upload.
  if (fresh) after(() => notifyBustOrder({ reference, name, phone, address, area: area as "tbilisi" | "regions", notes }));
  return json({ job: toJob(jobById(r.id)!) });
}

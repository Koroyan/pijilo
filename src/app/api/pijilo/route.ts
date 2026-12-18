import { after, NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isLocale } from "@/i18n/config";
import { adminConfigured } from "@/lib/admin/auth";
import { validPhone } from "@/lib/order-input";
import { allow, ipFrom } from "@/lib/server/rate-limit";
import { normalizePhoto } from "@/lib/server/portrait-images";
import { portraitSession } from "@/lib/server/portrait-session";
import { drainTelegram } from "@/lib/server/request-telegram";
import { angles, original, filename, isHeight } from "@/lib/figurine/shared";
import { create, latest, folder, ttl, enabled, requestSheet, discard, place } from "@/lib/figurine/jobs";
import { drainFigurines } from "@/lib/figurine/worker";

export const runtime = "nodejs";
const { session, setSession, json, error, headers } = portraitSession("pj_figurine", "/api/pijilo", ttl);
export async function GET(req: NextRequest) {
  const { owner, token } = session(req);
  const job = token ? latest(owner) : null;
  const q = req.nextUrl.searchParams;
  if (!q.has("file")) {
    const res = json({ job });
    return token ? res : setSession(req, res, randomBytes(32).toString("hex"));
  }
  if (!job || job.id !== q.get("id")) return error("missing", 404);
  const name = q.get("file") ?? "";
  const sheet = job.sheets.some((s) => s.state === "ready" && filename(s.cm) === name);
  if (!sheet && !job.spec.angles.some((a) => original(a) === name)) return error("missing", 404);
  try {
    const data = await readFile(join(folder(job.id), name));
    return new Response(new Uint8Array(data), {
      headers: {
        ...headers,
        "Content-Type": sheet ? "image/png" : "image/jpeg",
        "Cross-Origin-Resource-Policy": "same-origin",
        ...(sheet && q.has("download") ? { "Content-Disposition": 'attachment; filename="' + name + '"' } : {}),
      },
    });
  } catch {
    return error("missing", 404);
  }
}

export async function POST(req: NextRequest) {
  if (req.headers.get("x-pijilo") !== "figurine" || req.headers.get("sec-fetch-site") === "cross-site") return error("origin", 403);
  if (!adminConfigured()) return error("closed", 503);
  const { owner, token } = session(req);
  if (!token) return error("session", 403);
  const action = req.nextUrl.searchParams.get("action");
  const ip = ipFrom(req.headers);
  if (!allow("fig:" + ip, 40, 600000)) return error("limit", 429);
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > (action === "start" ? 49 * 1024 * 1024 : 20000)) return error("size", 413);
  const current = latest(owner);
  if (action === "start" && current && !current.reference) return json({ job: current });
  if ((action === "start" || action === "retry" || action === "generate") && !allow("fig-design:" + ip, 8, 3600000)) return error("limit", 429);
  const f = await req.formData().catch(() => null);
  if (!f) return error("fields");
  const get = (k: string) => String(f.get(k) ?? "").trim();
  const manual = get("manual") === "yes";
  const cm = Number(get("cm"));
  if (action === "start") {
    const count = Number(get("count")),
      comment = get("comment"),
      locale = get("locale"),
      subject = get("subject") || "person";
    if (
      !isHeight(cm) ||
      (count !== 1 && count !== 2) ||
      comment.length > 500 ||
      get("consent") !== "yes" ||
      !isLocale(locale) ||
      (subject !== "person" && subject !== "pet")
    )
      return error("fields");
    if (!f.has("front")) return error("front");
    if (
      angles.some((a) => f.getAll(a).length > 1) ||
      Array.from(f.entries()).some(([key, value]) => value instanceof File && !angles.some((a) => key === a))
    )
      return error("photo");
    if (!manual && !enabled()) return error("disabled", 503);
    const selected = angles.filter((a) => f.has(a));
    const id = randomBytes(16).toString("hex");
    const dir = folder(id);
    let keep = false;
    try {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      for (const a of selected) {
        const jpg = await normalizePhoto(f.get(a)!);
        if (!jpg) return error("photo");
        await writeFile(join(dir, original(a)), jpg, { mode: 0o600 });
      }
      const job = create(owner, id, { count, comment, locale, angles: selected, initialCm: cm, ...(subject === "pet" ? { subject } : {}) }, manual);
      if (!job) return error("budget", 429);
      keep = job.id === id;
      if (keep && !manual) after(drainFigurines);
      return setSession(req, json({ job }), token);
    } finally {
      if (!keep) await rm(dir, { recursive: true, force: true });
    }
  }
  const id = get("id");
  if (!current || current.id !== id) return error("missing", 404);
  if (action === "reset") {
    if (current.reference) return setSession(req, json({ job: null }), randomBytes(32).toString("hex"));
    if (!(await discard(id, owner))) return error("stage", 409);
    return json({ job: null });
  }
  if (!isHeight(cm)) return error("fields");
  if (action === "retry" || action === "generate") {
    if (!enabled()) return error("disabled", 503);
    if (get("consent") !== "yes") return error("fields");
    const job = requestSheet(owner, id, cm, action);
    if (typeof job === "string") return error(job, job === "budget" ? 429 : 409);
    after(drainFigurines);
    return json({ job });
  }
  if (action !== "order") return error("fields");
  const name = get("name"),
    phone = get("phone"),
    address = get("address"),
    area = get("area"),
    notes = get("notes");
  if (
    !name ||
    name.length > 80 ||
    !validPhone(phone) ||
    phone.length > 32 ||
    !address ||
    address.length > 180 ||
    (area !== "tbilisi" && area !== "regions") ||
    notes.length > 500 ||
    !get("delivery") ||
    get("confirm") !== "yes"
  )
    return error("fields");
  const job = place(owner, id, { name, phone, address, area, notes, manual, cm, delivery: Number(get("delivery")) });
  if (!job) return error("stage", 409);
  if (!current.reference) after(drainTelegram);
  return json({ job });
}

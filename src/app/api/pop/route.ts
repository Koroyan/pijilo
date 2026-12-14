import { after, NextRequest } from "next/server";
import { portraitSession } from "@/lib/server/portrait-session";
import { randomBytes } from "node:crypto";
import { mkdir, rm, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { normalizePhoto } from "@/lib/server/portrait-images";
import { adminConfigured } from "@/lib/admin/auth";
import { allow, ipFrom } from "@/lib/server/rate-limit";
import { validPhone } from "@/lib/order-input";
import { discard, enabled, folder, latest, place, publicJob, reserve, ttl } from "@/lib/pop/jobs";
import { sizes, photoName, type PopSpec } from "@/lib/pop/shared";
import { drainPop } from "@/lib/pop/worker";
import { drainTelegram } from "@/lib/server/request-telegram";

export const runtime = "nodejs";
const { headers, json, error, session, setSession } = portraitSession("pj_pop","/api/pop",ttl);
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const { owner, token } = session(req);
  const r = token ? latest(owner) : undefined;
  if (!q.has("file")) {
    const res = json({ job: publicJob(r) });
    return token ? res : setSession(req, res, randomBytes(32).toString("hex"));
  }
  if (!r || q.get("id") !== r.id) return error("missing", 404);
  const file = q.get("file") ?? "";
  const preview = file === "preview.png" && r.stage === "ready";
  if (!preview && !/^photo-[123]\.jpg$/.test(file)) return error("missing", 404);
  try {
    const data = await readFile(join(folder(r.id), file));
    return new Response(new Uint8Array(data), {
      headers: {
        ...headers,
        "Content-Type": preview ? "image/png" : "image/jpeg",
        "Cross-Origin-Resource-Policy": "same-origin",
        ...(preview && q.has("download") ? { "Content-Disposition": 'attachment; filename="PIJILO-Pop.png"' } : {}),
      },
    });
  } catch {
    return error("missing", 404);
  }
}

export async function POST(req: NextRequest) {
  if (req.headers.get("x-pijilo") !== "pop" || req.headers.get("sec-fetch-site") === "cross-site") return error("origin", 403);
  if (!adminConfigured()) return error("closed", 503);
  const { owner, token } = session(req);
  if (!token) return error("session", 403);
  const action = req.nextUrl.searchParams.get("action");
  const ip = ipFrom(req.headers);
  if (!allow("pop:" + ip, 40, 600000)) return error("limit", 429);
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > (action === "start" ? 37 * 1024 * 1024 : 20000)) return error("size", 413);
  const current = latest(owner);
  if (action === "start" && current && !current.reference) return json({ job: publicJob(current) });
  if (action === "start" && !allow("pop-photo:" + ip, 6, 3600000)) return error("limit", 429);
  const f = await req.formData().catch(() => null);
  if (!f) return error("fields");
  const get = (k: string) => String(f.get(k) ?? "").trim();
  const manual = get("manual") === "yes";
  if (action === "start") {
    const count = Number(get("count")),
      height = Number(get("height")),
      instructions = get("instructions"),
      inscription = get("inscription").normalize("NFC"),
      locale = get("locale") as PopSpec["locale"];
    const photos = f.getAll("photos");
    if (
      get("consent") !== "yes" ||
      (count !== 1 && count !== 2) ||
      !sizes.some((n) => n === height) ||
      instructions.length > 500 ||
      inscription.length > 32 ||
      /[\r\n]/.test(inscription) ||
      !["ka", "ru", "en"].includes(locale) ||
      photos.length < 1 ||
      photos.length > 3
    )
      return error("fields");
    if (!manual && !enabled()) return error("disabled", 503);
    const id = randomBytes(16).toString("hex");
    const dir = folder(id);
    let keep = false;
    try {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      for (const [i, p] of photos.entries()) {
        const jpg = await normalizePhoto(p);
        if (!jpg) return error("photo");
        await writeFile(join(dir, photoName(i)), jpg, { mode: 0o600 });
      }
      const row = reserve(owner, id, { count, height, instructions, inscription, locale, photos: photos.length }, manual);
      if (!row) return error("budget", 429);
      keep = row.id === id;
      if (keep && !manual) after(drainPop);
      return setSession(req, json({ job: publicJob(row) }), token);
    } finally {
      if (!keep) await rm(dir, { recursive: true, force: true });
    }
  }
  if (!current || current.id !== get("id")) return error("missing", 404);
  if (action === "reset") {
    if (current.reference) return setSession(req, json({ job: null }), randomBytes(32).toString("hex"));
    if (!(await discard(current.id, owner))) return error("stage", 409);
    return json({ job: null });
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
  const row = place(current.id, owner, { name, phone, address, area, notes, manual, delivery: Number(get("delivery")) });
  if (!row) return error("stage", 409);
  if (!current.reference) after(drainTelegram);
  return json({ job: publicJob(row) });
}

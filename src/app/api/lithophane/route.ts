import { after, NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { isAdmin } from "@/lib/admin/auth";
import { settings, folder } from "@/lib/lithophane/server";
import { brightness, readSpec, layout, point, relief, indexAt } from "@/lib/lithophane/engine";
import { stl, stlInfo } from "@/lib/lithophane/stl";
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

export async function GET(req: NextRequest) {
  const ref = req.nextUrl.searchParams.get("ref") ?? "";
  if (!/^LT-[0-9A-F]{12}$/.test(ref) || !(await isAdmin())) return error("missing", 404);
  const row = one<{ spec: string; map_hash: string }>("SELECT spec,map_hash FROM lithophane_orders WHERE reference=?", ref);
  if (!row) return error("missing", 404);
  const spec = readSpec(JSON.parse(row.spec));
  const map = await readFile(join(folder(ref), "tones.bin")).catch(() => null);
  if (!map || !spec || hash(map) !== row.map_hash) return error("invalid", 409);
  const g = layout(spec);
  const field = relief(g, map);
  const chunks = stl(g, (x, y, t) => point(g, x, y, t ?? field[indexAt(g, x, y)]));
  // Generate on demand with backpressure. Do not store large STL files or buffer the whole mesh.
  const stream = new ReadableStream<Uint8Array>({
    pull(ctrl) {
      const step = chunks.next();
      if (step.done) ctrl.close();
      else ctrl.enqueue(step.value);
    },
    cancel() {
      chunks.return();
    },
  });
  return new Response(stream, {
    headers: {
      ...headers,
      "Content-Type": "model/stl",
      "Content-Length": String(stlInfo(g).bytes),
      "Content-Disposition": 'attachment; filename="PIJILO-' + ref + "-" + spec.style + "-" + spec.height + 'mm.stl"',
    },
  });
}

export async function POST(req: NextRequest) {
  if (req.headers.get("x-pijilo") !== "lithophane" || req.headers.get("sec-fetch-site") === "cross-site") return error("origin", 403);
  const config = settings();
  if (!config.open) return error("closed", 503);
  if (!allow("litho:" + ipFrom(req.headers), 12, 3600000)) return error("limit", 429);
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || length > 14 * 1024 * 1024) return error("size", 413);
  const f = await req.formData().catch(() => null);
  if (!f) return error("fields");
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
    get("consent") !== "yes" ||
    get("spec").length > 500
  )
    return error("fields");
  let raw: unknown;
  try {
    raw = JSON.parse(get("spec"));
  } catch {
    return error("fields");
  }
  const spec = readSpec(raw);
  if (!spec) return error("fields");
  const price = config.prices[spec.style + "-" + spec.height];
  const delivery = config.delivery[area];
  if (get("delivery") !== String(delivery) || get("price") !== String(price ?? "quote")) return error("price", 409);
  const g = layout(spec);
  const input = f.get("tones");
  if (!(input instanceof File) || input.size !== g.cols * g.rows) return error("photo");
  const map = new Uint8Array(await input.arrayBuffer());
  if (!map.some((v) => Math.abs(map[0] - v) > 3)) return error("flat");
  const file = f.get("photo");
  if (!(file instanceof File)) return error("photo");
  const jpg = await normalizePhoto(file);
  if (!jpg) return error("photo");
  const mapHash = hash(map);
  const submission = createHash("sha256")
    .update(JSON.stringify([spec, mapHash, hash(jpg), name, phone, area, address, notes, price, delivery, locale]))
    .digest("hex");
  const existing = () => one<{ reference: string }>("SELECT reference FROM lithophane_orders WHERE submission=?", submission)?.reference;
  const duplicate = existing();
  if (duplicate) return success(duplicate);
  const ref = "LT-" + randomBytes(6).toString("hex").toUpperCase();
  const dir = folder(ref);
  const kind = { flat: "ბრტყელი", arc: "რკალი 90°", lantern: "ცილინდრი · ფოტო 3 მხარეს" }[spec.style];
  const format = (mm: number) => Math.round(mm * 10) / 10;
  const variant =
    kind + " · " + spec.height / 10 + " სმ · " + (spec.style === "lantern" ? "Ø " : "") + format(g.span) + " × " + spec.height + " მმ";
  const details = [
    "თეთრი PLA · ჩარჩო " + spec.frame + " მმ · რელიეფი " + g.min + "–" + g.max + " მმ · განათების გარეშე",
    "მოდელის სიღრმე " + format(g.depth) + " მმ · STL ადმინში",
    notes && "კომენტარი: " + notes,
  ]
    .filter(Boolean)
    .join("\n");
  const items = [
    { title: "ლითოფანი", variant, qty: 1, lineTotal: price },
    { title: "მიწოდება", variant: area, qty: 1, lineTotal: delivery },
  ];
  const total = price === null ? null : Math.round((price + delivery) * 100) / 100;
  const photos = ["preview.png", "photo.jpg"].map((file) => "lithophane/" + ref + "/" + file);
  let saved = false;
  try {
    const surface = relief(g, map);
    const pixel = Buffer.alloc(surface.length * 3);
    for (let i = 0; i < surface.length; i++) {
      const v = brightness(surface[i]);
      pixel[3 * i] = Math.round(25 + 230 * v);
      pixel[3 * i + 1] = Math.round(14 + 218 * v);
      pixel[3 * i + 2] = Math.round(8 + 175 * v);
    }
    const preview = await sharp(pixel, { raw: { width: g.nx + 1, height: g.ny + 1, channels: 3 } })
      .png()
      .toBuffer();
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(join(dir, "preview.png"), preview, { mode: 0o600 });
    await writeFile(join(dir, "photo.jpg"), jpg, { mode: 0o600 });
    await writeFile(join(dir, "tones.bin"), map, { mode: 0o600 });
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
      run("INSERT INTO lithophane_orders(reference,submission,spec,map_hash) VALUES(?,?,?,?)", ref, submission, JSON.stringify(spec), mapHash);
      enqueueTelegram(ref, { kind: "lithophane" });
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

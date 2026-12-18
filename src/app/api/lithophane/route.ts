import { after, NextRequest } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { isAdmin } from "@/lib/admin/auth";
import { settings, folder } from "@/lib/lithophane/server";
import { readSpec, layout, relief, priceFor, shapeNames, cleanCaption } from "@/lib/lithophane/engine";
import { baseGuide } from "@/lib/lithophane/guide";
import { joint } from "@/lib/lithophane/solids";
import { proof } from "@/lib/lithophane/proof";
import { printable } from "@/lib/lithophane/stl";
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
  const part = req.nextUrl.searchParams.get("part") ?? "model";
  if (part === "guide" && g.base)
    return new Response(baseGuide(g), {
      headers: {
        ...headers,
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'",
        "Content-Disposition": 'attachment; filename="PIJILO-' + ref + "-base-" + g.base.stand + 'mm.svg"',
      },
    });
  if (part !== "model" && (part !== "base" || !g.base)) return error("missing", 404);
  const field = relief(g, map);
  const { bytes, chunks } = printable(g, field, part);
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
      "Content-Length": String(bytes),
      "Content-Disposition":
        'attachment; filename="PIJILO-' + ref + "-" + (part === "base" ? "base-" + g.base!.stand : spec.style + "-" + spec.height) + 'mm.stl"',
    },
  });
}

export async function POST(req: NextRequest) {
  if (req.headers.get("x-pijilo") !== "lithophane" || req.headers.get("sec-fetch-site") === "cross-site") return error("origin", 403);
  const config = settings();
  if (!config.open) return error("closed", 503);
  if (!allow("litho:" + ipFrom(req.headers), 12, 3600000)) return error("limit", 429);
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || length > 76 * 1024 * 1024) return error("size", 413);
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
  // The studio preset (the photo ornament is a flat panel) and an optional caption, already drawn into the tone map.
  const preset = get("preset");
  const caption = get("caption").replace(/\s+/g, " ");
  const captionFont = caption ? get("caption_font") || "sans" : "";
  const captionPlace = caption ? get("caption_place") || "bottom" : "";
  if ((preset && preset !== "ornament") || (preset && spec.style !== "flat")) return error("fields");
  if (caption && (Array.from(caption).length > 24 || cleanCaption(caption) !== caption)) return error("fields");
  if (caption && (!["sans", "serif", "script"].includes(captionFont) || !["bottom", "top"].includes(captionPlace))) return error("fields");
  const price = priceFor(config.prices, spec);
  const delivery = config.delivery[area];
  if (get("delivery") !== String(delivery) || get("price") !== String(price ?? "quote")) return error("price", 409);
  const g = layout(spec);
  const input = f.get("tones");
  if (!(input instanceof File) || input.size !== g.cols * g.rows * g.images) return error("photo");
  const map = new Uint8Array(await input.arrayBuffer());
  const files = f.getAll("photo");
  if (files.length !== g.images) return error("photo");
  const sources: Buffer[] = [];
  for (let i = 0; i < files.length; i++) {
    const tones = map.subarray(i * g.cols * g.rows, (i + 1) * g.cols * g.rows);
    if (!tones.some((v) => Math.abs(v - tones[0]) > 3)) return error("flat");
    const jpg = await normalizePhoto(files[i]);
    if (!jpg) return error("photo");
    sources.push(jpg);
  }
  const mapHash = hash(map);
  const submission = createHash("sha256")
    .update(JSON.stringify([spec, mapHash, ...sources.map(hash), name, phone, area, address, notes, price, delivery, locale, preset, caption, captionFont, captionPlace]))
    .digest("hex");
  const existing = () => one<{ reference: string }>("SELECT reference FROM lithophane_orders WHERE submission=?", submission)?.reference;
  const duplicate = existing();
  if (duplicate) return success(duplicate);
  const ref = "LT-" + randomBytes(6).toString("hex").toUpperCase();
  const dir = folder(ref);
  const kind = {
    flat: "ბრტყელი · " + shapeNames[g.shape],
    arc: "რკალი 90°",
    lantern: (g.faceted ? "წახნაგებიანი სანათი · " : "ცილინდრი · ") + g.copies + " სექცია · " + g.images + " ფოტო",
    globe: "სფერო · ხის LED სადგამი",
  }[spec.style];
  const format = (mm: number) => Math.round(mm * 10) / 10;
  const variant = kind + " · " + (g.base ? "Ø " + g.height : (g.copies > 1 ? "Ø " : "") + format(g.span) + " × " + spec.height) + " მმ";
  const fit = g.base && joint(g);
  const details = [
    preset === "ornament" && "საახალწლო სათამაშო ფოტოთი",
    caption &&
      "წარწერა: " +
        caption +
        " · " +
        ({ sans: "თანამედროვე", serif: "კლასიკური", script: "ხელნაწერი" } as Record<string, string>)[captionFont] +
        " შრიფტი · " +
        (captionPlace === "top" ? "ზემოთ" : "ქვემოთ") +
        (g.images > 1 ? " · პირველ ფოტოზე" : "") +
        " (უკვე ჩაჭრილია რელიეფში)",
    "თეთრი PLA · რელიეფი " + g.min + "–" + g.max + " მმ",
    !g.base && "ჩარჩო " + spec.frame + " მმ · განათების გარეშე · მოდელის სიღრმე " + format(g.depth) + " მმ",
    g.style === "arc" && "რკალის სიგრძე " + format(g.width) + " მმ",
    !!g.hole &&
      "ხვრელი Ø " +
        g.hole +
        " მმ · კიდემდე " +
        spec.edge +
        " მმ · ცენტრი ზემოდან " +
        format(g.holeY) +
        " მმ · მარცხნიდან " +
        format(g.holeX) +
        " მმ",
    g.base &&
      fit &&
      [
        (g.base.wood === "oak" ? "მუხა" : "კაკალი") + " Ø " + g.base.stand + " × " + g.base.rise + " მმ · LED ღიობი Ø " + g.base.opening + " მმ",
        "ყელი Ø " +
          format(fit.outer * 2) +
          " × " +
          g.base.neck +
          " მმ · სადგამის ღარი Ø " +
          format(fit.grooveIn * 2) +
          "–" +
          format(fit.grooveOut * 2) +
          " მმ · სიღრმე " +
          fit.seating +
          " მმ",
        "სრული სიმაღლე ≈ " + format(fit.assembled) + " მმ",
      ].join("\n"),
    notes && "კომენტარი: " + notes,
  ]
    .filter(Boolean)
    .join("\n");
  const items = [
    { title: preset === "ornament" ? "საახალწლო სათამაშო" : "ლითოფანი", variant, qty: 1, lineTotal: price },
    { title: "მიწოდება", variant: area, qty: 1, lineTotal: delivery },
  ];
  const total = price === null ? null : Math.round((price + delivery) * 100) / 100;
  const filenames = sources.map((_, i) => (i ? "photo-" + (i + 1) + ".jpg" : "photo.jpg"));
  const photos = ["preview.png", ...filenames].map((file) => "lithophane/" + ref + "/" + file);
  let saved = false;
  try {
    const surface = relief(g, map);
    const { rgba, width, height } = proof(g, surface);
    const preview = await sharp(Buffer.from(rgba.buffer), { raw: { width, height, channels: 4 } })
      .resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#20362f" })
      .png()
      .toBuffer();
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(join(dir, "preview.png"), preview, { mode: 0o600 });
    for (let i = 0; i < sources.length; i++) await writeFile(join(dir, filenames[i]), sources[i], { mode: 0o600 });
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

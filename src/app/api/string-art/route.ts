import { after, NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { adminConfigured, isAdmin } from "@/lib/admin/auth";
import { run } from "@/lib/server/db";
import { allow, ipFrom } from "@/lib/server/rate-limit";
import { validPhone } from "@/lib/order-input";
import { RES, pinCounts, pinStyle, printFits, printPins, printSizes, shapes, sizes, type Shape } from "@/lib/string-art/engine";
import { folder, isReference, stringConfig } from "@/lib/string-art/server";
import { notifyStringArt } from "@/lib/string-art/notify";

export const runtime = "nodejs";
const exec = promisify(execFile);
const privateHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" };
const json = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: privateHeaders });
const fail = (code: string, status = 400) => json({ error: code }, status);
const frameColors = ["ivory", "white", "black", "wood", "silver", "gold"];
// The files an order folder may hold, and how they are served to the signed-in owner.
const served: Record<string, string> = {
  "preview.png": "image/png",
  "photo.jpg": "image/jpeg",
  "instructions.txt": "text/plain; charset=utf-8",
  "frame.stl": "model/stl",
  "frame-1.stl": "model/stl",
  "frame-2.stl": "model/stl",
  "frame-3.stl": "model/stl",
  "frame-4.stl": "model/stl",
  "string-art.gcode.3mf": "application/vnd.ms-package.3dmanufacturing-3dmodel+xml",
  "print.txt": "text/plain; charset=utf-8",
};

/** Owner-only downloads: /api/string-art?ref=SA-…&file=frame.stl */
export async function GET(req: NextRequest) {
  const ref = req.nextUrl.searchParams.get("ref") ?? "",
    file = req.nextUrl.searchParams.get("file") ?? "";
  if (!(await isAdmin()) || !isReference(ref) || !Object.hasOwn(served, file)) return fail("missing", 404);
  try {
    const bytes = await readFile(join(folder(ref), file));
    const download = !file.endsWith(".png") && !file.endsWith(".jpg");
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...privateHeaders,
        "Content-Type": served[file],
        ...(download ? { "Content-Disposition": `attachment; filename="PIJILO-${ref}-${file}"` } : {}),
      },
    });
  } catch {
    return fail("missing", 404);
  }
}

/** A customer's order: the prepared photo, the choices and the contact details. */
export async function POST(req: NextRequest) {
  if (req.headers.get("x-pijilo") !== "string-art" || req.headers.get("sec-fetch-site") === "cross-site") return fail("origin", 403);
  const ip = ipFrom(req.headers);
  // 6 orders an hour per address on the live site (STRING_ORDER_LIMIT overrides it); local testing
  // with `next dev` is not held back.
  const hourly = Number(process.env.STRING_ORDER_LIMIT) || (process.env.NODE_ENV === "production" ? 6 : 1000);
  if (!allow("string-art:" + ip, hourly, 3_600_000)) return fail("limit", 429);
  if (!req.headers.get("content-length") || Number(req.headers.get("content-length")) > 16 * 1024 * 1024) return fail("size", 413);
  if (!adminConfigured()) return fail("closed", 503);
  const f = await req.formData().catch(() => null);
  if (!f) return fail("fields");
  const get = (k: string) => String(f.get(k) ?? "").trim();
  const name = get("name"),
    phone = get("phone"),
    address = get("address"),
    area = get("area"),
    notes = get("notes"),
    locale = get("locale");
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(get("params"));
  } catch {
    return fail("fields");
  }
  // Thread String Art (wound by hand) or printed String Art (the lines themselves printed).
  const kind = p.kind === "print" ? "print" : "thread";
  const shape = String(p.shape),
    size = Number(p.size),
    pins = Number(p.pins),
    density = Number(p.density),
    threadColor = String(p.threadColor),
    frameColor = kind === "print" ? "-" : String(p.frameColor);
  const fits =
    kind === "print"
      ? printSizes.includes(size) &&
        printPins.includes(pins) &&
        shapes.includes(shape as never) &&
        printFits(shape as Shape, size, pins) &&
        ["black", "white"].includes(threadColor)
      : sizes.includes(size) &&
        pinCounts.includes(pins) &&
        shapes.includes(shape as never) &&
        !!pinStyle(shape as Shape, size, pins) &&
        ["black", "white"].includes(threadColor) &&
        frameColors.includes(frameColor);
  if (
    !fits ||
    !name ||
    name.length > 80 ||
    phone.length > 32 ||
    !validPhone(phone) ||
    !address ||
    address.length > 180 ||
    !["tbilisi", "regions"].includes(area) ||
    notes.length > 500 ||
    !["ka", "en", "ru"].includes(locale) ||
    get("confirm") !== "yes" ||
    !shapes.includes(shape as never) ||
    !Number.isInteger(density) ||
    density < 1 ||
    density > 5
  )
    return fail("fields");
  const target = f.get("target"),
    photo = f.get("photo");
  if (!(target instanceof File) || !(photo instanceof File) || target.size > 2_000_000 || photo.size > 8_000_000) return fail("photos");

  const reference = "SA-" + randomBytes(6).toString("hex").toUpperCase();
  const dir = folder(reference);
  try {
    // Re-encode everything: exact size for the darkness map, no metadata on the photo.
    const t = sharp(Buffer.from(await target.arrayBuffer()), { limitInputPixels: RES * RES * 4 });
    const meta = await t.metadata();
    if (meta.width !== RES || meta.height !== RES) throw new Error("target");
    const targetPng = await t.greyscale().png().toBuffer();
    const photoJpg = await sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 48_000_000 })
      .rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toBuffer();
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(join(dir, "target.png"), targetPng, { mode: 0o600 });
    await writeFile(join(dir, "photo.jpg"), photoJpg, { mode: 0o600 });
    await writeFile(
      join(dir, "params.json"),
      JSON.stringify({ kind, shape, size, pins, density, threadColor, frameColor, adjust: p.adjust ?? null }),
    );
  } catch {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    return fail("photos");
  }

  const config = stringConfig();
  const price = (kind === "print" ? config.printPrices : config.prices)[String(size)] ?? null;
  const delivery = config.delivery[area as "tbilisi" | "regions"];
  const now = new Date().toISOString();
  const shapeName = { circle: "წრე", square: "კვადრატი", heart: "გული" }[shape] ?? shape;
  const items = [
    kind === "print"
      ? { title: "ბეჭდვადი String Art", variant: `${size / 10} სმ · ${shapeName} · ${pins} ქინძისთავი · ${threadColor === "white" ? "თეთრი" : "შავი"} PLA`, qty: 1, lineTotal: price }
      : {
          title: "String Art",
          variant: `${size / 10} სმ · ${shapeName} · ${pins} ლურსმანი · ${threadColor === "white" ? "თეთრი" : "შავი"} ძაფი · ჩარჩო ${frameColor}`,
          qty: 1,
          lineTotal: price,
        },
    { title: "მიწოდება", variant: area, qty: 1, lineTotal: delivery },
  ];
  const details = [
    notes,
    area === "tbilisi" ? "თბილისი" : "რეგიონები",
    kind === "print" ? "ფაილები: მზა .gcode.3mf (P2S) და ინსტრუქცია (ადმინში)" : "ფაილები: ჩარჩოს STL და ხვევის ინსტრუქცია (ადმინში)",
  ]
    .filter(Boolean)
    .join("\n");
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
    price === null ? null : Math.round((price + delivery) * 100) / 100,
    Number(price === null),
    JSON.stringify([`string-art/${reference}/photo.jpg`]),
    locale,
  );

  // The frame and the instructions take a few seconds: made after the response, then sent to Telegram.
  after(async () => {
    let summary = null,
      problem = "";
    try {
      const { stdout } = await exec(
        process.execPath,
        [
          "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
          join(/* turbopackIgnore: true */ process.cwd(), "scripts", kind === "print" ? "string-art-print.mjs" : "string-art-mesh.mjs"),
          dir,
          JSON.stringify(
            kind === "print" ? { shape, size, pins, density, threadColor, reference } : { shape, size, pins, density, threadColor, reference },
          ),
        ],
        { timeout: 240_000, maxBuffer: 1_000_000, env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot } },
      );
      summary = JSON.parse(stdout.trim().split("\n").at(-1) ?? "null");
      await writeFile(join(dir, "summary.json"), JSON.stringify(summary));
    } catch (error) {
      problem = String((error as Error).message ?? error).split("\n").find((l) => /Error/.test(l)) ?? "mesh";
      await writeFile(join(dir, "problem.txt"), String((error as Error).message ?? error).slice(0, 4000)).catch(() => {});
      console.error("[string-art] files failed for", reference, problem);
    }
    await notifyStringArt({
      reference,
      kind,
      name,
      phone,
      address,
      area: area as "tbilisi" | "regions",
      notes,
      shape,
      size,
      pins,
      threadColor,
      frameColor,
      price,
      delivery,
      summary,
      problem,
    }).catch(() => {});
  });
  return json({ reference });
}

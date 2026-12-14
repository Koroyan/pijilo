import "server-only";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { site } from "@/config/site";
import { gel } from "@/lib/admin/format";
import { escapeHtml, ownerChat, telegram, telegramConfigured, type Keyboard } from "@/lib/telegram";
import { folder } from "./server";

/**
 * A String Art order reaches the owner's Telegram in three parts, each on its own so one failure never
 * blocks the rest: every detail; the preview with the customer's photo; and the files to make it
 * (the frame STL, in four parts for large frames, plus the winding instructions).
 */

export type StringOrder = {
  reference: string;
  /** Thread String Art (frame + hand winding) or printed String Art (the lines printed). */
  kind: "thread" | "print";
  name: string;
  phone: string;
  address: string;
  area: "tbilisi" | "regions";
  notes: string;
  shape: string;
  size: number;
  pins: number;
  threadColor: string;
  frameColor: string;
  price: number | null;
  delivery: number;
  summary: { lines: number; metres: number; style?: "printed" | "nail"; grams?: number; minutes?: number; parts: number; files: string[]; mm: number[] } | null;
  problem: string;
};

const SHAPE: Record<string, string> = { circle: "წრე", square: "კვადრატი", heart: "გული" };
const FRAME: Record<string, string> = {
  ivory: "სპილოსძვლისფერი",
  white: "თეთრი",
  black: "შავი",
  wood: "ხისფერი",
  silver: "ვერცხლისფერი",
  gold: "ოქროსფერი",
};
const FILE_LIMIT = 49 * 1024 * 1024;

async function attempt(what: string, run: () => Promise<unknown>, tries = 2) {
  for (let i = 1; i <= tries; i++) {
    try {
      await run();
      return true;
    } catch (error) {
      console.error(`[string-art] telegram ${what} (${i}/${tries}):`, (error as Error).message.replace(/bot\d+:[\w-]+/g, "bot…"));
      if (i < tries) await new Promise((r) => setTimeout(r, 4000));
    }
  }
  return false;
}
const sizeOf = (file: string) =>
  stat(file).then(
    (s) => s.size,
    () => 0,
  );

export async function notifyStringArt(o: StringOrder) {
  if (!telegramConfigured()) return;
  const chat = ownerChat();
  const dir = folder(o.reference);
  const admin = site.url.startsWith("https://") ? `${site.url}/admin/requests/${encodeURIComponent(o.reference)}` : null;
  const s = o.summary;
  const print = o.kind === "print";
  const product = print
    ? [
        `🖨 <b>ბეჭდვადი String Art — ახალი შეკვეთა</b>`,
        `№ <code>${escapeHtml(o.reference)}</code>`,
        "",
        `🖼 ${SHAPE[o.shape] ?? o.shape} · ${o.size / 10} სმ · ${o.pins} ქინძისთავი · ძაფის გარეშე, ერთ ნაწილად`,
        s
          ? `➖ ${s.lines} ძაფი · ≈ ${s.grams ?? "?"} გ ${o.threadColor === "white" ? "თეთრი" : "შავი"} PLA · ბეჭდვა ≈ ${Math.floor((s.minutes ?? 0) / 60)} სთ ${(s.minutes ?? 0) % 60} წთ`
          : null,
        "🖨 Bambu Lab P2S · საქშენი 0.4 მმ · Textured PEI",
      ]
    : [
        `🧵 <b>String Art — ახალი შეკვეთა</b>`,
        `№ <code>${escapeHtml(o.reference)}</code>`,
        "",
        `🖼 ${SHAPE[o.shape] ?? o.shape} · ${o.size / 10} სმ · ${o.pins} ლურსმანი${
          s?.style === "nail" ? " — ლითონის, 1.2 × 20 მმ (ჩარჩოს ხვრელებში ჩასარჭობი)" : s ? " — დაბეჭდილი" : ""
        }`,
        s ? `🧵 ${s.lines} ხაზი · ≈ ${s.metres} მ ${o.threadColor === "white" ? "თეთრი" : "შავი"} ძაფი (0.18 მმ)` : null,
        `🎨 ჩარჩო: ${FRAME[o.frameColor] ?? o.frameColor} PLA${s && s.parts > 1 ? ` · ${s.parts} ნაწილად (საკეტებით, წებოთი)` : " · ერთიანი"}`,
      ];
  const text = [
    ...product,
    "",
    `👤 <b>${escapeHtml(o.name)}</b>`,
    `📞 ${escapeHtml(o.phone)}`,
    `📍 ${o.area === "tbilisi" ? "თბილისი" : "რეგიონები"} — ${escapeHtml(o.address)}`,
    o.notes ? `💬 ${escapeHtml(o.notes)}` : null,
    "",
    o.price === null
      ? `💰 ფასი: შეთანხმებით · მიწოდება ${gel(o.delivery)}`
      : `💰 ${gel(o.price)} + მიწოდება ${gel(o.delivery)} = <b>${gel(o.price + o.delivery)}</b>`,
    "💳 გადახდა ჯერ არ მიღებულა — ფასი და ვადა მყიდველს დაუდასტურე.",
    "",
    s
      ? print
        ? "✅ ფაილი ქვემოთაა: string-art.gcode.3mf. გახსენი Bambu Studio-ში და დააჭირე Print plate."
        : "✅ ფაილები ქვემოთაა: ჩარჩოს STL და ხვევის ინსტრუქცია (ლურსმნების რიგი)."
      : `⚠️ ფაილები ვერ მომზადდა${o.problem ? ` (${escapeHtml(o.problem.slice(0, 120))})` : ""} — ფოტო და პარამეტრები ადმინშია.`,
  ]
    .filter((l) => l !== null)
    .join("\n");
  const buttons: Keyboard = admin ? [[{ text: "📂 ადმინში გახსნა", url: admin }]] : [];
  await attempt("details", () =>
    telegram("sendMessage", {
      chat_id: chat,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {}),
    }),
  );

  // The preview and the customer's crop, side by side in one album.
  const pictures = [
    { file: "preview.png", type: "image/png", caption: `№ ${o.reference} · ${print ? "ბეჭდვადი " : ""}String Art ესკიზი` },
    { file: "photo.jpg", type: "image/jpeg", caption: "მყიდველის ფოტო (ჩაჭრილი)" },
  ];
  const present: typeof pictures = [];
  for (const p of pictures) if (await sizeOf(join(/* turbopackIgnore: true */ dir, p.file))) present.push(p);
  if (present.length)
    await attempt("pictures", async () => {
      const form = new FormData();
      form.set("chat_id", chat);
      for (const [i, p] of present.entries())
        form.set(`p${i}`, new File([new Uint8Array(await readFile(join(/* turbopackIgnore: true */ dir, p.file)))], p.file, { type: p.type }));
      if (present.length === 1) {
        form.set("photo", form.get("p0") as File);
        form.delete("p0");
        form.set("caption", present[0].caption);
        return telegram("sendPhoto", form, 90_000);
      }
      form.set("media", JSON.stringify(present.map((p, i) => ({ type: "photo", media: `attach://p${i}`, caption: p.caption }))));
      return telegram("sendMediaGroup", form, 90_000);
    });

  // The files to make it: frame part(s) and the winding instructions, as one document album.
  if (!s) return;
  const docs = [...s.files, print ? "print.txt" : "instructions.txt"];
  const sendable: string[] = [];
  for (const f of docs) {
    const size = await sizeOf(join(/* turbopackIgnore: true */ dir, f));
    if (size && size <= FILE_LIMIT) sendable.push(f);
  }
  if (!sendable.length) return;
  await attempt("files", async () => {
    const form = new FormData();
    form.set("chat_id", chat);
    const named = (f: string) => `PIJILO-${o.reference}-${f}`;
    for (const [i, f] of sendable.entries())
      form.set(
        `d${i}`,
        new File([new Uint8Array(await readFile(join(/* turbopackIgnore: true */ dir, f)))], named(f), {
          type: f.endsWith(".stl") ? "model/stl" : f.endsWith(".3mf") ? "application/vnd.ms-package.3dmanufacturing-3dmodel+xml" : "text/plain",
        }),
      );
    const note = (
      print
        ? [
            `🖨 № ${o.reference} · ${s.mm.slice(0, 2).join(" × ")} მმ · P2S, 0.4 მმ, PLA, Textured PEI`,
            "Bambu Studio → გახსენი → Print plate. პარამეტრები ფაილშია, ნუ შეცვლი.",
          ]
        : [
            `🖨 № ${o.reference} · ${s.mm.slice(0, 2).join(" × ")} მმ`,
            s.parts > 1 ? `${s.parts} ნაწილი: დაბეჭდე ცალ-ცალკე, შეაერთე საკეტებით და დააწებე.` : "ერთიანი ჩარჩო.",
            "ინსტრუქცია: ლურსმანი 0 ზემოთაა, ნომრები საათის ისრით.",
          ]
    ).join("\n");
    if (sendable.length === 1) {
      form.set("document", form.get("d0") as File);
      form.delete("d0");
      form.set("caption", note);
      return telegram("sendDocument", form, 180_000);
    }
    form.set(
      "media",
      JSON.stringify(sendable.map((_, i) => ({ type: "document", media: `attach://d${i}`, ...(i === sendable.length - 1 ? { caption: note } : {}) }))),
    );
    return telegram("sendMediaGroup", form, 180_000);
  });
}

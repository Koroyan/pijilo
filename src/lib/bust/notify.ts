import "server-only";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { site } from "@/config/site";
import { gel } from "@/lib/admin/format";
import { one } from "@/lib/server/db";
import { getDelivery } from "@/lib/server/settings";
import { escapeHtml, ownerChat, telegram, telegramConfigured, type Keyboard } from "@/lib/telegram";
import { orderHeader, requestButtons } from "@/lib/order-categories";
import { folder, type Row } from "./jobs";
import { views, type Base, type Filament, type Slot, type Spec } from "./shared";

/**
 * A placed Custom 3D order reaches the owner's Telegram as three parts, each sent on its own so one
 * failure never blocks the rest:
 *   1. every detail needed to confirm, print and ship (with a button to the admin page);
 *   2. one album: the four approved AI views and the customer's own photos, each captioned;
 *   3. the print-ready STL (millimetres, Z up), named after the order, size and base.
 * Runs after the response (route → after()), so the customer never waits for the upload.
 */

const BASE: Record<Base, string> = {
  museum: "მუზეუმი — დავიწროებული მკერდი, მაღალი მოხვეწილი ფეხი, მრგვალი ძირი, წარწერა წინ",
  classic: "კლასიკა — საფეხურებიანი ოვალი, წარწერა წინა ბრტყელ მხარეზე",
  block: "მინიმალი — მართკუთხა, წარწერა წინა კედელზე",
  heart: "გული — წარწერა გულის ზედაპირზე",
};
const COLOR: Record<Filament, string> = {
  ivory: "სპილოსძვლისფერი",
  white: "თეთრი",
  bronze: "ბრინჯაოსფერი",
  black: "შავი",
  silver: "ვერცხლისფერი",
  gold: "ოქროსფერი",
};
const VIEW: Record<(typeof views)[number], string> = {
  front: "AI ხედი · წინიდან",
  left: "AI ხედი · მარცხენა პროფილი",
  back: "AI ხედი · ზურგიდან",
  right: "AI ხედი · მარჯვენა პროფილი",
};
const SLOT: Record<Slot, string> = {
  front: "წინიდან",
  left: "მარცხენა პროფილი",
  right: "მარჯვენა პროფილი",
  back: "ზურგიდან",
  top: "ზემოდან",
};
const PROBLEM: Record<string, string> = {
  disabled: "AI გამორთულია",
  timeout: "დრო ამოიწურა",
  interrupted: "სერვერი შეჩერდა გენერაციისას",
  mesh_review: "მოდელს ხელით შემოწმება სჭირდება",
  tripo_failed: "Tripo-მ მოდელი ვერ შექმნა",
  asset_host: "მოდელის ჩამოტვირთვა ვერ მოხერხდა",
};
// Bots may upload documents up to 50 MB.
const FILE_LIMIT = 49 * 1024 * 1024;

/**
 * Tells the owner at once when a paid service stops working for lack of credit, so customers are not
 * left failing in silence. At most once an hour per problem (kept in memory; a restart may repeat it).
 */
const alerted = globalThis as unknown as { __bustAlerts?: Map<string, number> };
export async function alertProviderProblem(code: string) {
  const text =
    code === "image_quota"
      ? "⚠️ <b>Custom 3D: OpenAI-ს ბალანსი ამოიწურა</b>\nმყიდველების ბიუსტების ხედები ვერ იქმნება. შეავსე: platform.openai.com → Settings → Billing."
      : code === "tripo_403"
        ? "⚠️ <b>Custom 3D: Tripo-მ უარი თქვა (403)</b>\nსავარაუდოდ API ბალანსი ამოიწურა. შეავსე: developers.tripo3d.ai → Pricing → Add balance."
        : null;
  if (!text || !telegramConfigured()) return;
  const seen = (alerted.__bustAlerts ??= new Map());
  if (Date.now() - (seen.get(code) ?? 0) < 3_600_000) return;
  seen.set(code, Date.now());
  await attempt("provider alert", () => telegram("sendMessage", { chat_id: ownerChat(), text, parse_mode: "HTML" }), 1);
}

export type BustContact = {
  reference: string;
  name: string;
  phone: string;
  address: string;
  area: "tbilisi" | "regions";
  notes: string;
};

async function attempt(what: string, run: () => Promise<unknown>, tries = 2) {
  for (let i = 1; i <= tries; i++) {
    try {
      await run();
      return true;
    } catch (error) {
      console.error(`[bust] telegram ${what} (${i}/${tries}):`, (error as Error).message.replace(/bot\d+:[\w-]+/g, "bot…"));
      if (i < tries) await new Promise((r) => setTimeout(r, 4000));
    }
  }
  return false;
}

const exists = (file: string) =>
  stat(file).then(
    (s) => s.size,
    () => 0,
  );

export async function notifyBustOrder(c: BustContact, attempt: import("../server/request-telegram").SendPart) {
  if (!telegramConfigured()) return;
  const r = one<Row>("SELECT * FROM bust_jobs WHERE reference=?", c.reference);
  if (!r) return;
  const spec: Spec = JSON.parse(r.spec);
  const mm: number[] | null = r.mm ? JSON.parse(r.mm) : null;
  const dir = folder(r.id);
  const chat = ownerChat();
  const delivery = getDelivery()[c.area];
  const ready = r.stage === "ready";
  const admin = site.url.startsWith("https://") ? `${site.url}/admin/requests/${encodeURIComponent(c.reference)}` : null;

  const status = ready
    ? "✅ <b>AI მოდელი მზადაა</b> — საბეჭდი STL ქვემოთაა. ბეჭდვამდე Bambu Studio-ში შეამოწმე მსგავსება, წარწერა და საყრდენები (მხრების ქვეშ)."
    : !spec.automatic
      ? "✋ <b>შეკვეთა AI-ის გარეშე</b> — მოდელი ხელით მოსამზადებელია ფოტოების მიხედვით."
      : `⚠️ <b>ავტომატური მოდელი ვერ დასრულდა</b>${r.problem ? ` (${escapeHtml(PROBLEM[r.problem] ?? r.problem)})` : ""} — მასალა ადმინშია.`;
  const text = [
    ...orderHeader("bust", c.reference),
    "",
    `<b>${spec.count === 2 ? "წყვილის ბიუსტი" : "ბიუსტი"}</b> · ${spec.height / 10} სმ (სადგამით)`,
    mm ? `📐 ${mm.join(" × ")} მმ — სიგანე × სიღრმე × სიმაღლე` : null,
    `🏛 სადგამი: ${BASE[spec.base]}`,
    `🎨 PLA: ${COLOR[spec.color]}`,
    `✍️ წარწერა: ${spec.inscription ? `«${escapeHtml(spec.inscription)}»` : "—"}`,
    spec.instructions ? `📝 სურვილები: ${escapeHtml(spec.instructions)}` : null,
    `📷 ფოტოები: ${spec.slots?.length ? spec.slots.map((s) => SLOT[s]).join(", ") : spec.photos[0]}`,
    "",
    `👤 <b>${escapeHtml(c.name)}</b>`,
    `📞 ${escapeHtml(c.phone)}`,
    `📍 ${c.area === "tbilisi" ? "თბილისი" : "რეგიონები"} — ${escapeHtml(c.address)}`,
    c.notes ? `💬 ${escapeHtml(c.notes)}` : null,
    "",
    r.price === null
      ? `💰 ფასი: შეთანხმებით · მიწოდება ${gel(delivery)}`
      : `💰 ${gel(r.price)} + მიწოდება ${gel(delivery)} = <b>${gel(r.price + delivery)}</b>`,
    "💳 გადახდა ჯერ არ მიღებულა — ფასი და ვადა მყიდველს დაუდასტურე.",
    "",
    status,
  ]
    .filter((l) => l !== null)
    .join("\n");
  const buttons: Keyboard = requestButtons(c.reference, "new", admin);
  await attempt("details", () =>
    telegram("sendMessage", {
      chat_id: chat,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {}),
    }),
  );

  // 2. The approved views (when generated) and the customer's own photos, in one album.
  const files: { path: string; name: string; type: string; caption: string }[] = [];
  if (r.completed >= 4)
    for (const v of views) files.push({ path: join(dir, `0-${v}.png`), name: `${v}.png`, type: "image/png", caption: VIEW[v] });
  for (let k = 0; k < spec.photos[0]; k++) {
    const slot = spec.slots?.[k];
    files.push({
      path: join(dir, `0-ref-${k}.jpg`),
      name: `photo-${k + 1}.jpg`,
      type: "image/jpeg",
      caption: "მყიდველის ფოტო" + (slot ? ` · ${SLOT[slot]}` : ""),
    });
  }
  const album: typeof files = [];
  for (const f of files.slice(0, 10)) if (await exists(f.path)) album.push(f);
  if (album.length)
    await attempt("photos", async () => {
      const form = new FormData();
      form.set("chat_id", chat);
      for (const [i, f] of album.entries()) form.set(`p${i}`, new File([new Uint8Array(await readFile(f.path))], f.name, { type: f.type }));
      if (album.length === 1) {
        form.set("photo", form.get("p0") as File);
        form.delete("p0");
        form.set("caption", `🗿 № ${c.reference} · ${album[0].caption}\n#ბიუსტი #შეკვეთა`);
        return telegram("sendPhoto", form, 90_000);
      }
      form.set(
        "media",
        JSON.stringify(
          album.map((f, i) => ({ type: "photo", media: `attach://p${i}`, caption: i === 0 ? `🗿 № ${c.reference} · ${f.caption}\n#ბიუსტი #შეკვეთა` : f.caption })),
        ),
      );
      return telegram("sendMediaGroup", form, 90_000);
    });

  // 3. The print-ready STL.
  if (!ready) return;
  const stl = join(dir, "print.stl");
  const size = await exists(stl);
  if (!size) return;
  const label = `${spec.height}mm-${spec.base}`;
  if (size > FILE_LIMIT) {
    await attempt("stl note", () =>
      telegram("sendMessage", {
        chat_id: chat,
        text: `🖨 STL (${(size / 1048576).toFixed(1)} მბ) Telegram-ის ლიმიტზე დიდია — ჩამოტვირთე ადმინიდან. № <code>${escapeHtml(c.reference)}</code>`,
        parse_mode: "HTML",
      }),
    );
    return;
  }
  await attempt("stl", async () => {
    const form = new FormData();
    form.set("chat_id", chat);
    form.set("document", new File([new Uint8Array(await readFile(stl))], `PIJILO-${c.reference}-${label}.stl`, { type: "model/stl" }));
    form.set(
      "caption",
      [
        `🖨 საბეჭდი STL · № ${c.reference}`,
        mm ? `${mm.join(" × ")} მმ · მილიმეტრებში, Z ზემოთ` : "მილიმეტრებში, Z ზემოთ",
        `${COLOR[spec.color]} PLA · ${spec.height / 10} სმ`,
        "Bambu Studio: შეამოწმე საყრდენები, წარწერა და ფენები ბეჭდვამდე.",
      ].join("\n"),
    );
    return telegram("sendDocument", form, 180_000);
  });
}

import "server-only";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { getDelivery } from "@/lib/server/settings";
import { uploadsDir } from "@/lib/server/db";
import { adminConfigured } from "@/lib/admin/auth";
import { zip } from "@/lib/server/zip";
import { paintProject, bambuProject } from "./bambu";
import { projection, type ShadowModel } from "./shadow";
import { screwSpacing } from "./wall-mesh";
import { lampExtras,lampJob,lampProject } from "./lamp-print";
import { frontPalettes } from "./wall-front";
import { heroColors, heroGrid, heroSpread } from "./hero-lamp";
import { isLive, livePicks, liveSlots, type LiveModel } from "./live";
import { inkNames, liveExtras, liveJob, livePreview, liveProject } from "./live-print";
import { isMirror, mirrorPicks, mirrorSlots, type MirrorModel } from "./mirror";
import { mirrorExtras, mirrorJob, mirrorParts, mirrorPreview, mirrorProject } from "./mirror-print";
import { invisibleAngles, invisibleLayers, isInvisible, type InvisibleModel } from "./invisible";
import { invisiblePreview, invisibleProject, invisibleTest, testPatches } from "./invisible-print";
import {
  priceKeys,
  dualParts,
  dualPackage,
  dualView,
  dualNote,
  paintRelief,
  paintTexture,
  paintNote,
  paintCsv,
  paintHeight,
  paintRows,
  topoNote,
  topoCoords,
  topoHeight,
  topoLayers,
  type DualMesh,
  type PaintModel,
  type PrintSpec,
  type PrintModel,
} from "./model";

const exec = promisify(execFile);
// Map builds run one at a time (each is a short Node process with its own WebAssembly heap).
let queue: Promise<unknown> = Promise.resolve();
type TopoSolids = { parts: { name: string; filament: number; stl: Buffer }[]; terrain: Buffer; heart: Buffer | null };

/** The relief map's printed parts, built in scripts/topo-build.mjs from the order's spec and relief layers. */
function topoSolids(spec: PrintSpec, ids: Uint8Array): Promise<TopoSolids> {
  const job = queue.then(async () => {
    const dir = join(tmpdir(), "pijilo-topo-" + randomBytes(8).toString("hex"));
    try {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "spec.json"), JSON.stringify(spec));
      await writeFile(join(dir, "field.bin"), ids);
      await exec(
        process.execPath,
        [
          "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
          "--disable-warning=ExperimentalWarning",
          join(/* turbopackIgnore: true */ process.cwd(), "scripts", "topo-build.mjs"),
          dir,
        ],
        {
          cwd: process.cwd(),
          timeout: 180000,
          maxBuffer: 1024 * 1024,
          env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
        },
      );
      const info = JSON.parse(await readFile(join(dir, "model.json"), "utf8")) as { parts: { file: string; name: string; filament: number }[]; heart: boolean };
      const parts = await Promise.all(info.parts.map(async (p) => ({ name: p.name, filament: p.filament, stl: await readFile(join(dir, p.file)) })));
      return { parts, terrain: await readFile(join(dir, "terrain.stl")), heart: info.heart ? await readFile(join(dir, "heart.stl")) : null };
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });
  queue = job.catch(() => {});
  return job;
}

export const folder = (reference: string) => join(/* turbopackIgnore: true */ uploadsDir, "print-lab", reference);

/** Prices in GEL from PRINTLAB_PRICE_DUAL_<width>, PRINTLAB_PRICE_PAINT_<size> and PRINTLAB_PRICE_TOPO_<size>. Blank means "on request". */
export function settings() {
  const prices: Record<string, number | null> = {};
  for (const key of priceKeys) {
    const value = Number(process.env["PRINTLAB_PRICE_" + key.replace("-", "_").toUpperCase()] || NaN);
    prices[key] = Number.isFinite(value) && value >= 0.01 && value <= 99999 ? Math.round(value * 100) / 100 : null;
  }
  return { prices, delivery: getDelivery(), open: adminConfigured() };
}

const buffer = (u: Uint8Array) => Buffer.from(u.buffer, u.byteOffset, u.byteLength);
const text = (s: string) => Buffer.from("﻿" + s, "utf8");
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Both angular views side by side, as the panel would look from −45° and +45°. Seen at 45° the 24 : 17 panel is
 * foreshortened to a square, which is why each photo is cropped square.
 */
export async function dualViews(g: DualMesh) {
  const W = 1440,
    H = 730,
    height = 560,
    width = Math.round((height * g.w * Math.SQRT1_2) / g.h);
  const k = Math.ceil(width / g.n);
  const sides = await Promise.all(
    ([0, 1] as const).map((side) => {
      const v = dualView(g, side, k);
      return sharp(Buffer.from(v.rgba.buffer), { raw: { width: v.width, height: v.height, channels: 4 } })
        .resize(width, height, { fit: "fill", kernel: "cubic" })
        .png()
        .toBuffer();
    }),
  );
  const top = Math.round(330 - height / 2);
  const label = (x: number, s: string, size: number, color: string, y: number, weight = 650) =>
    `<text x="${x}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="middle">${escape(s)}</text>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">` +
    label(370, "A    /    −45°", 22, "#fff7e9", 655) +
    label(1070, "B    /    +45°", 22, "#fff7e9", 655) +
    label(720, "PIJILO     /     DUAL PORTRAIT     ·     SIMULATION     ·     " + g.w + " × " + g.h + " mm", 16, "#bed3c4", 702, 600) +
    "</svg>";
  return sharp({ create: { width: W, height: H, channels: 3, background: "#153932" } })
    .composite([
      { input: sides[0], left: Math.round(370 - width / 2), top },
      { input: sides[1], left: Math.round(1070 - width / 2), top },
      { input: Buffer.from(svg), left: 0, top: 0 },
    ])
    .png()
    .toBuffer();
}

/** The simulated colours of the full print, 6 px per millimetre (nearest-neighbour for the test strip). */
export async function paintPreview(g: PaintModel, scale = 6) {
  // A map reads as terrain only with light and shadow; what an outline cuts away shows as white.
  const t = paintTexture(g, g.r.top, !!g.map);
  return sharp(Buffer.from(t.rgba.buffer), { raw: { width: t.width, height: t.height, channels: 4 } })
    .resize(Math.round(g.w * scale), Math.round(g.h * scale), { fit: "fill", kernel: g.strip ? "nearest" : "lanczos3" })
    .flatten({ background: "#ffffff" })
    .png()
    .toBuffer();
}

/** Everything the printer needs, as one ZIP: models, a preview and the Georgian instructions. A map needs its spec. */
export async function shadowPreview(g: ShadowModel) {
  const { w, h, rgba } = projection(g, 16);
  return sharp(Buffer.from(rgba.buffer), { raw: { width: w, height: h, channels: 4 } })
    .extend({ top: 32, bottom: 32, left: 32, right: 32, background: "#080609" }).png().toBuffer();
}

function lampGuide(m: ShadowModel, reference: string) {
  if (m.lamp.mount === "hero") {
    const g = heroGrid(m.lamp);
    return [
      "PIJILO · სილუეტის სანათი " + reference,
      ...describe(m).details,
      "",
      "გახსენი 00-…-All.3mf Bambu Studio-ში როგორც პროექტი. ფირფიტები უკვე დალაგებულია, 100% მასშტაბით. ცალკეული STL/3MF მხოლოდ სათადარიგოა.",
      ...(m.lamp.inside === "number" || !m.lamp.inside ? [
        "საქშენი 0.4 მმ · ფენა 0.2 მმ · საყრდენების გარეშე. AMS 1 — შავი გაუმჭვირვალე PLA, AMS 2 — თეთრი PLA (ნომერი და ამრეკლი თავსახური).",
        "AMS-ის გარეშე: 05-Base.stl შავით დაბეჭდე, 05-Number.stl და 06 — თეთრით, ცალკე. ნომერი ფუძის ქვედა ნახევარში, ცენტრში მიაწებე, ღეროს ქვემოთ.",
      ] : [
        "საქშენი 0.4 მმ · ფენა 0.2 მმ · საყრდენების გარეშე. AMS ბუდეები · " + heroColors(m.lamp).map((c, i) => (i + 1) + " " + c).join(" · ") + ". 1 — შავი გაუმჭვირვალე PLA (კორპუსი და სურათის მუქი ფერი).",
        "05 ფუძე ერთი მრავალფერიანი ობიექტია: სურათი 0.8 მმ-ით ამოწეულია, ფერები ცალ-ცალკე ნაწილებადაა (05-Picture-AMS2…4). STL-ით ბეჭდვისას ყველა 05 ფაილი ერთად შემოიტანე, ერთ ობიექტად. 06 თავსახური — ყველაზე ღია ფერით (AMS 4).",
      ]),
      "01–04 პანელები ბრტყლად იბეჭდება. საბეჭდ მაგიდასთან შეხებული გლუვი მხარე ყოველთვის შიგნით, LED-ისკენ მიაბრუნე, თორემ სილუეტი სარკისებრად შემობრუნდება.",
      "პანელის სწორი ქვედა ზოლი (" + g.foot + " მმ) 05 ფუძეზე დგება, ქიმის გარე მხარეს. 01 და 03 გრძელი გვერდებია (" + g.H + " მმ) და მთელ სიმაღლეს ფარავს; 02 (ზედა) და 04 (ქვედა) მათ შორის ჯდება.",
      "ოთახიდან რომ უყურებ: 01 მარჯვნივაა, 02 ზემოთ, 03 მარცხნივ, 04 ქვემოთ. უჯრის საკიდების ვიწრო ბოლოები ზემოთაა.",
      "LED: ერთი " + m.lamp.led + " მმ-იანი ფართოკუთხიანი (straw-hat) LED. ფეხები ღეროს Ø" + (2 * g.bore).toFixed(1) + " მმ არხში ჩაუშვი, ქუდით ოთახისკენ, ფლანეცი ღეროს წვერზე დადე.",
      "სადენი ღეროს შიგნით 07 უჯრაში ჩადის. წრედი: 2×AA ბუდე → KCD11 ჩამრთველი → LED (2×AA-ით 8 მმ straw-hat LED-ს რეზისტორი არ სჭირდება; 5 V-ზე ~15 Ω, 0.5 W).",
      "07 უჯრა კედლის მხრით დაბეჭდე, 08 სახურავი ბრტყლად. KCD11 ჩამრთველი (15 × 10 მმ) გარედან ჩააჭედე უჯრის ქვედა კედლის ხვრელში. 2×AA ბუდე 05 ფუძის ქვედა მხარეს, ლუქის პირდაპირ, ორმხრივი ლენტით ან ცხელი წებოთი მიამაგრე, ელემენტებით კედლისკენ.",
      "05 ფუძე 07 უჯრაზე დააწებე (გვერდები ერთმანეთს ემთხვევა, ჩამრთველი ქვემოთაა). ელემენტების გამოსაცვლელად სანათი კედლიდან აწიე და 08 სახურავი უკანა მხრიდან ამოიღე — კედელი მას დახურულს აჩერებს.",
      "06 ამრეკლი თავსახური LED-ს ზემოდან გადააცვი, ღია მხრით კედლისკენ: ქუდზე წებოს წვეთით მიამაგრე ცენტრში ისე, რომ ღეროსა და თავსახურს შორის ყველგან ~0.5 მმ ღრეჩო დარჩეს — სინათლე სწორედ ამ რგოლიდან გამოდის კედლისკენ.",
      "ჯერ დროებით (ლენტით) აწყვე და ბნელ ოთახში შეამოწმე. შემდეგ პანელები ფუძესა და ერთმანეთს კუთხეებში მიაწებე.",
      "კედელზე ორი ხრახნი " + Math.round(g.W - 28) + " მმ-ის დაშორებით, ერთ სიმაღლეზე (07 უჯრის ზედა კუთხეებშია, ხრახნის თავი კედლიდან ~4 მმ-ით გამოწიე). ჩრდილი სანათის გარშემო დაახლოებით " + [g.W, g.H].map((v) => Math.round(v * heroSpread / 10)).join(" × ") + " სმ-ზე იშლება.",
      "Projection.png მიახლოებითი ესკიზია. LED-ის ზომა და სიკაშკაშე ცვლის კიდეების სიმკვეთრეს, განსაკუთრებით შორს.",
    ].join("\n");
  }
  if (m.lamp.mount === "wall") return [
    "PIJILO · კედლის სანათი " + reference,
    ...describe(m).details,
    "",
    "გახსენი 00-…-All.3mf Bambu Studio-ში როგორც პროექტი. დაბეჭდე ყველა ფირფიტა ერთხელ, 100% მასშტაბით. ცალკეული ფაილები მხოლოდ სათადარიგოა.",
    "საქშენი 0.4 მმ · ფენა 0.2 მმ. არ შეცვალო დეტალების ორიენტაცია.",
    ...(m.lamp.front ? [
      "AMS ბუდეები · " + frontPalettes[m.lamp.front.palette].map((c,i)=>(i+1)+" "+c).join(" · "),
      "01–07 გამოიყენებს პირველ მუქ ფერს. 08 ერთი მრავალფერიანი დეტალია. თუ STL-ით ბეჭდავ, 08-Photo-AMS ფაილები ერთად შემოიტანე, ერთ ობიექტად.",
      "LED-ის ჩასმის შემდეგ 07 ჩარჩო 06 საფარს გარედან მიაწებე, სადენის ღიობი ქვემოთ, ჩაღრმავება ოთახისკენ. LED-ისთვის სივრცე 12 მმ-ია, ბუდის რგოლი 1.2 მმ-ს იკავებს.",
      "სადენი ქვედა 10 × 6 მმ ღიობიდან გაატარე. 08 სურათი ჩარჩოს შიდა საფეხურზე მოარგე და კიდეებზე დააფიქსირე. სურათს შუაში გახვრეტა არ სჭირდება.",
    ] : ["გვერდები და უკანა ფირფიტა მუქი გაუმჭვირვალე მასალით დაბეჭდე, 06 — ნახევრად გამჭვირვალე თეთრით."]),
    "კედელს ოთახიდან უყურებ. 01 მარჯვნივაა, 02 ზემოთ, 03 მარცხნივ, 04 ქვემოთ. ოთხივე პანელის ის მხარე, რომელიც საბეჭდ მაგიდას ეხებოდა, შიგნით მიაბრუნე.",
    "პანელის ფართო უწყვეტი ზოლი წინა საფართან უნდა იყოს, ვიწრო ზოლი — კედელთან. საბეჭდ მაგიდაზე +X მიმართულება 01-ზე ზემოთაა, 02-ზე მარცხნივ, 03-ზე ქვემოთ, 04-ზე მარჯვნივ.",
    "05 უკანა ფირფიტაა. საკიდების ვიწრო ბოლოები ზემოთ მიმართე. ცენტრებს შორის " + screwSpacing(m.w) + " მმ. შესასვლელი Ø9.5 მმ, ღარი 4.5 მმ. გამოიყენე კედლისთვის შესაფერისი სამაგრები.",
    "06 წინა საფარია, რგოლით ოთახისკენ. გარედან ჩასვი ერთი მზა, დაბალი სიმძლავრის, ფართოკუთხიანი LED. მიმართე კედლისკენ, ნათების ცენტრი საფარის შიდა ზედაპირიდან 1 მმ-ზე.",
    "ჯერ დროებით შეკარი და გამოცადე ბნელ ოთახში. შეამოწმე კიდეების განათება და პანელების მიმდევრობა. შემდეგ შეაწებე დახრილი კიდეები და ფირფიტები მასალისთვის შესაფერისი წებოთი.",
    "დაკიდებამდე შეამოწმე სიმტკიცე. LED, კვების წყარო და კედლის სამაგრები ცალკეა. არ გამოიყენო ღია ალი ან ცხელი ნათურა.",
    "Projection.png მიახლოებითი ესკიზია. სინათლის წყაროს ზომა, კუთხე და პოზიცია ცვლის ჩრდილის სიმკვეთრეს.",
  ].join("\n");
  return [
    "PIJILO · Shadow Lamp " + reference,
    ...describe(m).details,
    "",
    "00-…-All.3mf მოიცავს ორივე დეტალს. სხვა საბეჭდი ფაილები მხოლოდ სათადარიგოა.",
    "01 — ფოტო პანელი · 02 — კორპუსი. დაბეჭდე თითო ცალი ცალ-ცალკე, 100% მასშტაბით.",
    "შავი, გაუმჭვირვალე PLA · საქშენი 0.4 მმ · ფენა 0.2 მმ · საყრდენების გარეშე.",
    "პანელს არ შეუცვალო ორიენტაცია. ხვრელები სინათლის მიმართულებითაა დახრილი. გადაამოწმე სლაისერში და გაასუფთავე ძაფები.",
    "კორპუსი უკანა კედლით დადე მაგიდაზე, დიდი ღიობით ზემოთ. ბეჭდვის შემდეგ პატარა ხვრელი ქვედა მხარეს უნდა იყოს.",
    "უკნიდან ჩასვი მზა, დაბალი სიმძლავრის, ფართოკუთხიანი ერთი LED. ნათების ცენტრი შიდა კედლიდან დაახლოებით 1 მმ-ით შიგნით უნდა იყოს.",
    "ელექტრონიკა კომპლექტში არ შედის. არ გამოიყენო ღია ალი ან ცხელი ნათურა.",
    "პანელის მაგიდასთან შეხებული მხარე მიაბრუნე LED-ისკენ, ფართო კიდე ქვემოთ. ჩასვი ჩარჩოს ღარში და კიდეებზე დააფიქსირე.",
    "მიმართე ღია ფერის კედლისკენ ბნელ ოთახში. მანძილი გაზომე პანელიდან. მკვეთრი გამოსახულებისთვის გამოიყენე პატარა წერტილოვანი წყარო.",
    "თუ ზედა ნაწილი სუსტია, შეამოწმე LED-ის პოზიცია და გაშლის კუთხე. ესკიზი მიახლოებითია.",
  ].join("\n");
}

const colourNames: Record<string, string> = { white: "თეთრი", black: "შავი", navy: "მუქი ლურჯი", red: "წითელი", green: "მწვანე", wood: "ხის ფერი", sage: "ზეთისხილისფერი" };
const paletteNames: Record<string, string> = { sunset: "მზის ჩასვლა", ocean: "ოკეანე", berry: "კენკრა", studio: "სტუდია" };
const toneNames = ["ღია (ფონი)", "ღია ტონი", "მუქი ტონი", "შავი"];

function liveGuide(m: LiveModel, reference: string) {
  const slots = liveSlots(m.spec), inks = inkNames(m).join(" + ");
  const ams = slots.names ? slots.names.map((n, i) => (i + 1) + " " + colourNames[n]) : slots.colors.map((c, i) => (i + 1) + " " + toneNames[i] + " " + c);
  return [
    "PIJILO · ცოცხალი ფოტო " + reference,
    ...describe(m).details,
    "",
    "გახსენი 00-…-All.3mf Bambu Studio-ში როგორც პროექტი. ფირფიტები უკვე დალაგებულია, 100% მასშტაბით. ცალკეული STL/3MF მხოლოდ სათადარიგოა.",
    "საქშენი 0.4 მმ · ფენა 0.2 მმ · საყრდენების გარეშე. AMS ბუდეები · " + ams.join(" · ") + ".",
    "01 ჩარჩო ერთი მრავალფერიანი ობიექტია: ფუძე (01-Base), სურათი ზედა 0.4 მმ-ში (01-Paper + " + inks + "), არშია სურათის ირგვლივ (01-Border) და ორი რელსი (01-Rails). STL-ით ბეჭდვისას ყველა 01-* ფაილი ერთად შემოიტანე, ერთ ობიექტად, თითოეულს თავისი ფერი. ორიენტაცია არ შეცვალო.",
    "02 ცხაური — შავი, ბრტყლად. ჭრილები 0.6 მმ-იანია: პირველი ფენა კარგად გაასწორე, ელეფანტის ფეხის კომპენსაცია (0.15 მმ) დატოვე. ბეჭდვის შემდეგ შუქზე გახედე — ყველა ჭრილი ბოლომდე ღია უნდა იყოს.",
    "აწყობა: 02 ცხაური ჩარჩოზე დადე რელსებს შორის, ჭრილები ვერტიკალურად, თითის ჩასავლებები მარცხნივ და მარჯვნივ. 03 და 04 ზოლები რელსებზე დააწებე (ზედა და ქვედა), გარე კიდეებით ერთ ხაზზე: ზოლის შიდა კიდე ცხაურის კიდეს " + m.lip + " მმ-ით ფარავს. წებო ცხაურს არ უნდა მოხვდეს — ის თავისუფლად უნდა სრიალებდეს.",
    "05 სადგამი: ჩარჩოს ქვედა კიდე ღარში ჩადე, ჩარჩო 12°-ით უკან გადაიხრება.",
    "შემოწმება: ცხაური ნელა გადასწიე — სურათი ყოველ " + m.period.toFixed(1) + " მმ-ზე სრულ ციკლს გადის (" + m.n + " კადრი). თუ კადრები ერთმანეთში ირევა, ცხაური სურათს არ ეკვრის: ზოლები უფრო დაბლა დააწებე ან ცხაური გაასწორე.",
    ...(m.spec.colors === 4 ? ["4 ფერი: ფერის ცვლა მხოლოდ სურათის ორ ზედა ფენაზეა (0.4 მმ), ამიტომ ნარჩენი ფილამენტი ცოტაა. ფონის ფერი ფუძესაც აკეთებს."] : []),
    "Preview.png: ზემოთ დაწნული სურათი, ქვემოთ — თითოეული კადრი ცალკე, ისე, როგორც ჭრილებში ჩანს.",
  ].join("\n");
}

function invisibleGuide(m: InvisibleModel, reference: string) {
  const L = invisibleLayers;
  return [
    "PIJILO · უხილავი ფოტო " + reference,
    ...describe(m).details,
    "",
    "ფილამენტი: გამჭვირვალე PLA, საღებავის გარეშე (Clear / Transparent / Natural). ფერადი ან მქრქალი PLA არ გამოდგება: სინათლე უნდა გაიაროს.",
    "გახსენი 00-…-All.3mf Bambu Studio-ში როგორც პროექტი და დაბეჭდე როგორც არის: ფენა " + L.height + " მმ, " + m.layers + " ფენა (" + m.thickness + " მმ), შევსება 100% „Aligned Rectilinear“ — ყველა ფენის ხაზები ერთი მიმართულებითაა. ეს არის მთელი ხრიკი: ჩვეულებრივი პარამეტრებით (ხაზები ყოველ ფენაზე 90°-ით ბრუნავს) სურათი ქრება.",
    "სურათი მოდიფიკატორებშია (Lines 15°/22.5°/30°/45°): " + L.image + " შუა ფენაში თითოეული უბნის ხაზები თავისი კუთხითაა. ქვედა " + L.bottom + " და ზედა " + L.top + " ფენა ყველგან 0°-ზეა, ამიტომ ზედაპირი ერთნაირი ჩანს. მოდიფიკატორებს ნუ წაშლი და პარამეტრებს ნუ შეცვლი.",
    "სიჩქარე: შევსება შაბლონის 270 მმ/წმ-ით. რაც უფრო სწრაფად იბეჭდება, მით უფრო ძლიერია ეფექტი (Roper et al., Cambridge, 2022). პირველი ფენა ნელია და ეს არ უშლის.",
    "შემოწმება: ტელეფონზე გახსენი სრულიად თეთრი ეკრანი (მაქსიმალური სიკაშკაშით), ბარათი დადე და ზემოდან პოლარიზებული ფილტრით ან სათვალით შეხედე. ფილტრი ან ბარათი ნელა მოაბრუნე, სანამ ფონი არ გაშავდება — მაშინ სურათი ყველაზე კაშკაშაა. 45°-ით მობრუნებისას სურათი ნეგატივად იქცევა.",
    "ტესტის ზოლი (Test-Strip.3mf, 74 × 16 მმ): ერთხელ დაბეჭდე ახალ ფილამენტზე. ხუთ კვადრატში მარცხნიდან " + testPatches.join(", ") + " ფენაა 45°-ზე. თუ " + L.image + "-ფენიანი (მესამე) კვადრატი მკრთალი/ნაცრისფერია, ფილამენტი სუსტად პოლარიზდება — სცადე უფრო ცივი საქშენი (200–205°C) ან სხვა გამჭვირვალე PLA. მითხარი შედეგი და ფენების რაოდენობას შევცვლი.",
    "კომპლექტში ჩადე წრფივი პოლარიზაციის ფილტრის (linear polarizer film) 2 ნაჭერი, ბარათის ზომაზე: ერთი სანახავად, მეორე ბარათის ქვეშ დასადებად, თუ ტელეფონის ეკრანი ფონს ბოლომდე არ აშავებს (ზოგი ტელეფონის შუქი 45°-ზეა პოლარიზებული). ორივე ერთი ფურცლიდან, ერთი მიმართულებით მოჭერი, კიდეები ფურცლის კიდეების პარალელურად. შემოწმება: ერთი მეორეზე 90°-ით მობრუნებული უნდა გაშავდეს. ქვედა ნაჭერი ბარათის კიდეებს გაუსწორე. პოლარიზებული მზის სათვალეც მუშაობს.",
    "Preview.png: მარცხნივ ბარათი ჩვეულებრივ შუქზე, მარჯვნივ ტელეფონზე ფილტრით.",
  ].join("\n");
}

function mirrorGuide(m: MirrorModel, reference: string) {
  const slots = mirrorSlots(m.spec);
  return [
    "PIJILO · სარკის პორტრეტი " + reference,
    ...describe(m).details,
    "",
    "გახსენი 00-…-All.3mf Bambu Studio-ში როგორც პროექტი: ერთი ფირფიტა, 100% მასშტაბით. ცალკეული STL/3MF მხოლოდ სათადარიგოა.",
    "საქშენი 0.4 მმ · ფენა 0.2 მმ · საყრდენების გარეშე. AMS ბუდეები · " + slots.colors.map((c, i) => (i + 1) + " " + toneNames[i] + " " + c).join(" · ") + ".",
    "01 ფირფიტა ერთი მრავალფერიანი ობიექტია: ფუძე (01-Base), სურათი ზედა 0.4 მმ-ში (" + mirrorParts.join(" + ") + ") და სარკის ბუდე (01-Socket, შავი). STL-ით ბეჭდვისას ყველა 01-* ფაილი ერთად შემოიტანე, ერთ ობიექტად, თითოეულს თავისი ფერი.",
    "სარკე (ცალკე იყიდება): ცილინდრული სარკე, გარე დიამეტრი " + m.spec.size + " მმ, სიმაღლე მინიმუმ " + m.mirrorHeight + " მმ, გლუვი სარკისებური ზედაპირით (anamorphic cylinder mirror ან სარკისებრად გაპრიალებული უჟანგავი ფოლადის/ქრომის მილი). სარკის ფირით შემოხვეული მილი მხოლოდ სრულიად გლუვად გადაკრული გამოდგება: ყოველი ნაკეცი სურათს ამახინჯებს.",
    "ბუდის შიდა დიამეტრი " + (2 * m.socketInner).toFixed(1) + " მმ-ია: ეტევა " + m.spec.size + "–" + +(2 * m.socketInner - .2).toFixed(1) + " მმ-იანი სარკე (" + (m.spec.size === 50 ? "2 ინჩიანი, 50.8 მმ მილიც" : "მაგ. 40 ან 41 მმ") + "). სარკე ვერტიკალურად ჩადე; თუ თამაშობს, ძირზე ლენტი შემოახვიე ან ორმხრივი წებოვანი ლენტით დაამაგრე.",
    "შემოწმება: ფირფიტის წინ დადექი, სარკიდან დაახლოებით 40 სმ-ში, და ზემოდან დაახლოებით 40°-ით ჩაიხედე. სარკეში პორტრეტი სწორად უნდა ჩანდეს. ფირფიტაზე კი გაწელილი რკალია, ასეც უნდა იყოს.",
    "Preview.png: მარცხნივ ფირფიტა, როგორც დაიბეჭდება, მარჯვნივ ის, რასაც სარკე აჩვენებს.",
  ].join("\n");
}

export async function printFiles(model: PrintModel, reference = "", spec?: PrintSpec) {
  const prefix = "PIJILO-" + (reference ? reference + "-" : "");
  if (isInvisible(model)) {
    const project = invisibleProject(model, reference);
    return {
      name: prefix + "Invisible-Photo.zip",
      data: zip([
        { name: "00-" + project.name, data: project.data },
        { name: "01-Card.stl", data: Buffer.from(project.stl) },
        { name: "Test-Strip.3mf", data: invisibleTest() },
        { name: "Preview.png", data: await invisiblePreview(model) },
        { name: "PIJILO-KA.txt", data: text(invisibleGuide(model, reference)) },
      ]),
    };
  }
  if (isMirror(model)) {
    const job = mirrorJob(model), project = mirrorProject(model, reference, job);
    return {
      name: prefix + "Mirror-Portrait-" + model.spec.size + ".zip",
      data: zip([
        { name: "00-" + project.name, data: project.data },
        ...mirrorExtras(job),
        { name: "Preview.png", data: await mirrorPreview(model) },
        { name: "PIJILO-KA.txt", data: text(mirrorGuide(model, reference)) },
      ]),
    };
  }
  if (isLive(model)) {
    const job = liveJob(model), project = liveProject(model, reference, job);
    return {
      name: prefix + "Living-Photo-" + model.spec.size + "-" + model.n + ".zip",
      data: zip([
        { name: "00-" + project.name, data: project.data },
        ...liveExtras(job),
        { name: "Preview.png", data: await livePreview(model) },
        { name: "PIJILO-KA.txt", data: text(liveGuide(model, reference)) },
      ]),
    };
  }
  if ("lamp" in model) {
    const job=lampJob(model);
    const project=lampProject(model,reference,job);
    return {
      name: prefix + (model.lamp.mount==="hero"?"Silhouette-Lamp-":model.lamp.mount==="wall"?"Wall-Lamp-":"Shadow-Lamp-") + model.lamp.size + ".zip",
      data: zip([
        { name:"00-"+project.name, data:project.data },
        ...await lampExtras(model,job),
        { name: "Projection.png", data: await shadowPreview(model) },
        { name: "PIJILO-KA.txt", data: text(lampGuide(model, reference)) },
      ]),
    };
  }
  if ("left" in model) {
    const [white, black] = dualParts(model);
    const pkg = dualPackage(white, black);
    const threeMF = zip(Object.entries(pkg).map(([name, s]) => ({ name, data: Buffer.from(s, "utf8") })));
    return {
      name: prefix + "Dual-" + model.w + "x" + model.h + "-" + model.n + ".zip",
      data: zip([
        { name: "Dual-Portrait.3mf", data: threeMF },
        { name: "Views.png", data: await dualViews(model) },
        { name: "01-WHITE-Base.stl", data: buffer(white) },
        { name: "02-BLACK-Ridges.stl", data: buffer(black) },
        { name: "PIJILO-KA.txt", data: text(dualNote(model, reference)) },
      ]),
    };
  }
  if (model.map) {
    if (!spec) throw Error("spec");
    const solids = await topoSolids(spec, model.ids);
    const title = "PIJILO Relief Map" + (reference ? " " + reference : "");
    const files = solids.parts.map((p, i) => "Parts/" + String(i + 1).padStart(2, "0") + "-" + p.name.replace(/[^\w]+/g, "-") + ".stl");
    return {
      name: prefix + "Relief-Map-" + model.w + "x" + model.h + "-" + topoLayers(model) + "L.zip",
      data: zip([
        // One object, one part per filament: Bambu Studio shows the colours as it opens, Prepare included.
        {
          name: "Relief-Map.3mf",
          data: bambuProject({
            title,
            objects: [{ name: title, stl: solids.terrain, filament: 1, parts: solids.parts.map((p) => ({ name: p.name, stl: p.stl, filament: p.filament })) }],
            colors: model.r.colors,
            layer: model.r.step,
            init: model.r.init,
            changes: [],
            settings: { sparse_infill_density: "15%", sparse_infill_pattern: "grid" },
          }),
        },
        { name: "Relief-Map.stl", data: solids.terrain },
        ...(solids.heart ? [{ name: "Heart.stl", data: solids.heart }] : []),
        ...solids.parts.map((p, i) => ({ name: files[i], data: p.stl })),
        { name: "Preview.png", data: await paintPreview(model) },
        { name: "PIJILO-KA.txt", data: text(topoNote(model, reference, files.map((f) => f.slice(6)))) },
        { name: "Layers.csv", data: Buffer.from(paintCsv(model), "utf8") },
      ]),
    };
  }
  const title = model.strip ? "Swatch" : "Painting";
  const stl = paintRelief(model);
  return {
    name: prefix + title + "-" + model.w + "x" + model.h + "-" + model.peak + "L.zip",
    data: zip([
      // Bambu Studio project with the colours and filament changes in place; the STL is for other slicers.
      { name: title + ".3mf", data: paintProject(model, stl, "PIJILO " + title + (reference ? " " + reference : "")) },
      { name: title + ".stl", data: buffer(stl) },
      { name: "Preview.png", data: await paintPreview(model) },
      { name: "PIJILO-KA.txt", data: text(paintNote(model, reference)) },
      { name: "Layers.csv", data: Buffer.from(paintCsv(model), "utf8") },
    ]),
  };
}

export const zipHeaders = (name: string, size: number) => ({
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
  "Content-Type": "application/zip",
  "Content-Length": String(size),
  "Content-Disposition": 'attachment; filename="' + name.replace(/[^\w.-]/g, "_") + '"',
});

/** One line per fact for the admin page and Telegram. */
export function describe(model: PrintModel) {
  if (isInvisible(model)) {
    const s = model.spec, size = (model.W / 10) + " × " + (model.H / 10) + " სმ";
    return {
      title: "უხილავი ფოტო",
      variant: (s.shape === "square" ? "კვადრატი " : "ბარათი ") + size,
      details: [
        "უხილავი ფოტო · გამჭვირვალე PLA · " + (s.shape === "square" ? "კვადრატი" : s.orient === "portrait" ? "ბარათი, ვერტიკალური" : "ბარათი, ჰორიზონტალური") + " " + size + " · სისქე " + model.thickness + " მმ",
        "5 ტონი = ხაზების კუთხე " + invisibleAngles.join("°/") + "° · უჯრა " + model.cols + " × " + model.rows + " · კომპლექტში 2 პოლარიზაციის ფილტრი",
      ],
    };
  }
  if (isMirror(model)) {
    const s = model.spec;
    return {
      title: "სარკის პორტრეტი",
      variant: "სარკე Ø" + s.size + " მმ · ფირფიტა " + model.W + " × " + model.H + " მმ",
      details: [
        "სარკის პორტრეტი · 4 ფერი, პალიტრა „" + paletteNames[s.palette] + "“ (" + mirrorPicks(s).join(" ") + ") · კიდე: " + (s.frame === "black" ? "შავი" : "ღია"),
        "სარკე Ø" + s.size + " მმ, სიმაღლე ≥ " + model.mirrorHeight + " მმ (ცალკე) · ხედი: წინიდან ~40 სმ, ~40° ზემოდან · უჯრა " + model.cols + " × " + model.rows,
      ],
    };
  }
  if (isLive(model)) {
    const s = model.spec, four = s.colors === 4;
    const picture = four ? "4 ფერი, პალიტრა „" + paletteNames[s.palette] + "“ (" + livePicks(s).join(" ") + ")" : colourNames[s.ink] + " თეთრზე";
    const frame = four ? (s.frame === "black" ? "შავი" : "პალიტრის ღია ფერი") : colourNames[s.frame];
    return {
      title: "ცოცხალი ფოტო",
      variant: model.W + " × " + model.H + " მმ · " + model.n + " კადრი · " + s.colors + " ფერი · " + (s.orient === "portrait" ? "ვერტიკალური" : "ჰორიზონტალური"),
      details: [
        "ცოცხალი ფოტო · სურათი: " + picture + " · ჩარჩო: " + frame + " · ცხაური: შავი · სადგამით",
        "ზოლი 0.6 მმ · ბიჯი " + model.period.toFixed(1) + " მმ · " + model.cols + " ზოლი · ცხაურის სვლა " + model.travel + " მმ · ჩარჩო " + model.fw + " × " + model.fh + " მმ",
      ],
    };
  }
  if ("lamp" in model) {
    const s = model.lamp;
    if (s.mount === "hero") return {
      title: "სილუეტის სანათი",
      variant: "სილუეტი · " + [model.caseW, model.caseH, model.caseD].map((v) => +v.toFixed(1)).join(" × ") + " მმ · LED Ø" + s.led + " მმ",
      details: [
        "სილუეტის სანათი · ღია ყუთი · ოთხი პანელი · " + s.detail + " · " + s.color,
        "სახელი: " + (s.name ? "«" + s.name + "»" : "—") + " · " + (s.inside === "photo" || s.inside === "upload"
          ? "შიგნით ფერადი სურათი · AMS 4 · " + s.palette + " · " + (s.inside === "upload" ? "ცალკე ფოტო (photo-b)" : "იგივე ფოტო")
          : "ნომერი: " + (s.number || "—") + (s.number ? " (AMS 2, თეთრი)" : "")),
        "LED Ø" + s.led + " მმ ღეროზე, ამრეკლი თავსახურით · ერთი ფართოკუთხიანი წყარო, კედლისკენ",
        "ჩრდილი კორპუსის გარშემო · დაახლოებით " + [model.width, model.height].map((v) => Math.round(v * model.magnification / 10)).join(" × ") + " სმ",
      ],
    };
    if (s.mount === "wall") return {
      title: "ჩრდილის სანათი",
      variant: (s.front ? "კედლის · AMS 4 · " : "კედლის · ") + [model.caseW,model.caseH,model.caseD].map(v=>+v.toFixed(1)).join(" × ") + " მმ · LED Ø" + s.led + " მმ",
      details: [
        ...(s.front ? ["წინა ჩარჩო · AMS 4 · " + s.front.palette + " · " + s.front.source] : []),
        "კედლის სანათი · ოთხი გვერდითი პანელი · " + s.shape + " · " + s.style + " · " + s.detail + " · " + s.color,
        "LED Ø" + s.led + " მმ · ხვრელი " + (s.led + .35).toFixed(2) + " მმ · ერთი ფართოკუთხიანი წყარო, კედლისკენ",
        "პროექცია კორპუსის გარშემო · დაახლოებით " + [model.width,model.height].map(v=>Math.round(v*model.magnification/10)).join(" × ") + " სმ",
      ],
    };
    return {
      title: "ჩრდილის სანათი",
      variant: [model.caseW, model.caseH, model.caseD].map((v) => +v.toFixed(1)).join(" × ") + " მმ · LED Ø" + s.led + " მმ",
      details: [
        "ჩრდილის სანათი · " + s.shape + " · " + s.style + " · " + model.cols + " × " + model.rows + " · " + s.color,
        "LED Ø" + s.led + " მმ · ხვრელი " + (s.led + .35).toFixed(2) + " მმ · ერთი წყარო, ფართო კუთხით · LED ცალკეა",
        "კედლიდან " + s.distance + " სმ · პროექცია დაახლოებით " + [model.width, model.height].map((v) => Math.round(v * model.magnification / 10)).join(" × ") + " სმ",
      ],
    };
  }
  if ("left" in model)
    return {
      title: "ორი პორტრეტი",
      variant: model.w + " × " + model.h + " მმ",
      details: [
        "თეთრი + შავი PLA · " + model.n + " წიბო, ბიჯი " + model.step + " მმ · სისქე " + (model.base + model.depth).toFixed(2) + " მმ",
        "A ჩანს −45°-დან, B ჩანს +45°-დან · სადგამი არ შედის",
      ],
    };
  const bands = model.r.bands.filter((b) => b.start <= model.peak);
  if (model.map) {
    const heart = model.heart;
    return {
      title: "რელიეფური რუკა",
      variant: model.w + " × " + model.h + " × " + topoHeight(model) + " მმ" + (model.map.outline ? " · საზღვრის ფორმით" : "") + (heart ? " · გულით" : ""),
      details: [
        (model.map.place ? model.map.place + " · " : "") + topoCoords(model.map) + " · " + model.map.span + " კმ",
        "https://www.google.com/maps/@" + model.map.lat + "," + model.map.lon + ",12z",
        "ფილამენტები: " + paintRows(model).map((b) => b.hex).join(" → ") + (heart ? " · გული " + model.r.colors[3].toUpperCase() : "") + " · თითო ფერი ცალკე ნაწილია (3MF)",
        ...(heart ? ["❤ გული: " + topoCoords(heart) + " · https://www.google.com/maps?q=" + heart.lat + "," + heart.lon] : []),
      ],
    };
  }
  return {
    title: "ოთხფერიანი ნახატი",
    variant: model.w + " × " + model.h + " × " + paintHeight(model) + " მმ",
    details: [
      "ფილამენტები: " + bands.map((b) => b.hex.toUpperCase()).join(" → "),
      "ფენა " + model.r.step.toFixed(2) + " მმ · " + model.peak + " ფენა · ცვლა ფენებზე " + bands.slice(1).map((b) => b.start).join(" / "),
    ],
  };
}

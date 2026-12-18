import "server-only";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { getDelivery } from "@/lib/server/settings";
import { uploadsDir } from "@/lib/server/db";
import { adminConfigured } from "@/lib/admin/auth";
import { zip } from "@/lib/server/zip";
import { bambuProject } from "@/lib/print-lab/bambu";
import sharp from "sharp";
import { artColors, artGrid } from "./album-art";
import { insertPlates } from "./album-inserts";
import { albumSlots, type AlbumSpec } from "./spec";
import { albumSheet } from "./album-sheet";
import { site } from "@/config/site";
import { filaments, makerPriceKeys, makerTitles, makerVariant, type Filament, type MakerSpec } from "./spec";

const exec = promisify(execFile);
export const folder = (reference: string) => join(/* turbopackIgnore: true */ uploadsDir, "maker", reference);

/** Prices in GEL from MAKER_PRICE_<KEY> (e.g. MAKER_PRICE_ORNAMENT_85). Blank means "on request". */
export function settings() {
  const prices: Record<string, number | null> = {};
  for (const key of makerPriceKeys) {
    const value = Number(process.env["MAKER_PRICE_" + key.replaceAll("-", "_").toUpperCase()] || NaN);
    prices[key] = Number.isFinite(value) && value >= 0.01 && value <= 99999 ? Math.round(value * 100) / 100 : null;
  }
  return { prices, delivery: getDelivery(), open: adminConfigured() };
}

/** The memory page a voice plaque's QR opens. Ten letters and digits: about 60 bits, not guessable. */
export const memoryToken = () => {
  const abc = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(10), (b) => abc[b % abc.length]).join("");
};
export const memoryUrl = (token: string) => site.url + "/m/" + token;

type Vec3 = [number, number, number];
/** `pieces`: the part cut into its colour bands (bottom first), when its colour changes by height. */
export type BuiltPart = {
  name: string;
  group: string;
  filament: number;
  min: Vec3;
  max: Vec3;
  file: string;
  triangles: number;
  stl: Buffer;
  pieces?: { filament: number; stl: Buffer }[];
};
export type Built = {
  parts: BuiltPart[];
  changes: { z: number; filament: number }[];
  colors: string[];
  size: Vec3;
  warnings: string[];
  facts: Record<string, number | string>;
  supports: boolean;
};

/** Thrown when a design cannot be built; `code` is one of the build's short codes (long, large, glyph, text…). */
export class BuildError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

// Builds run one at a time (each is a short Node process with its own WebAssembly heap).
let queue: Promise<unknown> = Promise.resolve();

/** Builds the design's solids in scripts/maker-build.mjs: the same code and fonts as the customer's preview. */
export function buildFiles(spec: MakerSpec, qr?: string): Promise<Built> {
  const job = queue.then(async () => {
    const dir = join(tmpdir(), "pijilo-maker-" + randomBytes(8).toString("hex"));
    try {
      let out: string;
      try {
        out = (
          await exec(
            process.execPath,
            [
              "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
              "--disable-warning=ExperimentalWarning",
              join(/* turbopackIgnore: true */ process.cwd(), "scripts", "maker-build.mjs"),
              dir,
              JSON.stringify({ spec, qr }),
            ],
            {
              cwd: process.cwd(),
              timeout: 120000,
              maxBuffer: 1024 * 1024,
              env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
            },
          )
        ).stdout;
      } catch (e) {
        out = String((e as { stdout?: string }).stdout ?? "");
      }
      const result = JSON.parse(out.trim().split("\n").at(-1) || "{}") as { ok?: boolean; error?: string };
      if (!result.ok) throw new BuildError(result.error ?? "geometry");
      type Listed = Omit<BuiltPart, "stl" | "pieces"> & { pieces?: { filament: number; file: string }[] };
      const model = JSON.parse(await readFile(join(dir, "model.json"), "utf8")) as Omit<Built, "parts"> & { parts: Listed[] };
      const parts = await Promise.all(
        model.parts.map(async ({ pieces, ...p }) => ({
          ...p,
          stl: await readFile(join(dir, p.file)),
          ...(pieces && { pieces: await Promise.all(pieces.map(async (q) => ({ filament: q.filament, stl: await readFile(join(dir, q.file)) }))) }),
        })),
      );
      return { ...model, parts };
    } catch (e) {
      throw e instanceof BuildError ? e : new BuildError("geometry");
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });
  queue = job.catch(() => {});
  return job;
}

const LAYER = 0.2;
const groupNames: Record<string, string> = { main: "", board: "Board", stand: "Stand" };
const colourName = (hex: string) => Object.values(filaments).find((f) => f.hex.toUpperCase() === hex.toUpperCase())?.ka ?? hex;

/** One Bambu Studio project per print plate: the group's objects, its filaments in AMS slots 1…, its filament changes. */
function plates(built: Built, title: string) {
  const groups = [...new Set(built.parts.map((p) => p.group))];
  return groups.map((group, i) => {
    const parts = built.parts.filter((p) => p.group === group);
    // Colours by height travel as coloured parts (pieces); only a part without them needs filament changes by layer.
    const changes = i === 0 && !parts.every((p) => p.pieces?.length) ? built.changes : [];
    const used = [...new Set([...parts.flatMap((p) => [p.filament, ...(p.pieces ?? []).map((q) => q.filament)]), ...changes.map((c) => c.filament)])];
    const slot = (f: number) => used.indexOf(f) + 1;
    const lo = [0, 1].map((k) => Math.min(...parts.map((p) => p.min[k]))),
      hi = [0, 1].map((k) => Math.max(...parts.map((p) => p.max[k])));
    const label =
      groupNames[group] ?? (group.startsWith("letters-") ? "Letters-" + group.slice(8) : group[0].toUpperCase() + group.slice(1));
    const file = String(i + 1).padStart(2, "0") + "-" + (label || title.replace(/\s+/g, "-")) + ".3mf";
    const project = bambuProject({
      title: "PIJILO " + title + (label ? " · " + label : ""),
      objects: parts.map((p) => ({
        name: p.name,
        stl: p.stl,
        filament: slot(p.filament),
        parts: p.pieces?.map((q) => ({ name: p.name + " · " + colourName(built.colors[q.filament - 1]), stl: q.stl, filament: slot(q.filament) })),
        x: (p.min[0] + p.max[0]) / 2 - (lo[0] + hi[0]) / 2,
        y: (p.min[1] + p.max[1]) / 2 - (lo[1] + hi[1]) / 2,
      })),
      colors: used.map((f) => built.colors[f - 1]),
      layer: LAYER,
      init: LAYER,
      // The first layer of the new colour ends one layer above the change height.
      changes: changes.map((c) => ({ top: c.z + LAYER, filament: slot(c.filament) })),
      settings: {
        sparse_infill_density: "15%",
        sparse_infill_pattern: "grid",
        enable_support: built.supports ? "1" : "0",
      },
    });
    return {
      file,
      project,
      label,
      colours: used.map((f) => colourName(built.colors[f - 1])),
      changes,
      pieces: i === 0 && parts.some((p) => p.pieces?.length) ? built.changes : [],
      size: [hi[0] - lo[0], hi[1] - lo[1]].map((v) => Math.round(v)),
    };
  });
}

/** Assembly of the knuckle-bound book: which halves pair up, and the axle lengths. */
function bookTips(s: AlbumSpec, built: Built) {
  const spreads = Math.ceil(s.count / 2);
  const page = (i: number) => (i < s.count ? String(i + 1).padStart(2, "0") : "Endpaper");
  const leaves = Array.from({ length: spreads + 1 }, (_, j) =>
    j + 1 + ") " + (j === 0 ? "Cover" : page(2 * j - 1)) + " + " + (j === spreads ? "Back" : page(2 * j)));
  const pins = String(built.facts.pins ?? "").split(" ").filter(Boolean);
  return [
    "ყველა დეტალი დაბეჭდე PLA-ით, საყრდენების გარეშე. სახსრის ცილინდრები გვერდების კიდესთან ბრტყლად იბეჭდება. ცილინდრებს და ხვრელებს მოაცილე ჩამონადენი.",
    "თითო ფურცელი ორი ნახევრისგან შედგება. წყვილები: " + leaves.join(", ") + ". პირველი ფოტოთი ზემოთ რჩება, მეორე ზურგზე გადმოტრიალდება.",
    "ბრტყელ ზურგებზე ორ-ორი ხვრელია. ჩასვი 1.75 მმ ფილამენტის 2.5 მმ-იანი ნაჭრები და წყვილი ზურგებით შეაწებე. ორივე ნახევრის ცილინდრები ერთ კიდეზე, ყუასთან უნდა აღმოჩნდეს.",
    "ფურცლები დააწყვე რიგით: Back-იანი ქვემოთ, Cover-იანი ზემოთ. მეზობელი ფურცლების ცილინდრები ერთმანეთში შედის და ერთ ღერძზე დგება.",
    "თითო სახსარს ღერძად გაუყარე 1.75 მმ ფილამენტი. სიგრძეები ზემოდან ქვემოთ: " +
      pins.map((mm, h) => h + 1 + "–" + (h + 2) + " ფურცელი " + mm + " მმ").join(", ") + ".",
    "ღერძის ბოლოები ცილინდრებთან მოჭერი და მხოლოდ ერთ ბოლოში დაადე წებოს წვეთი, რომ სახსარი არ გაიჭედოს. თუ ფილამენტი ძნელად შედის, ხვრელი 2 მმ ბურღით გაწმინდე.",
    "სახსრები ხისტია და არაფერი იღუნება: ყდა და ფურცლები ღერძზე ტრიალდება. გაშლილ წიგნში კენტი ნომერი მარცხნივაა, ლუწი მარჯვნივ. Endpaper ცარიელი ბოლო გვერდია.",
  ];
}

// One project for the structural parts. The separate four-colour inserts use
// their own palette and stay in the AMS folder, independent of the binding.
export function caseProject(built: Built) {
  const objects=[];
  const names:string[]=[];
  const colors=[...new Set(built.colors)];
  const slot=(n:number)=>colors.indexOf(built.colors[n-1])+1;
  let x=0,y=0,rowHeight=0,plate=0;
  const sorted=[...built.parts].sort((a,b)=>(b.max[1]-b.min[1])-(a.max[1]-a.min[1]));
  for(const p of sorted) {
    const w=p.max[0]-p.min[0],h=p.max[1]-p.min[1];
    if(x+w>232) { x=0;y+=rowHeight+5;rowHeight=0; }
    if(y+h>230) { plate++; x=0; y=0; rowHeight=0; }
    names[plate]="Book "+(plate+1);
    objects.push({name:p.name,stl:p.stl,plate,x:x+w/2-116,y:y+h/2-115,filament:slot(p.filament),
      parts:p.pieces?.map(q=>({name:p.name+" PLA "+slot(q.filament),stl:q.stl,filament:slot(q.filament)}))});
    x+=w+5;
    rowHeight=Math.max(h,rowHeight);
  }
  return bambuProject({title:"PIJILO Hard Spine",objects,plates:names,colors,layer:LAYER,init:LAYER,
    changes:[],flush:"colors",settings:{wall_loops:"3",sparse_infill_density:"15%"}});
}

function caseTips(spec:AlbumSpec) {
  return [
    "გახსენი 00-Book.3mf როგორც პროექტი. იქაა ყდები, ყუა და ყველა ჩარჩო. ინდივიდუალური ფაილები საჭიროების შემთხვევაში გამოიყენე.",
    "ჯერ დაბეჭდე ორი ჩარჩო. შეამოწმე სრიალი და ამოასუფთავე ღარები. დეტალები 100% მასშტაბით დაბეჭდე.",
    "ყუა Spine და ორივე ყდა ბრტყლად დადე, გარე მხარით ქვემოთ. მარცხნივ Cover, შუაში Spine, მარჯვნივ Back. საკიდის ხვრელი ზემოთაა.",
    "შეაერთე ყუის სახსრები ყდებთან. ორივე რიგში გაატარე 1.75 მმ ფილამენტის თითო სწორი ნაჭერი, სიგრძე " + (spec.height+16) + " მმ. ბოლოები ჩასვი ზედაპირზე დაბლა და მხოლოდ ბოლოები დააფიქსირე.",
    "Frame-01 ზედა ჩარჩოა. ყოველი მომდევნო ჩარჩოს ორი მიმმართველი მარჯვნიდან შეაცურე წინა ჩარჩოს ქვედა ღარებში.",
    "გვერდებზე ღარების ბოლოებში ჩასვი ორი 6 მმ სიგრძის 1.75 მმ ფილამენტის შემაკავებელი. ბოლოები დააფიქსირე ისე, რომ წებო რელსზე არ გადავიდეს.",
    "ბოლო ჩარჩო ბრტყელი ძირით უკანა ყდის შიდა მხარეს ცენტრში მიაწებე. ყველა მხარეს დატოვე 1 მმ. გახსენი ყდა, შემდეგ ჩარჩოები მარჯვნივ გამოაცურე.",
    ...(spec.rear!=="plain"?["Inside-Frame მიაწებე წინა ყდის შიგნით, ცენტრში. Inside სურათი მის შუაში დააფიქსირე თხელი ორმხრივი ფირით, ზედა მხარე ყუის ზედა ბოლოსკენ."]:[]),
    ...(spec.loop?["ბრელოკის რგოლი გაატარე ყუის ზედა ხვრელში."]:[]),
  ];
}

/** Georgian instructions for the workshop, inside the ZIP. */
function note(spec: MakerSpec, built: Built, list: ReturnType<typeof plates>, reference: string) {
  const v = makerVariant(spec);
  const lines = [
    "PIJILO · " + (spec.product === "album" && spec.binding === "book" ? "ფოტოწიგნი" : makerTitles[spec.product]) + (reference ? " · " + reference : ""),
    v.variant,
    ...v.lines,
    "ზომა: " + built.size.join(" × ") + " მმ",
    "",
    "3MF · Bambu Lab P2S · 0.4 მმ საქშენი · PLA",
    "· გახსენი .3mf ფაილი Bambu Studio-ში: ფერები უკვე ჩანს (ყოველი ფერი ცალკე ნაწილია თავისი ფილამენტით). დააჭირე Slice-ს და Preview-ში შეამოწმე. ყველა პარამეტრი უკვე ჩაწერილია.",
    "· ფენა 0.2 მმ, პირველი ფენა 0.2 მმ, შევსება 15% (grid)." + (built.supports ? " საყრდენები ჩართულია (tree)." : " საყრდენები არ სჭირდება."),
    "",
    "ფირფიტები:",
    ...list.map(
      (p, i) =>
        i + 1 + ". " + p.file + " — AMS: " + p.colours.map((c, k) => k + 1 + " " + c).join(", ") +
        (p.changes.length ? " · ფერის ცვლა " + p.changes.map((c) => c.z.toFixed(1) + " მმ-ზე").join(", ") : "") +
        (p.pieces.length ? " · ორფეროვანი ნაწილები: " + p.pieces.map((c) => c.z.toFixed(1) + " მმ-დან " + colourName(built.colors[c.filament - 1])).join(", ") : "") +
        " · " + p.size.join(" × ") + " მმ",
    ),
    "",
    "STL ფაილებში ფერის ცვლა ხელით დააყენე. " + (built.changes.map((c) => c.z.toFixed(1) + " მმ").join(", ") || "ფერი უცვლელია") + ".",
  ];
  const tips: Record<MakerSpec["product"], string[]> = {
    album: [
      ...(spec.product === "album" && spec.binding==="case" ? caseTips(spec) : spec.product === "album" && spec.binding === "book" ? bookTips(spec, built) : [
      "მასშტაბი 100%. პირველად დაბეჭდე ორი ჩარჩო და შეამოწმე სრიალი. ღარებს მოაცილე ჩამონადენი.",
      "ყდა დადე წარწერით ზემოთ. პირველი ჩარჩოს ორი ამობურცული მიმმართველი მარცხნიდან შეაცურე ყდის ქვედა ღარებში.",
      "ასევე შეაერთე დანარჩენი ჩარჩოები. ბოლო დეტალია Back, რომელსაც ქვედა ღარები არ აქვს.",
      "თითო წყვილის შეერთების შემდეგ გვერდით ხვრელებში ჩასვი ორი 6 მმ-იანი ნაჭერი 1.75 მმ ფილამენტიდან.",
      "ბოლოები გარედან დააფიქსირე წებოს წვეთით. წებო რელსში არ ჩააყოლო. გაშრობის შემდეგ შეამოწმე შემაკავებლები.",
      "Cover ყდაა. ნომერი 01 ყდის ქვეშაა. Back ბოლო ჩარჩოცაა და უკანა ყდაც.",
      ...(spec.product === "album" && spec.rear !== "plain" ? ["Back-ის გარე ფოტო ბოლო ჩარჩოს ბრტყელ მხარეს ცენტრში მიამაგრე თხელი ორმხრივი ფირით, ქვედა სამაგრის ზემოთ."] : []),
      ]),
      ...(spec.product === "album" && (!spec.filled || albumSlots(spec).some(p => p.kind === "paper")) ? [
        "PDF დაბეჭდე A4-ზე 100%-ით, გვერდზე მორგების გარეშე. გაზომე 20 მმ ხაზი. ქაღალდი 0.2–0.3 მმ.",
        "ფოტოები ნიშნებზე დაჭერი, ოდნავ მოხარე და ჩასვი ზედა და ქვედა კიდეების ქვეშ.",
      ] : []),
      ...(spec.product === "album" && albumSlots(spec).some(p => p.kind === "ams") ? [
        "AMS/ ფაილები ცალკე ფირფიტებია 100% შევსებით. თითო გამოსახულება 0.6 მმ ფუძით და 0.8, 1.0, 1.2 მმ დონეებით იბეჭდება.",
        "ჩატვირთე AMS 1–4 ზემოთ მითითებული ფერებით. დაუკავშირე შესაბამისი ფერები და შეამოწმე პატარა დეტალები Slice-ში.",
        "სურათების რიგი მარცხნიდან მარჯვნივ, უკანა რიგიდან წინ. შეადარე PNG ნიმუშებს და ჩასვი შესაბამის ღრმულში თხელი ორმხრივი წებოვანი ფირით (0.1 მმ).",
      ] : []),
      ...(spec.product === "album" && spec.binding === "slide" ? [
      "დახურულ ალბომს ქვემოდან ჩამოაცვი Keeper. ორი შვერილი ყდისა და ბოლო ჩარჩოს ღრმულებში უნდა ჩაჯდეს.",
      "გახსნამდე დამჭერი მოხსენი. ბეჭდვისას პირველად შეამოწმე მორგება და მოჭიდება.",
      ] : []),
      ...(spec.product === "album" && spec.binding !== "case" && spec.loop ? ["ყდის ყურში გაუყარე ბრელოკის ჯაჭვი."] : []),
    ],
    ornament: ["ძაფი ან ლენტი გაუყარე ზედა რგოლს. ორივე მხარე ბრტყელია, წარწერა ზემოთაა."],
    keychain: ["რგოლში ჩასვი 25 მმ-იანი ლითონის რგოლი ან ჯაჭვი. პატარა ასოებისთვის შეამოწმე, რომ პირველი ფენა კარგად დაეკრას."],
    topper: [
      "PLA საკვებისთვის სერტიფიცირებული არ არის: ტორტში ჩასასობი ფეხები შეფუთე საკვების ფირით ან გამოიყენე food-safe PLA.",
      "დაბეჭდე ბრტყლად, წარწერით ზემოთ.",
    ],
    puzzle: [
      "დაფა და ასოები ცალ-ცალკე ფირფიტებზე იბეჭდება. ასოებს ჯიბეებთან 0.4 მმ ღრეჩო აქვთ, ამიტომ ფენის სიზუსტე მნიშვნელოვანია.",
      "პატარა ბავშვებისთვის: ასოები 8 მმ სისქისაა და პატარა ნაწილები არ აქვს, მაგრამ თამაში მშობლის თვალყურით.",
    ],
    duo: [
      "ერთ მხრიდან ერთი სახელი იკითხება, 90°-ით მობრუნებულზე მეორე. საყრდენები ჩართულია. მოხსნისას ფრთხილად, განსაკუთრებით წვრილ ადგილებში.",
    ],
    voice: [
      "ფირფიტა ბრტყლად იბეჭდება, სადგამი ცალკე ფირფიტაზე. ფირფიტა სადგამის ღარში ჩაჯდება 12°-იანი დახრით.",
      ...(spec.product === "voice" && spec.qr ? ["QR კოდი ხსნის ჩანაწერის გვერდს. ბეჭდვის შემდეგ ტელეფონით შეამოწმე, რომ კოდი იკითხება."] : []),
    ],
  };
  return [...lines, "", ...tips[spec.product], ...(built.warnings.length ? ["", "გაფრთხილებები: " + built.warnings.join(", ")] : [])].join("\n");
}

const text = (s: string) => Buffer.from("﻿" + s, "utf8");
const latin = (s: string) => s.replace(/[^\w.-]+/g, "_").replace(/_+/g, "_");

async function albumFiles(s: AlbumSpec, photos: Buffer[]) {
  const slots = albumSlots(s);
  if (photos.length !== slots.length) throw Error("photo");
  const pages = slots.map((slot, i) => ({ ...slot, data: photos[i] }));
  const paper = pages.filter(p => p.kind === "paper");
  const tiles = pages.filter(p => p.kind === "ams");
  const files: { name: string; data: Buffer }[] = [];
  if (paper.length) {
    files.push({ name: "Photos-A4.pdf", data: albumSheet(s, paper.map(p => p.data), paper.map(p => p.id)) });
    for (const p of paper) files.push({ name: "Photos/" + p.id + ".jpg", data: p.data });
  }
  if (!s.filled) files.push({ name: "Template-A4.pdf", data: albumSheet(s, []) });
  const colors = artColors(s), { nx, ny } = artGrid(s);
  for (const [i, project] of insertPlates(s, tiles).entries()) {
    files.push({ name: "AMS/" + (i+1) + "-" + project.objects.map(o => o.name).join("-") + ".3mf", data: bambuProject(project) });
  }
  for (const tile of tiles) {
    const rgb = Buffer.alloc(nx * ny * 3);
    tile.data.forEach((v,k) => rgb.set(colors[v],k*3));
    const data = await sharp(rgb, {raw:{width:nx,height:ny,channels:3}}).resize(nx*6,ny*6,{kernel:"nearest"}).png().toBuffer();
    files.push({name:"AMS/" + tile.id + ".png",data});
  }
  return files;
}

/** Everything the printer needs, as one ZIP: a Bambu project per plate, STLs, the customer's preview and the notes. */
export async function makerZip(spec: MakerSpec, built: Built, reference = "", preview?: Buffer | null, photos: Buffer[] = []) {
  const title = { album: spec.product === "album" && spec.binding === "book" ? "Photo-Book" : "Mini-Album", ornament: "Ornament", keychain: "Keychain", topper: "Cake-Topper", puzzle: "Name-Puzzle", duo: "Two-Names", voice: "Voice" }[spec.product];
  const list = plates(built, title);
  const files = [
    ...(spec.product==="album" && spec.binding==="case" ? [{name:"00-Book.3mf",data:caseProject(built)}] : []),
    ...list.map((p) => ({ name: p.file, data: p.project })),
    ...built.parts.map((p, i) => ({ name: "STL/" + String(i + 1).padStart(2, "0") + "-" + latin(p.name) + ".stl", data: p.stl })),
    ...(spec.product === "album" ? await albumFiles(spec, photos) : []),
    ...(preview ? [{ name: "Preview.png", data: preview }] : []),
    { name: "PIJILO-KA.txt", data: text(note(spec, built, list, reference)) },
  ];
  return { name: "PIJILO-" + (reference ? reference + "-" : "") + title + ".zip", data: zip(files) };
}

export const filamentName = (f: Filament) => filaments[f].ka;

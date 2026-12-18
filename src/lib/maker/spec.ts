/**
 * PIJILO Maker: personalised prints built from text and shapes (New Year ornament, name keychain, cake topper, name
 * puzzle, two names in one sculpture, voice plaque, sliding photo book). The specs below are what the customer chooses; the browser
 * preview and the server's print files are built from them by build.ts. Pure module.
 */
import { cleanText, type FontKey } from "./text.ts";

/** Bambu PLA Basic–like colours. Keys are stored in specs; hex values drive the preview and the 3MF filaments. */
export const filaments = {
  white: { hex: "#f4f3ef", ka: "თეთრი", en: "White", ru: "Белый" },
  black: { hex: "#1b1b1d", ka: "შავი", en: "Black", ru: "Чёрный" },
  red: { hex: "#c3272b", ka: "წითელი", en: "Red", ru: "Красный" },
  green: { hex: "#16733e", ka: "მწვანე", en: "Green", ru: "Зелёный" },
  gold: { hex: "#d9a441", ka: "ოქროსფერი", en: "Gold", ru: "Золотой" },
  silver: { hex: "#a7abb0", ka: "ვერცხლისფერი", en: "Silver", ru: "Серебристый" },
  blue: { hex: "#1d4fa0", ka: "ლურჯი", en: "Blue", ru: "Синий" },
  sky: { hex: "#6fb4e3", ka: "ცისფერი", en: "Sky blue", ru: "Голубой" },
  pink: { hex: "#f0a3c2", ka: "ვარდისფერი", en: "Pink", ru: "Розовый" },
  yellow: { hex: "#f2c935", ka: "ყვითელი", en: "Yellow", ru: "Жёлтый" },
  orange: { hex: "#ee7d22", ka: "ნარინჯისფერი", en: "Orange", ru: "Оранжевый" },
  purple: { hex: "#6a44a6", ka: "იისფერი", en: "Purple", ru: "Фиолетовый" },
  wood: { hex: "#c9a27a", ka: "ხისფერი", en: "Wood", ru: "Древесный" },
} as const;
export type Filament = keyof typeof filaments;
export const filamentKeys = Object.keys(filaments) as Filament[];
export const isFilament = (v: unknown): v is Filament => typeof v === "string" && Object.hasOwn(filaments, v);
const lum = (hex: string) => {
  const [r, g, b] = hex.match(/[0-9a-f]{2}/gi)!.map((h) => parseInt(h, 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const filamentLuminance = (f: Filament) => lum(filaments[f].hex);

export const makerProducts = ["ornament", "keychain", "topper", "puzzle", "duo", "voice", "album"] as const;
export type MakerProduct = (typeof makerProducts)[number];

export type OrnamentSpec = {
  product: "ornament";
  shape: "ball" | "star" | "tree" | "heart";
  size: 70 | 85 | 100;
  name: string;
  line2: string;
  font: FontKey;
  colors: [Filament, Filament];
};
export type KeychainSpec = {
  product: "keychain";
  style: "bubble" | "tag";
  text: string;
  font: FontKey;
  /** Letter height (Georgian ascender to descender) in mm. */
  size: 10 | 13 | 16;
  colors: [Filament, Filament];
};
export type TopperSpec = {
  product: "topper";
  line1: string;
  line2: string;
  font: FontKey;
  width: 120 | 150 | 180;
  deco: "none" | "heart" | "stars" | "rings" | "crown";
  /** One colour, or a backing plus raised letters in a second colour. */
  colors: [Filament] | [Filament, Filament];
};
export type PuzzleSpec = {
  product: "puzzle";
  name: string;
  size: 40 | 50 | 60;
  capitals: boolean;
  /** Board, then the letters' four colours in turn. */
  colors: [Filament, Filament, Filament, Filament, Filament];
};
export type DuoSpec = {
  product: "duo";
  a: string;
  b: string;
  cell: 20 | 25 | 30;
  capitals: boolean;
  colors: [Filament];
};
export type VoiceSpec = {
  product: "voice";
  style: "bars" | "radial";
  size: 120 | 150 | 180;
  title: string;
  subtitle: string;
  font: FontKey;
  /** The recording's loudness envelope, 128 values 0–100. */
  bars: number[];
  qr: boolean;
  /** Plaque (light), then the raised wave, text and QR (dark). */
  colors: [Filament, Filament];
};
export const albumFormats = [[20, 30], [30, 30], [30, 40], [40, 60]] as const;
export const albumMotifs = ["heart", "daisy", "stars", "none"] as const;
export const albumFits = [0.2, 0.3, 0.4] as const;
export const albumStyles = ["classic", "cinema", "garden", "modern"] as const;
export const albumPalettes = {
  sunset: ["#241E32", "#B93E43", "#F09D62", "#FFF3D8"],
  ocean: ["#11233E", "#236888", "#79C6BD", "#F9F7EB"],
  berry: ["#301837", "#984F87", "#F2A3B6", "#FFF2E7"],
  studio: ["#171719", "#365CA9", "#F4AA44", "#FFFAF1"],
} as const;
export type AlbumSpec = {
  product: "album";
  binding: "slide" | "book" | "case";
  width: number;
  height: number;
  count: number;
  title: string;
  subtitle: string;
  font: FontKey;
  motif: (typeof albumMotifs)[number];
  loop: boolean;
  filled: boolean;
  style: (typeof albumStyles)[number];
  cover: "title" | "paper" | "ams";
  rear: "plain" | "paper" | "ams";
  pages: "paper" | "ams";
  palette: keyof typeof albumPalettes;
  clearance: (typeof albumFits)[number];
  /** Cover, raised detail, sliding frames. */
  colors: [Filament, Filament, Filament];
};
export type AlbumPreset = Pick<AlbumSpec, "binding" | "width" | "height" | "count" | "style" | "cover" | "rear" | "filled" | "pages" | "palette">;
// Style shortcuts carry only public design choices, never text or photos.
const looks: Record<AlbumSpec["style"], Pick<AlbumPreset, "cover" | "pages" | "palette">> = {
  classic: { cover: "title", pages: "paper", palette: "sunset" },
  cinema: { cover: "ams", pages: "ams", palette: "sunset" },
  garden: { cover: "paper", pages: "ams", palette: "berry" },
  modern: { cover: "title", pages: "ams", palette: "ocean" },
};
export function albumPreset(query: Record<string, string | string[] | undefined>): AlbumPreset {
  const selected = albumStyles.find(key => key === query.style);
  const style = selected ?? "modern";
  const { cover, pages, palette } = query;
  const full = query.size === "4x6" || query.size === "6x4";
  return {
    binding: full || query.binding === "book" ? "book" : query.binding === "slide" ? "slide" : "case",
    rear: query.rear === "paper" || query.rear === "ams" ? query.rear : "plain",
    width: full ? (query.size === "4x6" ? 101.6 : 152.4) : 30,
    height: full ? (query.size === "4x6" ? 152.4 : 101.6) : 40,
    count: full ? 12 : 6,
    style,
    cover: cover === "ams" || cover === "paper" || cover === "title" ? cover : selected ? looks[style].cover : "paper",
    filled: pages !== "empty",
    pages: pages === "empty" ? "paper" : pages === "ams" || pages === "paper" ? pages : selected ? looks[style].pages : "paper",
    palette: typeof palette === "string" && Object.hasOwn(albumPalettes, palette) ? palette as AlbumSpec["palette"] : looks[style].palette,
  };
}
export const albumSlots = (s: AlbumSpec) => [
  ...(s.cover === "title" ? [] : [{ id: "Cover", kind: s.cover }]),
  ...Array.from({length: s.filled ? s.count : 0}, (_, i) => ({ id: String(i+1).padStart(2, "0"), kind: s.pages })),
  ...(s.rear && s.rear !== "plain" ? [{ id: s.binding==="case" ? "Inside" : "Back", kind: s.rear }] : []),
];
// Integral raster dimensions for both mini (304.8 dpi) and 4 × 6 inch (254 dpi) prints.
export const albumPixels = (mm: number) => Math.round(mm * (mm > 60 ? 10 : 12));
export type MakerSpec = AlbumSpec | OrnamentSpec | KeychainSpec | TopperSpec | PuzzleSpec | DuoSpec | VoiceSpec;

export const sizes = {
  ornament: [70, 85, 100],
  keychain: [10, 13, 16],
  topper: [120, 150, 180],
  puzzle: [40, 50, 60],
  duo: [20, 25, 30],
  voice: { bars: [150, 180], radial: [120, 150] },
} as const;
export const barCount = 128;

const one = <T extends string | number>(v: unknown, list: readonly T[]): v is T => list.includes(v as T);
const font = (v: unknown): v is FontKey => one(v, ["sans", "serif", "script"] as const);
const colorsOf = (v: unknown, n: number) => (Array.isArray(v) && v.length === n && v.every(isFilament) ? (v.slice() as Filament[]) : null);
const letters = (s: string) => Array.from(s.replace(/[\s.,!?'’"&+\-–:;()/№#*]/g, "")).length;

/** Checks a spec received from the browser (or stored with an order) and returns a clean copy, or null. */
export function readMaker(raw: unknown): MakerSpec | null {
  const s = raw as Record<string, unknown> | null;
  if (!s || typeof s !== "object") return null;
  switch (s.product) {
    case "album": {
      const { binding = "slide", rear = "plain", style = "modern", cover = "title", pages = "paper", palette = "sunset" } = s;
      if (!one(rear, ["plain","paper","ams"] as const) || !one(binding, ["slide","book","case"] as const) || !one(style, albumStyles) || !one(cover, ["title", "paper", "ams"] as const) ||
          !one(pages, ["paper", "ams"] as const) || typeof palette !== "string" || !Object.hasOwn(albumPalettes, palette)) return null;
      const title = cleanText(s.title, 16), subtitle = cleanText(s.subtitle, 16), colors = colorsOf(s.colors, 3);
      const int = (v: unknown, a: number, b: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= a && v <= b;
      const full = binding === "book" && ((s.width === 101.6 && s.height === 152.4) || (s.width === 152.4 && s.height === 101.6));
      if (title === null || subtitle === null || !font(s.font) || !colors || typeof s.loop !== "boolean" || typeof s.filled !== "boolean" ||
          (!full && (!int(s.width, 20, 60) || !int(s.height, 20, 60))) || !int(s.count, 3, 15) ||
          !one(s.motif, albumMotifs) || !one(s.clearance, albumFits)) return null;
      return { product: "album", binding, rear, width: Number(s.width), height: Number(s.height), count: s.count, title, subtitle,
        style, cover, pages: s.filled ? pages : "paper", palette: palette as AlbumSpec["palette"],
        font: s.font, motif: s.motif, loop: !full && s.loop, filled: s.filled, clearance: binding === "book" ? 0.3 : s.clearance, colors: colors as AlbumSpec["colors"] };
    }
    case "ornament": {
      const name = cleanText(s.name, 14),
        line2 = cleanText(s.line2, 14),
        colors = colorsOf(s.colors, 2);
      if (!name || line2 === null || !colors || !font(s.font) || !one(s.shape, ["ball", "star", "tree", "heart"] as const) || !one(s.size, sizes.ornament))
        return null;
      return { product: "ornament", shape: s.shape, size: s.size, name, line2, font: s.font, colors: colors as OrnamentSpec["colors"] };
    }
    case "keychain": {
      const text = cleanText(s.text, 16),
        colors = colorsOf(s.colors, 2);
      if (!text || !colors || !font(s.font) || !one(s.style, ["bubble", "tag"] as const) || !one(s.size, sizes.keychain)) return null;
      return { product: "keychain", style: s.style, text, font: s.font, size: s.size, colors: colors as KeychainSpec["colors"] };
    }
    case "topper": {
      const line1 = cleanText(s.line1, 20),
        line2 = cleanText(s.line2, 24);
      const colors = colorsOf(s.colors, 1) ?? colorsOf(s.colors, 2);
      if (!line1 || line2 === null || !colors || !font(s.font) || !one(s.width, sizes.topper) || !one(s.deco, ["none", "heart", "stars", "rings", "crown"] as const))
        return null;
      return { product: "topper", line1, line2, font: s.font, width: s.width, deco: s.deco, colors: colors as TopperSpec["colors"] };
    }
    case "puzzle": {
      const name = cleanText(s.name, 10),
        colors = colorsOf(s.colors, 5);
      if (!name || /[^\p{L}]/u.test(name) || letters(name) < 2 || !colors || typeof s.capitals !== "boolean" || !one(s.size, sizes.puzzle)) return null;
      return { product: "puzzle", name, size: s.size, capitals: s.capitals, colors: colors as PuzzleSpec["colors"] };
    }
    case "duo": {
      const a = cleanText(s.a, 8),
        b = cleanText(s.b, 8),
        colors = colorsOf(s.colors, 1);
      if (!a || !b || /[^\p{L}\p{N}]/u.test(a + b) || !colors || typeof s.capitals !== "boolean" || !one(s.cell, sizes.duo)) return null;
      if (Math.max(a.length, b.length) * s.cell > 240) return null;
      return { product: "duo", a, b, cell: s.cell, capitals: s.capitals, colors: colors as DuoSpec["colors"] };
    }
    case "voice": {
      const title = cleanText(s.title, 26),
        subtitle = cleanText(s.subtitle, 34),
        colors = colorsOf(s.colors, 2);
      if (title === null || subtitle === null || !colors || !font(s.font) || typeof s.qr !== "boolean" || !one(s.style, ["bars", "radial"] as const)) return null;
      if (!one(s.size, sizes.voice[s.style])) return null;
      if (!Array.isArray(s.bars) || s.bars.length !== barCount || !s.bars.every((v) => Number.isInteger(v) && v >= 0 && v <= 100)) return null;
      // A QR code needs dark modules on a light plaque.
      if (s.qr && filamentLuminance(colors[0]) < filamentLuminance(colors[1]) + 80) return null;
      return {
        product: "voice",
        style: s.style,
        size: s.size,
        title,
        subtitle,
        font: s.font,
        bars: (s.bars as number[]).slice(),
        qr: s.qr,
        colors: colors as VoiceSpec["colors"],
      };
    }
  }
  return null;
}

/** Item titles (Georgian, as on the admin page and in Telegram). Order categories match on them. */
export const makerTitles: Record<MakerProduct, string> = {
  ornament: "საახალწლო სათამაშო",
  keychain: "სახელიანი ბრელოკი",
  album: "მინი ფოტოალბომი",
  topper: "ტორტის ტოპერი",
  puzzle: "სახელის თავსატეხი",
  duo: "ორი სახელი",
  voice: "ხმის ქანდაკება",
};

/** Price keys: MAKER_PRICE_<KEY> in the environment, in GEL. A blank price is shown as "on request". */
export function makerPriceKey(s: MakerSpec) {
  switch (s.product) {
    case "ornament":
      return "ornament-" + s.size;
    case "album":
      return "album-" + (s.binding === "case" ? "case-" : s.binding === "book" ? s.width > 60 ? "book-xl-" : "book-" : "") + (s.cover === "ams" || s.rear === "ams" || (s.filled && s.pages === "ams") ? "ams-" : "") + s.count;
    case "keychain":
      return "keychain-" + s.style;
    case "topper":
      return "topper-" + s.width;
    case "puzzle":
      return "puzzle-" + s.size;
    case "duo":
      return "duo-" + s.cell;
    case "voice":
      return "voice-" + s.style + "-" + s.size;
  }
}
export const makerPriceKeys = [
  ...Array.from({ length: 13 }, (_, i) => "album-" + (i + 3)),
  ...Array.from({ length: 13 }, (_, i) => "album-ams-" + (i + 3)),
  ...["case-", "case-ams-", "book-", "book-ams-", "book-xl-", "book-xl-ams-"].flatMap(prefix =>
    Array.from({ length: 13 }, (_, i) => "album-" + prefix + (i+3))),
  ...sizes.ornament.map((n) => "ornament-" + n),
  "keychain-bubble",
  "keychain-tag",
  ...sizes.topper.map((n) => "topper-" + n),
  ...sizes.puzzle.map((n) => "puzzle-" + n),
  ...sizes.duo.map((n) => "duo-" + n),
  ...sizes.voice.bars.map((n) => "voice-bars-" + n),
  ...sizes.voice.radial.map((n) => "voice-radial-" + n),
];
export const makerPrice = (prices: Record<string, number | null>, s: MakerSpec) => prices[makerPriceKey(s)] ?? null;

/** A short Georgian description of the design for the admin page and Telegram. */
export function makerVariant(s: MakerSpec) {
  const c = (f: Filament) => filaments[f].ka;
  switch (s.product) {
    case "album":
      return {
        variant: (s.binding === "case" ? "წიგნი მყარი ყუით · " : s.binding === "book" ? "გადასაშლელი წიგნი · " : "გამოსაწევი · ") + s.count + " ფოტო · " + s.width + " × " + s.height + " მმ · " + (s.loop ? "ბრელოკი" : "რგოლის გარეშე"),
        lines: [
          (s.binding === "case" ? "ყდის შიდა მხარე · " : "უკანა ყდა: ") + ({plain:"სადა",paper:"ფოტოქაღალდი",ams:"4 ფერი · AMS"})[s.rear],
          "წინა ყდა: " + ({title:"რელიეფი",paper:"ფოტოქაღალდი",ams:"4 ფერი · AMS"})[s.cover],
          s.filled ? s.pages === "ams" ? "გვერდები: 4 ფერი · AMS" : "გვერდები: ფოტოქაღალდი (Photos-A4.pdf)" : "ცარიელი ჩარჩოები",
          ...(albumSlots(s).some(p => p.kind === "ams") ? ["AMS 1–4: " + albumPalettes[s.palette].join(" / ")] : []),
          "ყდა: " + ([s.title, s.cover === "title" && s.subtitle].filter(Boolean).join(" / ") || "წარწერის გარეშე") + " · " + s.font,
          ...(s.cover === "title" ? ["დეკორი: " + ({ heart: "გული", daisy: "გვირილა", stars: "ვარსკვლავები", none: "გარეშე" })[s.motif]] : []),
          "ყდა / დეკორი / ჩარჩოები: " + s.colors.map(c).join(" / "),
          s.binding === "book" ? "ორმხრივი ფურცლები · " + Math.ceil(s.count/2) + " გაშლა · ხისტი სახსრები ფილამენტის ღერძზე" : "რელსის ღრეჩო: " + s.clearance + " მმ",
        ],
      };
    case "ornament":
      return { variant: { ball: "ბურთი", star: "ვარსკვლავი", tree: "ნაძვის ხე", heart: "გული" }[s.shape] + " · " + s.size + " მმ", lines: ["წარწერა: " + s.name + (s.line2 ? " / " + s.line2 : ""), "ფერები: " + s.colors.map(c).join(" + ")] };
    case "keychain":
      return { variant: (s.style === "bubble" ? "კონტურით" : "ფირფიტა") + " · ასო " + s.size + " მმ", lines: ["ტექსტი: " + s.text, "ფერები: " + s.colors.map(c).join(" + ")] };
    case "topper":
      return { variant: "სიგანე " + s.width + " მმ", lines: ["ტექსტი: " + s.line1 + (s.line2 ? " / " + s.line2 : ""), "ფერები: " + s.colors.map(c).join(" + ")] };
    case "puzzle":
      return { variant: "ასო " + s.size + " მმ · " + Array.from(s.name).length + " ასო", lines: ["სახელი: " + s.name + (s.capitals ? " (მთავრული)" : ""), "დაფა: " + c(s.colors[0]) + " · ასოები: " + s.colors.slice(1).map(c).join(", ")] };
    case "duo":
      return { variant: "უჯრა " + s.cell + " მმ", lines: ["მარცხნიდან: " + s.a + " · მარჯვნიდან: " + s.b, "ფერი: " + c(s.colors[0])] };
    case "voice":
      return {
        variant: (s.style === "bars" ? "ფირფიტა" : "წრე") + " · " + s.size + " მმ" + (s.qr ? " · QR" : ""),
        lines: [s.title || s.subtitle ? "წარწერა: " + [s.title, s.subtitle].filter(Boolean).join(" / ") : "წარწერის გარეშე", "ფერები: " + s.colors.map(c).join(" + ")],
      };
  }
}

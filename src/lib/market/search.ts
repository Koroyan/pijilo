import { categories, colorFamilies, departments, lines } from "@/config/market-taxonomy";
import type { Localized } from "@/i18n/config";
import type { MarketProduct } from "./catalog";

/**
 * Market search in Georgian, English and Russian, whatever the page language
 * ("წითელი აკრილი", "red acrylic", "красный акрил" all work).
 *
 * Each product has two texts:
 * - core: what the product itself is (name, codes, range, line, color family, product-type words);
 * - wide: core + its category and department names, used only when nothing matches the core,
 *   so "ფუნჯი" lists brushes rather than every "ფუნჯის საღებავი".
 * Words match from their start ("set" does not find "Sunset"); Georgian and Russian endings are
 * dropped from the query ("აკრილის" = "აკრილი", "кисти" = "кисть"); codes match with or without dots.
 */

export type SearchEntry = { core: string; wide: string; group: string; codes: string; name: string; own: string; id: string };
type Term = { code: string | null; parts: string[] };

const all = (n: Localized) => `${n.ka} ${n.en} ${n.ru}`;

/** " word word " — lowercase, letters and digits only, so " " + stem marks the start of a word. */
const words = (s: string) => ` ${s.toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

// Product-type words a product's own English name and range imply, in Georgian and Russian.
const NAME_WORDS: [RegExp, string][] = [
  [/\bbrush/, "ფუნჯი кисть"],
  [/airbrush/, "აეროგრაფი аэрограф"],
  [/thinner|diluent/, "გამხსნელი განმზავებელი разбавитель solvent"],
  [/varnish/, "ლაქი лак lacquer"],
  [/primer/, "გრუნტი грунт"],
  [/\bgesso/, "გესო грунт"],
  [/\bwash/, "რეცხვა отмывка"],
  [/\bink\b/, "მელანი тушь чернила"],
  [/metal|alumin|chrome/, "მეტალიკი ლითონი металлик металл"],
  [/\bgold/, "ოქრო ოქროსფერი золото золотой"],
  [/silver/, "ვერცხლი ვერცხლისფერი серебро серебряный"],
  [/copper/, "სპილენძი медь медный"],
  [/bronze|brass/, "ბრინჯაო თითბერი бронза латунь"],
  [/steel|\biron\b/, "ფოლადი რკინა сталь железо"],
  [/\brust/, "ჟანგი ржавчина"],
  [/\bmud\b|\bearth|\bsoil|\bdust/, "ტალახი მიწა მტვერი грязь земля пыль"],
  [/\bsets?\b|colou?rs\b|\bcase\b|\bkit\b/, "ნაკრები набор"],
  [/glaze/, "ლესირება лессировка"],
  [/gloss/, "პრიალა глянцевый глянец"],
  [/\bmatt?e?\b/, "მქრქალი матовый"],
  [/satin/, "ატლასი сатиновый"],
  [/cleaner/, "საწმენდი очиститель"],
  [/\bmask/, "ნიღაბი маска"],
  [/\bglue|cement|adhesive/, "წებო клей"],
  [/putty|filler/, "შპაკლი шпатлевка"],
  [/medium/, "მედიუმი медиум"],
  [/pigment/, "პიგმენტი пигмент"],
  [/fluo/, "ფლუორესცენტური флуоресцентный неоновый"],
  [/watercolou?r/, "აკვარელი акварель"],
  [/textile|fabric/, "ქსოვილი текстиль ткань"],
  [/texture|paste|pumice/, "ტექსტურა პასტა паста текстура"],
  [/palette/, "პალიტრა палитра"],
  [/stencil/, "ტრაფარეტი трафарет"],
  [/grass|tuft|foliage|leaves|leaf|\bmoss/, "ბალახი ფოთოლი ხავსი трава листва мох"],
  [/\bwater\b/, "წყალი вода"],
  [/\bsnow|\bice\b/, "თოვლი ყინული снег лед"],
  [/blood/, "სისხლი кровь"],
  [/flesh|\bskin/, "კანი телесный кожа"],
  [/blade|knife|cutter|scalpel|scriber/, "დანა პირი нож лезвие резак"],
  [/tweezer/, "პინცეტი пинцет"],
  [/\bfiles?\b|sand(er|ing|paper)|abrasive|\bgrit/, "ქლიბი ზუმფარა напильник наждак"],
  [/drill|pin vice/, "ბურღი сверло"],
  [/\bsaw\b/, "ხერხი пила"],
  [/clamp|\bclips?\b|holder/, "სამაგრი зажим держатель"],
  [/\btape/, "ლენტი скотч лента"],
  [/compressor/, "კომპრესორი компрессор"],
  [/needle/, "ნემსი игла"],
  [/nozzle/, "საქშენი сопло"],
  [/\bhose/, "შლანგი шланг"],
  [/\bbook\b|\bvol\b|monograph/, "წიგნი книга"],
  [/bottle/, "ბოთლი флакон"],
  [/pipette/, "პიპეტი пипетка"],
  [/\bstand\b|display|organi[sz]er|\brack\b/, "სადგამი თარო подставка органайзер"],
  [/sponge|moisture/, "სველი პალიტრა мокрая палитра"],
  [/crackle/, "კრაკელიური кракелюр"],
];

// Basic colour words in a product's English name, in Georgian and Russian: "შავი" / "черный" find and rank
// "Black", "Gloss Black"… first (the colour family alone also holds very dark blues and greens).
const NAME_COLORS: [RegExp, string][] = [
  [/\bblack/, "შავი черный"],
  [/\bwhite/, "თეთრი белый"],
  [/\bred\b|crimson|scarlet/, "წითელი красный"],
  [/\bblue/, "ლურჯი ცისფერი синий голубой"],
  [/\bgreen/, "მწვანე зеленый"],
  [/yellow/, "ყვითელი желтый"],
  [/orange/, "ნარინჯისფერი оранжевый"],
  [/brown|umber|sienna/, "ყავისფერი коричневый"],
  [/\bgr[ae]y/, "ნაცრისფერი серый"],
  [/\bpink|\brose\b/, "ვარდისფერი розовый"],
  [/purple|violet/, "იისფერი фиолетовый"],
  [/\bbeige|\bsand\b|khaki/, "ბეჟი бежевый"],
  [/turquoise|\bteal/, "ფირუზისფერი бирюзовый"],
];

// What whole lines are.
const LINE_WORDS: Record<string, string> = {
  "surface-primer": "გრუნტი грунт primer",
  "metal-color": "მეტალიკი ლითონი металлик металл metallic",
  "liquid-metal": "მეტალიკი ლითონი металлик металл metallic",
  "true-metallic": "მეტალიკი ლითონი металлик металл metallic",
  "the-shifters": "მეტალიკი ფერცვალებადი металлик хамелеон metallic",
  brushes: "ფუნჯი кисть brush",
  varnish: "ლაქი лак",
  "artist-varnish": "ლაქი лак",
  gesso: "გესო гессо грунт",
  "artist-mediums": "მედიუმი медиум",
  "artist-textures": "ტექსტურა текстура",
  "auxiliary-fa": "აეროგრაფი მედიუმი аэрограф медиум",
  watercolor: "აკვარელი акварель",
  textile: "ქსოვილი текстиль ткань",
  tools: "ხელსაწყო инструмент tool",
  accessories: "აქსესუარი аксессуар accessory",
  "wet-palette": "სველი პალიტრა мокрая палитра",
  scenics: "დიორამა დეკორი диорама декор",
  scenery: "დიორამა ბალახი диорама трава",
  stencils: "ტრაფარეტი трафарет",
  books: "წიგნი книга",
  airbrush: "აეროგრაფი аэрограф",
  "pigment-fx": "პიგმენტი пигмент",
  "wash-fx": "რეცხვა отмывка",
  "weathering-fx": "ცვეთა ეფექტი везеринг эффект",
  "diorama-fx": "დიორამა ტექსტურა диорама текстура",
  aerosol: "სპრეი აეროზოლი спрей аэрозоль",
};
const ACRYLIC = new Set([
  "model-color", "model-air", "game-color", "game-air", "xpress-color", "mecha-color", "squidmar", "wizkids",
  "surface-primer", "premium", "artist-acrylic", "artist-fluid", "studio-acrylic",
]);
const PAINT_CATEGORIES = new Set(["brush-paints", "airbrush-paints", "metallics", "acrylics", "watercolor-textile"]);

const compact = (s: string) => s.toLowerCase().replace(/[.\s/-]/g, "");

function entry(p: MarketProduct): SearchEntry {
  const line = lines[p.line];
  const english = `${p.name} ${p.range ?? ""}`.toLowerCase();
  const family = colorFamilies.find((c) => c.id === p.family);
  const category = categories.find((c) => c.id === p.category);
  const dept = departments.find((d) => d.id === p.dept);
  // A brand ("Model Color") names the product; a descriptive line name ("Airbrushes & Compressors")
  // describes the whole line, so it only counts in the wide search and in ranking.
  const lineName = line ? all(line.name) : "";
  const brand = line && line.name.ka === line.name.en;
  const nameColors = NAME_COLORS.filter(([re]) => re.test(p.name.toLowerCase()))
    .map(([, w]) => w)
    .join(" ");
  const core = [
    p.name, nameColors, p.range, p.vol, p.ref, p.id, p.custom && p.brand, p.custom && p.description,
    brand && lineName,
    family && all(family.name),
    LINE_WORDS[p.line],
    ACRYLIC.has(p.line) && "აკრილი акрил acrylic",
    PAINT_CATEGORIES.has(p.category) && "საღებავი краска paint",
    ...NAME_WORDS.filter(([re]) => re.test(english)).map(([, w]) => w),
  ]
    .filter(Boolean)
    .join(" ");
  // What the product is grouped under: its category and a descriptive line name (brands are already in core).
  const group = `${brand ? "" : lineName} ${category ? all(category.name) : ""}`;
  return {
    core: words(core),
    wide: words(`${core} ${group} ${dept ? all(dept.name) : ""}`),
    group: words(group),
    codes: [p.ref, p.id, p.barcode ?? ""].map(compact).join("|"),
    name: words(`${p.name} ${nameColors}`),
    own: words(`${lineName} ${LINE_WORDS[p.line] ?? ""}`),
    id: compact(p.id),
  };
}

export const buildSearchIndex = (products: MarketProduct[]) => new Map(products.map((p) => [p.id, entry(p)]));

const KA = /[ა-ჿ]/;
const RU = /[а-я]/;
const KA_END = /(ებისთვის|ისთვის|ებით|ების|ებში|ებზე|ებს|ები|ით|ის|ად|ში|ზე|ს|ი|ო|ა|ე)$/;
const RU_END = /(иями|ями|ами|ого|его|ому|ему|ыми|ими|ой|ей|ий|ый|ая|яя|ое|ее|ые|ие|ую|юю|ом|ем|ах|ях|ов|ев|а|я|ы|и|у|ю|е|о|ь|й)$/;

/** Drops a grammatical ending, keeping at least three letters. */
function stem(w: string) {
  if (/\d/.test(w)) return w;
  const s = KA.test(w)
    ? w.replace(KA_END, "")
    : RU.test(w)
      ? w.replace(RU_END, "")
      : w.length > 3
        ? w.replace(/(sh|ch|x|ss)es$/, "$1").replace(/(?<!s)s$/, "")
        : w;
  return s.length >= 3 ? s : w;
}

export function parseQuery(q: string): Term[] {
  return q
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => ({
      code: /\d/.test(raw) ? compact(raw) : null,
      parts: words(raw).trim().split(" ").filter(Boolean).map(stem),
    }))
    .filter((t) => t.code || t.parts.length);
}

const has = (text: string, t: Term) => t.parts.length > 0 && t.parts.every((s) => text.includes(` ${s}`));
const hasAll = (text: string, e: SearchEntry, terms: Term[]) =>
  terms.every((t) => (t.code !== null && e.codes.includes(t.code)) || has(text, t));

/**
 * The test for a query, or null when there is none:
 * - the product itself must match (core); only when nothing does, its category names count too (wide);
 * - a phrase of two or more words that names a category or line ("აეროგრაფის საღებავი") adds that whole group.
 */
export function searchFilter(index: Map<string, SearchEntry>, terms: Term[]) {
  if (!terms.length) return null;
  let wide = true;
  for (const e of index.values()) if (hasAll(e.core, e, terms)) { wide = false; break; }
  return (id: string) => {
    const e = index.get(id);
    return !!e && (hasAll(wide ? e.wide : e.core, e, terms) || (terms.length > 1 && hasAll(e.group, e, terms)));
  };
}

/**
 * Ranking: the exact code, then products whose line is what was searched ("ფუნჯი" → the brushes before
 * brush cleaners), then names starting with the query, then names containing every word.
 */
export function score(e: SearchEntry, terms: Term[], q: string) {
  if (!terms.length) return 0;
  const start = words(q).trimEnd();
  return (
    (e.id === compact(q) ? 8 : 0) +
    (terms.every((t) => has(e.own, t)) ? 4 : 0) +
    (start.length > 1 && e.name.startsWith(start) ? 2 : 0) +
    (terms.every((t) => has(e.name, t)) ? 1 : 0) -
    // Among equal matches the shorter name is the closer one: "Black" before "Black Violet".
    e.name.length / 10_000
  );
}

/**
 * PIJILO 3D city map ("სადაც გავიცანით"): a place cut from OpenStreetMap as a multi-colour print. Relief, water, parks,
 * sand and roads are thin coloured skins on the ground; buildings rise above them. Every layer is assigned a
 * filament and the AMS loads 4 or 8 at once, so the print runs without a manual filament change.
 * The spec is what the customer chooses. Pure module (browser, server and the Node build script).
 */
import type { FontKey } from "../maker/text.ts";

/** Map layers, in the order the studio lists them. */
export const cityLayers = ["terrain", "water", "green", "sand", "buildings", "roads", "frame", "markers"] as const;
export type CityLayer = (typeof cityLayers)[number];
export const layerNames: Record<CityLayer, { ka: string; en: string; ru: string }> = {
  terrain: { ka: "რელიეფი", en: "Terrain", ru: "Рельеф" },
  water: { ka: "წყალი", en: "Water", ru: "Вода" },
  green: { ka: "მწვანე ზონები", en: "Green areas", ru: "Зелёные зоны" },
  sand: { ka: "ქვიშა", en: "Sand", ru: "Песок" },
  buildings: { ka: "შენობები", en: "Buildings", ru: "Здания" },
  roads: { ka: "გზები", en: "Roads", ru: "Дороги" },
  frame: { ka: "ჩარჩო", en: "Frame", ru: "Рамка" },
  markers: { ka: "ნიშნები და წარწერა", en: "Markers & text", ru: "Метки и надпись" },
};

/** Filaments the workshop stocks (Bambu PLA Basic / Matte shades). Keys go in specs; hex drives preview and 3MF. */
export const cityFilaments = {
  white: { hex: "#F4F3EF", ka: "თეთრი", en: "White", ru: "Белый" },
  ivory: { hex: "#E9E2D0", ka: "სპილოსძვლისფერი", en: "Ivory", ru: "Слоновая кость" },
  beige: { hex: "#DDD2BE", ka: "ბეჟი", en: "Beige", ru: "Бежевый" },
  sand: { hex: "#E6CF97", ka: "ქვიშისფერი", en: "Sand", ru: "Песочный" },
  lightgray: { hex: "#C9CBCD", ka: "ღია ნაცრისფერი", en: "Light gray", ru: "Светло-серый" },
  gray: { hex: "#8E9089", ka: "ნაცრისფერი", en: "Gray", ru: "Серый" },
  charcoal: { hex: "#3B3C3F", ka: "მუქი ნაცრისფერი", en: "Charcoal", ru: "Графит" },
  black: { hex: "#1B1B1D", ka: "შავი", en: "Black", ru: "Чёрный" },
  sky: { hex: "#7DB9E3", ka: "ცისფერი", en: "Sky blue", ru: "Голубой" },
  blue: { hex: "#2F6DB5", ka: "ლურჯი", en: "Blue", ru: "Синий" },
  navy: { hex: "#16294A", ka: "მუქი ლურჯი", en: "Navy", ru: "Тёмно-синий" },
  teal: { hex: "#2E9C98", ka: "ფირუზისფერი", en: "Teal", ru: "Бирюзовый" },
  lightgreen: { hex: "#9DC872", ka: "ღია მწვანე", en: "Light green", ru: "Светло-зелёный" },
  green: { hex: "#3F8E43", ka: "მწვანე", en: "Green", ru: "Зелёный" },
  olive: { hex: "#5E6B45", ka: "მუქი მწვანე", en: "Dark green", ru: "Тёмно-зелёный" },
  wood: { hex: "#C49A6C", ka: "ხისფერი", en: "Wood", ru: "Древесный" },
  brown: { hex: "#6E4F3A", ka: "ყავისფერი", en: "Brown", ru: "Коричневый" },
  red: { hex: "#C8282E", ka: "წითელი", en: "Red", ru: "Красный" },
  pink: { hex: "#EE9CBB", ka: "ვარდისფერი", en: "Pink", ru: "Розовый" },
  gold: { hex: "#D7A642", ka: "ოქროსფერი", en: "Gold", ru: "Золотой" },
} as const;
export type CityFilament = keyof typeof cityFilaments;
export const cityFilamentKeys = Object.keys(cityFilaments) as CityFilament[];
const isFilament = (v: unknown): v is CityFilament => typeof v === "string" && Object.hasOwn(cityFilaments, v);

export type CityColors = Record<CityLayer, CityFilament>;
type Look = { ka: string; en: string; ru: string; 4: CityColors; 8: CityColors };
const look = (
  names: [string, string, string],
  eight: [CityFilament, CityFilament, CityFilament, CityFilament, CityFilament, CityFilament, CityFilament, CityFilament],
  four: [CityFilament, CityFilament, CityFilament, CityFilament, CityFilament, CityFilament, CityFilament, CityFilament],
): Look => {
  const map = (v: CityFilament[]) => Object.fromEntries(cityLayers.map((l, i) => [l, v[i]])) as CityColors;
  return { ka: names[0], en: names[1], ru: names[2], 8: map(eight), 4: map(four) };
};
/**
 * Styles. Order of the colours: terrain, water, green, sand, buildings, roads, frame, markers. The four-colour version
 * of each style folds the eight layers into four filaments.
 */
export const cityLooks = {
  atlas: look(
    ["ატლასი", "Atlas", "Атлас"],
    ["beige", "teal", "green", "sand", "white", "charcoal", "navy", "red"],
    ["beige", "teal", "teal", "beige", "white", "navy", "navy", "navy"],
  ),
  blueprint: look(
    ["ნახაზი", "Blueprint", "Чертёж"],
    ["navy", "sky", "teal", "gray", "white", "lightgray", "blue", "gold"],
    ["navy", "sky", "sky", "navy", "white", "lightgray", "navy", "white"],
  ),
  tuscany: look(
    ["ტოსკანა", "Tuscany", "Тоскана"],
    ["sand", "teal", "olive", "ivory", "brown", "white", "wood", "red"],
    ["sand", "olive", "olive", "sand", "brown", "ivory", "brown", "ivory"],
  ),
  mint: look(
    ["პიტნა", "Mint", "Мята"],
    ["lightgreen", "blue", "green", "beige", "ivory", "teal", "white", "pink"],
    ["lightgreen", "teal", "teal", "lightgreen", "ivory", "green", "teal", "ivory"],
  ),
  graphite: look(
    ["გრაფიტი", "Graphite", "Графит"],
    ["lightgray", "black", "gray", "beige", "charcoal", "white", "black", "gold"],
    ["lightgray", "gray", "gray", "lightgray", "charcoal", "white", "charcoal", "white"],
  ),
  clean: look(
    ["სუფთა", "Clean", "Чистый"],
    ["beige", "sky", "lightgreen", "sand", "white", "charcoal", "white", "red"],
    ["white", "sky", "lightgreen", "white", "white", "charcoal", "white", "charcoal"],
  ),
  classic: look(
    ["კლასიკური", "Classic", "Классика"],
    ["lightgray", "blue", "green", "sand", "white", "charcoal", "charcoal", "red"],
    ["lightgray", "blue", "green", "lightgray", "white", "white", "lightgray", "blue"],
  ),
  love: look(
    ["სიყვარული", "Love", "Любовь"],
    ["ivory", "sky", "lightgreen", "sand", "white", "gray", "pink", "red"],
    ["white", "sky", "white", "white", "white", "gray", "white", "red"],
  ),
  alpine: look(
    ["ალპური", "Alpine", "Альпийский"],
    ["olive", "blue", "green", "sand", "white", "beige", "olive", "red"],
    ["olive", "blue", "olive", "olive", "white", "beige", "olive", "beige"],
  ),
  wood: look(
    ["ხე", "Wood", "Дерево"],
    ["wood", "navy", "olive", "sand", "white", "brown", "brown", "red"],
    ["wood", "navy", "wood", "wood", "white", "brown", "brown", "brown"],
  ),
  ocean: look(
    ["ოკეანე", "Ocean", "Океан"],
    ["white", "navy", "teal", "sand", "white", "blue", "navy", "red"],
    ["white", "navy", "teal", "white", "white", "blue", "navy", "navy"],
  ),
  night: look(
    ["ღამე", "Night", "Ночь"],
    ["charcoal", "navy", "olive", "brown", "white", "gold", "black", "red"],
    ["charcoal", "navy", "charcoal", "charcoal", "white", "gold", "charcoal", "gold"],
  ),
} satisfies Record<string, Look>;
export type CityLook = keyof typeof cityLooks;
export const cityLookKeys = Object.keys(cityLooks) as CityLook[];

export const citySizes = [100, 150, 200] as const;
export type CitySize = (typeof citySizes)[number];
export const cityShapes = ["square", "rect", "circle", "hexagon", "heart", "boundary", "draw"] as const;
export type CityShape = (typeof cityShapes)[number];
export const cityRoads = ["main", "all", "paths"] as const;
export type CityRoads = (typeof cityRoads)[number];
export const markerIcons = ["heart", "pin", "star"] as const;
export type MarkerIcon = (typeof markerIcons)[number];
export type CityMarker = { lat: number; lon: number; icon: MarkerIcon };
/** Ground metres across the long side of the map. */
export const SPAN_MIN = 100,
  SPAN_MAX = 8000;
/** Relief: the highest point above the lowest, in mm (never more than twice the true scale). 0 = flat. */
export const reliefSteps = [0, 4, 8, 14] as const;
export const heightSteps = [0.5, 0.75, 1, 1.5, 2, 3] as const;

export type CitySpec = {
  product: "city";
  lat: number;
  lon: number;
  span: number;
  shape: CityShape;
  outline?: Point[];
  size: CitySize;
  ams: 4 | 8;
  look: CityLook | "custom";
  colors: CityColors;
  /** Height of the relief in mm (0 = flat). */
  relief: (typeof reliefSteps)[number];
  /** Vertical exaggeration of the buildings. */
  heights: (typeof heightSteps)[number];
  roads: CityRoads;
  markers: CityMarker[];
  title: string;
  subtitle: string;
  font: FontKey;
  /** The searched place's name, for the workshop. */
  place: string;
};

export const defaultCity = (): CitySpec => ({
  product: "city",
  lat: 41.6925,
  lon: 44.8015,
  span: 800,
  shape: "square",
  size: 150,
  ams: 4,
  look: "atlas",
  colors: { ...cityLooks.atlas[4] },
  relief: 4,
  heights: 1,
  roads: "all",
  markers: [],
  title: "",
  subtitle: "",
  font: "sans",
  place: "",
});

/** The distinct filaments in use, in layer order: AMS slot 1, 2, … */
export function amsSlots(colors: CityColors) {
  const slots: CityFilament[] = [];
  for (const l of cityLayers) if (!slots.includes(colors[l])) slots.push(colors[l]);
  return slots;
}

/** Letters, digits and a little punctuation (the maker fonts carry these, the middle dot too). */
const textPattern = /^[\p{L}\p{N} .,!?'’"&+\-–:;()/№#*·]*$/u;
export const cleanCityText = (s: unknown, max: number) => {
  if (typeof s !== "string") return null;
  const v = s.replace(/\s+/g, " ").trim();
  return v.length <= max && textPattern.test(v) ? v : null;
};

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const pick = <T extends string | number>(list: readonly T[], v: unknown) => (list.includes(v as T) ? (v as T) : null);
const r5 = (v: number) => Math.round(v * 1e5) / 1e5;

/** A checked copy of untrusted input, or null. */
export function readCity(input: unknown): CitySpec | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  if (o.product !== "city") return null;
  const contour = o.shape === "boundary" || o.shape === "draw";
  const outline = contour ? readOutline(o.outline) : null;
  if (contour && !outline) return null;
  if (o.shape === "draw" && outline && outline.length > DRAW_MAX) return null;
  const lat = num(o.lat, -80, 80),
    lon = num(o.lon, -180, 180),
    span = num(o.span, contour ? 25 : SPAN_MIN, contour ? OUTLINE_SPAN_MAX : SPAN_MAX);
  const shape = pick(cityShapes, o.shape),
    size = pick(citySizes, o.size),
    ams = pick([4, 8] as const, o.ams);
  const relief = pick(reliefSteps, o.relief),
    heights = pick(heightSteps, o.heights),
    roads = pick(cityRoads, o.roads);
  const lookKey = o.look === "custom" ? "custom" : pick(cityLookKeys, o.look);
  const font = pick(["sans", "serif", "script"] as const, o.font);
  const title = cleanCityText(o.title, 40),
    subtitle = cleanCityText(o.subtitle, 40);
  const place = typeof o.place === "string" ? o.place.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 120) : "";
  if (lat === null || lon === null || span === null || !shape || !size || !ams || relief === null || !heights || !roads || !lookKey || !font) return null;
  if (title === null || subtitle === null) return null;
  const c = o.colors as Record<string, unknown> | undefined;
  if (!c || typeof c !== "object" || !cityLayers.every((l) => isFilament(c[l]))) return null;
  const colors = Object.fromEntries(cityLayers.map((l) => [l, c[l]])) as CityColors;
  if (amsSlots(colors).length > ams) return null;
  if (!Array.isArray(o.markers) || o.markers.length > 3) return null;
  const markers: CityMarker[] = [];
  for (const m of o.markers as unknown[]) {
    const v = m as Record<string, unknown>;
    const mlat = num(v?.lat, -80, 80),
      mlon = num(v?.lon, -180, 180),
      icon = pick(markerIcons, v?.icon);
    if (mlat === null || mlon === null || !icon) return null;
    markers.push({ lat: r5(mlat), lon: r5(mlon), icon });
  }
  return {
    product: "city",
    lat: contour ? +lat.toFixed(7) : r5(lat),
    lon: contour ? +lon.toFixed(7) : r5(lon),
    ...(outline ? { outline } : {}),
    span: Math.round(span),
    shape,
    size,
    ams,
    look: lookKey,
    colors,
    relief,
    heights,
    roads,
    markers,
    title,
    subtitle,
    font,
    place,
  };
}

// ── Geometry of the frame ──

/** Width and height of the map (without the text ledge), in mm. */
export function frameSize(s: Pick<CitySpec, "shape" | "size" | "outline">) {
  const L = s.size;
  if (isContour(s.shape) && s.outline) {
    const { w, h } = extents(s.outline);
    return { w: +(w * L).toFixed(2), h: +(h * L).toFixed(2) };
  }
  if (s.shape === "rect") return { w: L, h: Math.round(L * 0.75) };
  if (s.shape === "hexagon") return { w: L, h: +(L * Math.sqrt(3) / 2).toFixed(2) };
  return { w: L, h: L };
}
/** Ground metres per model millimetre. */
export const metresPerMm = (s: Pick<CitySpec, "span" | "size">) => s.span / s.size;

const R = 6378137;
const mercX = (lon: number) => (R * lon * Math.PI) / 180;
const mercY = (lat: number) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/** Latitude/longitude → model millimetres (centre at 0, 0; north is +y). */
export function project(s: Pick<CitySpec, "lat" | "lon" | "span" | "size">, lat: number, lon: number): [number, number] {
  const k = Math.cos((s.lat * Math.PI) / 180) / metresPerMm(s);
  return [(mercX(lon) - mercX(s.lon)) * k, (mercY(lat) - mercY(s.lat)) * k];
}
/** Model millimetres → latitude/longitude. */
export function unproject(s: Pick<CitySpec, "lat" | "lon" | "span" | "size">, x: number, y: number) {
  const k = Math.cos((s.lat * Math.PI) / 180) / metresPerMm(s);
  const X = mercX(s.lon) + x / k,
    Y = mercY(s.lat) + y / k;
  return { lat: (Math.atan(Math.exp(Y / R)) * 360) / Math.PI - 90, lon: (X / R) * (180 / Math.PI) };
}

/** Points are normalized to the longest side of a north-up Web Mercator box.
 * A shape is stored with the order, so a later edit to a border cannot change a print. */
export type Point = [number, number];
export const OUTLINE_MAX = 320;
export const DRAW_MAX = 80;
export const OUTLINE_SPAN_MAX = 100000;
export const isContour = (shape: CityShape) => shape === "draw" || shape === "boundary";

function extents(p: Point[]) {
  const x = p.map(a => a[0]), y = p.map(a => a[1]);
  const l = Math.min(...x), r = Math.max(...x), b = Math.min(...y), t = Math.max(...y);
  return { w: r-l, h: t-b, cx: (l+r)/2, cy: (b+t)/2 };
}
function turn(a: Point, b: Point, c: Point) {
  return (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
}
function intersects(a: Point,b: Point,c: Point,d: Point) {
  for (const k of [0,1]) if (Math.max(a[k],b[k]) < Math.min(c[k],d[k]) || Math.max(c[k],d[k]) < Math.min(a[k],b[k])) return false;
  return turn(a,b,c)*turn(a,b,d) <= 0 && turn(c,d,a)*turn(c,d,b) <= 0;
}
export function readOutline(raw: unknown): Point[] | null {
  if (!Array.isArray(raw) || raw.length < 3 || raw.length > OUTLINE_MAX) return null;
  if (!raw.every(p => Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(v) && Math.abs(v) <= .5))) return null;
  const p = raw as Point[];
  const { w,h,cx,cy } = extents(p);
  if (Math.max(w,h) < .99999 || Math.min(w,h) < .05 || Math.abs(cx) + Math.abs(cy) > .00001) return null;
  let area = 0;
  for (let i=0; i<p.length; i++) {
    const a=p[i], b=p[(i+1)%p.length], c=p[(i+2)%p.length];
    if (Math.hypot(a[0]-b[0],a[1]-b[1]) < .00001) return null;
    if (Math.abs(turn(a,b,c)) < 1e-13 && (a[0]-b[0])*(c[0]-b[0]) + (a[1]-b[1])*(c[1]-b[1]) > 0) return null;
    area += a[0]*b[1] - a[1]*b[0];
    for (let j=i+2; j<p.length; j++) {
      if (i===0 && j===p.length-1) continue;
      if (intersects(a,b,p[j],p[(j+1)%p.length])) return null;
    }
  }
  if (Math.abs(area) < .04) return null;
  return area < 0 ? p.slice().reverse() : p.slice();
}

export type Contour = { lat: number; lon: number; span: number; outline: Point[] };
/** Fit [longitude, latitude] vertices without stretching either axis. */
export function fitContour(vertices: Point[]): Contour | null {
  if (vertices.length < 3 || vertices.length > OUTLINE_MAX ||
      vertices.some(([x,y]) => !(Math.abs(x) <= 180 && Math.abs(y) <= 80))) return null;
  const p = vertices.map(([x,y]):Point => [mercX(x),mercY(y)]);
  const { w,h,cx,cy } = extents(p);
  const lon = cx / R * 180 / Math.PI;
  const lat = Math.atan(Math.sinh(cy / R)) * 180 / Math.PI;
  const length = Math.max(w,h);
  const span = Math.round(length * Math.cos(lat*Math.PI/180));
  if (span < 25 || span > OUTLINE_SPAN_MAX) return null;
  const outline = readOutline(p.map(([x,y]) => [+((x-cx)/length).toFixed(6),+((y-cy)/length).toFixed(6)]));
  return outline ? { lat:+lat.toFixed(7), lon:+lon.toFixed(7), span, outline } : null;
}

/** The outline of the map, centred on the origin, counter-clockwise (mm). */
export function shapeOutline(s: Pick<CitySpec, "shape" | "size" | "outline">): Point[] {
  if (isContour(s.shape) && s.outline) return s.outline.map(([x,y]) => [x*s.size, y*s.size]);
  const { w, h } = frameSize(s);
  const out: [number, number][] = [];
  if (s.shape === "circle") {
    for (let i = 0; i < 160; i++) out.push([(w / 2) * Math.cos((i / 160) * 2 * Math.PI), (w / 2) * Math.sin((i / 160) * 2 * Math.PI)]);
    return out;
  }
  if (s.shape === "hexagon") {
    for (let i = 0; i < 6; i++) out.push([(w / 2) * Math.cos((i * Math.PI) / 3), (w / 2) * Math.sin((i * Math.PI) / 3)]);
    return out;
  }
  if (s.shape === "heart") {
    // The classic heart curve, scaled into the w × h box.
    const raw: [number, number][] = [];
    for (let i = 0; i < 180; i++) {
      const t = (i / 180) * 2 * Math.PI;
      raw.push([16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]);
    }
    const xs = raw.map((p) => p[0]),
      ys = raw.map((p) => p[1]);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys);
    // The curve runs clockwise: reverse it.
    return raw.map(([x, y]): [number, number] => [((x - x0) / (x1 - x0) - 0.5) * w, ((y - y0) / (y1 - y0) - 0.5) * h]).reverse();
  }
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ];
}

// ── Prices ──
/**
 * The text stands on the frame's ledge, so it must not share the frame's filament: when the markers' colour is the frame's, the
 * text takes the first other colour already in the AMS (white buildings, usually). Works on filaments or on hex values.
 */
export function textLayer<T>(c: Record<CityLayer, T>): CityLayer {
  if (c.markers !== c.frame) return "markers";
  return (["buildings", "roads", "water", "green", "terrain", "sand"] as const).find((l) => c[l] !== c.frame) ?? "markers";
}
/** The layer whose filament a part prints in. */
export const partLayer = <T,>(p: { name: string; layer: CityLayer }, c: Record<CityLayer, T>) => (p.name === "Text" ? textLayer(c) : p.layer);

export const cityPriceKeys = citySizes.flatMap((s) => [s + "-4", s + "-8"]);
export const cityPriceKey = (s: Pick<CitySpec, "size" | "ams">) => s.size + "-" + s.ams;
export const cityPrice = (prices: Record<string, number | null>, s: Pick<CitySpec, "size" | "ams">) => prices[cityPriceKey(s)] ?? null;

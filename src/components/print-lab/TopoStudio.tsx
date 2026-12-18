"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Box,
  CheckCircle2,
  ChevronDown,
  Heart,
  LoaderCircle,
  LocateFixed,
  Map as MapIcon,
  Minus,
  Mountain,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Spline,
} from "lucide-react";
import type { Locale } from "@/i18n/config";
import {
  topoSizes,
  topoAspects,
  topoPalettes,
  topoHeartPalettes,
  topoRelief,
  topoStep,
  topoIds,
  topoModel,
  topoLayout,
  topoCoords,
  topoMask,
  topoFit,
  topoFlat,
  topoHeight,
  topoProject,
  topoUnproject,
  topoHeartSize,
  TOPO_OUT,
  readTopo,
  priceFor,
  paintTexture,
  hexLuminance,
  type TopoSpec,
  type TopoMarker,
  type TopoPaletteName,
  type PaintModel,
  type Vec,
} from "@/lib/print-lab/model";
import type { MakerModel } from "@/lib/maker/build";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { MeshView, type Orbit } from "../maker/MeshView";
import { loadTerrain, shift, parseCoords, type Terrain } from "./terrain";
import { AdminFiles, errorText, postOrder, type Config } from "./shared";

type Preset = { id: string; ka: string; en: string; ru: string; lat: number; lon: number; span: number };
const presets: Preset[] = [
  { id: "kazbegi", ka: "ყაზბეგი", en: "Kazbegi", ru: "Казбеги", lat: 42.672, lon: 44.585, span: 16 },
  { id: "ushguli", ka: "უშგული", en: "Ushguli", ru: "Ушгули", lat: 42.95, lon: 43.06, span: 18 },
  { id: "mestia", ka: "მესტია", en: "Mestia", ru: "Местиа", lat: 43.045, lon: 42.727, span: 20 },
  { id: "tbilisi", ka: "თბილისი", en: "Tbilisi", ru: "Тбилиси", lat: 41.715, lon: 44.8, span: 20 },
  { id: "borjomi", ka: "ბორჯომი", en: "Borjomi", ru: "Боржоми", lat: 41.84, lon: 43.39, span: 20 },
  { id: "bakuriani", ka: "ბაკურიანი", en: "Bakuriani", ru: "Бакуриани", lat: 41.75, lon: 43.53, span: 14 },
  { id: "gudauri", ka: "გუდაური", en: "Gudauri", ru: "Гудаури", lat: 42.477, lon: 44.48, span: 14 },
  { id: "tusheti", ka: "თუშეთი", en: "Tusheti", ru: "Тушети", lat: 42.37, lon: 45.63, span: 24 },
  { id: "batumi", ka: "ბათუმი", en: "Batumi", ru: "Батуми", lat: 41.63, lon: 41.66, span: 24 },
];
/** A place cut to its border (public/maps/outlines.json, from OpenStreetMap): rings of lon, lat pairs. */
type Outline = { id: string; kind: "country" | "city" | "municipality" | "region"; ka: string; en: string; ru: string; rings: number[][] };
let outlineFile: Promise<Outline[]> | null = null;
const loadOutlines = () =>
  (outlineFile ??= fetch("/maps/outlines.json")
    .then((r) => (r.ok ? r.json() : Promise.reject(Error("outlines"))))
    .then((d: { places: Outline[] }) => d.places)
    .catch((e) => {
      outlineFile = null;
      throw e;
    }));
const paletteNames = Object.keys(topoPalettes) as TopoPaletteName[];
const start: Orbit = { yaw: -18, pitch: 40 };
type Frame = Pick<TopoSpec, "lat" | "lon" | "span" | "size" | "aspect">;
const sameFrame = (a: Frame, b: Frame) => a.lat === b.lat && a.lon === b.lon && a.span === b.span && a.size === b.size && a.aspect === b.aspect;

/**
 * A coarser copy of the relief for the 3D view. The side walls (around the outline too) are cut at every filament
 * change, so they show the same horizontal colour bands as the print (the view colours each triangle by the height of
 * its centre). The heart is a part of its own.
 */
function preview(g: PaintModel): MakerModel {
  const k = Math.max(1, Math.ceil(Math.max(g.nx, g.ny) / 200));
  const nx = Math.max(1, Math.round(g.nx / k)),
    ny = Math.max(1, Math.round(g.ny / k));
  const id = (i: number, j: number) => g.ids[Math.round((j * g.ny) / ny) * (g.nx + 1) + Math.round((i * g.nx) / nx)];
  const on = (i: number, j: number) => i >= 0 && j >= 0 && i <= nx && j <= ny && id(i, j) !== TOPO_OUT;
  const cell = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && on(i, j) && on(i + 1, j) && on(i, j + 1) && on(i + 1, j + 1);
  const P = (i: number, j: number): Vec => [(g.w * i) / nx, (g.h * (ny - j)) / ny, on(i, j) ? g.r.z[id(i, j)] : 0];
  const out: number[] = [];
  const tri = (a: Vec, b: Vec, c: Vec) => out.push(...a, ...b, ...c);
  const quad = (a: Vec, b: Vec, c: Vec, d: Vec) => (tri(a, b, c), tri(a, c, d));
  const at = (p: Vec, z: number): Vec => [p[0], p[1], z];
  const cuts = g.r.bands.slice(1).map((b) => b.from);
  // A wall from a to b (counter-clockwise from above, the land on the left), cut into the colour bands.
  const wall = (a: Vec, b: Vec) => {
    let z0 = 0;
    for (const z of cuts)
      if (z > z0 && z < Math.min(a[2], b[2]) - 1e-6) {
        quad(at(a, z0), at(b, z0), at(b, z), at(a, z));
        z0 = z;
      }
    quad(at(a, z0), at(b, z0), b, a);
  };
  for (let j = 0; j < ny; j++) {
    let run = -1;
    for (let i = 0; i <= nx; i++) {
      const inside = cell(i, j);
      if (inside) {
        quad(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j));
        if (!cell(i, j - 1)) wall(P(i + 1, j), P(i, j));
        if (!cell(i + 1, j)) wall(P(i + 1, j + 1), P(i + 1, j));
        if (!cell(i, j + 1)) wall(P(i, j + 1), P(i + 1, j + 1));
        if (!cell(i - 1, j)) wall(P(i, j), P(i, j + 1));
        if (run < 0) run = i;
      }
      // The bottom, one strip per run of cells.
      if (!inside && run >= 0) {
        const y0 = (g.h * (ny - j)) / ny,
          y1 = (g.h * (ny - j - 1)) / ny,
          x0 = (g.w * run) / nx,
          x1 = (g.w * i) / nx;
        quad([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]);
        run = -1;
      }
    }
  }
  const top = Math.max(g.r.z[g.peak - g.r.base] ?? 0, g.heart?.z1 ?? 0);
  const mesh = (list: number[]) => {
    const positions = Float32Array.from(list);
    return { positions, triangles: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i) };
  };
  const parts: MakerModel["parts"] = [{ name: "map", group: "map", filament: 1, mesh: mesh(out), min: [0, 0, 0], max: [g.w, g.h, top] }];
  const h = g.heart;
  if (h) {
    const list: number[] = [];
    const add = (...v: Vec[]) => v.forEach((p) => list.push(...p));
    const c0: Vec = [h.x, h.y, h.z0],
      c1: Vec = [h.x, h.y, h.z1];
    h.points.forEach(([x, y], n) => {
      const [x2, y2] = h.points[(n + 1) % h.points.length];
      add([x, y, h.z1], [x2, y2, h.z1], c1);
      add([x2, y2, h.z0], [x, y, h.z0], c0);
      add([x, y, h.z0], [x2, y2, h.z0], [x2, y2, h.z1], [x, y, h.z0], [x2, y2, h.z1], [x, y, h.z1]);
    });
    parts.push({ name: "heart", group: "heart", filament: 4, mesh: mesh(list), min: [h.x - h.size / 2, h.y - h.size / 2, h.z0], max: [h.x + h.size / 2, h.y + h.size / 2, h.z1] });
  }
  return {
    parts,
    // The first layer of every new filament sits above `from`, the top of the last layer before it.
    changes: g.r.bands.slice(1).map((b, i) => ({ z: b.from, filament: i + 2 })),
    colors: g.r.colors,
    size: [g.w, g.h, top],
    warnings: [],
    facts: {},
    supports: false,
  };
}

/**
 * Filament boundaries that give every colour a fair share of the land (cut-away points do not count). With water
 * present the first colour is the water; a palette whose first colour reads as water (`low`) then keeps it to the
 * lowest valleys. `count`: boundaries wanted, three (four colours) or two (three colours and a heart).
 */
function autoSplits(ids: Uint8Array, relief: number, low = 0.35, count = 3) {
  const hist = new Uint32Array(relief + 1);
  let total = 0;
  for (const v of ids) if (v !== TOPO_OUT) hist[v]++, total++;
  const q = (x: number) => {
    let n = 0;
    for (let i = 0; i <= relief; i++) if ((n += hist[i]) >= total * x) return i;
    return relief;
  };
  const water = hist[0] > total * 0.01 && hist[0] > hist[1] * 4;
  if (count === 2) {
    const a = Math.min(relief - 2, water ? 0 : q(low + 0.1));
    return [a, Math.min(relief - 1, Math.max(a + 1, q(0.9)))];
  }
  const a = Math.min(relief - 3, water ? 0 : q(low));
  const b = Math.min(relief - 2, Math.max(a + 1, q(0.7)));
  const c = Math.min(relief - 1, Math.max(b + 1, q(0.93)));
  return [a, b, c];
}

/** The nearest spot to `near` where the heart fits on the land (searched outwards in 3 mm steps), or null. `s`: the spec without its marker. */
function findHeart(s: Frame & Record<string, unknown>, ids: Uint8Array, near: TopoMarker): TopoMarker | null {
  const g = topoLayout(s),
    [nx, ny] = topoProject(s)(near.lat, near.lon),
    U = topoUnproject(s);
  const half = topoHeartSize(g) / 2 + 1;
  const cx = Math.min(g.w - half, Math.max(half, nx)),
    cy = Math.min(g.h - half, Math.max(half, ny));
  for (let r = 0; r <= 90; r += 3) {
    const n = r ? Math.ceil((2 * Math.PI * r) / 3) : 1;
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n,
        x = cx + r * Math.cos(a),
        y = cy + r * Math.sin(a);
      if (x < half || y < half || x > g.w - half || y > g.h - half) continue;
      if (ids[Math.round((y * g.ny) / g.h) * (g.nx + 1) + Math.round((x * g.nx) / g.w)] === TOPO_OUT) continue;
      const marker = U(x, y),
        spec = readTopo({ ...s, marker });
      if (spec && topoModel(spec, ids)) return marker;
    }
  }
  return null;
}

export function TopoStudio({ locale, settings, admin }: { locale: Locale; settings: Config; admin: boolean }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const mm = t("მმ", "mm", "мм"),
    km = t("კმ", "km", "км");
  const [preset, setPreset] = useState<string>("kazbegi");
  const [centre, setCentre] = useState({ lat: presets[0].lat, lon: presets[0].lon });
  const [span, setSpan] = useState(presets[0].span);
  const [size, setSize] = useState<TopoSpec["size"]>(160);
  const [aspect, setAspect] = useState<number>(1);
  const [paletteName, setPaletteName] = useState<TopoPaletteName | null>("nature");
  const [colors, setColors] = useState<string[]>([...topoPalettes.nature]);
  const [height, setHeight] = useState<number | null>(null);
  const [manual, setManual] = useState<number[] | null>(null);
  const [terrain, setTerrain] = useState<(Terrain & { frame: Frame }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"3d" | "map">("3d");
  const [orbit, setOrbit] = useState<Orbit>(start);
  const [coords, setCoords] = useState("");
  const [tune, setTune] = useState(false);
  const [order, setOrder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState("");
  const [pan, setPan] = useState<{ x: number; y: number } | null>(null);
  // Shape: a rectangle anywhere, or a place cut to its border.
  const [shape, setShape] = useState<"square" | "outline">("square");
  const [outlines, setOutlines] = useState<Outline[] | null>(null);
  const [outline, setOutline] = useState<Outline | null>(null);
  // The heart: where it stands, and a note when a tap missed the land.
  const [heartOn, setHeartOn] = useState(false);
  const [marker, setMarker] = useState<TopoMarker | null>(null);
  const [heartNote, setHeartNote] = useState("");
  const serial = useRef(0);
  const pending = useRef(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const shapeRequest = useRef(0);

  // Terrain for the current area, a moment after the last change.
  useEffect(() => {
    const key = ++serial.current;
    const frame = { ...centre, span, size, aspect };
    setLoading(true);
    const timer = setTimeout(() => {
      loadTerrain(frame)
        .then((tr) => {
          if (key !== serial.current) return;
          setTerrain({ ...tr, frame });
          setError("");
        })
        .catch(() => key === serial.current && setError("terrain"))
        .finally(() => key === serial.current && setLoading(false));
    }, 350);
    return () => clearTimeout(timer);
  }, [centre, span, size, aspect]);

  const frame: Frame = { ...centre, span, size, aspect };
  const current = !!terrain && sameFrame(terrain.frame, frame);
  const fresh = current && !loading;
  // The outline's land: inside the border, without the open sea.
  const mask = useMemo(() => (terrain && outline ? topoMask(terrain.frame, outline.rings, terrain.elevation) : undefined), [terrain, outline]);
  const range = useMemo(() => (terrain ? topoIds(terrain.elevation, 1, mask) : null), [terrain, mask]);
  const long = Math.max(terrain?.w ?? size, terrain?.h ?? size);
  // True scale: 1 m of ground is long / (span · 1000) mm. Twice that reads well; a wide area needs more, up to 6 % of
  // the long side; then clamp to what prints sensibly.
  const trueMm = range ? ((range.hi - range.lo) * long) / ((terrain?.frame.span ?? span) * 1000) : 0;
  const autoMm = Math.max(trueMm * 2, Math.min(trueMm * 12, long * 0.06));
  const autoLayers = Math.round(Math.min(topoRelief[1], Math.max(topoRelief[0], autoMm / topoStep)));
  const relief = height ?? autoLayers;
  const field = useMemo(() => (terrain ? topoIds(terrain.elevation, relief, mask) : null), [terrain, relief, mask]);
  const bandCount = heartOn ? 2 : 3;
  const splits =
    manual && manual.length === bandCount && manual[bandCount - 1] < relief
      ? manual
      : field
        ? autoSplits(field.ids, relief, colors[0] === topoPalettes.coast[0] ? 0.05 : 0.35, bandCount)
        : heartOn
          ? [4, 10]
          : [4, 8, 12];
  const location = outline ?? presets.find((p) => p.id === preset);
  const place = location?.ka ?? "";
  const placeLabel = location ? t(location.ka, location.en, location.ru) : "";
  const base = { product: "topo", place, ...frame, relief, splits, colors, ...(outline && { outline: outline.id }) };
  const spec = readTopo({ ...base, ...(heartOn && marker && { marker }) });
  const key = spec && JSON.stringify(spec);
  const model = useMemo(() => {
    if (!key || !field || !terrain) return null;
    const s = JSON.parse(key) as TopoSpec;
    // The terrain of a previous place, size or format is shown until the new one arrives, but never built.
    return sameFrame(terrain.frame, s) ? topoModel(s, field.ids) : null;
  }, [key, field, terrain]);
  const view = useMemo(() => (model ? preview(model) : null), [model]);
  const blank = !!model && topoFlat(model.ids);
  const exaggeration = trueMm > 0 ? (relief * topoStep) / trueMm : 0;
  const heartMissing = heartOn && !!field && current && (!marker || !spec || !model);

  // A heart that no longer fits (new area, size or outline) moves to the nearest land that takes it.
  useEffect(() => {
    if (!heartMissing || !field || !terrain) return;
    const spot = findHeart({ ...base, ...terrain.frame }, field.ids, marker ?? { lat: terrain.frame.lat, lon: terrain.frame.lon });
    if (spot) setMarker(spot);
    else {
      setHeartOn(false);
      setHeartNote("nofit");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heartMissing, field, terrain]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !model || mode !== "map") return;
    const tex = paintTexture(model, model.r.top, true);
    c.width = tex.width;
    c.height = tex.height;
    c.getContext("2d")!.putImageData(new ImageData(tex.rgba, tex.width, tex.height), 0, 0);
  }, [model, mode]);

  const price = spec && priceFor(settings.prices, spec);
  const quote = price == null ? t("შეთანხმებით", "On request", "По запросу") : price + " ₾";
  const product = t("რელიეფური რუკა", "Relief map", "Рельефная карта");
  const ready = !!model && !blank && fresh && !heartMissing && (shape !== "outline" || !!outline);
  const dims = model ? model.w + " × " + model.h + " × " + topoHeight(model) + " " + mm : "";
  const metres = (layer: number) => (range ? Math.round(range.lo + (layer / relief) * (range.hi - range.lo)) : 0);
  const palettes = heartOn ? topoHeartPalettes : topoPalettes;

  function scroll(toForm = false) {
    requestAnimationFrame(() => (toForm ? form : stage).current?.scrollIntoView({ block: "start" }));
  }
  function go(lat: number, lon: number, id = "") {
    // Match readTopo's precision so a pasted Google Maps pin passes sameFrame.
    setCentre({ lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5 });
    setPreset(id);
    setManual(null);
    setHeight(null);
  }
  function chooseOutline(o: Outline) {
    const fit = topoFit(o.rings);
    setOutline(o);
    setCentre({ lat: fit.lat, lon: fit.lon });
    setSpan(fit.span);
    setAspect(fit.aspect);
    setPreset("");
    setManual(null);
    setHeight(null);
    setMarker(null);
    setPan(null);
  }
  function chooseShape(next: "square" | "outline") {
    if (next === shape) return;
    const request = ++shapeRequest.current;
    setShape(next);
    setMarker(null);
    if (next === "square") {
      setOutline(null);
      setAspect(1);
      const p = presets.find((x) => x.id === "tbilisi")!;
      go(p.lat, p.lon, p.id);
      setSpan(p.span);
      return;
    }
    void loadOutlines()
      .then((list) => {
        if (request !== shapeRequest.current) return;
        setOutlines(list);
        chooseOutline(list.find((o) => o.id === "tbilisi") ?? list[0]);
      })
      .catch(() => {
        if (request !== shapeRequest.current) return;
        setShape("square");
        setError("outlines");
      });
  }
  function setPalette(name: TopoPaletteName, withHeart = heartOn) {
    setPaletteName(name);
    setColors([...(withHeart ? topoHeartPalettes : topoPalettes)[name]]);
    setManual(null);
  }
  function toggleHeart(on: boolean) {
    setHeartOn(on);
    setHeartNote("");
    setManual(null);
    setMarker(null);
    if (paletteName) setPalette(paletteName, on);
    else setColors(on ? [colors[0], colors[1], colors[3], topoHeartPalettes.nature[3]] : [...topoPalettes.nature]);
    if (on) { setMode("map"); scroll(); }
  }
  /** A tap on the flat map: the heart goes there if it fits. */
  function placeHeart(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!heartOn || !model || !field || !terrain) return;
    const box = e.currentTarget.getBoundingClientRect();
    const s = { ...base, ...terrain.frame };
    const spot = topoUnproject(s)(((e.clientX - box.left) / box.width) * model.w, ((e.clientY - box.top) / box.height) * model.h);
    const next = readTopo({ ...s, marker: spot });
    if (next && topoModel(next, field.ids)) {
      setMarker(spot);
      setHeartNote("");
    } else setHeartNote("edge");
  }
  function filesForm() {
    if (!spec || !field) return null;
    const f = new FormData();
    f.set("spec", JSON.stringify(spec));
    f.set("field", new Blob([field.ids.slice().buffer]), "field.bin");
    return f;
  }
  async function send(data: FormData) {
    if (!ready || !spec || !field || pending.current || !order) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      // The relief layers as sampled; the plinth under the heart is levelled again on the server.
      data.set("field", new Blob([field.ids.slice().buffer]), "field.bin");
      data.set("locale", locale);
      data.set("spec", JSON.stringify(spec));
      data.set("price", String(price ?? "quote"));
      setRef(await postOrder(data));
      scroll(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const notice = (error !== "coords" && error) || (blank ? "flatmap" : !settings.open ? "closed" : "");
  const alert = notice ? (
    <div className="b-error" role="alert">
      {notice === "terrain"
        ? t("რელიეფის მონაცემები ვერ ჩაიტვირთა. შეამოწმე ინტერნეტი და სცადე ხელახლა.", "Could not load the terrain. Check your connection and retry.", "Не удалось загрузить рельеф. Проверьте интернет и повторите.")
        : notice === "outlines"
          ? t("საზღვრები ვერ ჩაიტვირთა. სცადე ხელახლა.", "Could not load the borders. Please retry.", "Не удалось загрузить границы. Повторите попытку.")
          : notice === "flatmap"
            ? t("ამ ადგილზე რელიეფი არ ჩანს (მაგ. მხოლოდ ზღვაა). აირჩიე სხვა ადგილი.", "There is no relief here (only sea, for example). Choose another place.", "Здесь нет рельефа (например, только море). Выберите другое место.")
            : errorText(t, notice)}
      {notice === "terrain" && <button type="button" className="b-quiet" onClick={() => setCentre({ ...centre })}>
        <RotateCcw size={15} /> {t("სცადე ხელახლა", "Try again", "Попробовать снова")}
      </button>}
    </div>
  ) : null;
  const summary = (
    <div className="lt-summary">
      <div className="b-line">
        <strong>
          {product} · {model ? model.w + " × " + model.h + " " + mm : size + " " + mm}
        </strong>
        <strong>{quote}</strong>
      </div>
      <small>
        {(placeLabel ? placeLabel + " · " : "") + (outline ? t("საზღვრის ფორმით", "cut to its border", "по контуру границы") : topoCoords(centre) + " · " + span + " " + km)}
        {model ? " · " + t("სიმაღლე", "height", "высота") + " " + topoHeight(model) + " " + mm : ""}
      </small>
      {model?.heart && (
        <small>
          ♥ {t("გული", "Heart", "Сердце")} · {topoCoords(model.heart)}
        </small>
      )}
      <span className="pl-dots" aria-hidden>
        {colors.map((c, i) => (
          <i key={i} style={{ background: c }} />
        ))}
      </span>
    </div>
  );
  const groups: [Outline["kind"][], string][] = [
    [["country", "city"], t("ქვეყანა და ქალაქები", "Country and cities", "Страна и города")],
    [["region", "municipality"], t("მხარეები და მუნიციპალიტეტები", "Regions and municipalities", "Регионы и муниципалитеты")],
  ];

  return (
    <div className="b-studio lt-studio pl-studio mk-studio tp-studio" id="studio">
      <nav className="b-top">
        <a href={"/" + locale + "/custom-3d"}>
          <ArrowLeft size={15} /> Personalized 3D
        </a>
        <span>/</span>
        {product}
      </nav>
      <div className="b-shell">
        <div className="b-stage" ref={stage}>
          <div className="b-picture pl-scene mk-scene">
            {mode === "3d" ? (
              <MeshView
                model={view}
                orbit={orbit}
                turn={setOrbit}
                label={product + (dims ? " · " + dims : "")}
                fallback={t("3D ხედი ამ ბრაუზერში არ მუშაობს.", "3D view is not available in this browser.", "3D-просмотр недоступен в этом браузере.")}
              />
            ) : (
              <canvas
                ref={canvas}
                className="tp-map"
                data-outline={!!outline || order}
                data-heart={heartOn && !order}
                style={{
                  ...(order ? { touchAction: "auto", cursor: "default" } : {}),
                  aspectRatio: model ? model.w + " / " + model.h : "1",
                  // The long side fills the stage; the other follows the map's proportions.
                  ...(!model || model.w >= model.h ? { width: "92%", height: "auto" } : { width: "auto", height: "92%" }),
                  translate: pan ? pan.x + "px " + pan.y + "px" : undefined,
                }}
                tabIndex={order ? -1 : 0}
                aria-label={
                  order ? product : heartOn
                    ? t("შეეხე რუკას, სადაც გული უნდა იდგეს", "Tap the map where the heart should stand", "Коснитесь карты там, где должно быть сердце")
                    : t("გადაადგილე რუკა თითით, მაუსით ან ისრებით", "Drag the map with a finger, mouse or arrow keys", "Двигайте карту пальцем, мышью или стрелками")
                }
                onPointerDown={(e) => {
                  if (order) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { x: e.clientX, y: e.clientY };
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  // An outlined map stays put: its frame is the place's border.
                  if (d && !outline) setPan({ x: e.clientX - d.x, y: e.clientY - d.y });
                }}
                onPointerUp={(e) => {
                  const d = drag.current;
                  if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) placeHeart(e);
                }}
                onLostPointerCapture={(e) => {
                  const d = drag.current,
                    c = e.currentTarget;
                  drag.current = null;
                  setPan(null);
                  if (!d || !pan || !model || outline || Math.hypot(pan.x, pan.y) < 5) return;
                  const k = model.w / c.clientWidth;
                  const next = shift(centre.lat, centre.lon, pan.x * k, pan.y * k, span, long);
                  go(next.lat, next.lon);
                }}
                onKeyDown={(e) => {
                  const k = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
                  if (order || !k || !model || outline) return;
                  e.preventDefault();
                  const next = shift(centre.lat, centre.lon, -k[0] * long * 0.1, -k[1] * long * 0.1, span, long);
                  go(next.lat, next.lon);
                }}
              />
            )}
            {(loading || !model) && !error && <LoaderCircle className="lt-loader" />}
            <span className="lt-tag">
              {mode === "3d" ? <Box size={13} /> : <MapIcon size={13} />} {mode === "3d" ? t("3D ესკიზი", "3D preview", "3D-эскиз") : t("რუკა ზემოდან", "Map from above", "Карта сверху")}
            </span>
            {dims && <span className="pl-degrees">{dims}</span>}
            <div className="lt-controls">
              <button type="button" aria-pressed={mode === "3d"} onClick={() => (setMode("3d"), setOrbit(start))}>
                <Box size={14} /> 3D
              </button>
              <button type="button" aria-pressed={mode === "map"} onClick={() => setMode("map")}>
                <MapIcon size={14} /> {t("რუკა", "Map", "Карта")}
              </button>
              {!outline && !order && (
                <>
                  <button type="button" aria-label={t("მიახლოება", "Zoom in", "Приблизить")} onClick={() => setSpan(Math.max(2, Math.round(span * 0.75 * 10) / 10))}>
                    <Plus size={14} />
                  </button>
                  <button type="button" aria-label={t("დაშორება", "Zoom out", "Отдалить")} onClick={() => setSpan(Math.min(80, Math.round(span * 1.33 * 10) / 10))}>
                    <Minus size={14} />
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="pl-layers">
            <div className="b-line">
              <span>{t("ფერები სიმაღლის მიხედვით", "Colours by height", "Цвета по высоте")}</span>
              <output>{range ? Math.round(range.lo) + "–" + Math.round(range.hi) + " " + t("მ", "m", "м") : ""}</output>
            </div>
            <div className="pl-timeline">
              {(model?.r.bands ?? []).map((b, i) => (
                <button key={i} type="button" disabled style={{ flex: Math.max(1, b.count) + " 1 0%", background: b.hex, color: hexLuminance(b.hex) > 150 ? "#162924" : "#fff" }}>
                  {i ? metres(splits[i - 1] + 1) : metres(0)}
                </button>
              ))}
            </div>
            <small className="lt-hint">
              {order ? t("შეადარე 3D ხედი და რუკა ზემოდან.", "Compare the 3D view with the map from above.", "Сравните 3D-вид и карту сверху.") : heartOn
                ? t("გახსენი „რუკა“ და შეეხე ადგილს, სადაც გული უნდა იდგეს.", "Open “Map” and tap the place where the heart should stand.", "Откройте «Карту» и коснитесь места, где должно стоять сердце.")
                : outline
                  ? t("მოატრიალე თითით ან მაუსით.", "Turn it with a finger or mouse.", "Поворачивайте пальцем или мышью.")
                  : mode === "map"
                    ? t("გადაათრიე რუკა ადგილის შესაცვლელად. +/− ცვლის მასშტაბს.", "Drag the map to move the area. +/− changes the scale.", "Перетащите карту, чтобы сдвинуть область. +/− меняет масштаб.")
                    : t("მოატრიალე თითით ან მაუსით. ადგილის გადასაადგილებლად გახსენი „რუკა“.", "Turn it with a finger or mouse. Open “Map” to move the area.", "Поворачивайте пальцем или мышью. Чтобы сдвинуть область, откройте «Карту».")}
            </small>
          </div>
        </div>
        <div className="b-form" ref={form}>
          {ref ? (
            <div className="b-stack" role="status">
              <CheckCircle2 size={45} />
              <h1>{t("შეკვეთა მიღებულია", "Order received", "Заказ принят")}</h1>
              <div className="b-code">№ {ref}</div>
              {summary}
              <p>{t("დაგიკავშირდებით ფასისა და ვადის დასადასტურებლად.", "We’ll contact you to confirm the price and timing.", "Мы свяжемся с вами, чтобы подтвердить цену и сроки.")}</p>
              <button
                className="b-main"
                type="button"
                onClick={() => {
                  setRef("");
                  setOrder(false);
                  scroll();
                }}
              >
                {t("ახალი რუკა", "New map", "Новая карта")}
                <ArrowRight />
              </button>
            </div>
          ) : order ? (
            <PersonalizedCheckout
              t={t}
              settings={settings}
              locked={busy}
              price={price ?? null}
              summary={summary}
              approval={t("ვადასტურებ ადგილს, ფერებს და ზომას.", "I approve the place, colours and size.", "Подтверждаю место, цвета и размер.")}
              alert={alert}
              submit={send}
              edit={t("დიზაინის შეცვლა", "Edit design", "Изменить дизайн")}
              back={() => {
                setOrder(false);
                setError("");
                scroll();
              }}
            />
          ) : (
            <div className="b-stack lt-design">
              <div>
                <h1>{product}</h1>
                <p>
                  {t(
                    "აირჩიე ადგილი და რუკის ფორმა. მონიშნე შენთვის საყვარელი ადგილი გულით და მოატრიალე რელიეფი 3D ხედში.",
                    "Choose a place and shape. Mark a favourite spot with a heart and rotate the landscape in 3D.",
                    "Выберите место и форму карты. Отметьте любимое место сердцем и поверните рельеф в 3D.",
                  )}
                </p>
              </div>
              <fieldset>
                <legend>{t("ფორმა", "Shape", "Форма")}</legend>
                <div className="b-choice tp-shapes">
                  <button type="button" aria-pressed={shape === "square"} onClick={() => chooseShape("square")}>
                    <Square size={18} />
                    {t("ოთხკუთხა", "Rectangle", "Прямоугольник")}
                  </button>
                  <button type="button" aria-pressed={shape === "outline"} onClick={() => chooseShape("outline")}>
                    <Spline size={18} />
                    {t("საზღვრის ფორმით", "Border shape", "По контуру")}
                  </button>
                </div>
              </fieldset>
              {shape === "outline" ? (
                <fieldset>
                  <legend>{t("ადგილი", "Place", "Место")}</legend>
                  {!outlines && <LoaderCircle className="lt-spin" />}
                  {outlines &&
                    groups.map(([kinds, label]) => (
                      <div key={label} className="tp-group">
                        <small>{label}</small>
                        <div className="tp-places">
                          {outlines
                            .filter((o) => kinds.includes(o.kind))
                            .map((o) => (
                              <button key={o.id} type="button" data-kind={o.kind} aria-pressed={outline?.id === o.id} onClick={() => chooseOutline(o)}>
                                {o.kind === "country" ? <MapIcon size={14} /> : <Mountain size={14} />}
                                {t(o.ka, o.en, o.ru)}
                              </button>
                            ))}
                        </div>
                      </div>
                    ))}
                  <small className="tp-where">
                    {t("ზღვა საზღვრის ფორმიდან მოჭრილია. საზღვრები: © OpenStreetMap", "Open sea is cut from the shape. Borders: © OpenStreetMap", "Открытое море вырезано. Границы: © OpenStreetMap")}
                  </small>
                </fieldset>
              ) : (
                <>
                  <fieldset>
                    <legend>{t("ადგილი", "Place", "Место")}</legend>
                    <div className="tp-places">
                      {presets.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={preset === p.id}
                          onClick={() => {
                            go(p.lat, p.lon, p.id);
                            setSpan(p.span);
                          }}
                        >
                          <Mountain size={14} />
                          {t(p.ka, p.en, p.ru)}
                        </button>
                      ))}
                    </div>
                    <form
                      className="tp-coords"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const c = parseCoords(coords);
                        if (!c) return setError("coords");
                        setError("");
                        go(c.lat, c.lon);
                        scroll();
                      }}
                    >
                      <input
                        value={coords}
                        onChange={(e) => setCoords(e.target.value)}
                        placeholder={t("კოორდინატები, მაგ. 42.6620, 44.6420", "Coordinates, e.g. 42.6620, 44.6420", "Координаты, напр. 42.6620, 44.6420")}
                        aria-label={t("კოორდინატები", "Coordinates", "Координаты")}
                        enterKeyHint="go"
                        aria-invalid={error === "coords"}
                      />
                      <button type="submit">
                        <LocateFixed size={16} />
                        {t("ნახვა", "Show", "Показать")}
                      </button>
                    </form>
                    {error === "coords" && (
                      <small className="lt-warning">
                        {t("ჩასვი Google Maps-ის კოორდინატები: განედი, გრძედი.", "Paste coordinates from Google Maps: latitude, longitude.", "Вставьте координаты из Google Maps: широта, долгота.")}
                      </small>
                    )}
                    <small className="tp-where">
                      {topoCoords(centre)} · {span} {km}
                    </small>
                  </fieldset>
                  <label className="lt-range">
                    {t("რუკის სიგანე", "Map span", "Охват карты")}
                    <input type="range" min={2} max={80} step={0.5} value={Math.min(80, span)} onChange={(e) => setSpan(e.currentTarget.valueAsNumber)} />
                    <output>
                      {span} {km}
                    </output>
                  </label>
                </>
              )}
              <fieldset>
                <legend>{t("გული რუკაზე", "Heart on the map", "Сердце на карте")}</legend>
                <div className="b-choice tp-heart">
                  <button type="button" aria-pressed={!heartOn} onClick={() => toggleHeart(false)}>
                    {t("გულის გარეშე", "No heart", "Без сердца")}
                  </button>
                  <button type="button" aria-pressed={heartOn} onClick={() => toggleHeart(true)}>
                    <Heart size={17} fill={heartOn ? topoHeartPalettes.nature[3] : "none"} />
                    {t("ადგილის მონიშვნა", "Mark a place", "Отметить место")}
                  </button>
                </div>
                <small className="tp-where">
                  {heartOn
                    ? heartNote === "edge"
                      ? t("აქ გული ვერ დაეტევა — შეეხე ხმელეთს, საზღვრიდან ცოტა მოშორებით.", "The heart does not fit there — tap the land a little away from the edge.", "Здесь сердце не поместится — коснитесь суши чуть дальше от края.")
                      : model?.heart
                        ? "♥ " + topoCoords(model.heart) + " · " + t("შეეხე რუკას გადასატანად", "tap the map to move it", "коснитесь карты, чтобы перенести")
                        : t("შეეხე რუკას, სადაც გული უნდა იდგეს.", "Tap the map where the heart should stand.", "Коснитесь карты, где должно стоять сердце.")
                    : heartNote === "nofit"
                      ? t("ამ რუკაზე გული ვერ დაეტევა.", "The heart does not fit on this map.", "Сердце не помещается на этой карте.")
                      : t("წითელი გული შენთვის მნიშვნელოვან ადგილზე: სახლი, სოფელი, ნიშნობის ადგილი.", "A red heart on a place that matters: home, a village, where you got engaged.", "Красное сердце на важном месте: дом, деревня, место помолвки.")}
                </small>
              </fieldset>
              <fieldset>
                <legend>{t("ფერების პალიტრა", "Colour palette", "Палитра")}</legend>
                <div className="pl-palettes">
                  {paletteNames.map((name) => (
                    <button key={name} type="button" aria-pressed={paletteName === name} onClick={() => setPalette(name)}>
                      {palettes[name].map((c, i) => (
                        <i key={i} style={{ background: c }} />
                      ))}
                      <small>
                        {
                          {
                            nature: t("ბუნება", "Nature", "Природа"),
                            coast: t("ზღვა", "Coast", "Побережье"),
                            stone: t("ქვა", "Stone", "Камень"),
                            gold: t("ოქრო", "Gold", "Золото"),
                          }[name]
                        }
                      </small>
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>
                  {t("გრძელი გვერდი", "Long side", "Длинная сторона")} · {mm}
                </legend>
                <div className="b-choice pl-sizes">
                  {topoSizes.map((s) => (
                    <button key={s} type="button" aria-pressed={size === s} onClick={() => setSize(s)}>
                      <span>{s}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
              {!outline && (
                <fieldset>
                  <legend>{t("ფორმატი", "Format", "Формат")}</legend>
                  <div className="b-choice pl-sizes">
                    {topoAspects.map((a) => (
                      <button key={a} type="button" aria-pressed={aspect === a} onClick={() => setAspect(a)}>
                        {a === 1 ? "1 : 1" : a > 1 ? "3 : 2" : "3 : 4"}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
              <div className="lt-edit">
                <button className="lt-edit-toggle" type="button" aria-expanded={tune} onClick={() => setTune(!tune)}>
                  <SlidersHorizontal size={17} />
                  {t("სიმაღლე და ფერის საზღვრები", "Height & colour bands", "Высота и границы цветов")}
                  <ChevronDown size={18} />
                </button>
                {tune && (
                  <div className="lt-adjust">
                    <label className="lt-range">
                      {t("რელიეფის სიმაღლე", "Relief height", "Высота рельефа")}
                      <input
                        type="range"
                        min={topoRelief[0]}
                        max={topoRelief[1]}
                        value={relief}
                        onChange={(e) => {
                          setHeight(e.currentTarget.valueAsNumber);
                          setManual(null);
                        }}
                      />
                      <output>
                        {(relief * topoStep).toFixed(1)} {mm}
                      </output>
                    </label>
                    {admin && <small>
                      {exaggeration
                        ? t("ვერტიკალური მასშტაბი", "Vertical scale", "Вертикальный масштаб") + " × " + exaggeration.toFixed(1) + " · " + t("2.4 მმ ფუძე არ ითვლება", "excluding the 2.4 mm base", "без основания 2,4 мм")
                        : ""}
                    </small>}
                    {splits.map((_, i) => (
                      <label className="lt-range" key={i}>
                        <span>
                          <i className="tp-swatch" style={{ background: colors[i + 1] }} />
                          {t("ფერი " + (i + 2) + " იწყება", "Colour " + (i + 2) + " from", "Цвет " + (i + 2) + " от")}
                        </span>
                        <input
                          type="range"
                          min={i + 1}
                          max={relief - bandCount + i + 1}
                          value={splits[i] + 1}
                          onChange={(e) => {
                            const v = e.currentTarget.valueAsNumber - 1;
                            const next = [...splits];
                            next[i] = v;
                            for (let k = i + 1; k < bandCount; k++) next[k] = Math.max(next[k], next[k - 1] + 1);
                            for (let k = i - 1; k >= 0; k--) next[k] = Math.min(next[k], next[k + 1] - 1);
                            if (next[0] >= 0 && next[bandCount - 1] < relief) setManual(next);
                          }}
                        />
                        <output>
                          {metres(splits[i] + 1)} {t("მ", "m", "м")}
                        </output>
                      </label>
                    ))}
                    {admin && (
                      <div className="tp-colors">
                        {colors.map((c, i) => (
                          <label key={i} className="pl-swatch" style={{ background: c, color: hexLuminance(c) > 150 ? "#162924" : "#fff" }}>
                            {heartOn && i === 3 ? "♥" : i + 1}
                            <input
                              type="color"
                              value={c}
                              onChange={(e) => {
                                setPaletteName(null);
                                setColors(colors.map((x, k) => (k === i ? e.target.value.toLowerCase() : x)));
                              }}
                              aria-label={t("ფერი", "Colour", "Цвет") + " " + (i + 1)}
                            />
                          </label>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      className="lt-done"
                      onClick={() => {
                        setHeight(null);
                        setManual(null);
                      }}
                    >
                      <RotateCcw size={15} /> {t("ავტომატური", "Automatic", "Автоматически")}
                    </button>
                  </div>
                )}
              </div>
              {summary}
              {alert}
              <button
                type="button"
                className="b-main"
                disabled={!ready || !settings.open}
                onClick={() => {
                  setOrder(true);
                  setError("");
                  scroll(true);
                }}
              >
                {loading ? t("რუკა იტვირთება…", "Loading map…", "Загружаем карту…") : t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу")}
                <ArrowRight />
              </button>
              {admin && (
                <div className="pl-row">
                  <AdminFiles t={t} ready={ready} form={filesForm} label={t("საბეჭდი ფაილები", "Print files", "Файлы для печати")} note="Bambu 3MF · STL · ZIP" />
                </div>
              )}
              {admin && <details className="pl-how">
                <summary>{t("როგორ იბეჭდება?", "How is it printed?", "Как это печатается?")}</summary>
                <p>
                  {t(
                    "რელიეფი იბეჭდება ოთხი PLA-ით. ფილამენტი იცვლება გარკვეულ სიმაღლეზე, ამიტომ დაბლობები, ტყეები, კლდეები და თოვლიანი მწვერვალები სხვადასხვა ფერისაა. სიმაღლე გაზვიადებულია, რომ რელიეფი კარგად ჩანდეს. გულიანი რუკა იბეჭდება სამი ფერით და წითელი გულით.",
                    "The relief is printed with four PLAs. The filament changes at set heights, so lowlands, forests, rock and snowy peaks get their own colours. Height is exaggerated so the relief reads well. A map with a heart uses three colours and a red heart.",
                    "Рельеф печатается четырьмя PLA. Филамент меняется на заданной высоте, поэтому низины, леса, скалы и снежные вершины разного цвета. Высота преувеличена, чтобы рельеф читался. Карта с сердцем — три цвета и красное сердце.",
                  )}
                </p>
              </details>}
                <p className="tp-credit">
                  {t("რელიეფის მონაცემები", "Elevation data", "Данные рельефа")}: Terrain Tiles · AWS Open Data (SRTM, GMTED, ETOPO1)
                  {outline ? " · " + t("საზღვრები", "Borders", "Границы") + ": © OpenStreetMap contributors (ODbL)" : ""}
                </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

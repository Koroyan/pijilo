"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  Circle,
  Hexagon,
  Heart,
  LoaderCircle,
  Minus,
  Plus,
  Scan,
  MapPin,
  MapPinned,
  Pentagon,
  PenTool,
  Undo2,
  RectangleHorizontal,
  RotateCcw,
  Search,
  Square,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type { Locale } from "@/i18n/config";
import {
  amsSlots,
  cityFilamentKeys,
  cityFilaments,
  cityLayers,
  cityLookKeys,
  cityLooks,
  cityPrice,
  cleanCityText,
  frameSize,
  heightSteps,
  layerNames,
  markerIcons,
  reliefSteps,
  SPAN_MIN,
  SPAN_MAX,
  type CityFilament,
  type CityLayer,
  type CityLook,
  fitContour,
  unproject,
  DRAW_MAX,
  type Point,
  type CityShape,
  type CitySpec,
  type MarkerIcon,
} from "@/lib/city-map/spec";
import { borders, borderFrame, type Border } from "@/lib/city-map/borders";
import { profileSwaps, type CityModel } from "@/lib/city-map/solid";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { AdminFiles, errorText, type Config } from "../print-lab/shared";
import { AreaMap, type Area } from "./AreaMap";
import { CityView, type CityViewHandle } from "./CityView";
import { searchPlaces, type Place, findBorder, type BorderOption } from "./io";
import type { CityJob, CityReply } from "./city.worker";

type Step = 1 | 2 | 3;
const presets = [
  { ka: "თბილისი", en: "Tbilisi", ru: "Тбилиси", lat: 41.6925, lon: 44.8015, span: 1600 },
  { ka: "ძველი თბილისი", en: "Old Tbilisi", ru: "Старый Тбилиси", lat: 41.6895, lon: 44.8085, span: 1100 },
  { ka: "ბათუმი", en: "Batumi", ru: "Батуми", lat: 41.6485, lon: 41.6345, span: 1800 },
  { ka: "ქუთაისი", en: "Kutaisi", ru: "Кутаиси", lat: 42.2705, lon: 42.7035, span: 1600 },
  { ka: "სიღნაღი", en: "Sighnaghi", ru: "Сигнахи", lat: 41.6195, lon: 45.9225, span: 1000 },
  { ka: "პარიზი", en: "Paris", ru: "Париж", lat: 48.8584, lon: 2.2945, span: 1800 },
];
// Illustrate the layer colours together rather than relying on palette names.
function StyleSample({ look, ams }: { look: CityLook; ams: CitySpec["ams"] }) {
  const palette = cityLooks[look][ams];
  return (
    <svg className="cm-sample" viewBox="0 0 120 48" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="120" height="48" fill={hexOf(palette.terrain)} />
      <path d="M0 0h30L16 18 0 16ZM92 48l15-24 13 4v20" fill={hexOf(palette.green)} />
      <path d="M44 -6C51 13 78 15 52 55" fill="none" stroke={hexOf(palette.sand)} strokeWidth="22" />
      <path d="M44 -6C51 13 78 15 52 55" fill="none" stroke={hexOf(palette.water)} strokeWidth="15" />
      <path d="M0 37L63 21 121 11M6 53L39 -4M78 -2L95 52" fill="none" stroke={hexOf(palette.roads)} strokeWidth="2.5" />
      <g fill={hexOf(palette.buildings)} stroke="#1725282b" strokeWidth=".7" transform="rotate(-15 60 24)" style={{filter: "drop-shadow(1px 2px 0 #17252840)"}}>
        <path d="M28 12h8v7h-8zM39 7h7v12h-7zM24 27h8v10h-8zM36 27h14v6h-8v8h-6zM74 7h7v12h-7zM87 4h11v7h-5v8h-6zM101 9h8v10h-8zM73 27h8v8h-8zM87 27h9v13h-9z"/>
      </g>
      <circle cx="93" cy="19" r="4" fill={hexOf(palette.markers)} stroke="#fff" strokeWidth="1.5" />
      <path d="M0 47h120" stroke={hexOf(palette.frame)} strokeWidth="5" />
    </svg>
  );
}

const shapeIcons: Record<CityShape, React.ReactNode> = {
  boundary: <MapPinned size={18} />,
  draw: <PenTool size={18} />,
  square: <Square size={18} />,
  rect: <RectangleHorizontal size={18} />,
  circle: <Circle size={18} />,
  hexagon: <Hexagon size={18} />,
  heart: <Heart size={18} />,
};
const iconOf: Record<MarkerIcon, React.ReactNode> = { heart: <Heart size={16} />, pin: <MapPin size={16} />, star: <Star size={16} /> };
const shapeKeyOf = (s: CitySpec) => JSON.stringify([s.lat, s.lon, s.span, s.size, s.shape, s.outline, s.roads, s.relief, s.heights, s.markers, s.title, s.subtitle, s.font]);
const hexOf = (f: CityFilament) => cityFilaments[f].hex;
const ink = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150 ? "#1d2b29" : "#fff";
};

export function CityStudio({ locale, settings, admin, initial, preview, drawing }: { locale: Locale; settings: Config; admin: boolean; initial: CitySpec; preview: boolean; drawing: boolean }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const [spec, setSpec] = useState<CitySpec>(initial);
  const [draft,setDraft] = useState<Point[] | null>(drawing ? [] : null);
  const [focus,setFocus] = useState(0);
  const [step, setStep] = useState<Step>(preview ? 3 : 1);
  const [built, setBuilt] = useState<{ key: string; area: Area; model: CityModel; plan: Blob } | null>(null);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [failure, setFailure] = useState<{ key: string; code: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [searchFailed, setSearchFailed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [results, setResults] = useState<Place[] | null>(null);
  const [searching, setSearching] = useState(false);
  const customLooks = useRef<Partial<Record<4 | 8, CitySpec["colors"]>>>({});
  const [replaceSlot, setReplaceSlot] = useState(false);
  const [picker, setPicker] = useState<CityLayer | null>(null);
  const [icon, setIcon] = useState<MarkerIcon>("heart");
  const [order, setOrder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ref, setRef] = useState("");
  const view = useRef<CityViewHandle>(null);
  const panel = useRef<HTMLDivElement>(null);
  const worker = useRef<Worker | null>(null);
  const job = useRef(0);
  const update = (patch: Partial<CitySpec>) => setSpec((s) => ({ ...s, ...patch }));
  const area: Area = { lat: spec.lat, lon: spec.lon, span: spec.span };
  const { w, h } = frameSize(spec);

  const fixed = !!spec.outline;
  const fitted = useMemo(() => draft && fitContour(draft), [draft]);
  const matches = (b: Border, q: string) => [b.ka,b.en,b.ru].some(n => n.toLowerCase() === q.toLowerCase().trim());
  const selectedBorder = spec.shape === "boundary" ? borders.find(b => matches(b,spec.place)) : undefined;
  const nearby = borders.find(b => matches(b,query) || matches(b,spec.place.split(",")[0]));
  // Borders come from OpenStreetMap for any place; the saved city borders stand in when the map servers are out of reach.
  const [borderOptions, setBorderOptions] = useState<BorderOption[]>([]);
  const [borderOsm, setBorderOsm] = useState("");
  const [borderBusy, setBorderBusy] = useState("");
  const [borderNote, setBorderNote] = useState<"" | "none" | "fail" | "partial">("");
  const borderAsk = useRef<AbortController | null>(null);
  async function placeBorder(option?: BorderOption) {
    borderAsk.current?.abort();
    const ctl = (borderAsk.current = new AbortController());
    setBorderBusy(option?.osm ?? "find");
    setBorderNote("");
    try {
      const r = await findBorder(option ? { osm: option.osm, name: option.name, locale } : { lat: spec.lat, lon: spec.lon, name: spec.place, locale }, ctl.signal);
      if (ctl.signal.aborted) return;
      if (r.options) setBorderOptions(r.options);
      if (!r.border) { setBorderNote(r.partial ? "fail" : "none"); return; }
      if (r.partial) setBorderNote("partial");
      const b = r.border;
      setDraft(null);
      setQuery("");
      setSearchOpen(false);
      setBorderOsm(b.osm);
      update({ shape: "boundary", lat: b.lat, lon: b.lon, span: b.span, outline: b.outline, place: b.name });
      refocus();
      showMap();
    } catch {
      if (ctl.signal.aborted) return;
      if (!option && nearby) chooseBorder(nearby);
      else setBorderNote("fail");
    } finally {
      if (!ctl.signal.aborted) setBorderBusy("");
    }
  }
  const areaKind = (o: BorderOption) => o.kind === "residential" ? t("დასახლება", "Built-up area", "Застройка") : o.kind === "place" ? t("ადგილი", "Place", "Место") : t("საზღვარი", "Boundary", "Граница");
  const kmText = (v: number) => v < 1 ? Math.round(v * 1000) + " " + t("მ", "m", "м") : (v < 10 ? v.toFixed(1) : Math.round(v)) + " " + t("კმ", "km", "км");
  const free = fixed ? {shape:"square" as const,outline:undefined} : {};
  const refocus = () => setFocus(f => f+1);
  function showMap() {
    if (window.innerWidth <= 1060) requestAnimationFrame(() => panel.current?.previousElementSibling?.scrollIntoView({block:"start"}));
  }
  function chooseBorder(b: Border) {
    setDraft(null);
    setQuery("");
    setSearchOpen(false);
    update(borderFrame(b,locale));
    refocus();
    showMap();
  }
  function beginDrawing(edit: boolean) {
    setSearchOpen(false);
    setDraft(edit && spec.outline ? spec.outline.map(([x,y]):Point => {
      const point = unproject(spec,x*spec.size,y*spec.size);
      return [point.lon,point.lat];
    }) : []);
    showMap();
  }
  function finishDrawing() {
    if (!fitted) return;
    update({...fitted, shape:"draw",place:""});
    setDraft(null);
    setQuery("");
    refocus();
  }
  function cancelDrawing() { setDraft(null); refocus(); }
  const drawingHint = draft && draft.length >= 3 && !fitted
    ? t("გვერდები არ უნდა იკვეთებოდეს. აირჩიე 25 მ–100 კმ სიგანის კონტური.", "Avoid crossing edges. Draw a shape spanning 25 m to 100 km.", "Не пересекайте стороны. Размер контура от 25 м до 100 км.")
    : t("დასვი მინიმუმ 3 წერტილი. გადაათრიე შესასწორებლად. დასახურად შეეხე პირველ წერტილს.", "Tap at least 3 points. Drag to adjust, tap the first to close.", "Поставьте от 3 точек. Перетаскивайте их и коснитесь первой, чтобы замкнуть контур.");

  // The worker owns tile decoding, plan preparation, solid generation and export serialisation.
  // Keep a completed worker warm. An obsolete in-flight job never blocks the next selection.
  const shapeKey = shapeKeyOf(spec);
  const plan = built?.key === shapeKey ? built.plan : null;
  const sameArea = built && built.area.lat === spec.lat && built.area.lon === spec.lon && built.area.span === spec.span;
  const model = plan || (sameArea && !failure) ? built?.model ?? null : null;
  const buildError = failure?.key === shapeKey ? failure.code : "";
  const loadError = buildError === "tiles";
  const building = step === 3 && !plan && !buildError;
  useEffect(() => () => {
    worker.current?.terminate();
    worker.current = null;
  }, []);
  useEffect(() => {
    if (step !== 3 || plan) return;
    const id = ++job.current;
    let running = false;
    let watchdog: ReturnType<typeof setTimeout>;
    setFailure(null);
    setProgress(null);
    const stop = () => {
      clearTimeout(watchdog);
      worker.current?.terminate();
      worker.current = null;
      running = false;
    };
    const fail = (code: string) => {
      if (job.current !== id) return;
      stop();
      setFailure({ key: shapeKey, code });
      setProgress(null);
    };
    const timer = setTimeout(() => {
      try {
        const wk = worker.current ??= new Worker(new URL("./city.worker.ts", import.meta.url), { type: "module" });
        wk.onerror = wk.onmessageerror = () => fail("worker");
        wk.onmessage = ({ data }: MessageEvent<CityReply>) => {
          if (data.id !== job.current || !running) return;
          if ("progress" in data) return setProgress(data.progress);
          if ("error" in data) return fail(data.error);
          running = false;
          clearTimeout(watchdog);
          setProgress(null);
          setBuilt({ key: shapeKey, area, model: data.model, plan: data.plan });
        };
        running = true;
        watchdog = setTimeout(() => fail("timeout"), 60000);
        wk.postMessage({ id, spec } satisfies CityJob);
      } catch {
        fail("worker");
      }
    }, 180);
    return () => {
      job.current++;
      clearTimeout(timer);
      if (running) stop();
    };
    // Colours are applied directly to the 3D materials, without a geometry rebuild.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapeKey, step, plan, attempt]);

  const colors = useMemo(() => Object.fromEntries(cityLayers.map((l) => [l, hexOf(spec.colors[l])])) as Record<CityLayer, string>, [spec.colors]);
  const slots = amsSlots(spec.colors);
  const swaps = useMemo(() => (admin && model ? profileSwaps(model.profile, spec.colors) : null), [admin, model, spec.colors]);
  const price = cityPrice(settings.prices, spec);
  const textOk = cleanCityText(spec.title, 40) !== null && cleanCityText(spec.subtitle, 40) !== null;
  const ready = !!model && !building && !!plan && textOk && slots.length <= spec.ams;

  // ── Search ──
  useEffect(() => {
    const q = query.trim();
    setSearching(false);
    setSearchFailed(false);
    setResults(null);
    if (q.length < 2 || !searchOpen) return;
    const pair = q.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (pair && Math.abs(+pair[1]) <= 80 && Math.abs(+pair[2]) <= 180) {
      setResults([{ name: q, detail: "", lat: +pair[1], lon: +pair[2] }]);
      return;
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      searchPlaces(q, { lat: spec.lat, lon: spec.lon }, ctl.signal)
        .then((places) => !ctl.signal.aborted && setResults(places.filter((p) => Math.abs(p.lat) <= 80 && Math.abs(p.lon) <= 180)))
        .catch(() => {
          if (!ctl.signal.aborted) {
            setSearchFailed(true);
            setResults([]);
          }
        })
        .finally(() => !ctl.signal.aborted && setSearching(false));
    }, 350);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, searchOpen]);
  function choose(p: Place) {
    borderAsk.current?.abort();
    setBorderOptions([]);
    setBorderOsm("");
    setBorderBusy("");
    setBorderNote("");
    // The border is looked up at once, so it is ready when the customer asks for it.
    void findBorder({ lat: Math.round(p.lat * 1e5) / 1e5, lon: Math.round(p.lon * 1e5) / 1e5, name: [p.name, p.detail].filter(Boolean).join(", ").slice(0, 120), locale }).catch(() => {});
    let span = 250;
    if (p.extent) {
      const [x0, y1, x1, y0] = p.extent;
      const mw = Math.abs(x1 - x0) * 111320 * Math.cos((p.lat * Math.PI) / 180),
        mh = Math.abs(y1 - y0) * 110574;
      span = Math.max(SPAN_MIN, Math.min(3000, Math.max(mw, mh) * 1.15));
    }
    update({ ...free, lat: Math.round(p.lat * 1e5) / 1e5, lon: Math.round(p.lon * 1e5) / 1e5, span: Math.round(span / 10) * 10, place: [p.name, p.detail].filter(Boolean).join(", ").slice(0, 120) });
    setResults(null);
    setSearchOpen(false);
    setQuery(p.name);
    showMap();
  }

  // ── Colours ──
  function setLook(look: CityLook, ams = spec.ams) {
    setPicker(null);
    customLooks.current = {};
    update({ look, ams, colors: { ...cityLooks[look][ams] } });
  }
  function setAms(ams: 4 | 8) {
    if (ams === spec.ams) return;
    if (spec.look !== "custom") return setLook(spec.look, ams);
    customLooks.current[spec.ams] = spec.colors;
    const saved = customLooks.current[ams];
    setPicker(null);
    if (saved) return update({ ams, colors: saved });
    if (amsSlots(spec.colors).length <= ams) return update({ ams });
    // Keep the four most visible choices while preserving the original 8-colour design.
    const { terrain, water, roads, buildings } = spec.colors;
    update({ ams, colors: { terrain, water, roads, buildings, green: water, sand: terrain, frame: roads, markers: buildings } });
  }
  function paint(layer: CityLayer, f: CityFilament) {
    const colors = { ...spec.colors, [layer]: f };
    if (replaceSlot) {
      for (const l of cityLayers) if (spec.colors[l] === spec.colors[layer]) colors[l] = f;
    }
    update({ look: "custom", colors });
    setPicker(null);
  }
  const allowed = (layer: CityLayer, f: CityFilament) => replaceSlot || amsSlots({ ...spec.colors, [layer]: f }).length <= spec.ams;

  function scroll() {
    requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "start" }));
  }
  function go(next: Step) {
    setStep(next);
    setSearchOpen(false);
    setOrder(false);
    setPicker(null);
    requestAnimationFrame(() => panel.current?.previousElementSibling?.scrollIntoView({ block: "start" }));
  }

  async function send(f: FormData) {
    if (!plan || !ready || busy) return;
    setBusy(true);
    setError("");
    try {
      f.set("spec", JSON.stringify(spec));
      f.set("plan", plan, "plan.json");
      const shot = await view.current?.snapshot();
      if (shot) f.set("preview", shot, "preview.jpg");
      f.set("price", String(price ?? "quote"));
      f.set("locale", locale);
      const res = await fetch("/api/city-map", { method: "POST", body: f, headers: { "x-pijilo": "city-map" } });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.reference) throw Error(out.error ?? "save");
      setRef(String(out.reference));
      scroll();
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(false);
    }
  }
  const filesForm = () => {
    if (!plan) return null;
    const f = new FormData();
    f.set("spec", JSON.stringify(spec));
    f.set("plan", plan, "plan.json");
    return f;
  };

  const km = (m: number) => (m >= 1000 ? (m / 1000).toFixed(m >= 3000 ? 1 : 2) + " " + t("კმ", "km", "км") : Math.round(m) + " " + t("მ", "m", "м"));
  const scales = fixed ? null : (
    <div className="cm-scales" role="group" aria-label={t("ჩარჩოს სიგანე", "Frame width", "Ширина рамки")}>
      {[100, 250, 500, 1000, 2000].map((span) => (
        <button type="button" key={span} aria-pressed={span === spec.span} onClick={() => update({ span })}>
          {span < 1000 ? km(span) : span / 1000 + " " + t("კმ", "km", "км")}
        </button>
      ))}
    </div>
  );
  const reliefName = (r: number) =>
    ({ 0: t("ბრტყელი", "Flat", "Плоский"), 4: t("დაბალი", "Low", "Низкий"), 8: t("საშუალო", "Medium", "Средний"), 14: t("მაღალი", "High", "Высокий") })[r] ?? String(r);
  const product = t("3D ქალაქის რუკა", "3D city map", "3D-карта города");
  const dims = model ? model.size.map((v) => Math.round(v)).join(" × ") + " " + t("მმ", "mm", "мм") : w + " × " + h + " " + t("მმ", "mm", "мм");
  const summary = (
    <ul className="cm-summary">
      <li>
        <span>{t("ადგილი", "Place", "Место")}</span>
        <b>{spec.place || spec.lat.toFixed(4) + ", " + spec.lon.toFixed(4)}</b>
      </li>
      <li>
        <span>{t("ზომა", "Size", "Размер")}</span>
        <b>
          {dims} · {km(spec.span)}
        </b>
      </li>
      <li>
        <span>{admin ? "AMS" : t("პალიტრა", "Palette", "Палитра")}</span>
        <b className="cm-dots">
          {slots.map((f) => (
            <i key={f} style={{ background: hexOf(f) }} title={cityFilaments[f][locale]} />
          ))}
          {slots.length} {t("ფერი", "colours", "цв.")}
        </b>
      </li>
      {(spec.title || spec.subtitle) && (
        <li>
          <span>{t("წარწერა", "Text", "Надпись")}</span>
          <b>{[spec.title, spec.subtitle].filter(Boolean).join(" · ")}</b>
        </li>
      )}
      <li>
        <span>{t("ფასი", "Price", "Цена")}</span>
        <b>{price === null ? t("შეთანხმებით", "On request", "По запросу") : price + " ₾"}</b>
      </li>
    </ul>
  );
  const alert = error ? (
    <p className="b-error" role="alert">
      {error === "plan" ? t("რუკა ვერ წავიკითხე. სცადე თავიდან.", "Could not read the map. Please retry.", "Не удалось прочитать карту. Повторите.") : errorText(t, error)}
    </p>
  ) : null;

  const steps: [Step, string][] = [
    [1, t("ადგილი", "Area", "Место")],
    [2, t("ნიშნები", "Markers", "Метки")],
    [3, t("სტილი და შეკვეთა", "Style & order", "Стиль и заказ")],
  ];

  return (
    <div className="b-studio cm-studio" id="studio">
      <nav className="b-top">
        <a href={"/" + locale + "/custom-3d"}>
          <ArrowLeft size={15} /> Personalized 3D
        </a>
        <span>/</span>
        {product}
      </nav>
      <header className="cm-head">
        <div>
          <h1>{product}</h1>
          <p>
            {t(
              "იპოვე საყვარელი ადგილი, მონიშნე რუკაზე და შეარჩიე ფერები. შედეგს შეკვეთამდე 3D ხედში ნახავ.",
              "Find a favourite place, add a marker and choose your colours. Preview your map in 3D before ordering.",
              "Найдите любимое место, добавьте метку и выберите цвета. Перед заказом посмотрите карту в 3D.",
            )}
          </p>
        </div>
        {!ref && !order && <ol className="cm-steps">
          {steps.map(([n, label], i) => (
            <li key={n}>
              {i > 0 && <ArrowRight size={14} aria-hidden="true" />}
              <button type="button" disabled={busy || !!draft} aria-current={step === n ? "step" : undefined} data-done={step > n} onClick={() => go(n)}>
                <span>{step > n ? <Check size={13} /> : n}</span>
                {label}
              </button>
            </li>
          ))}
        </ol>}
      </header>
      <div className="cm-shell" data-editing={step === 3 && !order && !ref}>
        <div className="cm-stage">
          {draft && (
            <div className="cm-draw-tools">
              <b>{draft.length} / {DRAW_MAX}</b>
              <button type="button" disabled={!draft.length} title={t("ბოლო წერტილის წაშლა","Undo point","Отменить точку")} onClick={()=>setDraft(draft.slice(0,-1))}><Undo2 size={17}/></button>
              <button type="button" disabled={!draft.length} title={t("გასუფთავება","Clear","Очистить")} onClick={()=>setDraft([])}><Trash2 size={16}/></button>
              <button type="button" className="cm-finish" disabled={!fitted} onClick={finishDrawing}><Check size={16}/>{t("დასრულება","Finish","Готово")}</button>
              <button type="button" onClick={cancelDrawing} title={t("გაუქმება","Cancel","Отмена")}><X size={16}/></button>
            </div>
          )}
          {step < 3 && fixed && !draft && <button type="button" className="cm-fit" title={t("მთლიანი კონტური","Fit outline","Весь контур")} onClick={refocus}><Scan size={18}/></button>}
          {step < 3 ? (
            <AreaMap
              area={area}
              shape={spec.shape}
              outline={spec.outline}
              draft={draft}
              focus={focus}
              onDraft={(points) => { if (points.length <= DRAW_MAX) setDraft(points); }}
              finish={finishDrawing}
              size={spec.size}
              markers={spec.markers}
              placing={step === 2 && spec.markers.length < 3}
              onArea={(a) => update({ ...a, place: a.lat === spec.lat && a.lon === spec.lon ? spec.place : "" })}
              onPlace={(lat, lon) => setSpec((s) => (s.markers.length >= 3 ? s : { ...s, markers: [...s.markers, { lat, lon, icon }] }))}
              onMove={(i, lat, lon) => setSpec((s) => ({ ...s, markers: s.markers.map((m, k) => (k === i ? { ...m, lat, lon } : m)) }))}
              hint={
                draft ? drawingHint : fixed && step === 1 ? t("საზღვარი რუკაზე ფიქსირებულია. დეტალებისთვის გაადიდე.", "The outline stays in place as you zoom.", "При масштабировании контур остаётся на месте.") : step === 2
                  ? spec.markers.length < 3
                    ? t("შეეხე რუკას, სადაც ნიშანი უნდა იყოს. ნიშნის გადატანა შეგიძლია.", "Tap the map to place a marker. Drag it to move.", "Коснитесь карты, чтобы поставить метку. Её можно перетащить.")
                    : t("სამივე ნიშანი დასმულია. გადაათრიე ან წაშალე.", "All three markers are placed. Drag or remove them.", "Все три метки поставлены. Перетащите или удалите.")
                  : t("გადაადგილებით და მასშტაბის შეცვლით მოაქციე სასურველი ადგილი ჩარჩოში.", "Drag and zoom to fit your chosen area inside the frame.", "Перемещайте карту и меняйте масштаб, чтобы нужный участок оказался в рамке.")
              }
              failed={t("რუკა ვერ ჩაიტვირთა. შეამოწმე ინტერნეტი.", "The map could not load. Check your connection.", "Карта не загрузилась. Проверьте интернет.")}
            />
          ) : (
            <div className="cm-3d">
              <CityView ref={view} model={model} colors={colors} label={product + " · " + dims} />
              {building && (
                <div className="cm-busy" role="status">
                  <LoaderCircle className="lt-spin" size={22} />
                  {progress
                    ? t("რუკის ჩატვირთვა", "Loading the map", "Загрузка карты") + " · " + Math.round((100 * progress[0]) / Math.max(1, progress[1])) + "%"
                    : t("3D მოდელის აწყობა…", "Building the 3D model…", "Сборка 3D-модели…")}
                </div>
              )}
              {(loadError || buildError) && (
                <div className="cm-busy is-error" role="alert">
                  {loadError
                    ? t("რუკის მონაცემები ვერ ჩაიტვირთა.", "Could not load the map data.", "Не удалось загрузить данные карты.")
                    : buildError === "large"
                      ? t("აირჩიე პატარა ზომა ან შეამცირე შენობების სიმაღლე.", "Choose a smaller size or lower the buildings.", "Выберите меньший размер или уменьшите высоту зданий.")
                      : t("მოდელი ვერ აეწყო. შეცვალე ადგილი ან ზომა.", "Could not build the model. Change the area or size.", "Не удалось собрать модель. Измените место или размер.")}
                  <button type="button" onClick={() => setAttempt((n) => n + 1)}>
                    <RotateCcw size={14} /> {t("თავიდან", "Retry", "Повторить")}
                  </button>
                </div>
              )}
              <span className="cm-tag">
                <Box size={13} /> {t("3D ესკიზი", "3D preview", "3D-эскиз")}
              </span>
              <span className="cm-dims">{dims}</span>
              <div className="cm-tools">
                <button type="button" title={t("მიახლოება", "Zoom in", "Приблизить")} onClick={() => view.current?.zoom(1.4)}><Plus size={18}/></button>
                <button type="button" title={t("დაშორება", "Zoom out", "Отдалить")} onClick={() => view.current?.zoom(1 / 1.4)}><Minus size={18}/></button>
                <button type="button" title={t("ზედხედი", "Top view", "Вид сверху")} onClick={() => view.current?.top()}><Scan size={17}/> {t("ზემოდან", "Top", "Сверху")}</button>
                <button type="button" title={t("ხედის დაბრუნება", "Reset view", "Сбросить вид")} onClick={() => view.current?.reset()}><RotateCcw size={16}/> 3D</button>
              </div>
              <p className="cm-hint">
                {t("გადაათრიე მოსატრიალებლად · ორჯერ დააწკაპუნე დეტალზე", "Drag to rotate · double-click to focus", "Вращайте мышью · двойной щелчок для фокуса")}
              </p>
            </div>
          )}
        </div>

        <div className="cm-panel" ref={panel}>
          {ref ? (
            <div className="b-stack" role="status">
              <CheckCircle2 size={45} />
              <h2>{t("შეკვეთა მიღებულია", "Order received", "Заказ принят")}</h2>
              <div className="b-code">№ {ref}</div>
              {summary}
              <p>{t("ფასსა და დამზადების ვადას დაგიდასტურებთ.", "We’ll contact you to confirm price and timing.", "Мы свяжемся с вами и уточним цену и сроки.")}</p>
              <button
                className="b-main"
                type="button"
                onClick={() => {
                  setRef("");
                  setOrder(false);
                  go(1);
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
              price={price}
              summary={summary}
              approval={t("ვადასტურებ ადგილს, ფერებს, წარწერას და ზომას.", "I approve the place, colours, text and size.", "Подтверждаю место, цвета, надпись и размер.")}
              alert={alert}
              submit={send}
              edit={t("დიზაინის შეცვლა", "Edit design", "Изменить дизайн")}
              back={() => {
                setOrder(false);
                setError("");
                go(3);
              }}
            />
          ) : draft ? (
            <div className="cm-stack">
              <h2>{t("დახატე კონტური","Draw your outline","Нарисуйте контур")}</h2>
              <p className={draft.length>=3 && !fitted?"cm-caution":"cm-note"} role="status">{drawingHint}</p>
              {fitted && <p className="cm-note">{t("გრძელი მხარე","Longest side","Длинная сторона")} · {km(fitted.span)}</p>}
              <button type="button" className="b-main" disabled={!fitted} onClick={finishDrawing}>{t("გამოიყენე კონტური","Use outline","Применить контур")}<Check size={17}/></button>
              <button type="button" className="b-quiet" onClick={cancelDrawing}>{t("გაუქმება","Cancel","Отмена")}</button>
            </div>
          ) : step === 1 ? (
            <div className="cm-stack">
              <h2>{t("აირჩიე ადგილი", "Choose the place", "Выберите место")}</h2>
              <div className="cm-search">
                <Search size={18} aria-hidden="true" />
                <input
                  value={query}
                  autoComplete="off"
                  enterKeyHint="search"
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => { setSearchOpen(true); setQuery(e.target.value); }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setSearchOpen(false);
                    if (e.key === "Enter" && !e.nativeEvent.isComposing && results?.length) choose(results[0]);
                  }}
                  placeholder={t("ქალაქი, უბანი ან მისამართი…", "Town, district or address…", "Город, район или адрес…")}
                  aria-label={t("ადგილის ძებნა", "Search a place", "Поиск места")}
                />
                {searching ? <LoaderCircle className="lt-spin" size={17} /> : query && (
                  <button type="button" aria-label={t("გასუფთავება", "Clear", "Очистить")} onClick={() => setQuery("")}>
                    <X size={16} />
                  </button>
                )}
              </div>
              {results && (
                <ul className="cm-results">
                  {results.length ? (
                    results.map((p, i) => (
                      <li key={i}>
                        <button type="button" onClick={() => choose(p)}>
                          <MapPin size={15} />
                          <span>
                            <b>{p.name}</b>
                            <small>{p.detail}</small>
                          </span>
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="cm-none">{searchFailed
                      ? t("ძიება ვერ მოხერხდა. ადგილი შეგიძლია რუკაზე ან კოორდინატებით აირჩიო.", "Search is unavailable. Use the map or enter coordinates.", "Поиск недоступен. Выберите место на карте или введите координаты.")
                      : t("ვერაფერი მოიძებნა.", "Nothing found.", "Ничего не найдено.")}</li>
                  )}
                </ul>
              )}
              <div className="cm-chips">
                {presets.map((p) => (
                  <button key={p.en} type="button" aria-pressed={!fixed && spec.place === p[locale]} onClick={() => {
                    setQuery(""); setSearchOpen(false);
                    update({ ...free, lat: p.lat, lon: p.lon, span: p.span, place: p[locale] });
                    showMap();
                  }}>
                    {p[locale]}
                  </button>
                ))}
              </div>
              <fieldset>
                <legend>{t("ფორმა", "Shape", "Форма")}</legend>
                <div className="cm-seg cm-shapes">
                  {(["square", "rect", "circle", "hexagon", "heart"] as const).map((s) => (
                    <button key={s} type="button" aria-pressed={spec.shape === s} onClick={() => { setBorderNote(""); update({ shape:s, outline:undefined, span:Math.max(SPAN_MIN, Math.min(SPAN_MAX, spec.span)) }); }}>
                      {shapeIcons[s]}
                      <small>
                        {
                          {
                            square: t("კვადრატი", "Square", "Квадрат"),
                            rect: t("მართკუთხა", "Wide", "Широкая"),
                            circle: t("წრე", "Circle", "Круг"),
                            hexagon: t("ექვსკუთხა", "Hexagon", "Шестигранник"),
                            heart: t("გული", "Heart", "Сердце"),
                          }[s]
                        }
                      </small>
                    </button>
                  ))}
                </div>
                <div className="cm-seg cm-cut">
                  <button type="button" aria-pressed={spec.shape==="boundary"} disabled={borderBusy === "find"} onClick={()=>void placeBorder()}>
                    {borderBusy === "find" ? <LoaderCircle className="lt-spin" size={18}/> : shapeIcons.boundary}{t("საზღვრით","Follow border","По границе")}
                  </button>
                  <button type="button" aria-pressed={spec.shape==="draw"} onClick={()=>beginDrawing(spec.shape==="draw")}>
                    {shapeIcons.draw}{spec.shape==="draw"?t("შეცვალე კონტური","Edit outline","Изменить контур"):t("დახატე","Draw shape","Нарисовать")}
                  </button>
                </div>
              </fieldset>
              {borderBusy === "find" && <p className="cm-border-note" role="status">{t("ვეძებთ საზღვარს რუკაზე… პირველად შეიძლება რამდენიმე წამი დასჭირდეს.", "Finding the border on the map… the first time can take a few seconds.", "Ищем границу на карте… в первый раз это может занять несколько секунд.")}</p>}
              {borderNote && <div className="cm-border-note" role="alert">
                <p>{borderNote === "partial"
                  ? t("რუკის სერვერი ახლა დატვირთულია, ამიტომ სოფლის ან უბნის ზუსტი კონტური ჯერ ვერ ჩაიტვირთა. სცადე ხელახლა რამდენიმე წამში.", "The map server is busy, so the exact outline of the village or neighbourhood hasn’t loaded yet. Try again in a few seconds.", "Сервер карты сейчас загружен, поэтому точный контур села или района ещё не загрузился. Попробуйте ещё раз через несколько секунд.")
                  : borderNote === "none"
                  ? t("ამ ადგილს რუკაზე საზღვარი არ აქვს. დახატე შენი კონტური ან აირჩიე სხვა ფორმა.", "This place has no border on the map. Draw your own outline or pick another shape.", "У этого места нет границы на карте. Нарисуйте свой контур или выберите другую форму.")
                  : t("რუკის სერვერი ახლა არ პასუხობს. სცადე ცოტა ხანში.", "The map server isn’t answering right now. Please try again shortly.", "Сервер карты сейчас не отвечает. Попробуйте чуть позже.")}</p>
                {borderNote === "none" ? <button type="button" className="b-quiet" onClick={()=>{setBorderNote("");beginDrawing(false);}}>{shapeIcons.draw}{t("დახატე კონტური","Draw an outline","Нарисовать контур")}</button>
                  : <button type="button" className="b-quiet" onClick={()=>void placeBorder()}><RotateCcw size={15}/>{t("ხელახლა ცდა","Try again","Повторить")}</button>}
              </div>}
              {spec.shape==="boundary" && (
                <div className="cm-borders">
                  {borderOptions.length > 1 && <b>{t("რომელი საზღვარი?","Which border?","Какая граница?")}</b>}
                  {borderOptions.length > 1 && <div className="cm-border-list">
                    {borderOptions.map(o=><button key={o.osm} type="button" aria-pressed={o.osm===borderOsm} disabled={!!borderBusy} onClick={()=>void placeBorder(o)}>
                      {borderBusy===o.osm ? <LoaderCircle className="lt-spin" size={15}/> : <Pentagon size={15}/>}
                      <span><b>{o.name}</b><small>{areaKind(o)} · {kmText(o.km)}</small></span>
                    </button>)}
                  </div>}
                  <small>{t("საზღვარი","Border","Граница")}: © <a href={borderOsm.startsWith("T") ? "https://www.openstreetmap.org/#map=15/"+spec.lat+"/"+spec.lon : "https://www.openstreetmap.org/"+(borderOsm.startsWith("W")?"way/":"relation/")+(borderOsm.slice(1)||selectedBorder?.osm.slice(1)||"")} target="_blank" rel="noreferrer">OpenStreetMap</a> · ODbL</small>
                </div>
              )}
              {spec.shape==="draw" && <button type="button" className="b-quiet" onClick={()=>beginDrawing(false)}>{t("თავიდან დახატე","Redraw","Нарисовать заново")}</button>}
              <fieldset>
                <legend>{t("ზომა", "Size", "Размер")}</legend>
                <div className="cm-seg">
                  {([100, 150, 200] as const).map((s) => (
                    <button key={s} type="button" aria-pressed={spec.size === s} onClick={() => update({ size: s })}>
                      {s / 10} {t("სმ", "cm", "см")}
                    </button>
                  ))}
                </div>
              </fieldset>
              {fixed ? <p className="cm-note">
                <b>{km(spec.span*w/spec.size)} × {km(spec.span*h/spec.size)}</b> · {t("ზომა გრძელ მხარეს ეხება. დიდ არეალზე პატარა შენობები შეიძლება არ გამოჩნდეს.", "Size refers to the longest side. Small buildings may disappear at wider scales.", "Размер указан по длинной стороне. При большом охвате мелкие здания могут не отображаться.")}
              </p> : <>
              <label className="cm-range">
                <span>
                  {t("ფართობი", "Area", "Площадь")}
                  <output>
                    {km(spec.span)} × {km((spec.span * h) / w)}
                  </output>
                </span>
                <input
                  type="range"
                  min={SPAN_MIN}
                  max={SPAN_MAX}
                  step={10}
                  aria-valuetext={km(spec.span)}
                  value={spec.span}
                  onChange={(e) => update({ span: e.currentTarget.valueAsNumber })}
                />
              </label>
              {scales}
              <p className="cm-note">
                <b>1 ∶ {Math.round(spec.span * 1000 / spec.size).toLocaleString("en").replaceAll(",", " ")}</b> · {t("ცალკეული შენობებისთვის აირჩიე 100–250 მ, უბნისთვის 500 მ–2 კმ.", "Use 100–250 m for individual buildings or 500 m–2 km for a neighbourhood.", "Для отдельных зданий выберите 100–250 м, для района 500 м–2 км.")}
              </p>
              </>}
              {price !== null && <div className="b-line">{t("რუკის ფასი", "Map price", "Цена карты")}<strong>{price} ₾</strong></div>}
              <button type="button" className="b-main" onClick={() => go(3)} disabled={!textOk}>
                <Box size={17} /> {t("ნახე 3D რუკა", "Preview in 3D", "Посмотреть в 3D")}
              </button>
              <button type="button" className="b-quiet" onClick={() => go(2)}>
                {t("დაამატე ნიშნები და წარწერა", "Add markers and text", "Добавить метки и надпись")}
                <ArrowRight />
              </button>
            </div>
          ) : step === 2 ? (
            <div className="cm-stack">
              <h2>{t("მონიშნე შენი ადგილი", "Mark your place", "Отметьте ваше место")}</h2>
              <p className="cm-note">
                {t(
                  "შეეხე რუკას ნიშნის დასამატებლად. შეგიძლია სამი ნიშნის განთავსება. თითოეული ნიშანი მის ქვეშ მოქცეულ დეტალებს დაფარავს.",
                  "Tap to add up to three raised markers. Each marker covers the details directly beneath it.",
                  "Коснитесь карты, чтобы добавить до трёх объёмных меток. Каждая метка закрывает детали под ней.",
                )}
              </p>
              <div className="cm-seg">
                {markerIcons.map((m) => (
                  <button key={m} type="button" aria-pressed={icon === m} onClick={() => setIcon(m)}>
                    {iconOf[m]} {{ heart: t("გული", "Heart", "Сердце"), pin: t("ნიშნული", "Pin", "Пин"), star: t("ვარსკვლავი", "Star", "Звезда") }[m]}
                  </button>
                ))}
              </div>
              {spec.markers.length > 0 && (
                <ul className="cm-markers">
                  {spec.markers.map((m, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        className="cm-icon"
                        aria-label={t("ნიშნის ფორმა", "Marker shape", "Форма метки")}
                        onClick={() =>
                          update({ markers: spec.markers.map((x, k) => (k === i ? { ...x, icon: markerIcons[(markerIcons.indexOf(x.icon) + 1) % 3] } : x)) })
                        }
                      >
                        {iconOf[m.icon]}
                      </button>
                      <span>
                        {m.lat.toFixed(5)}, {m.lon.toFixed(5)}
                      </span>
                      {!fixed && <button type="button" title={t("რუკის ცენტრში ჩვენება", "Centre map on marker", "Показать в центре")}
                        onClick={() => update({ lat: m.lat, lon: m.lon, place: "" })}>
                        <Scan size={16} />
                      </button>}
                      <button type="button" aria-label={t("წაშლა", "Remove", "Удалить")} onClick={() => update({ markers: spec.markers.filter((_, k) => k !== i) })}>
                        <Trash2 size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <label className="cm-field">
                {t("წარწერა", "Title", "Надпись")}
                <input value={spec.title} maxLength={40} onChange={(e) => update({ title: e.target.value })} placeholder={t("სადაც გავიცანით", "Where we met", "Где мы встретились")} />
              </label>
              <label className="cm-field">
                {t("მეორე ხაზი", "Second line", "Вторая строка")}
                <input value={spec.subtitle} maxLength={40} onChange={(e) => update({ subtitle: e.target.value })} placeholder={t("თბილისი · 14.02.2021", "Tbilisi · 14.02.2021", "Тбилиси · 14.02.2021")} />
              </label>
              {!textOk && (
                <small className="b-error">
                  {t("გამოიყენე ასოები, ციფრები და . , - · ! ?", "Use letters, digits and . , - · ! ?", "Используйте буквы, цифры и . , - · ! ?")}
                </small>
              )}
              <div className="cm-seg">
                {(["sans", "serif", "script"] as const).map((f) => (
                  <button key={f} type="button" aria-pressed={spec.font === f} onClick={() => update({ font: f })} className={"cm-font-" + f}>
                    {{ sans: t("თანამედროვე", "Modern", "Современный"), serif: t("კლასიკური", "Classic", "Классический"), script: t("კალიგრაფია", "Script", "Каллиграфия") }[f]}
                  </button>
                ))}
              </div>
              <p className="cm-note">
                {t(
                  "წარწერა რუკის ქვედა კიდეს მიჰყვება. წრეზე რკალად გამოჩნდება, გულზე კი ორივე მხარეს.",
                  "The caption follows the lower edge of your map. It curves around a circle or along both sides of a heart.",
                  "Надпись идёт вдоль нижнего края карты. На круге она изгибается дугой, а на сердце идёт по обеим сторонам.",
                )}
              </p>
              <div className="cm-row">
                <button type="button" className="b-quiet" onClick={() => go(1)}>
                  <ArrowLeft size={16} /> {t("ადგილი", "Area", "Место")}
                </button>
                <button type="button" className="b-main" onClick={() => go(3)} disabled={!textOk}>
                  {t("3D რუკის ნახვა", "See the 3D map", "Смотреть 3D-карту")}
                  <ArrowRight />
                </button>
              </div>
            </div>
          ) : (
            <div className="cm-stack">
              <div className="cm-heading">
                <h2>{t("სტილი", "Style", "Стиль")}</h2>
                <button type="button" onClick={() => go(1)}><MapPin size={15} />{km(spec.span)} · {t("შეცვლა", "Edit area", "Изменить")}</button>
              </div>
              {fixed && <p className="cm-note"><b>{spec.place || t("ჩემი კონტური","My outline","Мой контур")}</b> · {km(spec.span*w/spec.size)} × {km(spec.span*h/spec.size)}</p>}
              {scales}
              {(!textOk || (plan && model?.warnings.includes("marker"))) ? (
                <button type="button" className="cm-caution" onClick={() => go(2)}>
                  <MapPin size={16} />
                  {!textOk
                    ? t("შეასწორე წარწერა", "Correct the caption", "Исправьте надпись")
                    : t("ნიშანი ჩარჩოს სცდება. შეცვალე მდებარეობა", "A marker is outside the frame. Adjust markers", "Метка выходит за рамку. Переместить")}
                </button>
              ) : (
                <button className="cm-edit-link" type="button" onClick={() => go(2)}>
                  <MapPinned size={17} />
                  {spec.markers.length || spec.title || spec.subtitle
                    ? t("შეცვალე ნიშნები და წარწერა", "Edit markers and text", "Изменить метки и надпись")
                    : t("დაამატე ნიშნები და წარწერა", "Add markers and text", "Добавить метки и надпись")}
                </button>
              )}
              <div className="cm-ams" role="group" aria-label={t("ფერების რაოდენობა","Number of colours","Количество цветов")}>
                {([4, 8] as const).map((n) => (
                  <button key={n} type="button" aria-pressed={spec.ams === n} onClick={() => setAms(n)}>
                    <b>{n} {t("ფერი", "colours", "цветов")}</b>
                    <small>{admin
                      ? n === 4 ? t("ერთი AMS", "One AMS", "Один AMS") : t("ორი AMS", "Two AMS units", "Два AMS")
                      : n === 4 ? t("კლასიკური პალიტრა", "Classic palette", "Классическая палитра") : t("მეტი ფერის არჩევანი", "Wider palette", "Больше оттенков")}</small>
                  </button>
                ))}
              </div>
              <div className="cm-looks">
                {cityLookKeys.map((k) => (
                  <button key={k} type="button" aria-pressed={spec.look === k} onClick={() => setLook(k)}>
                    <StyleSample look={k} ams={spec.ams} />
                    {cityLooks[k][locale]}
                  </button>
                ))}
              </div>
              <details className="cm-more">
                <summary>
                  {t("შეცვალე ფერები", "Customise colours", "Настроить цвета")}
                  <span className="cm-dots">{slots.map((f) => <i key={f} style={{ background: hexOf(f) }} />)}</span>
                </summary>
              <div className="cm-layers">
                {cityLayers.map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-expanded={picker === l}
                    onClick={() => { setReplaceSlot(false); setPicker(picker === l ? null : l); }}
                    title={cityFilaments[spec.colors[l]][locale]}
                  >
                    <i style={{ background: colors[l] }} />
                    {layerNames[l][locale]}
                  </button>
                ))}
              </div>
              {picker && (
                <div className="cm-palette">
                  <div className="cm-palette-head">
                    <b>{layerNames[picker][locale]}</b>
                    <button type="button" aria-label={t("დახურვა", "Close", "Закрыть")} onClick={() => setPicker(null)}>
                      <X size={16} />
                    </button>
                  </div>
                  {cityLayers.some((l) => l !== picker && spec.colors[l] === spec.colors[picker]) && (
                    <label className="cm-replace">
                      <input type="checkbox" checked={replaceSlot} onChange={(e) => setReplaceSlot(e.target.checked)} />
                      {t("შეცვალე ეს ფერი ყველა ფენაზე", "Replace this colour on all layers", "Заменить этот цвет во всех слоях")}
                    </label>
                  )}
                  <div className="cm-swatches">
                    {cityFilamentKeys.map((f) => {
                      const ok = allowed(picker, f);
                      return (
                        <button
                          key={f}
                          type="button"
                          disabled={!ok}
                          aria-label={cityFilaments[f][locale]}
                          aria-pressed={spec.colors[picker] === f}
                          style={{ background: hexOf(f), color: ink(hexOf(f)) }}
                          title={cityFilaments[f][locale] + (ok ? "" : " · " + t("4 ფერზე მეტი არ ეტევა", "More than 4 colours", "Больше 4 цветов"))}
                          onClick={() => paint(picker, f)}
                        >
                          {spec.colors[picker] === f && <Check size={14} />}
                        </button>
                      );
                    })}
                  </div>
                  {spec.ams === 4 && <small className="cm-note">{t("მეტი ფერის დასამატებლად აირჩიე 8 ფერი.", "Choose 8 colours to use more shades.", "Для дополнительных оттенков выберите 8 цветов.")}</small>}
                </div>
              )}
              {admin && <ol className="cm-slots">
                {slots.map((f, i) => (
                  <li key={f}>
                    <i style={{ background: hexOf(f), color: ink(hexOf(f)) }}>{i + 1}</i>
                    <span>
                      <b>{cityFilaments[f][locale]}</b>
                      <small>{cityLayers.filter((l) => spec.colors[l] === f).map((l) => layerNames[l][locale]).join(", ")}</small>
                    </span>
                  </li>
                ))}
              </ol>}
              </details>
              <details className="cm-more">
                <summary>{t("რელიეფი, შენობები და გზები", "Terrain, buildings and roads", "Рельеф, здания и дороги")}</summary>
              <fieldset>
                <legend>{t("რელიეფი", "Relief", "Рельеф")}</legend>
                <div className="cm-seg">
                  {reliefSteps.map((r) => (
                    <button key={r} type="button" aria-pressed={spec.relief === r} onClick={() => update({ relief: r })}>
                      {reliefName(r)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>{t("შენობების სიმაღლე", "Building height", "Высота зданий")}</legend>
                <div className="cm-seg cm-heights">
                  {heightSteps.map((v) => (
                    <button key={v} type="button" aria-pressed={spec.heights === v} onClick={() => update({ heights: v })}>
                      ×{v}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>{t("გზები", "Roads", "Дороги")}</legend>
                <div className="cm-seg">
                  {(["main", "all", "paths"] as const).map((r) => (
                    <button key={r} type="button" aria-pressed={spec.roads === r} onClick={() => update({ roads: r })}>
                      {{ main: t("მთავარი", "Main", "Главные"), all: t("ყველა", "All", "Все"), paths: t("ბილიკებითაც", "With paths", "С тропами") }[r]}
                    </button>
                  ))}
                </div>
              </fieldset>
              </details>
              {!building && plan && !model?.buildings && (
                <p className="cm-note" role="status">{spec.span > 8000 ? t("ამ მასშტაბზე შენობები არ ჩანს. მეტი დეტალისთვის აირჩიე პატარა უბანი.", "No buildings at this scale. Select a smaller area for more detail.", "В этом масштабе зданий нет. Для детализации выберите район поменьше.")
                  : t("ამ ჩარჩოში შენობები არ ჩანს. სცადე სხვა ადგილი.", "No buildings in this frame. Try another area.", "В рамке нет зданий. Выберите другое место.")}</p>
              )}
              <div className="cm-facts">
                <span>
                  <b>{dims}</b>
                  {t("ზომა", "size", "размер")}
                </span>
                {admin ? (
                  <span>
                    <b>{plan && swaps ? "~" + swaps.swaps : "…"}</b>
                    {t("ფერის ცვლა (AMS)", "AMS swaps", "смен AMS")}
                  </span>
                ) : (
                  <span>
                    <b>{reliefName(spec.relief)}</b>
                    {t("რელიეფი", "terrain", "рельеф")}
                  </span>
                )}
                <span>
                  <b>{plan && model ? model.buildings : "…"}</b>
                  {t("შენობა", "buildings", "зданий")}
                </span>
              </div>
              <p className="cm-note">
                {t(
                  "შენობების მონაცემები აღებულია OpenStreetMap-იდან და Overture Maps-იდან. ზოგი სიმაღლე და სახურავი მიახლოებითაა ნაჩვენები.",
                  "Building data comes from OpenStreetMap and Overture Maps. Some heights and roofs are approximate.",
                  "Здания показаны по данным OpenStreetMap и Overture Maps. Некоторые высоты и крыши приблизительны.",
                )}
              </p>
              {summary}
              {!settings.open && <p className="cm-note" role="status">{t("შეკვეთების მიღება დროებით შეჩერებულია.", "Orders are temporarily closed.", "Приём заказов временно закрыт.")}</p>}
              <button
                type="button"
                className="b-main"
                disabled={!ready || !settings.open}
                onClick={() => {
                  setOrder(true);
                  setError("");
                  scroll();
                }}
              >
                {building ? t("მზადდება 3D ხედი…", "Preparing preview…", "Готовим эскиз…") : t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу")}
                <ArrowRight />
              </button>
              {admin && (
                <div className="pl-row">
                  <AdminFiles
                    t={t}
                    ready={!!plan && textOk}
                    form={filesForm}
                    url="/api/city-map"
                    purpose="city-map-files"
                    label={t("საბეჭდი ფაილები", "Print files", "Файлы для печати")}
                    note="Bambu 3MF (AMS) · STL · ZIP"
                  />
                </div>
              )}
              <p className="cm-credit">
                {t("რუკა", "Map data", "Данные карты")}: © OpenStreetMap contributors · Overture Maps Foundation · OpenMapTiles · OpenFreeMap · {t("რელიეფი", "Elevation", "Рельеф")}: Terrain Tiles (AWS)
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

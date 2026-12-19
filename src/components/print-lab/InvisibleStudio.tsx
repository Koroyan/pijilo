"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Glasses, ImagePlus, LoaderCircle, RotateCcw, ScanFace, Smartphone, Sun, X } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { priceFor } from "@/lib/print-lab/model";
import { invisibleDefaults, invisibleLayout, invisibleLight, invisibleModel, invisibleTones, srgb8, type InvisibleModel, type InvisibleSpec } from "@/lib/print-lab/invisible";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { AdminFiles, errorText, postOrder, type Config } from "./shared";
import { findPerson, framingDefault, loadPortrait, photoFile, type Framing, type Person, type Portrait } from "./mirror-art";
import { areaFor, cardTones, drawLens, drawStage, lensRadius, personBox, stageFit, tonesImage, type StageFit } from "./invisible-art";

const sample = "/print-lab/hero-face.webp";
type Source = "sample" | "photo";
type Mode = "person" | "tone";
type View = "plain" | "filter";
type Form = "card-portrait" | "card-landscape" | "square";
const forms: Form[] = ["card-portrait", "card-landscape", "square"];
const specFor = (form: Form): InvisibleSpec => ({ product: "invisible", shape: form === "square" ? "square" : "card", orient: form === "card-landscape" ? "landscape" : "portrait" });
const formOf = (s: InvisibleSpec): Form => (s.shape === "square" ? "square" : s.orient === "landscape" ? "card-landscape" : "card-portrait");
/** Printed plastic scatters a little light past the filter: the darkest tone is never quite black. */
const haze = (c: readonly number[]) => c.map((v) => Math.round(9 + v * .95));

function Slider({ label, value, min, max, step = 1, show, change }: { label: string; value: number; min: number; max: number; step?: number; show?: string; change: (v: number) => void }) {
  return <label className="sl-slider">
    <span>{label}<output>{show ?? value}</output></span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => change(e.currentTarget.valueAsNumber)} />
  </label>;
}

export function InvisibleStudio({ locale, settings, admin }: { locale: Locale; settings: Config; admin: boolean }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const cm = t("სმ", "cm", "см");
  const product = t("უხილავი ფოტო", "Invisible Photo", "Невидимое фото");
  const [spec, setSpec] = useState<InvisibleSpec>(invisibleDefaults);
  const [source, setSource] = useState<Source>("sample");
  const [portrait, setPortrait] = useState<Portrait | null>(null);
  const [people, setPeople] = useState<{ portrait: Portrait; person: Person }>();
  const [mode, setMode] = useState<Mode>("tone");
  const [bright, setBright] = useState(50);
  const [framing, setFraming] = useState<Framing>(framingDefault);
  const [view, setView] = useState<View>("plain");
  const [turn, setTurn] = useState(0);
  const [loading, setLoading] = useState(false);
  const [cutting, setCutting] = useState(false);
  const [noPerson, setNoPerson] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState("");
  const [white, setWhite] = useState(false);
  const screen = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const whiteRef = useRef<HTMLDivElement>(null);
  const wake = useRef<{ release: () => Promise<void> } | null>(null);
  const drag = useRef<{ lens: { x: number; y: number } } | { x: number; y: number; framing: Framing } | null>(null);
  const lock = useRef(false);
  // The scene in ordinary light and through the filter, drawn once per change; the lens moves over them.
  const layers = useRef<{ plain: HTMLCanvasElement; filter: HTMLCanvasElement; key: unknown[] } | null>(null);
  const fit = useRef<StageFit>({ k: 1, cx: 0, cy: 0 });
  const lens = useRef<{ x: number; y: number } | null>(null);
  const idle = useRef(true);
  // After an upload the card turns to suit the photo, until the customer picks a shape.
  const picked = useRef(false);
  const orient = (wide: boolean) => { if (!picked.current) setSpec((s) => (s.shape === "card" ? { ...s, orient: wide ? "landscape" : "portrait" } : s)); };
  const paintRef = useRef<() => void>(() => {});

  // The sample portrait, drawn on canvases after mount.
  useEffect(() => {
    let live = true;
    fetch(sample).then((r) => r.blob()).then(loadPortrait).then((p) => { if (live) setPortrait((now) => now ?? p); }).catch(() => {});
    return () => { live = false; };
  }, []);
  // The person: found once per photo, only when asked for.
  useEffect(() => {
    if (!portrait || mode !== "person" || people?.portrait === portrait) return;
    let live = true;
    setCutting(true);
    setNoPerson(false);
    findPerson(portrait)
      .then((person) => {
        if (!live) return;
        if (person) {
          setPeople({ portrait, person });
          const box = personBox(portrait, person);
          // A single face stays upright; two people side by side (about as wide as tall) lie down.
          if (box) orient(box.x1 - box.x0 > (box.y1 - box.y0) * .95);
        } else { setNoPerson(true); setMode("tone"); }
      })
      .catch(() => { if (live) { setNoPerson(true); setMode("tone"); } })
      .finally(() => { if (live) setCutting(false); });
    return () => { live = false; };
  }, [mode, portrait, people]);

  const g = invisibleLayout(spec);
  const person = mode === "person" && people?.portrait === portrait ? people.person : null;
  const waiting = mode === "person" && !person;
  const cells = useMemo(() => (portrait && !waiting ? cardTones(portrait, person, areaFor(portrait, person, framing, g.W / g.H), g, (bright - 50) / 100) : null), [portrait, person, waiting, framing, g.W, g.H, g.cols, g.rows, bright]);
  const fresh = useMemo(() => (cells ? invisibleModel(spec, cells) : null), [spec, cells]);
  // While the AI looks for the person, the last picture stays on screen.
  const [kept, setKept] = useState<InvisibleModel | null>(null);
  useEffect(() => { if (fresh) setKept(fresh); }, [fresh]);
  const model = fresh ?? (portrait && kept && kept.spec === spec ? kept : null);
  const beta = 90 - turn;
  const card = useMemo(() => (model ? tonesImage(model.cells, model.cols, model.rows, invisibleTones(beta).map(haze) as [number, number, number][]) : null), [model, beta]);
  const blank = useMemo(() => !!cells && cells.every((v) => v === cells[0]), [cells]);

  function paint() {
    const el = screen.current, d = el?.getContext("2d");
    if (!el || !d || !model || !card) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1), f = stageFit(el.width, el.height, model);
    fit.current = f;
    const key = [el.width, el.height, model, card];
    if (!layers.current || layers.current.key.some((v, i) => v !== key[i])) {
      const make = () => Object.assign(document.createElement("canvas"), { width: el.width, height: el.height });
      const plain = layers.current?.plain ?? make(), filter = layers.current?.filter ?? make();
      for (const c of [plain, filter]) { c.width = el.width; c.height = el.height; }
      drawStage(plain.getContext("2d")!, model, f, dpr);
      drawStage(filter.getContext("2d")!, model, f, dpr, { screen: invisibleLight(0, beta).map(srgb8), card });
      layers.current = { plain, filter, key };
    }
    const { plain, filter } = layers.current;
    d.clearRect(0, 0, el.width, el.height);
    if (view === "filter") { d.drawImage(filter, 0, 0); return; }
    d.drawImage(plain, 0, 0);
    lens.current ??= { x: 0, y: -.08 * model.H };
    drawLens(d, f, lens.current, lensRadius(model), filter, dpr);
  }
  useEffect(() => { paintRef.current = paint; });
  useEffect(() => { paint(); });
  // The canvas follows its box at the screen's pixel density.
  useEffect(() => {
    const el = screen.current;
    if (!el) return;
    const resize = () => {
      const r = el.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1);
      const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
      if (w > 0 && h > 0 && (el.width !== w || el.height !== h)) { el.width = w; el.height = h; paintRef.current(); }
    };
    const watch = new ResizeObserver(resize);
    watch.observe(el);
    resize();
    return () => watch.disconnect();
  }, []);
  // Until the first touch the filter glides over the card by itself, while the stage is in view.
  useEffect(() => {
    const el = screen.current;
    if (!el || view !== "plain" || !idle.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0, seen = true;
    const watch = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; });
    watch.observe(el);
    const start = performance.now();
    const step = (now: number) => {
      if (!idle.current) return;
      const s = (now - start) / 1000, m = layers.current?.key[2] as InvisibleModel | undefined;
      if (seen && m) {
        lens.current = { x: .24 * m.W * Math.sin(.5 * s), y: -.06 * m.H + .2 * m.H * Math.sin(.77 * s + .5) };
        paintRef.current();
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); };
  }, [view]);
  // A plain white page to lay the card on: full screen and kept awake where the browser allows.
  useEffect(() => {
    if (!white) return;
    whiteRef.current?.requestFullscreen?.().catch(() => {});
    (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").then((l) => { wake.current = l; }).catch(() => {});
    const leave = () => { if (!document.fullscreenElement) setWhite(false); };
    document.addEventListener("fullscreenchange", leave);
    return () => {
      document.removeEventListener("fullscreenchange", leave);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      wake.current?.release().catch(() => {});
      wake.current = null;
    };
  }, [white]);

  /** The pointer in mm from the card's centre. */
  function at(e: React.PointerEvent<HTMLCanvasElement>) {
    const el = e.currentTarget, r = el.getBoundingClientRect(), s = el.width / r.width, f = fit.current;
    return { x: ((e.clientX - r.left) * s - f.cx) / f.k, y: ((e.clientY - r.top) * s - f.cy) / f.k };
  }

  async function loadPhoto(file?: File) {
    if (!file) return;
    setError("");
    setLoading(true);
    try {
      const next = await loadPortrait(file);
      setPortrait(next);
      setSource("photo");
      picked.current = false;
      orient(next.w > next.h * 1.05);
      setPeople(undefined);
      setMode("person");
      setFraming(framingDefault);
      setBright(50);
      setNoPerson(false);
    } catch {
      setError("photo");
    } finally {
      setLoading(false);
    }
  }
  function resetSample() {
    setSource("sample");
    setPortrait(null);
    setPeople(undefined);
    setMode("tone");
    setBright(50);
    setFraming(framingDefault);
    setError("");
    setNoPerson(false);
    fetch(sample).then((r) => r.blob()).then(loadPortrait).then(setPortrait).catch(() => {});
  }

  const ready = !!fresh && !blank && !loading && !cutting && !waiting;
  const price = priceFor(settings.prices, spec);
  const size = (s: InvisibleSpec) => { const l = invisibleLayout(s); return l.W / 10 + " × " + l.H / 10 + " " + cm; };
  const formName = (form: Form) => (form === "square" ? t("კვადრატი", "Square", "Квадрат") : t("ბარათი", "Card", "Карточка"));

  function form(f = new FormData()) {
    if (!fresh || !ready) return null;
    f.set("spec", JSON.stringify(spec));
    f.set("field", new Blob([new Uint8Array(fresh.cells)]), "field.bin");
    return f;
  }
  async function send(f: FormData) {
    if (!order || lock.current || !form(f)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (!portrait) throw Error("photo");
      f.append("photo", await photoFile(portrait));
      f.set("locale", locale);
      f.set("price", String(price ?? "quote"));
      setReference(await postOrder(f));
      scroll(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  function scroll(toPanel = false) {
    requestAnimationFrame(() => (toPanel ? panel : stage).current?.scrollIntoView({ block: "start" }));
  }

  const notice = error || (blank ? "flat" : !settings.open ? "closed" : "");
  const alert = notice ? <div className="b-error" role="alert">{errorText(t, notice)}</div> : null;
  const summary = <div className="lt-summary">
    <div className="b-line"><strong>{product} · {formName(formOf(spec)).toLowerCase()} {size(spec)}</strong><strong>{price === null ? t("შეთანხმებით", "On request", "По запросу") : price + " ₾"}</strong></div>
    <small>{t("გამჭვირვალე · 5 ტონი · სისქე", "Clear · 5 tones · thickness", "Прозрачная · 5 тонов · толщина")} {g.thickness.toFixed(1)} {t("მმ", "mm", "мм")}</small>
    <small>{t("კომპლექტში: ბარათი და ორი პოლარიზაციის ფილტრი. სურათი ჩანს ტელეფონის ეკრანზე, ფილტრით ან პოლარიზებული სათვალით.", "In the box: the card and two polarizing filters. The picture shows on a phone screen, through the filter or polarized sunglasses.", "В комплекте: карточка и два поляризационных фильтра. Снимок виден на экране телефона через фильтр или поляризационные очки.")}</small>
  </div>;

  return <div className="b-studio sl-studio mr-studio iv-studio" id="studio">
    <div className="sl-title">
      <nav className="b-top"><a href={"/" + locale + "/custom-3d"}><ArrowLeft size={15} />Personalized 3D</a><span>/</span>{product}</nav>
    </div>
    <div className="sl-shell">
      <div className="sl-stage" ref={stage}>
        <div className="sl-scene iv-scene" data-view={view}>
          <canvas ref={screen} className="iv-canvas" data-view={view}
            aria-label={view === "plain" ? t("ბარათი ტელეფონის ეკრანზე და ფილტრი", "The card on a phone screen, with the filter", "Карточка на экране телефона и фильтр") : t("ბარათი ფილტრით", "The card through the filter", "Карточка через фильтр")}
            onPointerDown={(e) => {
              if (!model) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              const p = at(e);
              if (view === "filter") { drag.current = { x: e.clientX, y: e.clientY, framing }; return; }
              idle.current = false;
              const now = lens.current ?? p, near = Math.hypot(p.x - now.x, p.y - now.y) < lensRadius(model) * 1.3;
              drag.current = { lens: near ? { x: now.x - p.x, y: now.y - p.y } : { x: 0, y: 0 } };
              if (!near) { lens.current = p; paint(); }
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || !model) return;
              if ("lens" in d) {
                const p = at(e), clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
                lens.current = { x: clamp(p.x + d.lens.x, model.W / 2 + 10), y: clamp(p.y + d.lens.y, model.H / 2 + 10) };
                paint();
                return;
              }
              const side = model.W * fit.current.k / (e.currentTarget.width / e.currentTarget.getBoundingClientRect().width);
              const pan = (v: number) => Math.max(-60, Math.min(60, v));
              setFraming({ ...d.framing, x: pan(d.framing.x - (e.clientX - d.x) / side * 100), y: pan(d.framing.y - (e.clientY - d.y) / side * 100 * model.W / model.H) });
            }}
            onLostPointerCapture={() => { drag.current = null; }} />
          {!model && <LoaderCircle className="lt-spin mr-loader" />}
          <span className="sl-badge">{source === "sample" ? t("ნიმუში", "Sample", "Пример") : view === "plain" ? t("ჩვეულებრივ შუქზე", "In ordinary light", "При обычном свете") : t("ფილტრით", "Through the filter", "Через фильтр")}</span>
          {view === "plain" && <span className="sl-dims">{formName(formOf(spec))} {size(spec)}</span>}
          {view === "filter" && <label className="iv-turn">
            <span>{t("ფილტრის მობრუნება", "Turn the filter", "Поворот фильтра")}</span>
            <input type="range" min={0} max={90} value={turn} onChange={(e) => setTurn(e.currentTarget.valueAsNumber)} />
            <output>{turn}°</output>
          </label>}
          {(loading || cutting) && <div className="sl-message mr-message"><LoaderCircle className="lt-spin" />{cutting ? t("ვეძებთ ადამიანს ფოტოზე…", "Finding the person…", "Ищем человека на фото…") : t("ვხსნით ფოტოს…", "Opening the photo…", "Открываем фото…")}</div>}
        </div>
        <div className="sl-tabs">
          <button type="button" aria-pressed={view === "plain"} onClick={() => setView("plain")}><Sun size={17} />{t("ჩვეულებრივად", "Ordinary light", "Обычный свет")}</button>
          <button type="button" aria-pressed={view === "filter"} onClick={() => setView("filter")}><Glasses size={17} />{t("ფილტრით", "Through the filter", "Через фильтр")}</button>
        </div>
        <p className="sl-hint">{view === "plain"
          ? t("ბარათზე არაფერი ჩანს. გადაათრიე ფილტრი ბარათზე და ნახე, რა იმალება.", "The card looks empty. Drag the filter over it to see what’s hidden.", "На карточке ничего не видно. Проведите фильтром по ней и посмотрите, что скрыто.")
          : t("ასე ჩანს ფილტრით. გადაათრიე, რომ კადრი გაასწორო. ფილტრს რომ მოაბრუნებ, სურათი ნეგატივად იქცევა.", "This is the view through the filter. Drag to reframe. Turn the filter and the picture becomes a negative.", "Так видно через фильтр. Перетащите, чтобы поправить кадр. Если повернуть фильтр, снимок станет негативом.")}</p>
      </div>
      <div ref={panel} className="sl-panel">
        {reference ? <div className="b-stack" role="status"><CheckCircle2 size={42} /><h2>{t("შეკვეთა მიღებულია", "Order received", "Заказ принят")}</h2><div className="b-code">№ {reference}</div>{summary}
          <p>{t("ფასსა და ვადას ბეჭდვამდე დაგიდასტურებთ.", "We’ll confirm price and timing before printing.", "Согласуем цену и срок до печати.")}</p>
          <button type="button" className="b-main" onClick={() => { setReference(""); setOrder(false); setSpec(invisibleDefaults); resetSample(); scroll(); }}>{t("ახალი ფოტო", "New photo", "Новое фото")}<ArrowRight /></button></div>
          : order ? <PersonalizedCheckout t={t} settings={settings} locked={busy} price={price} summary={summary} submit={send} alert={alert}
            approval={t("ფოტოს გამოყენების უფლება მაქვს. ვადასტურებ კადრს და ზომას.", "I may use this photo and approve the framing and size.", "У меня есть право на это фото. Подтверждаю кадр и размер.")}
            edit={t("დიზაინის შეცვლა", "Edit design", "Изменить дизайн")} back={() => { setOrder(false); setError(""); scroll(); }} />
            : <div className="sl-stack">
              <header><h1>{product}</h1><p>{t("გამჭვირვალე ბარათზე არაფერი ჩანს. დადე ტელეფონის თეთრ ეკრანზე, შეხედე ფილტრით და შენი ფოტო სიბნელეში გაბრწყინდება.", "A clear card with nothing on it. Lay it on your phone’s white screen, look through the filter, and your photo glows out of the dark.", "Прозрачная карточка, на которой ничего нет. Положите её на белый экран телефона, посмотрите через фильтр — и ваше фото засияет в темноте.")}</p></header>
              <input hidden type="file" ref={input} accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void loadPhoto(file); }} />
              <div className="sl-upload" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void loadPhoto(e.dataTransfer.files[0]); }}>
                <button type="button" disabled={loading} onClick={() => input.current?.click()}><ImagePlus size={23} /><span><b>{source === "photo" ? t("სხვა ფოტო", "Another photo", "Другое фото") : t("ატვირთე ფოტო", "Upload a photo", "Загрузить фото")}</b><small>{t("პორტრეტი ან ნებისმიერი ფოტო, კარგ შუქზე · JPG, PNG", "A portrait or any photo, in good light · JPG, PNG", "Портрет или любое фото при хорошем свете · JPG, PNG")}</small></span></button>
                {source !== "sample" && <button type="button" title={t("ნიმუშზე დაბრუნება", "Back to the sample", "Вернуть пример")} onClick={resetSample}><X size={19} /></button>}
              </div>
              {alert}
              <div className="sl-field"><b>{t("რა დაიბეჭდოს", "What to print", "Что печатать")}</b>
                <div className="sl-options">
                  <button type="button" disabled={!portrait || cutting} aria-pressed={mode === "person"} onClick={() => setMode("person")}>{cutting ? <LoaderCircle className="lt-spin" size={16} /> : <ScanFace size={17} />}{t("მხოლოდ ადამიანი (AI)", "Person only (AI)", "Только человек (AI)")}</button>
                  <button type="button" aria-pressed={mode === "tone"} onClick={() => setMode("tone")}>{t("მთელი ფოტო", "Whole photo", "Всё фото")}</button>
                </div>
                {noPerson && <small className="sl-tip" role="status">{t("ფოტოზე ადამიანი ვერ ვიპოვეთ — იბეჭდება მთელი ფოტო.", "No person found — the whole photo is used.", "Человек не найден — используется всё фото.")}</small>}
                <Slider label={t("სიკაშკაშე", "Brightness", "Яркость")} value={bright} min={10} max={90} show={(bright > 50 ? "+" : "") + (bright - 50)} change={setBright} />
              </div>
              <Slider label={t("კადრის მასშტაბი", "Zoom", "Масштаб кадра")} value={framing.zoom} min={60} max={220} show={framing.zoom + "%"} change={(zoom) => setFraming((f) => ({ ...f, zoom }))} />
              <div className="sl-field"><b>{t("ფორმა", "Shape", "Форма")}</b>
                <div className="sl-options mr-sizes iv-forms">{forms.map((f) => <button key={f} type="button" aria-pressed={formOf(spec) === f} onClick={() => { setSpec(specFor(f)); picked.current = true; lens.current = null; }}>
                  <i className="iv-form" data-form={f} /><span><b>{formName(f)}</b><small>{size(specFor(f))}</small></span></button>)}</div>
                <small className="sl-tip">{t("ბარათი საბანკო ბარათის ზომისაა და საფულეში ეტევა.", "The card is bank-card size and fits a wallet.", "Карточка размером с банковскую и помещается в кошелёк.")}</small>
              </div>
              {summary}
              <button type="button" className="b-main" disabled={!ready || !settings.open} onClick={() => { if (ready) { setOrder(true); setError(""); scroll(true); } }}>{t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу")}<ArrowRight size={17} /></button>
              {admin && <AdminFiles t={t} form={() => form()} ready={ready} label={t("საბეჭდი ფაილები", "Print files", "Файлы для печати")} note="Bambu 3MF · STL · PNG · ZIP" />}
              <details className="sl-details lv-how"><summary>{t("როგორ მუშაობს?", "How does it work?", "Как это работает?")}</summary>
                <p>{t("ფოტო ბარათის შიგნით, პლასტმასის ხაზების მიმართულებაშია ჩაწერილი, ამიტომ ჩვეულებრივ შუქზე არ ჩანს. ტელეფონის ეკრანის შუქი პოლარიზებულია: ფილტრი მას აქრობს, ბარათის ხაზები კი ამ შუქს აბრუნებს. ამიტომ ფილტრში ეკრანი შავდება და შენი ფოტო ანათებს.", "The photo is written inside the card, in the direction of the plastic’s lines, so ordinary light shows nothing. A phone screen’s light is polarized: the filter blocks it, while the card’s lines turn it. So through the filter the screen goes black and your photo glows.", "Фото записано внутри карточки — в направлении линий пластика, поэтому при обычном свете его не видно. Свет экрана телефона поляризован: фильтр его гасит, а линии карточки поворачивают. Поэтому через фильтр экран чернеет, а ваше фото светится.")}</p>
                <p>{t("როგორ ვნახო: გახსენი ტელეფონზე თეთრი ეკრანი, დადე ბარათი და ზემოდან ფილტრით შეხედე. ფილტრი ნელა მოაბრუნე, სანამ ეკრანი არ გაშავდება. თუ ბარათის ფონი ბოლომდე არ შავდება, ბარათი ეკრანზე მოაბრუნე ან მის ქვეშ მეორე ფილტრი დადე.", "To see it: open a white screen on your phone, lay the card on it and look from above through the filter. Turn the filter slowly until the screen goes black. If the card’s background doesn’t go fully dark, turn the card on the screen or put the second filter under it.", "Как смотреть: откройте на телефоне белый экран, положите карточку и посмотрите сверху через фильтр. Медленно поворачивайте фильтр, пока экран не станет чёрным. Если фон карточки не темнеет до конца, поверните карточку на экране или положите под неё второй фильтр.")}</p>
                <button type="button" className="b-quiet iv-white-open" onClick={() => setWhite(true)}><Smartphone size={16} />{t("თეთრი ეკრანი", "White screen", "Белый экран")}</button>
                <p>{t("ეკრანზე ნაჩვენები სურათი მიახლოებითია: ფერი და სიკაშკაშე ტელეფონზე და შუქზეა დამოკიდებული.", "The picture on screen is a close guide: the real colour and brightness depend on the phone and the light.", "Снимок на экране — приблизительный: цвет и яркость зависят от телефона и света.")}</p>
              </details>
              <button type="button" className="b-quiet" onClick={() => { setSpec(invisibleDefaults); setFraming(framingDefault); setBright(50); setTurn(0); setView("plain"); lens.current = null; }}><RotateCcw size={15} />{t("პარამეტრების აღდგენა", "Reset settings", "Сбросить настройки")}</button>
              <p className="sl-hint">{t("ფოტო შენს მოწყობილობაზე მუშავდება. შეკვეთისას იგზავნება მხოლოდ ფოტო და მზა სურათი.", "The photo is processed on your device. An order sends only the photo and the finished picture.", "Фото обрабатывается на вашем устройстве. С заказом отправляются только фото и готовая картинка.")}</p>
            </div>}
      </div>
    </div>
    {white && <div className="iv-white" ref={whiteRef} role="button" tabIndex={0} onClick={() => setWhite(false)} onKeyDown={(e) => { if (e.key === "Escape" || e.key === "Enter") setWhite(false); }}>
      <span>{t("შეეხე დასახურად", "Tap to close", "Нажмите, чтобы закрыть")}</span>
    </div>}
  </div>;
}

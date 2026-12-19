"use client";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Box, CheckCircle2, Eye, ImagePlus, LayoutPanelTop, LoaderCircle, RotateCcw, ScanFace, X } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { priceFor } from "@/lib/print-lab/model";
import { mirrorDefaults, mirrorLayout, mirrorModel, mirrorPalettes, mirrorPicks, mirrorSizes, type MirrorFrame, type MirrorModel, type MirrorPalette, type MirrorSpec } from "@/lib/print-lab/mirror";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { AdminFiles, errorText, postOrder, type Config } from "./shared";
import { cropFor, findPerson, framingDefault, loadPortrait, photoFile, plateCells, plateImage, seenImage, seenTones, type Framing, type Person, type Portrait } from "./mirror-art";

const Mirror3D = lazy(() => import("./MirrorView"));
const sample = "/print-lab/hero-face.webp";
type Source = "sample" | "photo";
type Mode = "person" | "tone";
type View = "3d" | "seen" | "plate";

function Slider({ label, value, min, max, step = 1, show, change }: { label: string; value: number; min: number; max: number; step?: number; show?: string; change: (v: number) => void }) {
  return <label className="sl-slider">
    <span>{label}<output>{show ?? value}</output></span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => change(e.currentTarget.valueAsNumber)} />
  </label>;
}

export function MirrorStudio({ locale, settings, admin }: { locale: Locale; settings: Config; admin: boolean }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const cm = t("სმ", "cm", "см");
  const product = t("სარკის პორტრეტი", "Mirror Portrait", "Зеркальный портрет");
  const [spec, setSpec] = useState<MirrorSpec>(mirrorDefaults);
  const [source, setSource] = useState<Source>("sample");
  const [portrait, setPortrait] = useState<Portrait | null>(null);
  const [people, setPeople] = useState<{ portrait: Portrait; person: Person }>();
  const [mode, setMode] = useState<Mode>("tone");
  const [cut, setCut] = useState(50);
  const [framing, setFraming] = useState<Framing>(framingDefault);
  const [view, setView] = useState<View>("3d");
  const [loading, setLoading] = useState(false);
  const [cutting, setCutting] = useState(false);
  const [noPerson, setNoPerson] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState("");
  const screen = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; y: number; framing: Framing } | null>(null);
  const lock = useRef(false);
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
        if (person) setPeople({ portrait, person });
        else { setNoPerson(true); setMode("tone"); }
      })
      .catch(() => { if (live) { setNoPerson(true); setMode("tone"); } })
      .finally(() => { if (live) setCutting(false); });
    return () => { live = false; };
  }, [mode, portrait, people]);

  const person = mode === "person" && people?.portrait === portrait ? people.person : null;
  const waiting = mode === "person" && !person;
  const tones = useMemo(() => (portrait && !waiting ? seenTones(portrait, person, cropFor(portrait, person, framing), (cut - 50) / 100) : null), [portrait, person, waiting, framing, cut]);
  const fresh = useMemo(() => (tones ? mirrorModel(spec, plateCells(spec, tones)) : null), [spec, tones]);
  // While the AI looks for the person, the last picture stays on screen.
  const [kept, setKept] = useState<{ model: MirrorModel; tones: Uint8Array } | null>(null);
  useEffect(() => { if (fresh && tones) setKept({ model: fresh, tones }); }, [fresh, tones]);
  const model = fresh ?? (portrait ? kept?.model ?? null : null);
  const seen = useMemo(() => (tones ?? kept?.tones ? seenImage(spec, (tones ?? kept?.tones)!) : null), [spec, tones, kept]);
  const plate = useMemo(() => (model ? plateImage(model) : null), [model]);
  const blank = useMemo(() => !!tones && tones.every((v) => v === tones[0]), [tones]);

  // The flat views: what the mirror shows (drag to reframe), or the plate from above.
  function paint() {
    const el = screen.current, d = el?.getContext("2d");
    if (!el || !d) return;
    d.clearRect(0, 0, el.width, el.height);
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    d.save();
    d.shadowColor = "#3125164d";
    d.shadowBlur = 26 * dpr;
    d.shadowOffsetY = 12 * dpr;
    if (view === "seen" && seen) {
      const s = Math.min(el.width, el.height) * .74, x = (el.width - s) / 2, y = (el.height - s) / 2;
      d.beginPath();
      d.roundRect(x, y, s, s, 10 * dpr);
      d.fillStyle = "#fff";
      d.fill();
      d.shadowColor = "transparent";
      d.clip();
      d.imageSmoothingQuality = "high";
      d.drawImage(seen, x, y, s, s);
    } else if (view === "plate" && model && plate) {
      const k = Math.min(el.width * .86 / model.W, el.height * .8 / model.H), w = model.W * k, h = model.H * k, x = (el.width - w) / 2, y = (el.height - h) / 2;
      d.fillStyle = "#fff";
      d.fillRect(x, y, w, h);
      d.shadowColor = "transparent";
      d.imageSmoothingQuality = "high";
      d.drawImage(plate, x, y, w, h);
      // The black socket the mirror stands in.
      const cx = x - model.x0 * k, cy = y + model.y1 * k;
      d.beginPath();
      d.arc(cx, cy, model.socketOuter * k, 0, Math.PI * 2);
      d.arc(cx, cy, model.socketInner * k, 0, Math.PI * 2, true);
      d.fillStyle = "#16161a";
      d.fill();
    }
    d.restore();
  }
  useEffect(() => { paintRef.current = paint; });
  useEffect(() => { paint(); });
  // The canvas follows its box at the screen's pixel density.
  useEffect(() => {
    const el = screen.current;
    if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1);
      const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
      if (w > 0 && h > 0 && (el.width !== w || el.height !== h)) { el.width = w; el.height = h; paintRef.current(); }
    };
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    fit();
    return () => watch.disconnect();
  }, [view]);

  async function loadPhoto(file?: File) {
    if (!file) return;
    setError("");
    setLoading(true);
    try {
      const next = await loadPortrait(file);
      setPortrait(next);
      setSource("photo");
      setPeople(undefined);
      setMode("person");
      setFraming(framingDefault);
      setCut(50);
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
    setCut(50);
    setFraming(framingDefault);
    setError("");
    setNoPerson(false);
    fetch(sample).then((r) => r.blob()).then(loadPortrait).then(setPortrait).catch(() => {});
  }

  const g = mirrorLayout(spec);
  const ready = !!fresh && !blank && !loading && !cutting && !waiting;
  const price = priceFor(settings.prices, spec);
  const plateSize = (w: number, h: number) => (w / 10).toFixed(w % 10 ? 1 : 0) + " × " + (h / 10).toFixed(h % 10 ? 1 : 0) + " " + cm;
  const paletteName: Record<MirrorPalette, string> = { sunset: t("მზის ჩასვლა", "Sunset", "Закат"), ocean: t("ოკეანე", "Ocean", "Океан"), berry: t("კენკრა", "Berry", "Ягоды"), studio: t("სტუდია", "Studio", "Студия") };
  const edgeName: Record<MirrorFrame, string> = { white: t("ღია", "Light", "Светлая"), black: t("შავი", "Black", "Чёрная") };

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
    <div className="b-line"><strong>{product} · Ø{spec.size / 10} {cm}</strong><strong>{price === null ? t("შეთანხმებით", "On request", "По запросу") : price + " ₾"}</strong></div>
    <small>{t("ფირფიტა", "Plate", "Пластина")} {plateSize(g.W, g.H)} · {t("4 ფერი", "4 colours", "4 цвета")} · {paletteName[spec.palette]} · {t("კიდე", "edge", "кромка")} {edgeName[spec.frame].toLowerCase()}</small>
    <small>{t("კომპლექტში: დაბეჭდილი ფირფიტა და სარკის ცილინდრი. პორტრეტი მხოლოდ სარკეში აეწყობა.", "In the box: the printed plate and a mirror cylinder. The portrait only comes together in the mirror.", "В комплекте: пластина и зеркальный цилиндр. Портрет складывается только в зеркале.")}</small>
  </div>;

  return <div className="b-studio sl-studio mr-studio" id="studio">
    <div className="sl-title">
      <nav className="b-top"><a href={"/" + locale + "/custom-3d"}><ArrowLeft size={15} />Personalized 3D</a><span>/</span>{product}</nav>
    </div>
    <div className="sl-shell">
      <div className="sl-stage" ref={stage}>
        <div className="sl-scene mr-scene" data-view={view}>
          {view === "3d"
            ? model ? <Suspense fallback={<LoaderCircle className="lt-spin mr-loader" />}><Mirror3D model={model} t={t} /></Suspense> : null
            : <canvas ref={screen} className="mr-canvas" data-view={view}
              aria-label={view === "seen" ? t("პორტრეტი, როგორც სარკეში ჩანს", "The portrait as the mirror shows it", "Портрет, как его показывает зеркало") : t("დაბეჭდილი ფირფიტა ზემოდან", "The printed plate from above", "Пластина сверху")}
              onPointerDown={(e) => {
                if (view !== "seen" || !portrait) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { x: e.clientX, y: e.clientY, framing };
              }}
              onPointerMove={(e) => {
                const d = drag.current, el = screen.current;
                if (!d || !el) return;
                const box = el.getBoundingClientRect(), side = Math.min(box.width, box.height) * .74;
                const clampPan = (v: number) => Math.max(-60, Math.min(60, v));
                setFraming({ ...d.framing, x: clampPan(d.framing.x - (e.clientX - d.x) / side * 100), y: clampPan(d.framing.y - (e.clientY - d.y) / side * 100) });
              }}
              onLostPointerCapture={() => { drag.current = null; }} />}
          {!model && <LoaderCircle className="lt-spin mr-loader" />}
          <span className="sl-badge">{source === "sample" ? t("ნიმუში", "Sample", "Пример") : view === "plate" ? t("ზემოდან", "From above", "Сверху") : t("სარკეში", "In the mirror", "В зеркале")}</span>
          {view !== "3d" && <span className="sl-dims">{view === "plate" ? t("ფირფიტა", "Plate", "Пластина") + " " + plateSize(g.W, g.H) : t("სარკე", "Mirror", "Зеркало") + " Ø" + spec.size / 10 + " " + cm}</span>}
          {(loading || cutting) && <div className="sl-message mr-message"><LoaderCircle className="lt-spin" />{cutting ? t("ვეძებთ ადამიანს ფოტოზე…", "Finding the person…", "Ищем человека на фото…") : t("ვხსნით ფოტოს…", "Opening the photo…", "Открываем фото…")}</div>}
        </div>
        <div className="sl-tabs">
          <button type="button" aria-pressed={view === "3d"} onClick={() => setView("3d")}><Box size={17} />3D</button>
          <button type="button" aria-pressed={view === "seen"} onClick={() => setView("seen")}><Eye size={17} />{t("სარკეში", "In the mirror", "В зеркале")}</button>
          <button type="button" aria-pressed={view === "plate"} onClick={() => setView("plate")}><LayoutPanelTop size={17} />{t("ფირფიტა", "Plate", "Пластина")}</button>
        </div>
        <p className="sl-hint">{view === "3d"
          ? t("გადაატრიალე. „სწორი კუთხე“ გაჩვენებს, საიდანაც პორტრეტი სარკეში ზუსტად აეწყობა.", "Turn it around. “Best angle” shows the spot where the portrait comes together in the mirror.", "Поверните. «Лучший ракурс» покажет точку, откуда портрет складывается в зеркале.")
          : view === "seen" ? t("ასე ჩანს სარკეში. გადაათრიე, რომ კადრი გაასწორო.", "This is what the mirror shows. Drag to reframe.", "Так это видно в зеркале. Перетащите, чтобы поправить кадр.")
            : t("ასე დაიბეჭდება: სურათი რკალადაა გაწელილი და მხოლოდ სარკე აბრუნებს მას.", "This is the print: the picture is stretched into an arc, and only the mirror puts it back.", "Так печатается: картинка растянута в дугу, и только зеркало собирает её обратно.")}</p>
      </div>
      <div ref={panel} className="sl-panel">
        {reference ? <div className="b-stack" role="status"><CheckCircle2 size={42} /><h2>{t("შეკვეთა მიღებულია", "Order received", "Заказ принят")}</h2><div className="b-code">№ {reference}</div>{summary}
          <p>{t("ფასსა და ვადას ბეჭდვამდე დაგიდასტურებთ.", "We’ll confirm price and timing before printing.", "Согласуем цену и срок до печати.")}</p>
          <button type="button" className="b-main" onClick={() => { setReference(""); setOrder(false); setSpec(mirrorDefaults); resetSample(); scroll(); }}>{t("ახალი ფოტო", "New photo", "Новое фото")}<ArrowRight /></button></div>
          : order ? <PersonalizedCheckout t={t} settings={settings} locked={busy} price={price} summary={summary} submit={send} alert={alert}
            approval={t("ფოტოს გამოყენების უფლება მაქვს. ვადასტურებ კადრს, ფერებსა და ზომას.", "I may use this photo and approve the framing, colours and size.", "У меня есть право на это фото. Подтверждаю кадр, цвета и размер.")}
            edit={t("დიზაინის შეცვლა", "Edit design", "Изменить дизайн")} back={() => { setOrder(false); setError(""); scroll(); }} />
            : <div className="sl-stack">
              <header><h1>{product}</h1><p>{t("ფირფიტაზე მხოლოდ უცნაური ფერადი რკალი ჩანს. შუაში სარკის ცილინდრს დადგამ და მასში შენი პორტრეტი სწორად აეწყობა.", "The plate shows only a strange coloured arc. Stand the mirror cylinder in the middle and your portrait appears in it, upright.", "На пластине — лишь странная цветная дуга. Поставьте в центр зеркальный цилиндр, и в нём сложится ваш портрет.")}</p></header>
              <input hidden type="file" ref={input} accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void loadPhoto(file); }} />
              <div className="sl-upload" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void loadPhoto(e.dataTransfer.files[0]); }}>
                <button type="button" disabled={loading} onClick={() => input.current?.click()}><ImagePlus size={23} /><span><b>{source === "photo" ? t("სხვა ფოტო", "Another photo", "Другое фото") : t("ატვირთე ფოტო", "Upload a photo", "Загрузить фото")}</b><small>{t("სახე ან სახე და მხრები, კარგ შუქზე · JPG, PNG", "A face, or head and shoulders, in good light · JPG, PNG", "Лицо или по плечи, при хорошем свете · JPG, PNG")}</small></span></button>
                {source !== "sample" && <button type="button" title={t("ნიმუშზე დაბრუნება", "Back to the sample", "Вернуть пример")} onClick={resetSample}><X size={19} /></button>}
              </div>
              {alert}
              <div className="sl-field"><b>{t("რა დაიბეჭდოს", "What to print", "Что печатать")}</b>
                <div className="sl-options">
                  <button type="button" disabled={!portrait || cutting} aria-pressed={mode === "person"} onClick={() => setMode("person")}>{cutting ? <LoaderCircle className="lt-spin" size={16} /> : <ScanFace size={17} />}{t("მხოლოდ ადამიანი (AI)", "Person only (AI)", "Только человек (AI)")}</button>
                  <button type="button" aria-pressed={mode === "tone"} onClick={() => setMode("tone")}>{t("მთელი ფოტო", "Whole photo", "Всё фото")}</button>
                </div>
                {noPerson && <small className="sl-tip" role="status">{t("ფოტოზე ადამიანი ვერ ვიპოვეთ — იბეჭდება მთელი ფოტო.", "No person found — the whole photo is used.", "Человек не найден — используется всё фото.")}</small>}
                <Slider label={t("სიმუქე", "Darkness", "Темнота")} value={cut} min={10} max={90} show={(cut > 50 ? "+" : "") + (cut - 50)} change={setCut} />
              </div>
              <Slider label={t("კადრის მასშტაბი", "Zoom", "Масштаб кадра")} value={framing.zoom} min={60} max={220} show={framing.zoom + "%"} change={(zoom) => setFraming((f) => ({ ...f, zoom }))} />
              <div className="sl-field lv-colors">
                <b>{t("ფერები", "Colours", "Цвета")}</b>
                <div className="hl-palettes">{(Object.keys(mirrorPalettes) as MirrorPalette[]).map((palette) => <button key={palette} type="button" aria-pressed={spec.palette === palette} title={paletteName[palette]} aria-label={paletteName[palette]} onClick={() => setSpec({ ...spec, palette })}>
                  {[...mirrorPicks({ palette })].reverse().map((c) => <i key={c} style={{ background: c }} />)}</button>)}</div>
                <b>{t("ფირფიტის კიდე", "Plate edge", "Кромка пластины")}</b>
                <div className="sl-options">{(["white", "black"] as const).map((frame) => <button key={frame} type="button" aria-pressed={spec.frame === frame} onClick={() => setSpec({ ...spec, frame })}>
                  <i style={{ background: frame === "black" ? "#16161A" : mirrorPicks(spec)[0] }} />{edgeName[frame]}</button>)}</div>
              </div>
              <div className="sl-field"><b>{t("სარკის ზომა", "Mirror size", "Размер зеркала")}</b>
                <div className="sl-options mr-sizes">{mirrorSizes.map((size) => {
                  const l = mirrorLayout({ size });
                  return <button key={size} type="button" aria-pressed={spec.size === size} onClick={() => setSpec({ ...spec, size })}><span><b>Ø {size / 10} {cm}</b><small>{t("ფირფიტა", "plate", "пластина")} {plateSize(l.W, l.H)}</small></span></button>;
                })}</div>
              </div>
              {summary}
              <button type="button" className="b-main" disabled={!ready || !settings.open} onClick={() => { if (ready) { setOrder(true); setError(""); scroll(true); } }}>{t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу")}<ArrowRight size={17} /></button>
              {admin && <AdminFiles t={t} form={() => form()} ready={ready} label={t("საბეჭდი ფაილები", "Print files", "Файлы для печати")} note="Bambu 3MF · STL · PNG · ZIP" />}
              <details className="sl-details lv-how"><summary>{t("როგორ მუშაობს?", "How does it work?", "Как это работает?")}</summary>
                <p>{t("ფოტოს 4 ფერად ვყოფთ და სარკის ფორმის მიხედვით რკალად ვწელავთ. მრგვალი სარკე ამ რკალს უკან კრებს და პორტრეტი მასში სწორად ჩანს. ამ ხერხს ანამორფოზი ჰქვია: მხატვრები მას XVII საუკუნიდან იყენებენ.", "We split the photo into 4 colours and stretch it into an arc that fits the mirror. The round mirror gathers the arc back, and the portrait looks right in it. The trick is called anamorphosis; artists have used it since the 17th century.", "Мы делим фото на 4 цвета и растягиваем его в дугу под форму зеркала. Круглое зеркало собирает дугу обратно, и портрет в нём выглядит правильно. Этот приём называется анаморфозом, художники используют его с XVII века.")}</p>
                <p>{t("საუკეთესოდ ჩანს წინიდან, დაახლოებით 40 სმ-დან, ოდნავ ზემოდან. საუკეთესოა ახლო პორტრეტი მკაფიო შუქით.", "It reads best from the front, about 40 cm away and a little above. A close portrait in clear light works best.", "Лучше всего смотреть спереди, примерно с 40 см и чуть сверху. Лучше всего подходит крупный портрет при хорошем свете.")}</p>
              </details>
              <button type="button" className="b-quiet" onClick={() => { setSpec(mirrorDefaults); setFraming(framingDefault); setCut(50); setView("3d"); }}><RotateCcw size={15} />{t("პარამეტრების აღდგენა", "Reset settings", "Сбросить настройки")}</button>
              <p className="sl-hint">{t("ფოტო შენს მოწყობილობაზე მუშავდება. შეკვეთისას იგზავნება მხოლოდ ფოტო და მზა სურათი.", "The photo is processed on your device. An order sends only the photo and the finished picture.", "Фото обрабатывается на вашем устройстве. С заказом отправляются только фото и готовая картинка.")}</p>
            </div>}
      </div>
    </div>
  </div>;
}

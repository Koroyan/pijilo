"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Contrast, Film, Images, LoaderCircle, Pause, Play, RotateCcw, ScanFace, Search, X } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { priceFor } from "@/lib/print-lab/model";
import { liveColors, liveCounts, liveDefaults, liveFrames, liveInks, liveLayout, liveModel, liveMotion, livePalettes, livePicks, liveSizes, type LiveFrame, type LiveInk, type LivePalette, type LiveSpec, type LiveTones } from "@/lib/print-lab/live";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { AdminFiles, errorText, postOrder, type Config } from "./shared";
import {
  cellsImage, closeVideo, cropFor, drawLive, frameImage, framingDefault, isGif, offsetFor, openGif, openVideo, personValues, photoFrames, sampleClip, sceneFor, shownFrame,
  stillFile, toneValues, videoFrames, weave, weaveTones, type Clip, type Framing, type Values, type Video,
} from "./live-art";

type Source = "sample" | "video" | "photos";
type Mode = "person" | "tone";
type View = "live" | "strips";
type GifItem = { id: string; title: string; thumb: string; src: string };
/** The longest stretch of a video, and of a GIF (one loop is usually one movement). */
const longest = (v: Video) => (v.kind === "gif" ? Math.max(.1, Math.min(8, +v.duration.toFixed(2))) : Math.max(.3, Math.min(4, +(v.duration - .05).toFixed(2))));

function Slider({ label, value, min, max, step = 1, show, change }: { label: string; value: number; min: number; max: number; step?: number; show?: string; change: (v: number) => void }) {
  return <label className="sl-slider">
    <span>{label}<output>{show ?? value}</output></span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => change(e.currentTarget.valueAsNumber)} />
  </label>;
}

export function LiveStudio({ locale, settings, admin, gifs }: { locale: Locale; settings: Config; admin: boolean; gifs: boolean }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const cm = t("სმ", "cm", "см"), sec = t("წმ", "s", "с");
  const product = t("ცოცხალი ფოტო", "Living Photo", "Живое фото");
  const [spec, setSpec] = useState<LiveSpec>(liveDefaults);
  const [source, setSource] = useState<Source>("sample");
  const [video, setVideo] = useState<Video>();
  const [photos, setPhotos] = useState<File[]>([]);
  const [start, setStart] = useState(0);
  const [length, setLength] = useState(1);
  // Frames are drawn on canvases, so the first ones come after mount (none on the server).
  const [clip, setClip] = useState<Clip | null>(null);
  const [mode, setMode] = useState<Mode>("tone");
  const [people, setPeople] = useState<{ clip: Clip; values: Values }>();
  const [cut, setCut] = useState(50);
  const [invert, setInvert] = useState(false);
  const [framing, setFraming] = useState<Framing>(framingDefault);
  const [view, setView] = useState<View>("live");
  const [playing, setPlaying] = useState(true);
  const [loading, setLoading] = useState(false);
  const [cutting, setCutting] = useState(false);
  const [noPerson, setNoPerson] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState("");
  const [shown, setShown] = useState(0);
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ q: string; items: GifItem[]; next: number | null }>();
  const [searching, setSearching] = useState(false);
  const [gifTrouble, setGifTrouble] = useState(false);
  const screen = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const offset = useRef(0);
  const drag = useRef<{ x: number; y: number; offset: number; framing: Framing } | null>(null);
  const serial = useRef(0);
  const lock = useRef(false);
  const videoRef = useRef<Video>(undefined);
  const paintRef = useRef<() => void>(() => {});
  useEffect(() => { videoRef.current = video; }, [video]);
  useEffect(() => () => closeVideo(videoRef.current), []);

  // Frames: the sample, the chosen stretch of the video, or the photos.
  useEffect(() => {
    if (source === "sample") { setClip(sampleClip(spec.count, spec.colors)); return; }
    if (source !== "video" || !video) return;
    const key = ++serial.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const next = await videoFrames(video, start, length, spec.count);
        if (key === serial.current) setClip(next);
      } catch {
        if (key === serial.current) setError("video");
      } finally {
        if (key === serial.current) setLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [source, video, start, length, spec.count, spec.colors]);

  // People: found once per set of frames, only when asked for.
  useEffect(() => {
    if (!clip || mode !== "person" || people?.clip === clip) return;
    let live = true;
    setCutting(true);
    setNoPerson(false);
    personValues(clip)
      .then((values) => {
        if (!live) return;
        if (values) setPeople({ clip, values });
        else { setNoPerson(true); setMode("tone"); }
      })
      .catch(() => { if (live) { setNoPerson(true); setMode("tone"); } })
      .finally(() => { if (live) setCutting(false); });
    return () => { live = false; };
  }, [mode, clip, people]);

  const four = spec.colors === 4;
  const tones = useMemo(() => (clip ? toneValues(clip) : null), [clip]);
  const values = mode === "person" && people?.clip === clip ? people.values : mode === "tone" ? tones ?? undefined : undefined;
  // Two colours: ink where the person is, or where it is darker than the threshold. Four: tones.
  const level = mode === "person" ? .5 : four ? .25 : cut / 100, flip = !four && invert;
  const model = useMemo(() => {
    if (!clip || !tones || !values || values.length !== spec.count) return null;
    const crop = cropFor(spec, clip, values, level, flip, framing);
    const cells = four ? weaveTones(spec, clip, tones, mode === "person" ? values : null, crop, (cut - 50) / 100) : weave(spec, clip, values, crop, level, flip);
    return liveModel(spec, cells);
  }, [spec, clip, values, tones, mode, four, level, flip, cut, framing]);
  const image = useMemo(() => (model ? cellsImage(model) : null), [model]);
  const thumbs = useMemo(() => (model ? Array.from({ length: model.n }, (_, f) => frameImage(model, f).toDataURL()) : []), [model]);
  const motion = useMemo(() => (model ? liveMotion(model) : 0), [model]);
  const blank = useMemo(() => !!model && model.cells.every((v) => v === model.cells[0]), [model]);

  function paint() {
    const el = screen.current;
    if (!el || !model || !image) return;
    drawLive(el, model, image, offset.current, view === "live");
    const f = shownFrame(model, offset.current);
    setShown((prev) => (prev === f ? prev : f));
  }
  useEffect(() => { paintRef.current = paint; });

  // Canvas size follows its box at the screen's pixel density.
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
  }, []);
  // The grille glides back and forth like a hand pushing it; drag to move it yourself.
  useEffect(() => {
    if (!model) return;
    paint();
    if (view !== "live" || !playing) return;
    let raf = 0, last = performance.now(), phase = Math.asin(Math.max(-1, Math.min(1, offset.current / (model.travel / 2))));
    const period = 2 * model.travel / (model.period * 1.6);
    const step = (now: number) => {
      phase += (now - last) / 1000 * 2 * Math.PI / period;
      last = now;
      offset.current = model.travel / 2 * Math.sin(phase);
      paint();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, image, view, playing]);

  function startMovie(v: Video) {
    closeVideo(video);
    setVideo(v);
    setStart(0);
    // A GIF: its whole loop. A video: its first second or so.
    setLength(v.kind === "gif" ? longest(v) : Math.min(1.2, longest(v)));
    setSource("video");
    setPhotos([]);
    setFraming(framingDefault);
    setInvert(false);
    setPeople(undefined);
    setMode("person");
    setView("live");
    setPlaying(true);
  }
  async function loadVideo(file?: File) {
    if (!file) return;
    setError("");
    setLoading(true);
    try {
      startMovie(await openVideo(file));
    } catch (e) {
      setError((e as Error).message === "gif" ? "gif" : "video");
      setLoading(false);
    }
  }
  // GIF search (GIPHY): trending first, then what is typed, a moment after typing stops.
  async function searchGifs(q: string, offset = 0) {
    setSearching(true);
    setGifTrouble(false);
    try {
      const r = await fetch("/api/gifs?" + new URLSearchParams({ q, offset: String(offset), lang: locale }));
      if (!r.ok) throw Error("gifs");
      const body = (await r.json()) as { items: GifItem[]; next: number | null };
      setFound((f) => ({ q, items: offset && f?.q === q ? [...f.items, ...body.items] : body.items, next: body.next }));
    } catch {
      setGifTrouble(true);
    } finally {
      setSearching(false);
    }
  }
  const searchRef = useRef(searchGifs);
  useEffect(() => { searchRef.current = searchGifs; });
  useEffect(() => {
    if (!picker) return;
    const timer = setTimeout(() => void searchRef.current(query.trim()), query ? 450 : 0);
    return () => clearTimeout(timer);
  }, [picker, query]);
  async function pickGif(item: GifItem) {
    setError("");
    setLoading(true);
    try {
      const r = await fetch("/api/gifs?file=" + encodeURIComponent(item.src));
      if (!r.ok) throw Error("gif");
      startMovie(await openGif(await r.blob()));
      setPicker(false);
      scroll();
    } catch {
      setError("gif");
      setLoading(false);
    }
  }
  async function loadPhotos(list: FileList | null) {
    const files = [...(list ?? [])].slice(0, 6);
    if (!files.length) return;
    if (files.length < 4) { setError("frames"); return; }
    setError("");
    setLoading(true);
    try {
      const next = await photoFrames(files);
      closeVideo(video);
      setVideo(undefined);
      setPhotos(files);
      setSource("photos");
      setSpec((s) => ({ ...s, count: files.length as LiveSpec["count"] }));
      setClip(next);
      setFraming(framingDefault);
      setInvert(false);
      setPeople(undefined);
      setMode("person");
      setView("live");
      setPlaying(true);
    } catch {
      setError("photo");
    } finally {
      setLoading(false);
    }
  }
  function resetSample() {
    closeVideo(video);
    setVideo(undefined);
    setPhotos([]);
    setSource("sample");
    setMode("tone");
    setCut(50);
    setInvert(false);
    setFraming(framingDefault);
    setError("");
    setNoPerson(false);
  }

  const g = liveLayout(spec);
  const ready = !!model && !blank && !loading && !cutting && error !== "video";
  const price = priceFor(settings.prices, spec);
  const size = (g.W / 10).toFixed(g.W % 10 ? 1 : 0) + " × " + (g.H / 10).toFixed(g.H % 10 ? 1 : 0) + " " + cm;
  const inkName: Record<LiveInk, string> = { black: t("შავი", "Black", "Чёрный"), navy: t("ლურჯი", "Navy", "Синий"), red: t("წითელი", "Red", "Красный"), green: t("მწვანე", "Green", "Зелёный") };
  const frameName: Record<LiveFrame, string> = { white: four ? t("ღია", "Light", "Светлая") : t("თეთრი", "White", "Белая"), wood: t("ხის ფერი", "Wood", "Под дерево"), black: t("შავი", "Black", "Чёрная"), sage: t("ზეთისხილი", "Sage", "Шалфей") };
  const paletteName: Record<LivePalette, string> = { sunset: t("მზის ჩასვლა", "Sunset", "Закат"), ocean: t("ოკეანე", "Ocean", "Океан"), berry: t("კენკრა", "Berry", "Ягоды"), studio: t("სტუდია", "Studio", "Студия") };
  const toneLabel = four ? t("მთელი კადრი", "Whole frame", "Весь кадр") : t("მუქი ნაწილები", "Dark areas", "Тёмные части");
  const strip = (colors: string[]) => "linear-gradient(90deg," + colors.map((c, i) => c + " " + (i * 100 / colors.length) + "% " + ((i + 1) * 100 / colors.length) + "%").join(",") + ")";
  const setColors = (colors: LiveTones) => setSpec((s) => ({ ...s, colors, frame: colors === 4 && s.frame !== "white" && s.frame !== "black" ? "white" : s.frame }));

  function form(f = new FormData()) {
    if (!model || !ready) return null;
    f.set("spec", JSON.stringify(spec));
    f.set("field", new Blob([new Uint8Array(model.cells)]), "field.bin");
    return f;
  }
  async function send(f: FormData) {
    if (!order || lock.current || !form(f)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (!clip) throw Error("photo");
      f.append("photo", await stillFile(clip));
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

  const notice = error === "video" || error === "gif" ? "" : error || (blank ? "flat" : !settings.open ? "closed" : "");
  const alert = <>
    {error === "video" && <div className="b-error" role="alert">{t("ამ ბრაუზერმა ვიდეო ვერ გახსნა. iPhone-ის ვიდეო საუკეთესოდ Safari-სა და Chrome-ში იხსნება. ან ატვირთე GIF, ან 4–6 ფოტო.", "This browser couldn't open the video. iPhone videos open best in Safari or Chrome. Or upload a GIF, or 4–6 photos.", "Браузер не смог открыть видео. Видео с iPhone лучше открывать в Safari или Chrome. Или загрузите GIF либо 4–6 фото.")}</div>}
    {error === "gif" && <div className="b-error" role="alert">{t("GIF ვერ წავიკითხეთ. სცადე სხვა GIF.", "We couldn't read this GIF. Try another one.", "Не удалось прочитать GIF. Попробуйте другой.")}</div>}
    {error === "frames" && <div className="b-error" role="alert">{t("აირჩიე 4-დან 6-მდე ფოტო, თანმიმდევრობით.", "Choose 4 to 6 photos, in order.", "Выберите от 4 до 6 фото по порядку.")}</div>}
    {notice && notice !== "frames" && <div className="b-error" role="alert">{errorText(t, notice)}</div>}
  </>;
  const summary = <div className="lt-summary">
    <div className="b-line"><strong>{product} · {size}</strong><strong>{price === null ? t("შეთანხმებით", "On request", "По запросу") : price + " ₾"}</strong></div>
    <small>{spec.count} {t("კადრი", "frames", "кадров")} · {four ? t("4 ფერი", "4 colours", "4 цвета") + " · " + paletteName[spec.palette] : t("სურათი", "picture", "картинка") + " " + inkName[spec.ink].toLowerCase()} · {t("ჩარჩო", "frame", "рамка")} {frameName[spec.frame].toLowerCase()}</small>
    <small>{t("ჩარჩო სადგამით. ცხაურს ხელით გადასწევ და სურათი მოძრაობს — ელემენტი არ სჭირდება.", "Frame with a stand. Slide the grille by hand and the picture moves — no batteries.", "Рамка с подставкой. Сдвиньте решётку рукой — картинка оживёт, без батареек.")}</small>
  </div>;
  const lengthMax = video ? longest(video) : 4, lengthMin = Math.min(.3, lengthMax);

  return <div className="b-studio sl-studio lv-studio" id="studio">
    <div className="sl-title">
      <nav className="b-top"><a href={"/" + locale + "/custom-3d"}><ArrowLeft size={15} />Personalized 3D</a><span>/</span>{product}</nav>
    </div>
    <div className="sl-shell">
      <div className="sl-stage" ref={stage}>
        <div className="sl-scene lv-scene" data-view={view}>
          <canvas ref={screen} className="lv-canvas" data-view={view}
            aria-label={view === "live" ? t("ცოცხალი ფოტო ცხაურით", "Living photo with its grille", "Живое фото с решёткой") : t("სურათის ზოლები ცხაურის გარეშე", "The woven strips without the grille", "Полоски без решётки")}
            onPointerDown={(e) => {
              if (!model) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, offset: offset.current, framing };
              if (view === "live") setPlaying(false);
            }}
            onPointerMove={(e) => {
              const d = drag.current, el = screen.current;
              if (!d || !el || !model) return;
              const dpr = el.width / Math.max(1, el.getBoundingClientRect().width), s = sceneFor(el, model);
              const dx = (e.clientX - d.x) * dpr / s.scale, dy = (e.clientY - d.y) * dpr / s.scale;
              if (view === "live") {
                offset.current = Math.max(-model.travel / 2, Math.min(model.travel / 2, d.offset + dx));
                paint();
              } else {
                const clampPan = (v: number) => Math.max(-60, Math.min(60, v));
                setFraming({ ...d.framing, x: clampPan(d.framing.x - dx / model.W * 100), y: clampPan(d.framing.y - dy / model.H * 100) });
              }
            }}
            onLostPointerCapture={() => { drag.current = null; }} />
          {!model && <LoaderCircle className="lt-spin lv-loader" />}
          <span className="sl-badge">{source === "sample" ? t("ნიმუში", "Sample", "Пример") : view === "live" ? t("კადრი", "Frame", "Кадр") + " " + (shown + 1) + "/" + spec.count : t("ცხაურის გარეშე", "Without the grille", "Без решётки")}</span>
          {view === "live" && model && <button type="button" className="sl-power lv-play" aria-pressed={playing} title={playing ? t("პაუზა", "Pause", "Пауза") : t("გაშვება", "Play", "Пуск")} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>}
          <span className="sl-dims">{size} · {spec.count} {t("კადრი", "frames", "кадров")}</span>
          {(loading || cutting) && <div className="sl-message lv-message"><LoaderCircle className="lt-spin" />{cutting ? t("ვეძებთ ადამიანს კადრებში…", "Finding the person in each frame…", "Ищем человека в кадрах…") : t("ვიღებთ კადრებს…", "Taking the frames…", "Берём кадры…")}</div>}
        </div>
        <div className="sl-tabs">
          <button type="button" aria-pressed={view === "live"} onClick={() => setView("live")}><Film size={17} />{t("ცოცხლად", "Live", "Вживую")}</button>
          <button type="button" aria-pressed={view === "strips"} onClick={() => setView("strips")}><Images size={17} />{t("ცხაურის გარეშე", "Without grille", "Без решётки")}</button>
        </div>
        <p className="sl-hint">{view === "live"
          ? t("გადაათრიე ცხაური მარცხნივ-მარჯვნივ — ასე იმოძრავებს სურათი ხელში.", "Drag the grille left and right — that's how the picture moves in your hands.", "Двигайте решётку влево-вправо — так картинка оживает в руках.")
          : t("ასე გამოიყურება დაწნული სურათი. გადაათრიე, რომ კადრი გაასწორო.", "This is the woven picture. Drag it to reframe.", "Так выглядит сплетённая картинка. Перетащите, чтобы поправить кадр.")}</p>
        {model && <div className="lv-frames" aria-label={t("კადრები", "Frames", "Кадры")}>
          {thumbs.map((src, f) => <button key={f} type="button" aria-pressed={view === "live" && shown === f} title={t("კადრი", "Frame", "Кадр") + " " + (f + 1)}
            onClick={() => {
              setView("live");
              setPlaying(false);
              offset.current = offsetFor(model, f);
              paint();
            }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" style={{ aspectRatio: model.W + " / " + model.H }} />
            <small>{f + 1}</small>
          </button>)}
        </div>}
      </div>
      <div ref={panel} className="sl-panel">
        {reference ? <div className="b-stack" role="status"><CheckCircle2 size={42} /><h2>{t("შეკვეთა მიღებულია", "Order received", "Заказ принят")}</h2><div className="b-code">№ {reference}</div>{summary}
          <p>{t("ფასსა და ვადას ბეჭდვამდე დაგიდასტურებთ.", "We’ll confirm price and timing before printing.", "Согласуем цену и срок до печати.")}</p>
          <button type="button" className="b-main" onClick={() => { setReference(""); setOrder(false); setSpec(liveDefaults); resetSample(); scroll(); }}>{t("ახალი ფოტო", "New photo", "Новое фото")}<ArrowRight /></button></div>
          : order ? <PersonalizedCheckout t={t} settings={settings} locked={busy} price={price} summary={summary} submit={send} alert={alert}
            approval={t("ვიდეოს ან GIF-ის გამოყენების უფლება მაქვს. ვადასტურებ კადრებს, ფერებსა და ზომას.", "I may use this clip and approve the frames, colours and size.", "У меня есть право на это видео. Подтверждаю кадры, цвета и размер.")}
            edit={t("დიზაინის შეცვლა", "Edit design", "Изменить дизайн")} back={() => { setOrder(false); setError(""); scroll(); }} />
            : <div className="sl-stack">
              <header><h1>{product}</h1><p>{t("ატვირთე მოკლე ვიდეო — ბავშვის პირველი ნაბიჯები, კუდის ქიცინი, კოცნა. ჩვენ მას ზოლებად ვწნავთ: ცხაურს გადასწევ და სურათი ხელში ცოცხლდება.", "Upload a short clip — first steps, a wagging tail, a kiss. We weave it into strips: slide the grille and the picture comes alive in your hands.", "Загрузите короткое видео — первые шаги, виляющий хвост, поцелуй. Мы сплетём его в полоски: сдвиньте решётку — и картинка оживёт.")}</p></header>
              <input hidden type="file" ref={videoInput} accept="video/*,image/gif" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void loadVideo(file); }} />
              <input hidden type="file" ref={photoInput} accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => { const list = e.target.files; void loadPhotos(list).finally(() => { e.target.value = ""; }); }} />
              <div className="sl-upload" onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
                e.preventDefault();
                const files = [...e.dataTransfer.files];
                const clipFile = files.find((f) => f.type.startsWith("video/") || isGif(f));
                if (clipFile) void loadVideo(clipFile); else void loadPhotos(e.dataTransfer.files);
              }}>
                <button type="button" disabled={loading} onClick={() => videoInput.current?.click()}><Film size={23} /><span><b>{source === "video" ? t("სხვა ვიდეო ან GIF", "Another video or GIF", "Другое видео или GIF") : t("ატვირთე ვიდეო ან GIF", "Upload a video or GIF", "Загрузить видео или GIF")}</b><small>{t("1–3 წამიანი მოძრაობა, კამერა უძრავად · MP4, MOV, GIF", "1–3 seconds of motion, camera still · MP4, MOV, GIF", "1–3 секунды движения, камера неподвижна · MP4, MOV, GIF")}</small></span></button>
                {source !== "sample" && <button type="button" title={t("ნიმუშზე დაბრუნება", "Back to the sample", "Вернуть пример")} onClick={resetSample}><X size={19} /></button>}
              </div>
              <div className="lv-alt">
                <button type="button" className="b-quiet" disabled={loading} onClick={() => photoInput.current?.click()}><Images size={15} />{source === "photos" ? t("ფოტოები", "Photos", "Фото") + " · " + photos.length : t("ან 4–6 ფოტო ზედიზედ", "or 4–6 photos in a row", "или 4–6 фото подряд")}</button>
                {gifs && <button type="button" className="b-quiet" aria-expanded={picker} disabled={loading} onClick={() => setPicker(!picker)}><Search size={15} />{t("GIF-ის ძებნა", "Find a GIF", "Найти GIF")}</button>}
              </div>
              {gifs && picker && <div className="lv-gifs">
                <input type="search" value={query} maxLength={60} autoFocus aria-label={t("GIF-ის ძებნა", "Find a GIF", "Найти GIF")}
                  placeholder={t("მაგ.: dance, cat, love", "e.g. dance, cat, love", "например: dance, cat, love")} onChange={(e) => setQuery(e.target.value)} />
                <div className="lv-gif-grid" aria-busy={searching}>
                  {found?.items.map((item) => <button key={item.id} type="button" title={item.title} disabled={loading} onClick={() => void pickGif(item)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.thumb} alt={item.title} loading="lazy" />
                  </button>)}
                </div>
                {searching && <LoaderCircle className="lt-spin" size={20} />}
                {!searching && found && !found.items.length && <small className="sl-tip">{t("ვერაფერი ვიპოვეთ. სცადე ინგლისურად.", "Nothing found. Try other words.", "Ничего не найдено. Попробуйте по-английски.")}</small>}
                {gifTrouble && <small className="sl-tip hl-warn" role="status">{t("GIF-ები ახლა ვერ ჩაიტვირთა.", "GIFs couldn't load right now.", "Не удалось загрузить GIF.")}</small>}
                <div className="lv-gif-foot">
                  {found?.next != null && !searching && <button type="button" className="b-quiet" onClick={() => void searchGifs(found.q, found.next!)}>{t("მეტი", "More", "Ещё")}</button>}
                  <a href="https://giphy.com" target="_blank" rel="noopener noreferrer">Powered by GIPHY</a>
                </div>
              </div>}
              {alert}
              {source === "video" && video && <div className="sl-field lv-clip">
                <b>{t("მონაკვეთი", "Clip", "Отрезок")}</b>
                <Slider label={t("დასაწყისი", "Start", "Начало")} value={start} min={0} max={Math.max(0, +(video.duration - length).toFixed(2))} step={.05} show={start.toFixed(2) + " " + sec} change={setStart} />
                <Slider label={t("ხანგრძლივობა", "Length", "Длительность")} value={length} min={lengthMin} max={lengthMax} step={.05} show={length.toFixed(2) + " " + sec}
                  change={(l) => { setLength(l); setStart((s) => Math.min(s, Math.max(0, +(video.duration - l).toFixed(2)))); }} />
                <small className="sl-tip">{t("ერთი სრული მოძრაობა (ნაბიჯი, ხელის დაქნევა) საუკეთესოდ მეორდება.", "One complete movement (a step, a wave) loops best.", "Лучше всего повторяется одно полное движение (шаг, взмах).")}</small>
              </div>}
              <div className="sl-field"><b>{t("რა დაიბეჭდოს", "What to print", "Что печатать")}</b>
                <div className="sl-options">
                  <button type="button" disabled={source === "sample" || cutting} aria-pressed={mode === "person"} onClick={() => { setMode("person"); setInvert(false); }}>{cutting ? <LoaderCircle className="lt-spin" size={16} /> : <ScanFace size={17} />}{t("ადამიანი (AI)", "Person (AI)", "Человек (AI)")}</button>
                  <button type="button" aria-pressed={mode === "tone"} onClick={() => setMode("tone")}>{toneLabel}</button>
                  {!four && <button type="button" aria-pressed={invert} title={t("შებრუნება", "Invert", "Инверсия")} onClick={() => setInvert(!invert)}><Contrast size={15} />{t("შებრუნება", "Invert", "Инверсия")}</button>}
                </div>
                {noPerson && <small className="sl-tip" role="status">{t("კადრებში ადამიანი ვერ ვიპოვეთ — სურათი აიწყო „" + toneLabel + "“-ით.", "No person found in the frames — the picture uses “" + toneLabel + "”.", "Человек в кадрах не найден — картинка собрана из «" + toneLabel + "».")}</small>}
                {four ? <Slider label={t("სიმუქე", "Darkness", "Темнота")} value={cut} min={10} max={90} show={(cut > 50 ? "+" : "") + (cut - 50)} change={setCut} />
                  : mode === "tone" && <Slider label={t("ზღვარი", "Threshold", "Порог")} value={cut} min={10} max={90} change={setCut} />}
              </div>
              <Slider label={t("კადრის მასშტაბი", "Zoom", "Масштаб кадра")} value={framing.zoom} min={60} max={180} show={framing.zoom + "%"} change={(zoom) => setFraming((f) => ({ ...f, zoom }))} />
              {model && motion < .004 && <small className="sl-tip hl-warn" role="status">{t("კადრებში თითქმის არაფერი იცვლება. აირჩიე მონაკვეთი, სადაც მეტი მოძრაობაა.", "Almost nothing changes between frames. Pick a stretch with more motion.", "Между кадрами почти ничего не меняется. Выберите отрезок с движением.")}</small>}
              <div className="sl-field"><b>{t("კადრების რაოდენობა", "Frames", "Кадров")}</b>
                <div className="sl-options">{liveCounts.map((count) => <button key={count} type="button" disabled={source === "photos"} aria-pressed={spec.count === count} onClick={() => setSpec({ ...spec, count })}>{count}</button>)}</div>
                <small className="sl-tip">{t("ნაკლები კადრი — უფრო მკვეთრი სურათი, მეტი — უფრო მდორე მოძრაობა.", "Fewer frames give a sharper picture, more give smoother motion.", "Меньше кадров — чётче картинка, больше — плавнее движение.")}</small>
              </div>
              <div className="sl-field"><b>{t("ზომა", "Size", "Размер")}</b>
                <div className="sl-options">{liveSizes.map((size) => <button key={size} type="button" aria-pressed={spec.size === size} onClick={() => setSpec({ ...spec, size })}>{size / 10} × {Math.round(size * 4 / 3) / 10} {cm}</button>)}</div>
                <div className="sl-options">
                  <button type="button" aria-pressed={spec.orient === "portrait"} onClick={() => setSpec({ ...spec, orient: "portrait" })}>{t("ვერტიკალური", "Portrait", "Вертикально")}</button>
                  <button type="button" aria-pressed={spec.orient === "landscape"} onClick={() => setSpec({ ...spec, orient: "landscape" })}>{t("ჰორიზონტალური", "Landscape", "Горизонтально")}</button>
                </div>
              </div>
              <div className="sl-field lv-colors">
                <b>{t("ფერები", "Colours", "Цвета")}</b>
                <div className="sl-options lv-tones">
                  <button type="button" aria-pressed={four} onClick={() => setColors(4)}><i className="lv-wide" style={{ background: strip([...livePicks({ ...spec, colors: 4 })].reverse()) }} />{t("4 ფერი", "4 colours", "4 цвета")}</button>
                  <button type="button" aria-pressed={!four} onClick={() => setColors(2)}><i className="lv-wide" style={{ background: strip([liveColors[spec.ink], "#FFFFFF"]) }} />{t("2 ფერი", "2 colours", "2 цвета")}</button>
                </div>
                {four ? <>
                  <div className="hl-palettes">{(Object.keys(livePalettes) as LivePalette[]).map((palette) => <button key={palette} type="button" aria-pressed={spec.palette === palette} title={paletteName[palette]} aria-label={paletteName[palette]} onClick={() => setSpec({ ...spec, palette })}>
                    {[...livePicks({ ...spec, palette })].reverse().map((c) => <i key={c} style={{ background: c }} />)}</button>)}</div>
                  <small className="sl-tip">{t("ფოტო 4 ტონად იყოფა: ფონი ღიაა, ადამიანი — სამი ფერით, მუქიდან ღიამდე.", "The photo is split into 4 tones: a light background and the person in three colours, dark to light.", "Фото делится на 4 тона: светлый фон и человек в трёх цветах, от тёмного к светлому.")}</small>
                </> : <div className="sl-options">{liveInks.map((ink) => <button key={ink} type="button" aria-pressed={spec.ink === ink} onClick={() => setSpec({ ...spec, ink })}><i style={{ background: liveColors[ink] }} />{inkName[ink]}</button>)}</div>}
                <b>{t("ჩარჩოს ფერი", "Frame colour", "Цвет рамки")}</b>
                <div className="sl-options">{(four ? (["white", "black"] as const) : liveFrames).map((frame) => <button key={frame} type="button" aria-pressed={spec.frame === frame} onClick={() => setSpec({ ...spec, frame })}>
                  <i style={{ background: frame === "black" ? liveColors.black : four ? livePicks(spec)[0] : frame === "white" ? "#F1EEE6" : liveColors[frame] }} />{frameName[frame]}</button>)}</div>
              </div>
              {summary}
              <button type="button" className="b-main" disabled={!ready || !settings.open} onClick={() => { if (ready) { setOrder(true); setError(""); scroll(true); } }}>{t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу")}<ArrowRight size={17} /></button>
              {admin && <AdminFiles t={t} form={() => form()} ready={ready} label={t("საბეჭდი ფაილები", "Print files", "Файлы для печати")} note="Bambu 3MF · STL · PNG · ZIP" />}
              <details className="sl-details lv-how"><summary>{t("როგორ მუშაობს?", "How does it work?", "Как это работает?")}</summary>
                <p>{t("ვიდეოდან რამდენიმე კადრს ვიღებთ და 0.6 მმ-იან ზოლებად ვჭრით. ზოლები რიგრიგობით ერთ სურათად იწნება. ზემოდან შავი ცხაურია: მის ჭრილებში ერთდროულად მხოლოდ ერთი კადრის ზოლები ჩანს. ცხაურს ოდნავ გადასწევ და შემდეგი კადრი ჩნდება — ასე მოძრაობს სურათი.", "We take a few frames from the clip and cut them into 0.6 mm strips, woven in turn into one picture. A black grille sits on top: its slits show the strips of only one frame at a time. Slide it a little and the next frame appears — that's the motion.", "Мы берём несколько кадров и режем их на полоски по 0,6 мм, которые по очереди сплетаются в одну картинку. Сверху чёрная решётка: в её прорезях видны полоски только одного кадра. Сдвиньте её — появится следующий кадр, и картинка движется.")}</p>
                <p>{t("საუკეთესოა მკაფიო სილუეტი ღია ფონზე და უძრავი კამერა.", "A clear silhouette on a light background and a still camera work best.", "Лучше всего — чёткий силуэт на светлом фоне и неподвижная камера.")}</p>
              </details>
              <button type="button" className="b-quiet" onClick={() => { setSpec((s) => ({ ...liveDefaults, count: source === "photos" ? s.count : liveDefaults.count })); setFraming(framingDefault); setCut(50); setInvert(false); setView("live"); setPlaying(true); }}><RotateCcw size={15} />{t("პარამეტრების აღდგენა", "Reset settings", "Сбросить настройки")}</button>
              <p className="sl-hint">{t("ვიდეო შენს მოწყობილობაზე რჩება. შეკვეთისას მხოლოდ დაწნული სურათი და ერთი კადრი იგზავნება.", "Your video stays on this device. An order sends only the woven picture and one still.", "Видео остаётся на устройстве. С заказом отправляются только картинка и один кадр.")}</p>
            </div>}
      </div>
    </div>
  </div>;
}

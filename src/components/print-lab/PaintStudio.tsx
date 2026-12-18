"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ImagePlus, LoaderCircle, LockKeyhole, RotateCcw, RotateCw, SlidersHorizontal, ChevronDown, Trash2 } from "lucide-react";
import type { Locale } from "@/i18n/config";
import {
  paintDefaults,
  paintSizes,
  paintEdges,
  paintSteps,
  palettes,
  countRange,
  hexLuminance,
  readPaint,
  priceFor,
  toneDefaults,
  mm as fixed,
  type PaintSpec,
  type PaletteName,
  type Tone,
} from "@/lib/print-lab/model";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { Range } from "../lithophane/Controls";
import { loadPicture, rotatePicture, paintScene, drawPaint, frameCentre, type Picture, type Frame, type View, type Transform } from "./render";
import { AdminFiles, errorText, postOrder, type Config } from "./shared";

type Ratio = "1" | "0.8" | "1.25" | "0";
type Mix = Pick<PaintSpec, "colors" | "counts" | "opacity" | "step">;
const mixDefaults: Mix = { colors: [...palettes.amber], counts: paintDefaults.counts, opacity: paintDefaults.opacity, step: paintDefaults.step };
const paletteNames = Object.keys(palettes) as PaletteName[];

export function PaintStudio({ locale, settings, admin }: { locale: Locale; settings: Config; admin: boolean }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const mm = t("მმ", "mm", "мм");
  const [sample, setSample] = useState<Picture>();
  const [photo, setPhoto] = useState<Picture>();
  const [frame, setFrame] = useState<Frame>(frameCentre);
  const [ratio, setRatio] = useState<Ratio>("1");
  const [size, setSize] = useState<PaintSpec["size"]>(80);
  const [edge, setEdge] = useState<PaintSpec["edge"]>(paintDefaults.edge);
  const [mix, setMix] = useState<Mix>(mixDefaults);
  const [tone, setTone] = useState<Tone>(toneDefaults);
  const [mode, setMode] = useState<View>("print");
  const [level, setLevel] = useState(99);
  const [tune, setTune] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState("");
  const [height, setHeight] = useState(1250);
  const [hover, setHover] = useState(false);
  const serial = useRef(0);
  const pending = useRef(false);
  const screen = useRef<HTMLCanvasElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const latest = useRef<Transform | null>(null);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);

  useEffect(() => {
    let live = true;
    loadPicture()
      .then((p) => live && setSample(p))
      .catch(() => live && setError("photo"))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
      serial.current++;
    };
  }, []);
  useEffect(() => {
    const c = screen.current;
    if (!c) return;
    const watch = new ResizeObserver(() => {
      const h = Math.round((1440 * c.clientHeight) / Math.max(1, c.clientWidth));
      if (h > 0) setHeight(h);
    });
    watch.observe(c);
    return () => watch.disconnect();
  }, []);

  const picture = photo ?? sample;
  const aspect = ratio === "0" && picture ? Math.round((picture.image.width / picture.image.height) * 1e4) / 1e4 : Number(ratio);
  const spec = readPaint({ product: "paint", size, aspect, edge, ...mix });
  const input = useMemo(() => ({ picture, spec: spec && JSON.stringify(spec), frame, tone }), [picture, spec && JSON.stringify(spec), frame, tone]); // eslint-disable-line react-hooks/exhaustive-deps
  const deferred = useDeferredValue(input);
  const scene = useMemo(() => {
    const { picture, spec, frame, tone } = deferred;
    if (!picture || !spec) return null;
    return paintScene(picture, JSON.parse(spec), frame, tone);
  }, [deferred]);
  const top = scene?.r.top ?? 1;
  const shown = Math.min(level, top);

  useEffect(() => {
    const c = screen.current;
    if (!c || !scene || !picture) return;
    if (c.height !== height) c.height = height;
    latest.current = drawPaint(c.getContext("2d")!, scene, deferred.picture!, mode, Math.min(level, scene.r.top));
  }, [scene, mode, level, height]); // eslint-disable-line react-hooks/exhaustive-deps

  const price = spec && priceFor(settings.prices, spec);
  const quote = price == null ? t("შეთანხმებით", "On request", "По запросу") : price + " ₾";
  const product = t("ოთხფერიანი ნახატი", "Four-colour artwork", "Картина в четырёх цветах");
  const fresh = deferred === input;
  const ready = !!photo?.file && !!scene && !scene.blank && !loading && fresh;
  const sorted = scene?.r.sorted ?? true;
  const lowDetail = !!scene && Math.min(scene.fw / scene.nx, scene.fh / scene.ny) < 0.65;
  const palette = paletteNames.find((name) => palettes[name].every((c, i) => c === mix.colors[i]));
  const bands = scene?.r.bands ?? [];
  const thickness = scene ? fixed(scene.r.init + (scene.peak - 1) * scene.r.step) : "";

  function scroll(toForm = false) {
    requestAnimationFrame(() => (toForm ? form : stage).current?.scrollIntoView({ block: "start" }));
  }
  async function upload(file?: File) {
    if (!file) return;
    const key = ++serial.current;
    setLoading(true);
    setError("");
    try {
      const p = await loadPicture(file);
      if (key !== serial.current) return;
      setPhoto(p);
      setFrame(frameCentre);
      setMode("print");
      setLevel(99);
    } catch {
      if (key === serial.current) setError("photo");
    } finally {
      if (key === serial.current) setLoading(false);
    }
  }
  function filesForm(strip = false) {
    if (!spec || (!strip && !scene)) return null;
    const f = new FormData();
    f.set("spec", JSON.stringify(spec));
    if (strip) f.set("strip", "1");
    else f.set("field", new Blob([scene!.ids.slice().buffer]), "field.bin");
    return f;
  }
  async function send(data: FormData) {
    if (!ready || !spec || !scene || !photo?.file || pending.current || !order) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      data.append("photo", photo.file);
      data.set("field", new Blob([scene.ids.slice().buffer]), "field.bin");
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

  const notice = error || (photo?.file && scene?.blank ? "flat" : !settings.open ? "closed" : "");
  const alert = notice ? (
    <div className="b-error" role="alert">
      {errorText(t, notice)}
    </div>
  ) : null;
  const dims = scene ? scene.w + " × " + scene.h + " " + mm : "";
  const summary = (
    <div className="lt-summary">
      <div className="b-line">
        <strong>
          {product} · {dims}
        </strong>
        <strong>{quote}</strong>
      </div>
      {admin && <small>
        {t("4 ფერის PLA", "4 PLA colours", "4 цвета PLA")} · {scene?.peak ?? "–"} {t("ფენა", "layers", "слоёв")} · {t("სისქე", "thickness", "толщина")} {thickness} {mm}
      </small>}
      <span className="pl-dots" aria-hidden>
        {mix.colors.map((c, i) => (
          <i key={i} style={{ background: c }} />
        ))}
      </span>
    </div>
  );
  const views: [View, string][] = [
    ["photo", t("ფოტო", "Photo", "Фото")],
    ["print", t("ფერები", "Colours", "Цвета")],
    ["relief", t("3D რელიეფი", "3D relief", "3D-рельеф")],
  ];
  const mixColor = (i: number, value: string) => setMix({ ...mix, colors: mix.colors.map((c, k) => (k === i ? value.toLowerCase() : c)) });

  return (
    <div className="b-studio lt-studio pl-studio" id="studio">
      <nav className="b-top">
        <a href={"/" + locale + "/custom-3d"}>
          <ArrowLeft size={15} /> Personalized 3D
        </a>
        <span>/</span>
        {product}
      </nav>
      <div className="b-shell">
        <div className="b-stage" ref={stage}>
          <div
            className="b-picture pl-scene pl-paint"
            data-over={hover}
            onDragOver={(e) => {
              e.preventDefault();
              if (!order) setHover(true);
            }}
            onDragLeave={() => setHover(false)}
            onDrop={(e) => {
              e.preventDefault();
              setHover(false);
              if (!order) void upload(e.dataTransfer.files[0]);
            }}
          >
            <canvas
              ref={screen}
              width={1440}
              height={height}
              tabIndex={order ? -1 : 0}
              style={order ? { touchAction: "auto", cursor: "default" } : undefined}
              aria-label={t("გადაადგილე ფოტო თითით, მაუსით ან ისრებით", "Drag the photo with a finger, mouse or arrow keys", "Двигайте фото пальцем, мышью или стрелками")}
              onPointerDown={(e) => {
                if (order || !scene) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { x: e.clientX, y: e.clientY, cx: scene.cx, cy: scene.cy };
              }}
              onPointerMove={(e) => {
                const d = drag.current,
                  l = latest.current;
                if (!d || !l || !scene || !picture) return;
                const c = e.currentTarget;
                const rx = ((e.clientX - d.x) * c.width) / c.clientWidth,
                  ry = ((e.clientY - d.y) * c.height) / c.clientHeight;
                const f = scene.fw / scene.sw / l.scale / (l.u - l.t * l.q);
                setFrame({ ...frame, x: (d.cx - (l.u * rx - l.t * ry) * f) / picture.image.width, y: (d.cy - (ry - l.q * rx) * f) / picture.image.height });
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
              onKeyDown={(e) => {
                const k = ({ ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, number[]>)[e.key];
                if (order || !k || !scene || !picture) return;
                e.preventDefault();
                setFrame({ ...frame, x: (scene.cx + k[0] * scene.fw * 0.03) / picture.image.width, y: (scene.cy + k[1] * scene.fh * 0.03) / picture.image.height });
              }}
            />
            {!scene && <LoaderCircle className="lt-loader" />}
            <span className="lt-tag">
              {!photo?.file ? t("ნიმუში", "Sample", "Пример") : mode === "photo" ? t("ორიგინალი", "Original", "Оригинал") : t("შენი ნახატი", "Your artwork", "Ваша картина")}
            </span>
            <span className="pl-degrees">{dims}</span>
            <div className="lt-controls">
              {views.map(([v, label]) => (
                <button key={v} type="button" aria-pressed={mode === v} onClick={() => setMode(v)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {admin ? <div className="pl-layers" data-off={mode === "photo"}>
            <div className="b-line">
              <label htmlFor="pl-level">{t("ფენები", "Layers", "Слои")}</label>
              <output htmlFor="pl-level">
                {shown} / {top} · {scene ? fixed(scene.r.init + (shown - 1) * scene.r.step) : ""} {mm}
              </output>
            </div>
            <input
              id="pl-level"
              type="range"
              min={1}
              max={top}
              value={shown}
              disabled={mode === "photo"}
              onChange={(e) => setLevel(e.currentTarget.valueAsNumber === top ? 99 : e.currentTarget.valueAsNumber)}
            />
            <div className="pl-timeline">
              {bands.map((b, i) => (
                <button
                  key={i}
                  type="button"
                  style={{ flex: b.count + " 1 0%", background: b.hex, color: hexLuminance(b.hex) > 150 ? "#162924" : "#fff" }}
                  aria-pressed={mode !== "photo" && shown >= b.start && shown <= b.end}
                  aria-label={t("ფერი", "Colour", "Цвет") + " " + (i + 1) + " · " + b.start + "–" + b.end}
                  onClick={() => {
                    setLevel(b.end === top ? 99 : b.end);
                    if (mode === "photo") setMode("print");
                  }}
                >
                  {b.start}–{b.end}
                </button>
              ))}
            </div>
            <small className="lt-hint">
              {mode === "photo"
                ? t("კადრის შესაცვლელად გაზარდე მასშტაბი და გადაადგილე ფოტო.", "Zoom in and drag the photo to change the crop.", "Увеличьте масштаб и двигайте фото, чтобы изменить кадр.")
                : t(
                    "სლაიდერით ნახე, როგორ იკვრება სურათი ფენა-ფენა, მუქიდან ღიამდე. ფერები სიმულირებულია.",
                    "Use the slider to watch the picture build up layer by layer, dark to light. Colours are simulated.",
                    "Слайдером посмотрите, как картина собирается слой за слоем, от тёмного к светлому. Цвета смоделированы.",
                  )}
            </small>
          </div> : <small className="lt-hint">
            {order
              ? t("შეადარე ფოტო და ნახატი. ფერები ეკრანზე მიახლოებითია.", "Compare the photo and artwork. Screen colours are approximate.", "Сравните фото и картину. Цвета на экране приблизительные.")
              : t("გადაათრიე ფოტო კადრის შესაცვლელად. ფერები ეკრანზე მიახლოებითია.", "Drag to reframe the photo. Screen colours are approximate.", "Перетаскивайте фото для настройки кадра. Цвета на экране приблизительные.")}
          </small>}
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
                  setPhoto(undefined);
                  setFrame(frameCentre);
                  setTone(toneDefaults);
                  setMode("print");
                  setLevel(99);
                  scroll();
                }}
              >
                {t("ახალი ნახატი", "New painting", "Новая картина")}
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
              approval={t(
                "ფოტოს გამოყენების უფლება მაქვს და ვადასტურებ ესკიზს, ფერებს და ზომას.",
                "I have permission to use this photo and approve the preview, colours and size.",
                "У меня есть право использовать фото. Подтверждаю эскиз, цвета и размер.",
              )}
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
                    "ატვირთე ფოტო, შეარჩიე ოთხი ფერის პალიტრა და შეადარე ნახატი ორიგინალს.",
                    "Upload your photo, choose a four-colour palette and compare the artwork with the original.",
                    "Загрузите фото, выберите палитру из четырёх цветов и сравните картину с оригиналом.",
                  )}
                </p>
              </div>
              <div>
                <div className="lt-drop" data-over={hover}>
                  <label>
                    <input
                      ref={picker}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={loading}
                      onChange={(e) => {
                        void upload(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    {loading ? <LoaderCircle className="lt-spin" /> : <ImagePlus />}
                    <span>
                      <strong>{photo?.file ? t("ფოტოს შეცვლა", "Replace photo", "Сменить фото") : t("ატვირთე ფოტო", "Upload photo", "Загрузить фото")}</strong>
                      <small>{photo?.file?.name ?? "JPG, PNG, WebP · " + t("12 მბ-მდე", "up to 12 MB", "до 12 МБ")}</small>
                    </span>
                  </label>
                  {photo && (
                    <button type="button" onClick={() => setPhoto(rotatePicture(photo))} aria-label={t("შეტრიალება 90°", "Rotate 90°", "Повернуть на 90°")}>
                      <RotateCw size={18} />
                    </button>
                  )}
                  {photo?.file && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setPhoto(undefined);
                        setFrame(frameCentre);
                        setError("");
                      }}
                      aria-label={t("წაშლა", "Remove", "Удалить")}
                    >
                      <Trash2 size={18} />
                    </button>
                  )}
                </div>
                {photo?.file && lowDetail && (
                  <small className="lt-warning">
                    {t(
                      "კადრში მცირე დეტალებია. შეამცირე მასშტაბი ან ატვირთე უფრო დიდი ფოტო.",
                      "Fine details for this size. Zoom out or use a larger photo.",
                      "Мелкие детали для этого размера. Уменьшите масштаб или загрузите фото крупнее.",
                    )}
                  </small>
                )}
              </div>
              <fieldset>
                <legend>{t("ფერების პალიტრა", "Colour palette", "Палитра")}</legend>
                <div className="pl-palettes">
                  {paletteNames.map((name) => (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={palette === name}
                      onClick={() => setMix({ ...mix, colors: [...palettes[name]] })}
                    >
                      {palettes[name].map((c) => (
                        <i key={c} style={{ background: c }} />
                      ))}
                      <small>
                        {
                          {
                            amber: t("ქარვა", "Amber", "Янтарь"),
                            mono: t("შავ-თეთრი", "Mono", "Ч/б"),
                            teal: t("ფირუზი", "Teal", "Бирюза"),
                            rose: t("ვარდისფერი", "Rose", "Роза"),
                            aqua: t("ლურჯი", "Blue", "Синий"),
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
                  {paintSizes.map((s) => (
                    <button key={s} type="button" aria-pressed={size === s} onClick={() => setSize(s)}>
                      <span>{s}</span>
                      {s === 80 && <small>{t("მინი", "mini", "мини")}</small>}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>{t("ფორმატი", "Format", "Формат")}</legend>
                <div className="b-choice pl-sizes">
                  {(
                    [
                      ["1", "1 : 1"],
                      ["0.8", "4 : 5"],
                      ["1.25", "5 : 4"],
                      ["0", t("ორიგინალი", "Original", "Исходный")],
                    ] as [Ratio, string][]
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={ratio === value}
                      onClick={() => {
                        setRatio(value);
                        setFrame(frameCentre);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="lt-edit">
                <button className="lt-edit-toggle" type="button" aria-expanded={tune} onClick={() => setTune(!tune)}>
                  <SlidersHorizontal size={17} />
                  {t("კადრი და ტონები", "Crop & tones", "Кадр и тон")}
                  <ChevronDown size={18} />
                </button>
                {tune && (
                  <div className="lt-adjust">
                    <Range name="zoom" title={t("მასშტაბი", "Zoom", "Масштаб")} min={100} max={400} value={frame.zoom} unit="%" onChange={(zoom) => setFrame({ ...frame, zoom })} />
                    <label className="lt-auto">
                      <input type="checkbox" checked={tone.auto} onChange={(e) => setTone({ ...tone, auto: e.target.checked })} />
                      {t("ტონების ავტომატური გასწორება", "Auto levels", "Автокоррекция")}
                    </label>
                    <Range name="exposure" title={t("სიკაშკაშე", "Brightness", "Яркость")} min={-40} max={40} value={tone.exposure} onChange={(exposure) => setTone({ ...tone, exposure })} />
                    <Range name="contrast" title={t("კონტრასტი", "Contrast", "Контраст")} min={-40} max={65} value={tone.contrast} onChange={(contrast) => setTone({ ...tone, contrast })} />
                    <Range name="detail" title={t("სიმკვეთრე", "Sharpness", "Резкость")} min={0} max={160} value={tone.detail} onChange={(detail) => setTone({ ...tone, detail })} />
                    <label className="lt-select">
                      {t("მუქი ჩარჩო", "Dark frame", "Тёмная рамка")}
                      <select value={edge} onChange={(e) => setEdge(Number(e.target.value) as PaintSpec["edge"])}>
                        {paintEdges.map((v) => (
                          <option key={v} value={v}>
                            {v ? v + " " + mm : t("გარეშე", "None", "Без рамки")}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="pl-row">
                      <button type="button" className="lt-done" onClick={() => setPhoto(photo && rotatePicture(photo))} disabled={!photo}>
                        <RotateCw size={15} /> 90°
                      </button>
                      <button
                        type="button"
                        className="lt-done"
                        onClick={() => {
                          setFrame(frameCentre);
                          setTone(toneDefaults);
                        }}
                      >
                        <RotateCcw size={15} /> {t("აღდგენა", "Reset", "Сброс")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {admin && (
                <details className="lt-edit pl-mix">
                  <summary className="lt-edit-toggle">
                    <SlidersHorizontal size={17} />
                    {t("ფენები და ფერების შერევა · სახელოსნო", "Layers & colour mixing · workshop", "Слои и смешение · мастерская")}
                    <ChevronDown size={18} />
                  </summary>
                  <div className="lt-adjust">
                    <label className="lt-select">
                      {t("ფენის სიმაღლე", "Layer height", "Высота слоя")}
                      <select value={mix.step} onChange={(e) => setMix({ ...mix, step: Number(e.target.value) as PaintSpec["step"] })}>
                        {paintSteps.map((s) => (
                          <option key={s} value={s}>
                            {fixed(s)} {mm}
                          </option>
                        ))}
                      </select>
                    </label>
                    {mix.colors.map((c, i) => (
                      <div className="pl-band" key={i}>
                        <label className="pl-swatch" style={{ background: c, color: hexLuminance(c) > 150 ? "#162924" : "#fff" }}>
                          {i + 1}
                          <input type="color" value={c} onChange={(e) => mixColor(i, e.target.value)} aria-label={t("ფერი", "Colour", "Цвет") + " " + (i + 1)} />
                        </label>
                        <select
                          value={mix.counts[i]}
                          aria-label={t("ფენები", "Layers", "Слои") + " " + (i + 1)}
                          onChange={(e) => setMix({ ...mix, counts: mix.counts.map((n, k) => (k === i ? Number(e.target.value) : n)) })}
                        >
                          {Array.from({ length: countRange(i)[1] - countRange(i)[0] + 1 }, (_, k) => k + countRange(i)[0]).map((n) => (
                            <option key={n} value={n}>
                              {n} {t("ფენა", "layers", "слоёв")}
                            </option>
                          ))}
                        </select>
                        <input
                          type="range"
                          min={8}
                          max={100}
                          disabled={!i}
                          value={mix.opacity[i]}
                          aria-label={t("დაფარვა", "Coverage", "Покрытие") + " " + (i + 1)}
                          onChange={(e) => setMix({ ...mix, opacity: mix.opacity.map((o, k) => (k === i ? e.currentTarget.valueAsNumber : o)) })}
                        />
                        <output>{mix.opacity[i]}%</output>
                      </div>
                    ))}
                    <small>
                      {t(
                        "პირველი ფენა ყოველთვის 0.16 მმ. დაფარვა აღნიშნავს, რამდენად ფარავს ერთი 0.08 მმ ფენა ქვედა ფერს. მოარგე საცდელი ზოლის მიხედვით.",
                        "The first layer is always 0.16 mm. Coverage is how much one 0.08 mm layer hides the colour below. Calibrate with the test strip.",
                        "Первый слой всегда 0,16 мм. Покрытие — насколько слой 0,08 мм скрывает цвет под ним. Калибруйте по тестовой полосе.",
                      )}
                    </small>
                    <button type="button" className="lt-done" onClick={() => setMix({ ...mixDefaults, colors: mix.colors })}>
                      <RotateCcw size={15} /> {t("საწყისი პარამეტრები", "Defaults", "По умолчанию")}
                    </button>
                  </div>
                </details>
              )}
              {admin && !sorted && (
                <small className="lt-warning">
                  {t("ფერები დაალაგე მუქიდან ღიამდე. ამ რიგით ტონები შეიძლება აირიოს.", "Order the colours dark to light, or tones may mix up.", "Расположите цвета от тёмного к светлому, иначе тона смешаются.")}
                </small>
              )}
              {summary}
              {!spec && <div className="b-error">{t("ამ ფორმატში მოკლე გვერდი 16 მმ-ზე ნაკლებია.", "The short side is under 16 mm in this format.", "Короткая сторона меньше 16 мм.")}</div>}
              {alert}
              <button
                type="button"
                className="b-main"
                disabled={!settings.open || loading || (!!photo?.file && !ready)}
                onClick={() => {
                  if (!photo?.file) return picker.current?.click();
                  setOrder(true);
                  setError("");
                  setMode("print");
                  setLevel(99);
                  scroll(true);
                }}
              >
                {photo?.file ? t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу") : t("ატვირთე ფოტო", "Upload a photo", "Загрузите фото")}
                <ArrowRight />
              </button>
              {admin && (
                <div className="pl-row">
                  <AdminFiles t={t} ready={!!scene && !scene.blank && fresh} form={() => filesForm()} label={t("საბეჭდი ფაილები", "Print files", "Файлы для печати")} note="Bambu 3MF · STL · ZIP" />
                  <AdminFiles
                    t={t}
                    ready={!!spec}
                    form={() => filesForm(true)}
                    label={t("საცდელი ზოლი", "Test strip", "Тестовая полоса")}
                    note={(scene ? 4 * scene.r.lut.length : "") + " × 14 " + mm}
                  />
                </div>
              )}
              {admin && <details className="pl-how">
                <summary>{t("როგორ იბეჭდება?", "How is it printed?", "Как это печатается?")}</summary>
                <p>
                  {t(
                    "ერთი რელიეფი იბეჭდება ოთხი PLA-ით. ფილამენტი იცვლება ფიქსირებულ ფენებზე" + (bands.length > 1 ? " (" + bands.slice(1).map((b) => b.start).join(" / ") + ")" : "") + ". თხელი ნათელი ფენები ნაწილობრივ ატარებს ქვედა ფერს და ასე იქმნება შუალედური ტონები.",
                    "One relief printed with four PLAs. The filament changes at fixed layers" + (bands.length > 1 ? " (" + bands.slice(1).map((b) => b.start).join(" / ") + ")" : "") + ". Thin light layers let the colour below show through, which makes the in-between tones.",
                    "Один рельеф печатается четырьмя PLA. Филамент меняется на заданных слоях" + (bands.length > 1 ? " (" + bands.slice(1).map((b) => b.start).join(" / ") + ")" : "") + ". Тонкие светлые слои пропускают нижний цвет, так получаются полутона.",
                  )}
                </p>
                <p>
                  {t(
                    "ეკრანზე ფერები მიახლოებითია. რეალური ტონი ფილამენტის გამჭვირვალობასა და განათებაზეა დამოკიდებული.",
                    "Screen colours are approximate. The real tone depends on filament translucency and light.",
                    "Цвета на экране приблизительны. Реальный тон зависит от прозрачности филамента и света.",
                  )}
                </p>
              </details>}
              <a className="b-caption" href={"/" + locale + "/info/privacy"} target="_blank" rel="noreferrer">
                <LockKeyhole size={15} />
                {t("ფოტო იგზავნება მხოლოდ შეკვეთისას.", "Your photo stays in this browser until you order.", "Фото отправляется только при заказе.")}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

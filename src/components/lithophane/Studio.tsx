"use client";
import dynamic from "next/dynamic";
import { useState, useEffect, useMemo, useRef, useDeferredValue } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ImagePlus,
  Lightbulb,
  LightbulbOff,
  LockKeyhole,
  RotateCw,
  RotateCcw,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
  LoaderCircle,
  ChevronDown,
  MoveHorizontal,
  Trash2,
} from "lucide-react";
import type { Locale } from "@/i18n/config";
import { defaults, heights, initial, layout, ranges, styles, type Spec } from "@/lib/lithophane/engine";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { loadPhoto, processPhoto, centre, type Photo } from "./photo";
import { Shape, Range } from "./Controls";

const Viewer = dynamic(() => import("./Viewer"), { ssr: false, loading: () => <LoaderCircle className="lt-loader" /> });
type Config = { prices: Record<string, number | null>; open: boolean; delivery: { regions: number; tbilisi: number } };
export function LithophaneStudio({ locale, settings }: { locale: Locale; settings: Config }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const [spec, setSpec] = useState<Spec>(initial);
  const [pose, setPose] = useState(centre);
  const [tone, setTone] = useState(defaults);
  const [photo, setPhoto] = useState<Photo>();
  const [loading, setLoading] = useState(true);
  const [lit, setLit] = useState(true);
  const [rotation, turn] = useState(-12);
  const [zoomed, zoom] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState("");
  const [edit, setEdit] = useState(false);
  const serial = useRef(0);
  const stage = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const cropRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const pending = useRef(false);

  function scroll(toForm = false) {
    requestAnimationFrame(() => (toForm ? form : stage).current?.scrollIntoView({ block: "start" }));
  }
  function reset() {
    setPose(centre);
    setTone(defaults);
    turn(-12);
    zoom(false);
    setLit(true);
  }
  async function upload(file?: File) {
    const key = ++serial.current;
    setLoading(true);
    setError("");
    try {
      const fresh = await loadPhoto(file);
      if (key !== serial.current) return;
      setPhoto(fresh);
      reset();
      setEdit(!!file);
    } catch {
      if (key === serial.current) setError("photo");
    } finally {
      if (key === serial.current) setLoading(false);
    }
  }
  useEffect(() => {
    void upload();
    return () => {
      serial.current++;
    };
  }, []);
  const input = useMemo(() => ({ photo, spec, pose, tone }), [photo, spec, pose, tone]);
  const deferred = useDeferredValue(input);
  const panel = useMemo(() => (deferred.photo ? processPhoto(deferred.photo, deferred.spec, deferred.pose, deferred.tone) : null), [deferred]);
  const ready = !!photo?.file && !!panel && !panel.flat && !loading && deferred === input;
  useEffect(() => {
    if (edit && panel) cropRef.current?.replaceChildren(panel.crop);
  }, [edit, panel, order]);
  const g = layout(spec);
  const names = { flat: t("ბრტყელი", "Flat", "Панель"), arc: t("რკალი", "Arc", "Дуга"), lantern: t("ცილინდრი", "Cylinder", "Цилиндр") };
  const cm = t("სმ", "cm", "см"),
    mm = t("მმ", "mm", "мм");
  const price = settings.prices[spec.style + "-" + spec.height];
  const product = t("ლითოფანი", "Lithophane", "Литофания");
  const size = (g.copies === 3 ? "Ø " : "") + (g.span / 10).toFixed(1) + " × " + spec.height / 10 + " " + cm;
  const quote = price === null ? t("შეთანხმებით", "On request", "По запросу") : price + " ₾";
  const material = t("თეთრი PLA · განათება არ შედის", "White PLA · Light not included", "Белый PLA · Без подсветки");
  const errors: Record<string, string> = {
    photo: t(
      "ატვირთე JPG, PNG ან WebP, მინიმუმ 300 × 300 პიქსელი, 12 მბ-მდე.",
      "Choose a JPG, PNG or WebP, at least 300 × 300 px and up to 12 MB.",
      "Нужен JPG, PNG или WebP от 300 × 300 пикселей, до 12 МБ.",
    ),
    price: t(
      "ფასი შეიცვალა. განაახლე გვერდი და გადაამოწმე.",
      "The price changed. Reload the page to check it.",
      "Цена изменилась. Обновите страницу.",
    ),
    limit: t(
      "შეკვეთების ლიმიტი ამოიწურა. მოგვიანებით სცადე.",
      "Too many submissions. Please try later.",
      "Слишком много заявок. Повторите позже.",
    ),
    flat: t(
      "კადრში დეტალები არ ჩანს. შეცვალე განათება ან ფოტო.",
      "No detail in this crop. Adjust exposure or choose another photo.",
      "На фото нет деталей. Настройте яркость или смените фото.",
    ),
    closed: t("შეკვეთების მიღება დროებით შეჩერებულია.", "Orders are temporarily closed.", "Приём заказов временно закрыт."),
    fields: t("გადაამოწმე შეკვეთის ველები.", "Check the order details.", "Проверьте данные заказа."),
  };
  const notice = error || (panel?.flat ? "flat" : !settings.open ? "closed" : "");
  const alert = notice ? (
    <div className="b-error" role="alert">
      {errors[notice] ??
        t(
          "შეკვეთა ვერ დადასტურდა. ხელახლა სცადე.",
          "Could not confirm the order. Please retry.",
          "Не удалось подтвердить заказ. Повторите попытку.",
        )}
    </div>
  ) : null;
  async function send(data: FormData) {
    if (!ready || !photo?.file || !panel || pending.current || !order) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      data.set("photo", photo.file);
      data.set("tones", new Blob([panel.map]), "tones.bin");
      data.set("locale", locale);
      data.set("spec", JSON.stringify(spec));
      data.set("price", String(price ?? "quote"));
      const res = await fetch("/api/lithophane", { method: "POST", body: data, headers: { "x-pijilo": "lithophane" } });
      const result = await res.json();
      if (!res.ok || !result.reference) throw Error(result.error ?? "save");
      setRef(result.reference);
      scroll(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const summary = (
    <div className="lt-summary">
      <div className="b-line">
        <strong>
          {names[spec.style]} · {size}
        </strong>
        <strong>{quote}</strong>
      </div>
      <small>{material}</small>
      {spec.style === "lantern" && (
        <small>
          {t("ფოტო ცილინდრზე სამჯერ მეორდება.", "The photo repeats three times around the cylinder.", "Фото на цилиндре повторяется трижды.")}
        </small>
      )}
    </div>
  );
  return (
    <div className="b-studio lt-studio" id="studio">
      <nav className="b-top">
        <a href={"/" + locale + "/custom-3d"}>
          <ArrowLeft size={15} /> Personalized 3D
        </a>
        <span>/</span>
        {product}
      </nav>
      <div className="b-shell">
        <div className="b-stage" ref={stage}>
          <div className="b-picture lt-scene" data-lit={lit} data-style={spec.style}>
            {panel ? (
              <Viewer
                panel={panel}
                lit={lit}
                angle={rotation}
                zoom={zoomed ? 1.6 : 1}
                turn={turn}
                label={product + " · " + names[spec.style]}
                fallback={t("ბრტყელი ესკიზი", "Flat preview", "Плоский эскиз")}
              />
            ) : (
              <LoaderCircle className="lt-loader" />
            )}
            <span className="lt-tag">{photo?.file ? size : t("ნიმუში", "Sample", "Пример")}</span>
            <button
              className="lt-zoom"
              type="button"
              aria-pressed={zoomed}
              aria-label={t("გადიდება", "Zoom", "Масштаб")}
              onClick={() => zoom(!zoomed)}
            >
              {zoomed ? <ZoomOut /> : <ZoomIn />}
            </button>
            <div className="lt-controls">
              <button type="button" onClick={() => turn(rotation - 25)} aria-label={t("მარცხნივ", "Rotate left", "Влево")}>
                <RotateCcw />
              </button>
              <button
                type="button"
                onClick={() => {
                  turn(0);
                  zoom(false);
                }}
              >
                <MoveHorizontal />
                {t("მოატრიალე", "Drag to rotate", "Вращайте")}
              </button>
              <button type="button" onClick={() => turn(rotation + 25)} aria-label={t("მარჯვნივ", "Rotate right", "Вправо")}>
                <RotateCw />
              </button>
            </div>
          </div>
          <div className="lt-light">
            <button type="button" aria-pressed={lit} onClick={() => setLit(true)}>
              <Lightbulb />
              {t("განათებით", "Light on", "Со светом")}
            </button>
            <button type="button" aria-pressed={!lit} onClick={() => setLit(false)}>
              <LightbulbOff />
              {t("განათების გარეშე", "Light off", "Без света")}
            </button>
          </div>
          <small className="lt-hint">
            {t(
              "მოდელზე ნაჩვენები განათება მიახლოებითია. რეალური კონტრასტი სინათლის წყაროზეა დამოკიდებული.",
              "Simulated lighting. The contrast of your print will depend on the light behind it.",
              "Подсветка смоделирована. Контраст отпечатка зависит от источника света.",
            )}
          </small>
        </div>
        <div className="b-form" ref={form}>
          {ref ? (
            <div className="b-stack" role="status">
              <CheckCircle2 size={45} />
              <h1>{t("შეკვეთა მიღებულია", "Order received", "Заказ принят")}</h1>
              <div className="b-code">№ {ref}</div>
              {summary}
              <p>
                {t(
                  "ფასსა და დამზადების ვადას ბეჭდვამდე დაგიდასტურებთ.",
                  "We’ll confirm price and timing before printing.",
                  "Согласуем цену и сроки до печати.",
                )}
              </p>
              <button
                className="b-main"
                type="button"
                onClick={() => {
                  setRef("");
                  setOrder(false);
                  setSpec(initial);
                  void upload();
                  scroll();
                }}
              >
                {t("ახალი ლითოფანი", "New lithophane", "Новая литофания")}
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
              approval={t(
                "ფოტოს გამოყენების უფლება მაქვს და ვადასტურებ ლითოფანის ესკიზს და ზომას.",
                "I have permission to use this photo and approve the preview and size.",
                "У меня есть право использовать фото. Подтверждаю эскиз и размер.",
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
                    "ატვირთე ფოტო და ნახე, როგორ გამოჩნდება ის სინათლეზე. ნათელ ადგილებში ფენა თხელია, მუქ ადგილებში კი სქელი.",
                    "Create a portrait revealed by light. Bright areas print thinner, dark areas thicker.",
                    "Загрузите фото и посмотрите его на просвет. Светлые участки печатаются тоньше, тёмные — толще.",
                  )}
                </p>
              </div>
              <div>
                <div
                  className="lt-drop"
                  data-over={hover}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setHover(true);
                  }}
                  onDragLeave={() => setHover(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setHover(false);
                    const file = e.dataTransfer.files[0];
                    if (file) void upload(file);
                  }}
                >
                  <label>
                    <input
                      type="file"
                      name="photo"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void upload(file);
                        e.target.value = "";
                      }}
                    />
                    {loading ? <LoaderCircle className="lt-spin" /> : <ImagePlus />}
                    <span>
                      <strong>
                        {photo?.file ? t("ფოტოს შეცვლა", "Replace photo", "Сменить фото") : t("ატვირთე ფოტო", "Upload photo", "Загрузить фото")}
                      </strong>
                      <small>{photo?.file?.name ?? "JPG, PNG, WebP · " + t("12 მბ-მდე", "up to 12 MB", "до 12 МБ")}</small>
                    </span>
                  </label>
                  {photo?.file && (
                    <button type="button" onClick={() => void upload()} aria-label={t("წაშლა", "Remove", "Удалить")}>
                      <Trash2 size={18} />
                    </button>
                  )}
                </div>
                {photo?.file && panel?.lowResolution && (
                  <small className="lt-warning">
                    {t(
                      "მეტი დეტალისთვის ატვირთე უფრო დიდი ფოტო ან შეამცირე გადიდება.",
                      "Use a larger photo or zoom out for finer detail.",
                      "Для большей детализации загрузите фото крупнее или уменьшите масштаб.",
                    )}
                  </small>
                )}
              </div>
              <fieldset>
                <legend>{t("ფორმა", "Shape", "Форма")}</legend>
                <div className="b-choice lt-shapes">
                  {styles.map((style) => (
                    <button
                      key={style}
                      type="button"
                      data-style={style}
                      aria-pressed={style === spec.style}
                      onClick={() => {
                        setSpec({ ...spec, style });
                        turn(style === "flat" ? 0 : -12);
                        zoom(false);
                      }}
                    >
                      <Shape style={style} />
                      {names[style]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>{t("სიმაღლე", "Height", "Высота")}</legend>
                <div className="b-choice lt-heights">
                  {heights.map((height) => (
                    <button
                      type="button"
                      key={height}
                      data-height={height}
                      aria-pressed={height === spec.height}
                      onClick={() => setSpec({ ...spec, height })}
                    >
                      {height / 10} {cm}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="lt-edit">
                <button className="lt-edit-toggle" type="button" aria-expanded={edit} onClick={() => setEdit(!edit)}>
                  <SlidersHorizontal size={17} />
                  {t("კადრი და ტონები", "Crop & tones", "Кадр и тон")}
                  <ChevronDown size={18} />
                </button>
                {edit && (
                  <div className="lt-adjust">
                    <div className="lt-adjust-top">
                      <div
                        className="lt-crop"
                        style={{ aspectRatio: g.cols + "/" + g.rows }}
                        ref={cropRef}
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          drag.current = { x: e.clientX, y: e.clientY, px: pose.x, py: pose.y };
                        }}
                        onPointerMove={(e) => {
                          const d = drag.current;
                          if (!d || !panel) return;
                          const clamp = (v: number) => Math.round(Math.min(100, Math.max(-100, v)));
                          setPose({
                            ...pose,
                            x: panel.dx ? clamp(d.px + (200 * (e.clientX - d.x) * g.cols) / (e.currentTarget.clientWidth * panel.dx)) : 0,
                            y: panel.dy ? clamp(d.py + (200 * (e.clientY - d.y) * g.rows) / (e.currentTarget.clientHeight * panel.dy)) : 0,
                          });
                        }}
                        onLostPointerCapture={() => {
                          drag.current = null;
                        }}
                      />
                      <div>
                        <strong>{t("ფოტოს მორგება", "Fit photo", "Кадрирование")}</strong>
                        <small>
                          {t(
                            "გაადიდე და გადაადგილე ფოტო ჩარჩოში.",
                            "Zoom in and drag the photo to position it.",
                            "Увеличьте и перемещайте фото в рамке.",
                          )}
                        </small>
                        <button type="button" onClick={() => setPose({ ...centre, angle: (pose.angle + 90) % 360 })}>
                          <RotateCw size={16} />
                          90°
                        </button>
                        <button type="button" onClick={reset}>
                          <RotateCcw size={16} />
                          {t("აღდგენა", "Reset", "Сброс")}
                        </button>
                      </div>
                    </div>
                    <div className="b-choice lt-aspects">
                      {(["portrait", "square", "landscape"] as const).map((aspect) => (
                        <button
                          key={aspect}
                          type="button"
                          data-aspect={aspect}
                          aria-pressed={spec.aspect === aspect}
                          onClick={() => {
                            setSpec({ ...spec, aspect });
                            setPose({ ...centre, angle: pose.angle });
                          }}
                        >
                          {aspect === "portrait" ? "4 : 5" : aspect === "square" ? "1 : 1" : "5 : 4"}
                        </button>
                      ))}
                    </div>
                    <Range
                      name="zoom"
                      title={t("მასშტაბი", "Zoom", "Масштаб")}
                      min={100}
                      max={300}
                      value={pose.zoom}
                      unit="%"
                      onChange={(zoom) => setPose({ ...pose, zoom })}
                    />
                    {panel && panel.dx > 1 && (
                      <Range
                        name="x"
                        title={t("მარცხნივ / მარჯვნივ", "Horizontal", "По горизонтали")}
                        min={-100}
                        max={100}
                        value={pose.x}
                        onChange={(x) => setPose({ ...pose, x })}
                      />
                    )}
                    {panel && panel.dy > 1 && (
                      <Range
                        name="y"
                        title={t("ზემოთ / ქვემოთ", "Vertical", "По вертикали")}
                        min={-100}
                        max={100}
                        value={pose.y}
                        onChange={(y) => setPose({ ...pose, y })}
                      />
                    )}
                    <label className="lt-auto">
                      <input type="checkbox" checked={tone.auto} onChange={(e) => setTone({ ...tone, auto: e.target.checked })} />
                      {t("ტონების ავტომატური გასწორება", "Auto levels", "Автокоррекция")}
                    </label>
                    <Range
                      name="exposure"
                      title={t("სიკაშკაშე", "Brightness", "Яркость")}
                      min={-35}
                      max={35}
                      value={tone.exposure}
                      onChange={(exposure) => setTone({ ...tone, exposure })}
                    />
                    <Range
                      name="contrast"
                      title={t("კონტრასტი", "Contrast", "Контраст")}
                      min={-55}
                      max={55}
                      value={tone.contrast}
                      onChange={(contrast) => setTone({ ...tone, contrast })}
                    />
                    <Range
                      name="detail"
                      title={t("სიმკვეთრე", "Sharpness", "Резкость")}
                      min={0}
                      max={100}
                      value={tone.detail}
                      onChange={(detail) => setTone({ ...tone, detail })}
                    />
                    <fieldset>
                      <legend>{t("ჩარჩო", "Frame", "Рамка")}</legend>
                      <div className="b-choice">
                        {([3, 5] as const).map((frame) => (
                          <button
                            key={frame}
                            type="button"
                            data-frame={frame}
                            aria-pressed={spec.frame === frame}
                            onClick={() => setSpec({ ...spec, frame })}
                          >
                            {frame} {mm}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    <label className="lt-select">
                      {t("ფენის სისქე", "Thickness range", "Толщина рельефа")}
                      <select name="range" value={spec.range} onChange={(e) => setSpec({ ...spec, range: e.target.value as Spec["range"] })}>
                        {(["soft", "classic", "deep"] as const).map((k) => (
                          <option key={k} value={k}>
                            {k === "soft"
                              ? t("ღია", "Light", "Светлая")
                              : k === "classic"
                                ? t("კლასიკური", "Classic", "Обычная")
                                : t("მუქი", "Deep", "Тёмная")}{" "}
                            · {ranges[k].join("–")} {mm}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="lt-done"
                      onClick={() => {
                        setEdit(false);
                        scroll();
                      }}
                    >
                      {t("ნახე შედეგი", "Review design", "Посмотреть результат")} <ArrowRight size={15} />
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
                  setLit(true);
                  turn(0);
                  zoom(false);
                  scroll(true);
                }}
              >
                {t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу")}
                <ArrowRight />
              </button>
              <a className="b-caption" href={"/" + locale + "/info/privacy"} target="_blank" rel="noreferrer">
                <LockKeyhole size={15} />
                {t(
                  "ფოტო იგზავნება მხოლოდ შეკვეთისას.",
                  "Your photo stays in this browser until you order.",
                  "Фото отправляется только при заказе.",
                )}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

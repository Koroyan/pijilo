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
import { defaults, layout, ranges, aspects, priceFor, readSpec, lockedWidth, cleanCaption, type Spec } from "@/lib/lithophane/engine";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { loadPhoto, processPhoto, centre, captionFonts, captionFamily, captionPlaces, loadCaptionFont, type Photo, type CaptionFont, type Caption } from "./photo";
import type { Tint } from "./Viewer";
import { Options, styleSpec, cutName } from "./Options";
import { joint } from "@/lib/lithophane/solids";
import { Range } from "./Controls";

const Viewer = dynamic(() => import("./Viewer"), { ssr: false, loading: () => <LoaderCircle className="lt-loader" /> });
type Slot = { photo?: Photo; pose: typeof centre; tone: typeof defaults };
const empty: Slot = { pose: centre, tone: defaults };
const globeStart = styleSpec("globe", 120);
type Config = { prices: Record<string, number | null>; open: boolean; delivery: { regions: number; tbilisi: number } };
/** Studio preset: a flat photo ornament with a hanging hole. */
export type Preset = "ornament";
const presetStart: Record<Preset, Spec> = {
  ornament: { style: "flat", height: 70, aspect: "square", frame: 3, range: "classic", shape: "circle", width: 70, hole: 4, edge: 3, hanger: "center" },
};
export function LithophaneStudio({ locale, settings, preset, nameLink }: { locale: Locale; settings: Config; preset?: Preset; nameLink?: string }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const initial = (preset && readSpec(presetStart[preset])) || globeStart;
  const [spec, setSpec] = useState<Spec>(initial);
  const [caption, setCaption] = useState("");
  const captionText = caption.replace(/\s+/g, " ").trim();
  const [captionFont, setCaptionFont] = useState<CaptionFont>("sans");
  const [captionPlace, setCaptionPlace] = useState<Caption["place"]>("bottom");
  // Bumped when a caption face finishes loading, so the relief is drawn again with it.
  const [fonts, setFonts] = useState(0);
  const [tint, setTint] = useState<Tint>("warm");
  const [sample, setSample] = useState<Photo>();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [current, choose] = useState(0);
  const g = layout(spec);
  const active = Math.min(g.images - 1, current);
  const selected = slots[active] ?? empty;
  const { pose, tone } = selected;
  const photo = selected.photo ?? sample;
  const update = (slot: Slot) =>
    setSlots((prev) => {
      const next = prev.slice();
      next[active] = slot;
      return next;
    });
  const setPose = (pose: typeof centre) => update({ ...selected, pose });
  const setTone = (tone: typeof defaults) => update({ ...selected, tone });
  const filled = slots.slice(0, g.images).filter((s) => s?.photo?.file).length;
  function select(i: number) {
    choose(i);
    turn((-360 * i) / g.copies);
    zoom(false);
    setError("");
  }
  const designs = useRef<Partial<Record<Spec["style"], Spec>>>({});
  function change(next: Spec) {
    if (spec.style !== next.style) {
      designs.current[spec.style] = spec;
      next = designs.current[next.style] ?? next;
    }
    const valid = readSpec(next);
    if (!valid) return;
    const ng = layout(valid);
    if (spec.style !== valid.style || ng.images !== g.images || ng.copies !== g.copies) {
      ++serial.current;
      setLoading(false);
      choose(0);
      turn(valid.style === "arc" ? -12 : 0);
      zoom(false);
      setError("");
    }
    if (ng.faceted !== g.faceted && ng.images === g.images) turn((-360 * active) / ng.copies + (ng.faceted ? 16 : 0));
    setSpec(valid);
  }
  const [loading, setLoading] = useState(true);
  const [lit, setLit] = useState(true);
  const [rotation, turn] = useState(0);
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
    update({ ...selected, pose: centre, tone: defaults });
    select(active);
    setLit(true);
  }
  async function upload(files: File[]) {
    if (!files.length) return;
    if (files.length > g.images) {
      setError("many");
      return;
    }
    const key = ++serial.current;
    setLoading(true);
    setError("");
    try {
      const fresh: Slot[] = [];
      for (const f of files) fresh.push({ ...empty, photo: await loadPhoto(f) });
      if (key !== serial.current) return;
      const first = files.length === g.images ? 0 : active;
      setSlots((prev) => {
        const next = prev.slice();
        fresh.forEach((slot, i) => {
          next[(i + first) % g.images] = slot;
        });
        return next;
      });
      select(first);
      setLit(true);
      setEdit(true);
    } catch {
      if (key === serial.current) setError("photo");
    } finally {
      if (key === serial.current) setLoading(false);
    }
  }
  useEffect(() => {
    let live = true;
    void loadPhoto()
      .then((p) => {
        if (live) setSample(p);
      })
      .catch(() => {
        if (live) setError("photo");
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      serial.current++;
    };
  }, []);
  const places = captionPlaces(g);
  const place = places.includes(captionPlace) ? captionPlace : "bottom";
  const label = useMemo<Caption | undefined>(
    () => (captionText ? { text: captionText, font: captionFont, place } : undefined),
    [captionText, captionFont, place],
  );
  useEffect(() => {
    if (!captionText) return;
    let live = true;
    void loadCaptionFont(captionFont, captionText)
      .then(() => {
        if (live) setFonts((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [captionFont, captionText]);
  const input = useMemo(() => ({ slots, sample, spec, active, label, fonts }), [slots, sample, spec, active, label, fonts]);
  const deferred = useDeferredValue(input);
  const panel = useMemo(() => {
    const { slots, sample, spec, active, label, fonts } = deferred;
    const g = layout(spec);
    const sources = Array.from({ length: g.images }, (_, i) => slots[i] ?? empty);
    if (!sample && sources.some((s) => !s.photo)) return null;
    // A lamp with several photos carries the caption on the first one.
    const parts = sources.map((s, i) => processPhoto((s.photo ?? sample)!, spec, s.pose, s.tone, i ? undefined : label, fonts));
    const focus = parts[active];
    if (g.images === 1) return focus;
    const map = new Uint8Array(g.cols * g.rows * g.images);
    const field = new Float32Array((g.nx + 1) * (g.ny + 1) * g.images);
    parts.forEach((p, i) => {
      map.set(p.map, p.map.length * i);
      field.set(p.field, p.field.length * i);
    });
    return { ...focus, field, map, flat: parts.some((p, i) => !!sources[i].photo && p.flat) };
  }, [deferred]);
  const ready = filled === g.images && !!panel && !panel.flat && !loading && deferred === input;
  useEffect(() => {
    if (edit && panel) cropRef.current?.replaceChildren(panel.crop);
  }, [edit, panel, order]);
  const names = {
    flat: t("ბრტყელი", "Flat", "Панель"),
    arc: t("რკალი", "Arc", "Дуга"),
    lantern: t("ცილინდრი", "Cylinder", "Цилиндр"),
    globe: t("სფერო", "Globe", "Сфера"),
  };
  const mm = t("მმ", "mm", "мм");
  const price = priceFor(settings.prices, spec);
  const product =
    preset === "ornament"
      ? t("საახალწლო სათამაშო ფოტოთი", "Photo Christmas ornament", "Ёлочная игрушка с фото")
      : t("ლითოფანი", "Lithophane", "Литофания");
  const size = (g.base ? "Ø " + g.height : (g.copies > 1 ? "Ø " : "") + Number(g.span.toFixed(1)) + " × " + spec.height) + " " + mm;
  const quote = price === null ? t("შეთანხმებით", "On request", "По запросу") : price + " ₾";
  const material = g.base
    ? t("თეთრი PLA · ხის LED სადგამი", "White PLA · Wooden LED base", "Белый PLA · Деревянная LED-подставка")
    : t("თეთრი PLA · განათება არ შედის", "White PLA · Light not included", "Белый PLA · Без подсветки");
  const errors: Record<string, string> = {
    many: t("არჩეულ სექციებზე მეტი ფოტოა. შეამცირე რაოდენობა.", "Too many photos for the selected panels.", "Фотографий больше, чем секций."),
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
      for (const slot of slots.slice(0, g.images)) data.append("photo", slot.photo!.file!);
      data.set("tones", new Blob([panel.map]), "tones.bin");
      data.set("locale", locale);
      data.set("spec", JSON.stringify(spec));
      data.set("price", String(price ?? "quote"));
      if (preset) data.set("preset", preset);
      if (captionText) {
        data.set("caption", captionText);
        data.set("caption_font", captionFont);
        data.set("caption_place", place);
      }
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
      {spec.style === "flat" && (
        <small>
          {cutName(t, g.shape)}
          {g.hole
            ? " · " +
              t("ხვრელი", "Hole", "Отверстие") +
              " Ø " +
              g.hole +
              " " +
              mm +
              " · " +
              t("კიდე", "Edge", "Край") +
              " " +
              spec.edge +
              " " +
              mm
            : ""}
        </small>
      )}
      {g.copies > 1 && (
        <small>
          {g.faceted ? t("წახნაგებიანი · ", "Faceted · ", "Гранёный · ") : ""}
          {g.copies} {t("სექცია", "panels", "секц.")} · {g.images} {t("ფოტო", "photo(s)", "фото")}
        </small>
      )}
      {g.base && (
        <>
          <small>
            {g.base.wood === "oak" ? t("მუხა", "Oak", "Дуб") : t("კაკალი", "Walnut", "Орех")} Ø {g.base.stand} × {g.base.rise} {mm} · LED Ø{" "}
            {g.base.opening} {mm}
          </small>
          <small>
            {t("სრული სიმაღლე", "Assembled height", "Общая высота")} ≈ {joint(g).assembled.toFixed(1)} {mm}
          </small>
        </>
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
          <div className="b-picture lt-scene" data-lit={lit} data-tint={tint} data-style={spec.style}>
            {panel ? (
              <Viewer
                panel={panel}
                lit={lit}
                angle={rotation}
                zoom={zoomed ? 1.6 : 1}
                turn={turn}
                tint={tint}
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
            <button
              type="button"
              aria-pressed={lit && tint === "warm"}
              onClick={() => {
                setLit(true);
                setTint("warm");
              }}
            >
              <Lightbulb />
              {t("თბილი შუქი", "Warm light", "Тёплый свет")}
            </button>
            <button
              type="button"
              data-tint="white"
              aria-pressed={lit && tint === "white"}
              onClick={() => {
                setLit(true);
                setTint("white");
              }}
            >
              <Lightbulb />
              {t("თეთრი შუქი", "White light", "Белый свет")}
            </button>
            <button type="button" aria-pressed={!lit} onClick={() => setLit(false)}>
              <LightbulbOff />
              {t("გამორთული", "Light off", "Без света")}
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
                  designs.current = {};
                  setSpec(initial);
                  setCaption("");
                  setSlots([]);
                  choose(0);
                  turn(0);
                  setEdit(false);
                  zoom(false);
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
                  {preset === "ornament"
                    ? t(
                        "ფოტო, რომელიც ნაძვის ხის შუქზე ან ფანჯარასთან გამოჩნდება. თეთრი PLA, ხვრელი ლენტისთვის და წარწერა, თუ გინდა.",
                        "A photo that appears against the tree lights or a window. White PLA, a hole for the ribbon and an optional caption.",
                        "Фото, которое проявляется на свету ёлки или окна. Белый PLA, отверстие для ленты и подпись по желанию.",
                      )
                    : t(
                        "ატვირთე ფოტო და ნახე, როგორ გამოჩნდება ის სინათლეზე. ნათელ ადგილებში ფენა თხელია, მუქ ადგილებში კი სქელი.",
                        "Create a portrait revealed by light. Bright areas print thinner, dark areas thicker.",
                        "Загрузите фото и посмотрите его на просвет. Светлые участки печатаются тоньше, тёмные — толще.",
                      )}
                </p>
              </div>
              {nameLink && (
                <div className="b-choice mk-modes">
                  <a href={nameLink}>{t("სახელით", "With a name", "С именем")}</a>
                  <button type="button" aria-pressed>
                    {t("ფოტოთი (ლითოფანი)", "With a photo (lithophane)", "С фото (литофания)")}
                  </button>
                </div>
              )}
              <Options spec={spec} change={change} names={names} t={t} only={preset ? ["flat"] : undefined}>
                {g.images > 1 && (
                  <fieldset>
                    <legend>
                      {t("ფოტოები", "Photos", "Фотографии")} · {filled}/{g.images}
                    </legend>
                    <div className="lt-panels">
                      {Array.from({ length: g.images }, (_, i) => (
                        <button
                          key={i}
                          disabled={loading}
                          data-slot={i}
                          type="button"
                          aria-pressed={active === i}
                          style={slots[i]?.photo ? { backgroundImage: "url(" + slots[i].photo!.thumbnail + ")" } : undefined}
                          aria-label={t("სექცია", "Panel", "Секция") + " " + (i + 1)}
                          onClick={() => select(i)}
                        >
                          {!slots[i]?.photo && <ImagePlus size={20} />}
                          <span>{i + 1}</span>
                        </button>
                      ))}
                    </div>
                    <small>
                      {t(
                        "აირჩიე სექცია ან ატვირთე ყველა ფოტო ერთად. ცარიელ ადგილებში ნიმუში ჩანს.",
                        "Pick a panel or upload all photos together. Empty panels show a sample.",
                        "Выберите секцию или загрузите все фото сразу. В пустых секциях показан пример.",
                      )}
                    </small>
                  </fieldset>
                )}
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
                      void upload(Array.from(e.dataTransfer.files));
                    }}
                  >
                    <label>
                      <input
                        type="file"
                        name="photo"
                        multiple={g.images > 1}
                        disabled={loading}
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          void upload(Array.from(e.target.files ?? []));
                          e.target.value = "";
                        }}
                      />
                      {loading ? <LoaderCircle className="lt-spin" /> : <ImagePlus />}
                      <span>
                        <strong>
                          {g.images > 1 ? "#" + (active + 1) + " · " : ""}
                          {photo?.file
                            ? t("ფოტოს შეცვლა", "Replace photo", "Сменить фото")
                            : t("ატვირთე ფოტო", "Upload photo", "Загрузить фото")}
                        </strong>
                        <small>{photo?.file?.name ?? "JPG, PNG, WebP · " + t("12 მბ-მდე", "up to 12 MB", "до 12 МБ")}</small>
                      </span>
                    </label>
                    {photo?.file && (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => {
                          update(empty);
                          setError("");
                          setEdit(false);
                        }}
                        aria-label={t("წაშლა", "Remove", "Удалить")}
                      >
                        <Trash2 size={18} />
                      </button>
                    )}
                  </div>
                  <div className="lt-caption">
                    <label>
                      <span>
                        {t("წარწერა (სურვილისამებრ)", "Caption (optional)", "Подпись (необязательно)")}
                        <small>{Array.from(caption).length}/24</small>
                      </span>
                      <input
                        name="caption"
                        value={caption}
                        maxLength={24}
                        spellCheck={false}
                        placeholder={t("ნინო და გიორგი · 2027", "Emma & Jack · 2027", "Анна и Иван · 2027")}
                        onChange={(e) => setCaption(cleanCaption(e.target.value))}
                      />
                    </label>
                    {captionText && (
                      <>
                        <div className="b-choice lt-caption-fonts" role="group" aria-label={t("შრიფტი", "Font", "Шрифт")}>
                          {captionFonts.map((font) => (
                            <button key={font} type="button" aria-pressed={captionFont === font} onClick={() => setCaptionFont(font)}>
                              <b style={{ fontFamily: '"' + captionFamily(font) + '", sans-serif' }}>{font === "script" ? "Aa" : "აა"}</b>
                              {font === "sans"
                                ? t("თანამედროვე", "Modern", "Современный")
                                : font === "serif"
                                  ? t("კლასიკური", "Classic", "Классический")
                                  : t("ხელნაწერი", "Script", "Рукописный")}
                            </button>
                          ))}
                        </div>
                        {places.length > 1 && (
                          <div className="b-choice lt-caption-place" role="group" aria-label={t("ადგილი", "Position", "Положение")}>
                            {places.map((p) => (
                              <button key={p} type="button" aria-pressed={place === p} onClick={() => setCaptionPlace(p)}>
                                {p === "bottom" ? t("ქვემოთ", "Bottom", "Снизу") : t("ზემოთ", "Top", "Сверху")}
                              </button>
                            ))}
                          </div>
                        )}
                        <small>
                          {g.images > 1
                            ? t("წარწერა პირველ ფოტოზე ჩაიჭრება.", "The caption goes on the first photo.", "Подпись будет на первом фото.")
                            : captionFont === "script"
                              ? t(
                                  "ხელნაწერი შრიფტი ლათინურ და რუსულ ასოებზეა. ქართული ტექსტი კლასიკურით ჩაიწერება.",
                                  "Script applies to Latin and Cyrillic letters; Georgian uses the classic face.",
                                  "Рукописный шрифт для латиницы и кириллицы; грузинский текст будет классическим.",
                                )
                              : t("წარწერა სინათლეზე მუქად გამოჩნდება.", "The caption shows dark against the light.", "Подпись видна тёмной на просвет.")}
                        </small>
                      </>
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
              </Options>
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
                    {!g.base && g.copies === 1 && !lockedWidth(g.shape) && (
                      <div className="b-choice lt-aspects">
                        {(["portrait", "square", "landscape"] as const).map((aspect) => (
                          <button
                            key={aspect}
                            type="button"
                            data-aspect={aspect}
                            aria-pressed={g.width === Math.round(spec.height * aspects[aspect])}
                            disabled={spec.height * aspects[aspect] > 210 || spec.height * aspects[aspect] < (spec.style === "arc" ? 45 : 28)}
                            onClick={() => {
                              change({ ...spec, aspect, width: Math.round(spec.height * aspects[aspect]) });
                              setPose({ ...centre, angle: pose.angle });
                            }}
                          >
                            {aspect === "portrait" ? "4 : 5" : aspect === "square" ? "1 : 1" : "5 : 4"}
                          </button>
                        ))}
                      </div>
                    )}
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

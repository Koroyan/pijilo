"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowLeftRight, CheckCircle2, ImagePlus, LoaderCircle, LockKeyhole, RotateCcw, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { dualDefaults, dualWidths, dualPitches, dualLayout, priceFor, type DualSpec } from "@/lib/print-lab/model";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { Range } from "../lithophane/Controls";
import { loadPicture, dualCrop, dualMesh, drawDual, square, poseCentre, samplePoses, type Picture, type Pose } from "./render";
import { AdminFiles, errorText, postOrder, type Config } from "./shared";

type Side = { photo?: Picture; pose: Pose };
const fresh = (): [Side, Side] => [{ pose: samplePoses[0] }, { pose: samplePoses[1] }];

export function DualStudio({ locale, settings, admin }: { locale: Locale; settings: Config; admin: boolean }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const mm = t("მმ", "mm", "мм");
  const [sample, setSample] = useState<Picture>();
  const [sides, setSides] = useState<[Side, Side]>(fresh);
  const [spec, setSpec] = useState<DualSpec>(dualDefaults);
  const [angle, setAngle] = useState(-45);
  const [near, setNear] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState("");
  const [height, setHeight] = useState(1440);
  const serial = useRef(0);
  const pending = useRef(false);
  const screen = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const pickers = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];
  const holders = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const drag = useRef<{ side: number; x: number; y: number; pose: Pose } | null>(null);
  const swipe = useRef<{ x: number; angle: number } | null>(null);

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

  const pictures = sides.map((s) => s.photo ?? sample) as [Picture | undefined, Picture | undefined];
  const scene = useMemo(() => {
    if (!pictures[0] || !pictures[1]) return null;
    const crops = [dualCrop(pictures[0], sides[0].pose), dualCrop(pictures[1], sides[1].pose)] as [HTMLCanvasElement, HTMLCanvasElement];
    return { crops, ...dualMesh(spec, crops) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sides, sample, spec]);

  useEffect(() => {
    scene?.crops.forEach((crop, i) => holders[i].current?.replaceChildren(crop));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, order, ref]);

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

  useEffect(() => {
    const c = screen.current;
    if (!c || !scene) return;
    if (c.height !== height) c.height = height;
    drawDual(c.getContext("2d")!, scene.mesh, angle, near);
  }, [scene, angle, near, height]);

  const g = dualLayout(spec);
  const filled = sides.filter((s) => s.photo?.file).length;
  const blank = !!scene && scene.blank.some(Boolean);
  const ready = filled === 2 && !!scene && !blank && !loading;
  const price = priceFor(settings.prices, spec);
  const quote = price === null ? t("შეთანხმებით", "On request", "По запросу") : price + " ₾";
  const product = t("ორი პორტრეტი", "Dual Portrait", "Двойной портрет");
  const size = g.w + " × " + Math.round(g.h) + " " + mm;
  const view = angle < -32 ? t("მარცხენა ხედი · A", "Left view · A", "Вид слева · A") : angle > 32 ? t("მარჯვენა ხედი · B", "Right view · B", "Вид справа · B") : t("ორივე ფოტო", "Both photos", "Оба фото");

  function scroll(toForm = false) {
    requestAnimationFrame(() => (toForm ? form : stage).current?.scrollIntoView({ block: "start" }));
  }
  function setPose(i: number, pose: Pose) {
    setSides((prev) => {
      const next = prev.slice() as [Side, Side];
      next[i] = { ...next[i], pose };
      return next;
    });
    setAngle(i ? 45 : -45);
  }
  async function upload(i: number, file?: File) {
    if (!file) return;
    const key = ++serial.current;
    setLoading(true);
    setError("");
    try {
      const photo = await loadPicture(file);
      if (key !== serial.current) return;
      setSides((prev) => {
        const next = prev.slice() as [Side, Side];
        next[i] = { photo, pose: poseCentre };
        return next;
      });
      setAngle(i ? 45 : -45);
    } catch {
      if (key === serial.current) setError("photo");
    } finally {
      if (key === serial.current) setLoading(false);
    }
  }
  function field() {
    if (!scene) return null;
    const { left, right } = scene.mesh;
    const all = new Float32Array(left.length * 2);
    all.set(left);
    all.set(right, left.length);
    return new Blob([all.buffer]);
  }
  function filesForm() {
    const data = field();
    if (!data) return null;
    const f = new FormData();
    f.set("spec", JSON.stringify(spec));
    f.set("field", data, "field.bin");
    return f;
  }
  async function send(data: FormData) {
    const bin = field();
    if (!ready || !bin || pending.current || !order) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      for (const s of sides) data.append("photo", s.photo!.file!);
      data.set("field", bin, "field.bin");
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

  const notice = error || (blank ? "flat" : !settings.open ? "closed" : "");
  const alert = notice ? (
    <div className="b-error" role="alert">
      {errorText(t, notice)}
    </div>
  ) : null;
  const summary = (
    <div className="lt-summary">
      <div className="b-line">
        <strong>
          {product} · {size}
        </strong>
        <strong>{quote}</strong>
      </div>
      <small>{t("შავ-თეთრი პანელი · სადგამის გარეშე", "Black and white panel · Stand not included", "Чёрно-белое панно · Без подставки")}</small>
      {admin && <small>
        {g.n} {t("წიბო", "ridges", "рёбер")} · {t("ბიჯი", "pitch", "шаг")} {g.step} {mm} · {t("სისქე", "thickness", "толщина")} {(g.base + g.depth).toFixed(1)} {mm}
      </small>}
    </div>
  );

  const slot = (i: 0 | 1) => {
    const s = sides[i],
      letter = i ? "B" : "A";
    const pic = pictures[i];
    return (
      <div className="pl-slot" key={i}>
        <div
          className="pl-crop"
          ref={holders[i]}
          tabIndex={0}
          aria-label={t("კადრი", "Crop", "Кадр") + " " + letter}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { side: i, x: e.clientX, y: e.clientY, pose: s.pose };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.side !== i || !pic) return;
            const sq = square(pic, d.pose);
            const f = sq.view / Math.max(1, e.currentTarget.clientWidth);
            setPose(i, { ...d.pose, x: (sq.cx - (e.clientX - d.x) * f) / sq.iw, y: (sq.cy - (e.clientY - d.y) * f) / sq.ih });
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onKeyDown={(e) => {
            const k = ({ ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, number[]>)[e.key];
            if (!k || !pic) return;
            e.preventDefault();
            const sq = square(pic, s.pose);
            setPose(i, { ...s.pose, x: (sq.cx + k[0] * sq.view * 0.04) / sq.iw, y: (sq.cy + k[1] * sq.view * 0.04) / sq.ih });
          }}
        />
        <span className="pl-letter">{letter}</span>
        <label className="pl-zoom">
          <ZoomOut size={15} aria-hidden />
          <input
            type="range"
            min={100}
            max={400}
            value={s.pose.zoom}
            aria-label={t("მასშტაბი", "Zoom", "Масштаб") + " " + letter}
            onChange={(e) => setPose(i, { ...s.pose, zoom: e.currentTarget.valueAsNumber })}
          />
          <ZoomIn size={15} aria-hidden />
        </label>
        <div className="pl-upload">
          <label>
            <input
              ref={pickers[i]}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={loading}
              onChange={(e) => {
                void upload(i, e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {loading ? <LoaderCircle className="lt-spin" size={17} /> : <ImagePlus size={17} />}
            {s.photo?.file ? t("შეცვლა", "Replace", "Сменить") : t("ატვირთე", "Upload", "Загрузить") + " " + letter}
          </label>
          {s.photo?.file && (
            <button
              type="button"
              aria-label={t("წაშლა", "Remove", "Удалить") + " " + letter}
              onClick={() => {
                setSides((prev) => {
                  const next = prev.slice() as [Side, Side];
                  next[i] = { pose: samplePoses[i] };
                  return next;
                });
                setError("");
              }}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>
    );
  };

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
          <div className="b-picture pl-scene" data-near={near}>
            <canvas
              ref={screen}
              width={1440}
              height={height}
              role="img"
              aria-label={product + " · " + view}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                swipe.current = { x: e.clientX, angle };
              }}
              onPointerMove={(e) => {
                const s = swipe.current;
                if (s) setAngle(Math.round(Math.max(-45, Math.min(45, s.angle + (140 * (e.clientX - s.x)) / e.currentTarget.clientWidth))));
              }}
              onLostPointerCapture={() => {
                swipe.current = null;
              }}
            />
            {!scene && <LoaderCircle className="lt-loader" />}
            <span className="lt-tag">{view}</span>
            <span className="pl-degrees">{(angle > 0 ? "+" : angle < 0 ? "−" : "") + Math.abs(angle)}°</span>
            <div className="lt-controls">
              <button type="button" aria-pressed={!near} onClick={() => setNear(false)}>
                {t("შორიდან", "From afar", "Издали")}
              </button>
              <button type="button" aria-pressed={near} onClick={() => setNear(true)}>
                {t("ახლოდან", "Close-up", "Вблизи")}
              </button>
            </div>
          </div>
          <input
            className="pl-angle"
            type="range"
            min={-45}
            max={45}
            value={angle}
            aria-label={t("ხედვის კუთხე", "Viewing angle", "Угол обзора")}
            onChange={(e) => setAngle(e.currentTarget.valueAsNumber)}
          />
          <div className="lt-light pl-views">
            {[
              [-45, t("მარცხნიდან · A", "Left · A", "Слева · A")],
              [0, t("პირდაპირ", "Straight", "Прямо")],
              [45, t("მარჯვნიდან · B", "Right · B", "Справа · B")],
            ].map(([a, label]) => (
              <button key={a} type="button" aria-pressed={angle === a} onClick={() => setAngle(a as number)}>
                {label}
              </button>
            ))}
          </div>
          <small className="lt-hint">
            {t(
              "გადაატარე თითი პანელს ან აირჩიე ხედვის კუთხე. პანელის ზოლები ახლოდან ჩანს.",
              "Swipe the panel or choose an angle. The fine ridges are visible up close.",
              "Проведите по панно или выберите угол обзора. Вблизи видны тонкие рёбра.",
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
              <p>{t("დაგიკავშირდებით ფასისა და ვადის დასადასტურებლად.", "We’ll contact you to confirm the price and timing.", "Мы свяжемся с вами, чтобы подтвердить цену и сроки.")}</p>
              <button
                className="b-main"
                type="button"
                onClick={() => {
                  setRef("");
                  setOrder(false);
                  setSides(fresh());
                  setSpec(dualDefaults);
                  setAngle(-45);
                  scroll();
                }}
              >
                {t("ახალი პანელი", "New panel", "Новая панель")}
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
                "ორივე ფოტოს გამოყენების უფლება მაქვს და ვადასტურებ ესკიზს და ზომას.",
                "I have permission to use both photos and approve the preview and size.",
                "У меня есть право использовать оба фото. Подтверждаю эскиз и размер.",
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
                    "ატვირთე ორი მკაფიო ფოტო. მარცხნიდან პირველი გამოჩნდება, მარჯვნიდან კი მეორე.",
                    "Upload two clear photos. View the first from the left and the second from the right.",
                    "Загрузите два чётких фото. Слева будет видно первое, а справа — второе.",
                  )}
                </p>
              </div>
              <fieldset>
                <legend className="b-label">
                  {t("ფოტოები", "Photos", "Фотографии")} · {filled}/2
                  <button
                    type="button"
                    className="pl-swap"
                    disabled={loading}
                    onClick={() => setSides(([a, b]) => [b, a])}
                    title={t("ფოტოების ადგილების გაცვლა", "Swap photos", "Поменять фото местами")}
                  >
                    A <ArrowLeftRight size={14} /> B
                  </button>
                </legend>
                <div className="pl-pair">{[slot(0), slot(1)]}</div>
                <small>
                  {t(
                    "გადაადგილე ფოტო თითით ან მაუსით. სახე კადრის ცენტრში მოათავსე. ცარიელ ადგილას ნიმუში ჩანს.",
                    "Drag to position each face in the middle of its square. Empty slots show a sample.",
                    "Перетащите фото так, чтобы лицо было в центре. В пустых ячейках показан пример.",
                  )}
                </small>
              </fieldset>
              <Range
                name="contrast"
                title={t("კონტრასტი", "Contrast", "Контраст")}
                min={-30}
                max={75}
                value={spec.contrast}
                onChange={(contrast) => setSpec({ ...spec, contrast })}
              />
              <fieldset>
                <legend>{t("პანელის ზომა", "Panel size", "Размер панели")}</legend>
                <div className="b-choice pl-sizes">
                  {dualWidths.map((w) => (
                    <button key={w} type="button" aria-pressed={spec.width === w} onClick={() => setSpec({ ...spec, width: w })}>
                      <span>
                        {w} × {Math.round((w * 17) / 24)}
                      </span>
                      <small>
                        {mm}
                        {w === 96 ? " · " + t("მინი", "mini", "мини") : ""}
                      </small>
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>{t("ტექსტურა", "Texture", "Фактура")}</legend>
                <div className="b-choice pl-sizes">
                  {dualPitches.map((p) => (
                    <button key={p} type="button" aria-pressed={spec.pitch === p} onClick={() => setSpec({ ...spec, pitch: p })}>
                      <span>{p === 3.2 ? t("გამოკვეთილი", "Bold", "Выраженная") : t("დახვეწილი", "Fine", "Тонкая")}</span>
                      {admin && <small>{p} {mm} · {Math.round(spec.width / p)} {t("წიბო", "ridges", "рёбер")}</small>}
                    </button>
                  ))}
                </div>
              </fieldset>
              {summary}
              {alert}
              <button
                type="button"
                className="b-main"
                disabled={loading || !settings.open || (filled === 2 && !ready)}
                onClick={() => {
                  if (filled < 2) return pickers[sides[0].photo?.file ? 1 : 0].current?.click();
                  setOrder(true);
                  setError("");
                  setNear(false);
                  scroll(true);
                }}
              >
                {filled < 2 ? t("ატვირთე ფოტო", "Upload photo", "Загрузить фото") + (sides[0].photo?.file ? " B" : " A") : t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу")}
                <ArrowRight />
              </button>
              {admin && (
                <AdminFiles
                  t={t}
                  ready={!!scene && !blank}
                  form={filesForm}
                  label={t("საბეჭდი ფაილები", "Print files", "Файлы для печати")}
                  note="3MF + STL · ZIP"
                />
              )}
              <details className="pl-how">
                <summary>{t("როგორ მუშაობს?", "How does it work?", "Как это работает?")}</summary>
                <p>
                  {t(
                    "პანელზე ვერტიკალური წიბოებია. თითოეული წიბოს მარცხენა მხარეს A ფოტოს შავი ზოლია, მარჯვენა მხარეს კი B ფოტოსი. ამიტომ −45°-დან A ჩანს, +45°-დან B, პირდაპირ კი ორივე ერთად.",
                    "The panel carries vertical ridges. The left face of every ridge holds a black stripe from photo A, the right face one from photo B, so you see A from −45°, B from +45° and both straight on.",
                    "На панели вертикальные рёбра. Левая грань каждого ребра несёт полосу фото A, правая — фото B: под −45° видно A, под +45° — B, прямо — оба.",
                  )}
                </p>
                <p>
                  {t(
                    "საუკეთესო შედეგისთვის შეარჩიე მკაფიო პორტრეტები ნათელ ფონზე.",
                    "For the best result, use clear portraits against a light background.",
                    "Лучше всего подходят чёткие портреты на светлом фоне.",
                  )}
                </p>
              </details>
              <button
                type="button"
                className="b-quiet"
                onClick={() => {
                  setSides((prev) => prev.map((s, i) => ({ ...s, pose: s.photo ? poseCentre : samplePoses[i] })) as [Side, Side]);
                  setSpec({ ...spec, contrast: dualDefaults.contrast });
                }}
              >
                <RotateCcw size={14} />
                {t("კადრისა და კონტრასტის აღდგენა", "Reset crops and contrast", "Сбросить кадр и контраст")}
              </button>
              <a className="b-caption" href={"/" + locale + "/info/privacy"} target="_blank" rel="noreferrer">
                <LockKeyhole size={15} />
                {t("ფოტოები იგზავნება მხოლოდ შეკვეთისას.", "Your photos stay in this browser until you order.", "Фото отправляются только при заказе.")}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

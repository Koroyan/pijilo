"use client";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Contrast, ImagePlus, Link2, LoaderCircle, Moon, Move, RotateCcw, ScanFace, Sun, X } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { priceFor } from "@/lib/print-lab/model";
import { heroDefaults, heroText, lampLayout, lampSizes, lampField, type ShadowSpec } from "@/lib/print-lab/shadow";
import { heroNameMax, heroSpread } from "@/lib/print-lab/hero-lamp";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { AdminFiles, errorText, postOrder, type Config } from "./shared";
import { LampModes, LampViews } from "./LampControls";
import { loadPicture, type Picture } from "./render";
import { composeHero, darkFigure, drawHero, drawHeroPanels, fitPose, frameDefault, heroModel, heroPicture, letteringDefault, loadHeroFont, poseDefault, shadowRect, aimPose, type Figure, type Frame, type Lettering, type Origin, type Pose } from "./hero-art";
import { heroPalettes, type HeroPalette } from "@/lib/print-lab/hero-lamp";
const Lamp3D = lazy(() => import("./HeroObject"));
const lights = { warm: "#ffb754", neutral: "#fff2ca", ice: "#8fc4ff" };
// The sample: a portrait whose dark parts make the shadow, with the eye in the box.
const sample = "/print-lab/hero-face.webp";
const sampleEye = { x: .519, y: .395, zoom: 74 };
function samplePose(pic: Picture): Pose {
  const figure = darkFigure(pic, 128, false, true);
  return figure ? aimPose(figure, pic, sampleEye.x, sampleEye.y, sampleEye.zoom) : poseDefault;
}
type View = "wall" | "panel" | "3d";
type Source = "person" | "dark";

function Slider({ label, value, min, max, step = 1, unit = "", show, change }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; show?: string; change: (v: number) => void }) {
  return <label className="sl-slider">
    <span>{label}<output>{show ?? value}{unit}</output></span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => change(e.currentTarget.valueAsNumber)} />
  </label>;
}

export function HeroStudio({ locale, settings, admin }: { locale: Locale; settings: Config; admin: boolean }) {
  const t = (ka: string, en: string, ru: string) => locale === "ka" ? ka : locale === "ru" ? ru : en;
  const mm = t("მმ", "mm", "мм"), cm = t("სმ", "cm", "см");
  const product = t("სილუეტის სანათი", "Silhouette Lamp", "Светильник-силуэт");
  const [picture, setPicture] = useState<Picture>();
  const [person, setPerson] = useState<{ source: Picture; figure: { image: HTMLCanvasElement; origin: Origin } }>();
  const [source, setSource] = useState<Source>("dark");
  const [cutting, setCutting] = useState(false);
  const [cutError, setCutError] = useState(false);
  const [threshold, setThreshold] = useState(128);
  const [invert, setInvert] = useState(false);
  const [pose, setPose] = useState<Pose>(poseDefault);
  const [lettering, setLettering] = useState<Lettering>(letteringDefault);
  const [spec, setSpec] = useState<ShadowSpec>(heroDefaults);
  const [fontReady, setFontReady] = useState(0);
  const [view, setView] = useState<View>("wall");
  const [on, setOn] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(false);
  const [reference, setReference] = useState("");
  const [dragging, setDragging] = useState(false);
  const [insidePic, setInsidePic] = useState<Picture>();
  const [frame, setFrame] = useState<Frame>(frameDefault);
  const [linked, setLinked] = useState(true);
  const lastNumber = useRef("10");
  const input = useRef<HTMLInputElement>(null);
  const input2 = useRef<HTMLInputElement>(null);
  const thumb = useRef<HTMLCanvasElement>(null);
  const frameDrag = useRef<{ x: number; y: number; start: Frame } | null>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const seq = useRef(0), lock = useRef(false);
  const drag = useRef<{ x: number; y: number; start: Pose } | null>(null);
  const update = (patch: Partial<ShadowSpec>) => setSpec((s) => ({ ...s, ...patch }));
  const scroll = (form = false) => requestAnimationFrame(() => (form ? panel : stage).current?.scrollIntoView({ block: "start" }));

  async function findPerson(pic: Picture, id: number) {
    setCutting(true);
    setCutError(false);
    try {
      const figure = await (await import("./shadow-portrait")).personSilhouette(pic);
      if (id !== seq.current) return;
      if (!figure) { setCutError(true); setSource("dark"); return; }
      setPerson({ source: pic, figure });
      setSource("person");
      setPose(fitPose(figure.image));
    } catch {
      if (id === seq.current) { setCutError(true); setSource("dark"); }
    } finally {
      if (id === seq.current) setCutting(false);
    }
  }
  async function load(file?: File) {
    const id = ++seq.current;
    setLoading(true);
    setCutting(false);
    setCutError(false);
    setError("");
    try {
      const pic = await loadPicture(file, sample);
      if (id !== seq.current) return;
      setPicture(pic);
      setPerson(undefined);
      setSource("dark");
      setThreshold(128);
      setInvert(false);
      setPose(file ? poseDefault : samplePose(pic));
      setView("wall");
      setOn(true);
      setLoading(false);
      if (file) {
        scroll();
        await findPerson(pic, id);
      }
    } catch {
      if (id === seq.current) setError("photo");
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }
  useEffect(() => {
    void load();
    void loadHeroFont().then(() => setFontReady((n) => n + 1));
    return () => { seq.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const figure = useMemo<Figure | null>(() => {
    if (!picture) return null;
    if (source === "person" && person?.source === picture) return { image: person.figure.image, pose: poseDefault, origin: person.figure.origin };
    return darkFigure(picture, threshold, invert, !picture.file);
  }, [picture, person, source, threshold, invert]);
  // Canvas work only in the browser: nothing is drawn before the picture has loaded.
  const scene = useMemo(() => {
    void fontReady;
    return picture ? composeHero(spec, figure, pose, lettering) : null;
  }, [picture, spec, figure, pose, lettering, fontReady]);
  const pictured = spec.inside === "photo" || spec.inside === "upload";
  // The floor picture: the other upload, the main photo, or the sample photo.
  const floorPic = spec.inside === "upload" ? insidePic : picture;
  // "Part of the shadow": the floor shows the piece of the photo the box covers, and follows the figure.
  const canLink = spec.inside === "photo" && !!picture && !!figure?.origin;
  const rect = useMemo(() => canLink && linked && figure && picture ? shadowRect(spec, figure, pose, picture) : null, [canLink, linked, spec, figure, pose, picture]);
  const floor = useMemo(() => pictured && floorPic ? heroPicture(spec, floorPic, rect ?? frame) : null, [pictured, spec, floorPic, rect, frame]);
  useEffect(() => {
    const el = thumb.current;
    if (!el || !floor) return;
    el.width = floor.look.width;
    el.height = floor.look.height;
    el.getContext("2d")!.drawImage(floor.look, 0, 0);
  }, [floor, order]);
  const m = useMemo(() => scene ? heroModel(spec, scene.img, floor?.ids).model : null, [spec, scene, floor]);
  function setInside(inside: NonNullable<ShadowSpec["inside"]>) {
    if (inside === "number") update({ inside, number: lastNumber.current, palette: undefined });
    else {
      if (spec.inside === "number") lastNumber.current = spec.number ?? "";
      update({ inside, number: "", palette: spec.palette ?? "sunset" });
      if (inside === "upload" && !insidePic) input2.current?.click();
    }
  }
  async function loadInside(file: File) {
    try {
      setInsidePic(await loadPicture(file));
      setFrame(frameDefault);
      update({ inside: "upload", number: "", palette: spec.palette ?? "sunset" });
    } catch {
      setError("photo");
    }
  }
  const [solid, setSolid] = useState<typeof m>();
  useEffect(() => {
    if (view !== "3d") return;
    const timer = setTimeout(() => setSolid(m), 160);
    return () => clearTimeout(timer);
  }, [view, m]);
  useEffect(() => {
    if (!m || !screen.current || view === "3d") return;
    const el = screen.current;
    if (view === "panel") { drawHeroPanels(el, m); return; }
    const raf = requestAnimationFrame(() => drawHero(el, m, 380, on));
    const timer = dragging ? undefined : setTimeout(() => drawHero(el, m, 760, on), 120);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
  }, [m, view, on, dragging]);

  const g = lampLayout(spec);
  const valid = !!m && !!figure;
  const ready = valid && !loading && !cutting && error !== "photo" && heroText(spec.name, spec.number);
  const price = priceFor(settings.prices, spec);
  const size = [g.caseW, g.caseH, g.caseD].map((v) => Math.round(v)).join(" × ") + " " + mm;
  const projected = [g.width, g.height].map((v) => Math.round(v * heroSpread / 10)).join(" × ") + " " + cm;
  const lightName = { warm: t("თბილი", "Warm", "Тёплый"), neutral: t("თეთრი", "White", "Белый"), ice: t("ცისფერი", "Blue", "Голубой") };

  function move(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (!d) return;
    const { width, height } = e.currentTarget.getBoundingClientRect();
    const clamp = (v: number) => Math.min(130, Math.max(-30, v));
    setPose({ ...d.start, x: clamp(d.start.x + (e.clientX - d.x) * 100 / width), y: clamp(d.start.y + (e.clientY - d.y) * 100 / height) });
  }
  function form(f = new FormData()) {
    if (!m || !valid) return null;
    f.set("spec", JSON.stringify(spec));
    f.set("field", new Blob([new Uint8Array(lampField(m))]), "field.bin");
    return f;
  }
  async function send(f: FormData) {
    if (!order || lock.current || !ready || !form(f)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      // Without an upload the order keeps the drawn silhouette as its picture.
      const photo = picture?.file ?? await new Promise<File>((resolve, reject) => scene
        ? scene.canvas.toBlob((b) => b ? resolve(new File([b], "silhouette.png", { type: "image/png" })) : reject(Error("photo")), "image/png")
        : reject(Error("photo")));
      f.append("photo", photo);
      if (spec.inside === "upload") {
        if (!insidePic?.file) throw Error("photo");
        f.append("photo", insidePic.file);
      }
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
  const notice = error || (!loading && picture && !m ? "flat" : !settings.open ? "closed" : "");
  const alert = notice ? <div className="b-error" role="alert">{errorText(t, notice)}</div> : null;
  const summary = <div className="lt-summary">
    <div className="b-line"><strong>{product}</strong><strong>{price === null ? t("შეთანხმებით", "On request", "По запросу") : price + " ₾"}</strong></div>
    <small>{size}{admin ? " · LED Ø" + spec.led + " " + mm : ""}{spec.name ? " · " + spec.name : ""}{pictured ? " · " + t("ფერადი სურათი", "colour picture", "цветная картинка") : spec.number ? " · №" + spec.number : ""}</small>
    <small>{t("აწყობილი სანათი ჩამრთველით, მუშაობს 2 AA ელემენტზე. კედელზე ორი ხრახნით ეკიდება.", "Assembled lamp with a switch, runs on 2 AA batteries. Hangs on the wall with two screws.", "Собранный светильник с выключателем, работает от 2 батареек AA. Вешается на два шурупа.")}</small>
  </div>;
  const nameChars = [...(spec.name ?? "")].length;
  return <div className="b-studio sl-studio" id="studio">
    <div className="sl-title">
      <nav className="b-top"><a href={"/" + locale + "/custom-3d"}><ArrowLeft size={15} />Personalized 3D</a><span>/</span>{t("ჩრდილის სანათი", "Shadow Lamp", "Теневой светильник")}</nav>
      {!order && !reference && <LampModes t={t} admin={admin} locale={locale} mode="hero" />}
    </div>
    <div className="sl-shell">
      <div className="sl-stage" ref={stage}>
        <div className={"sl-scene sl-" + view + " hl-scene"} data-mounted data-light={spec.color} data-on={on || view !== "wall"}>
          {view === "3d" && m ? <Suspense fallback={<LoaderCircle className="lt-spin" />}>{solid ? <Lamp3D model={solid} t={t} admin={admin} /> : <LoaderCircle className="lt-spin" />}</Suspense>
            : <canvas ref={screen} className={view === "wall" ? "hl-wall" : undefined} data-drag={dragging}
              aria-label={view === "wall" ? t("კედელზე ჩრდილის ესკიზი", "Wall shadow preview", "Тень на стене") : t("ოთხი პანელი", "Four panels", "Четыре панели")}
              onPointerDown={view === "wall" ? (e) => { drag.current = { x: e.clientX, y: e.clientY, start: pose }; setDragging(true); e.currentTarget.setPointerCapture(e.pointerId); } : undefined}
              onPointerMove={view === "wall" ? move : undefined}
              onLostPointerCapture={() => { drag.current = null; setDragging(false); }} />}
          {view === "wall" && <button type="button" className="sl-power" aria-pressed={on} title={t("სინათლე", "Light", "Свет")} onClick={() => setOn(!on)}>{on ? <Sun size={19} /> : <Moon size={19} />}</button>}
          <span className="sl-badge">{!picture?.file ? t("ნიმუში", "Sample", "Пример") : view === "wall" ? t("ჩრდილი კედელზე", "Shadow on the wall", "Тень на стене") : view === "panel" ? t("როგორც დაიბეჭდება", "As printed", "Как печатается") : "3D"}</span>
          {view !== "3d" && <span className="sl-dims">{view === "wall" ? "≈ " + projected : "4 × " + t("პანელი", "panels", "панели") + " · " + Math.round(g.w) + " × " + Math.round(g.h) + " " + mm}</span>}
          {(loading || cutting) && <div className="sl-message"><LoaderCircle className="lt-spin" />{cutting && <span>{t("ვეძებთ ადამიანს…", "Finding the person…", "Ищем человека…")}</span>}</div>}
        </div>
        <LampViews t={t} admin={admin} view={view} change={(v) => { setView(v); setOn(true); }} />
        <p className="sl-hint">{view === "wall"
          ? pictured ? t("გადაათრიე ან გაადიდე სილუეტი. ყუთში ფოტოს ის ნაწილი ჩანს, რომელზეც სანათი დგას.", "Drag or resize the silhouette. The box shows the part of the photo it sits on.", "Перетащите или увеличьте силуэт. В коробке видна та часть фото, на которой она стоит.")
            : t("გადაათრიე სილუეტი. სანათი სხეულზე უნდა მოხვდეს.", "Drag the silhouette so the lamp sits on the body.", "Перетащите силуэт, чтобы светильник был на теле.")
          : view === "3d" ? t("მოატრიალე თითით ან მაუსით.", "Drag to turn it, pinch or scroll to zoom.", "Вращайте пальцем или мышью.")
            : t("შავი — პლასტმასი, ცარიელი — სინათლე. 01 მარჯვენა · 02 ზედა · 03 მარცხენა · 04 ქვედა.", "Dark is plastic, empty is light. 01 right · 02 top · 03 left · 04 bottom.", "Тёмное — пластик, пустое — свет. 01 справа · 02 сверху · 03 слева · 04 снизу.")}</p>
        {view === "wall" && !loading && !pictured && scene && scene.cover < .8 &&<p className="sl-tip hl-warn" role="status">{t("სანათი სილუეტს სცდება. გადაათრიე ან გაადიდე სილუეტი.", "The lamp sticks out of the silhouette. Drag or enlarge the silhouette.", "Светильник выходит за силуэт. Сдвиньте или увеличьте силуэт.")}</p>}
      </div>
      <div ref={panel} className="sl-panel">
        {reference ? <div className="b-stack" role="status"><CheckCircle2 size={42} /><h2>{t("შეკვეთა მიღებულია", "Order received", "Заказ принят")}</h2><div className="b-code">№ {reference}</div>{summary}
          <p>{t("ფასსა და ვადას ბეჭდვამდე დაგიდასტურებთ.", "We’ll confirm price and timing before printing.", "Согласуем цену и срок до печати.")}</p>
          <button type="button" className="b-main" onClick={() => { setReference(""); setOrder(false); setSpec(heroDefaults); setLettering(letteringDefault); void load(); scroll(); }}>{t("ახალი სანათი", "New lamp", "Новый светильник")}<ArrowRight /></button></div>
          : order ? <PersonalizedCheckout t={t} settings={settings} locked={busy} price={price} summary={summary} submit={send} alert={alert}
            approval={t("ფოტოს გამოყენების უფლება მაქვს. ვადასტურებ სილუეტს, სახელს, ნომერსა და ზომას.", "I can use this photo and approve the silhouette, name, number and size.", "У меня есть право на фото. Подтверждаю силуэт, имя, номер и размер.")}
            edit={t("დიზაინის შეცვლა", "Edit design", "Изменить дизайн")} back={() => { setOrder(false); setError(""); scroll(); }} />
            : <div className="sl-stack">
              <header><h1>{product}</h1><p>{t("ატვირთე ფოტო: სანათი კედელზე ამ ადამიანის ჩრდილს გააჩენს, ჩრდილში შენი სახელი ანათებს, სანათზე კი ნომერი ან ფერადი სურათია.", "Upload a photo: the lamp casts that person's shadow on the wall, your name glows inside it, and the lamp shows a number or a colour picture.", "Загрузите фото: светильник отбросит на стену тень человека, в ней засветится имя, а на светильнике будет номер или цветная картинка.")}</p></header>
              <input hidden type="file" ref={input} accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void load(file); }} />
              <div className="sl-upload" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file) void load(file); }}>
                <button type="button" onClick={() => input.current?.click()}><ImagePlus size={23} /><span><b>{picture?.file ? t("ფოტოს შეცვლა", "Replace photo", "Заменить фото") : t("ატვირთე ფოტო", "Upload photo", "Загрузить фото")}</b><small>{t("სჯობს მთელი ტანი ან წელს ზემოთ, ზურგიდანაც", "Best: full body or waist up, also from behind", "Лучше в полный рост или по пояс, можно со спины")} · JPG, PNG, WebP</small></span></button>
                {picture?.file && <button type="button" title={t("წაშლა", "Remove", "Удалить")} onClick={() => void load()}><X size={19} /></button>}
              </div>
              {alert}
              <div className="sl-field"><b>{t("სილუეტი", "Silhouette", "Силуэт")}</b>
                <div className="sl-options">
                  <button type="button" disabled={!picture?.file || cutting} aria-pressed={source === "person"} onClick={() => { if (person && person.source === picture) { setSource("person"); setPose(fitPose(person.figure.image)); } else if (picture) void findPerson(picture, seq.current); }}>{cutting ? <LoaderCircle className="lt-spin" size={16} /> : <ScanFace size={17} />}{t("ადამიანი (AI)", "Person (AI)", "Человек (AI)")}</button>
                  <button type="button" aria-pressed={source === "dark"} onClick={() => setSource("dark")}>{t("მუქი ნაწილები", "Dark areas", "Тёмные части")}</button>
                  {source === "dark" && <button type="button" aria-pressed={invert} title={t("ინვერსია", "Invert", "Инверсия")} onClick={() => setInvert(!invert)}><Contrast size={15} />{t("შებრუნება", "Invert", "Инверсия")}</button>}
                </div>
                {cutError && <small className="sl-tip" role="status">{t("ადამიანი ვერ ვიპოვეთ. გამოიყენე „მუქი ნაწილები“ ან ატვირთე სილუეტი ღია ფონზე.", "No person found. Use “Dark areas” or upload a silhouette on a light background.", "Человек не найден. Используйте «Тёмные части» или силуэт на светлом фоне.")}</small>}
                {source === "dark" && picture?.file && <Slider label={t("ზღვარი", "Threshold", "Порог")} value={threshold} min={30} max={230} change={setThreshold} />}
              </div>
              <div className="sl-field">
                <Slider label={t("სილუეტის ზომა", "Silhouette size", "Размер силуэта")} value={pose.zoom} unit="%" min={40} max={220} change={(zoom) => setPose((p) => ({ ...p, zoom }))} />
                <small className="sl-tip">{t("ხელები და თავი რაც უფრო მაღლაა, მით უფრო შორს ვრცელდება ჩრდილი. ძალიან შორეული კიდეები რბილდება.", "The higher the arms and head, the further the shadow reaches. Far edges come out softer.", "Чем выше руки и голова, тем дальше тень. Дальние края мягче.")}</small>
              </div>
              <div className="sl-field hl-text" data-single={pictured}>
                <label><b>{t("სახელი ჩრდილში", "Name in the shadow", "Имя в тени")}</b>
                  <input type="text" value={spec.name ?? ""} maxLength={heroNameMax * 2} placeholder={t("მაგ. GIORGI", "e.g. ALEX", "напр. ALEX")}
                    onChange={(e) => update({ name: [...e.target.value.replace(/[\u0000-\u001f\u007f-\u009f<>\\]/g, "")].slice(0, heroNameMax).join("").trimStart() })}
                    onBlur={() => update({ name: (spec.name ?? "").trim() })} />
                  <small>{nameChars}/{heroNameMax}</small>
                </label>
                {!pictured && <label><b>{t("ნომერი", "Number", "Номер")}</b>
                  <input type="text" inputMode="numeric" value={spec.number ?? ""} maxLength={2} placeholder="10" onChange={(e) => update({ number: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
                </label>}
              </div>
              {!!spec.name && <div className="sl-field hl-pair">
                <Slider label={t("ასოების ზომა", "Letter size", "Размер букв")} value={lettering.size} unit="%" min={60} max={150} change={(size) => setLettering((l) => ({ ...l, size }))} />
                <Slider label={t("სიმაღლე", "Height", "Высота")} value={lettering.height} step={.05} min={1.1} max={3} show={lettering.height.toFixed(2)} unit="×" change={(height) => setLettering((l) => ({ ...l, height }))} />
              </div>}
              <div className="sl-field"><b>{t("ყუთის შიგნით", "Inside the box", "Внутри коробки")}</b>
                <div className="sl-options">
                  <button type="button" aria-pressed={!pictured} onClick={() => setInside("number")}>{t("ნომერი", "Number", "Номер")}</button>
                  <button type="button" aria-pressed={pictured} onClick={() => setInside(insidePic ? "upload" : "photo")}>{t("ფერადი სურათი", "Colour picture", "Цветная картинка")}</button>
                </div>
                <input hidden type="file" ref={input2} accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void loadInside(file); }} />
                {pictured && <>
                  <div className="sl-options">
                    <button type="button" aria-pressed={spec.inside === "photo"} onClick={() => setInside("photo")}>{picture?.file ? t("იგივე ფოტო", "Same photo", "То же фото") : t("ნიმუში", "Sample", "Пример")}</button>
                    <button type="button" aria-pressed={spec.inside === "upload"} onClick={() => insidePic ? setInside("upload") : input2.current?.click()}><ImagePlus size={16} />{insidePic ? t("მეორე ფოტო", "Second photo", "Второе фото") : t("სხვა ფოტო…", "Other photo…", "Другое фото…")}</button>
                  </div>
                  {canLink && <div className="sl-options">
                    <button type="button" aria-pressed={linked} onClick={() => setLinked(true)}><Link2 size={16} />{t("ჩრდილის ნაწილი", "Part of the shadow", "Часть тени")}</button>
                    <button type="button" aria-pressed={!linked} onClick={() => setLinked(false)}><Move size={16} />{t("თავისუფლად", "Free", "Свободно")}</button>
                  </div>}
                  <div className="hl-floor" data-linked={!!rect}>
                    <canvas ref={thumb} title={rect ? t("ჩრდილს მიჰყვება", "Follows the shadow", "Следует за тенью") : t("გადაათრიე სურათი", "Drag the picture", "Перетащите картинку")}
                      onPointerDown={(e) => { if (rect) return; frameDrag.current = { x: e.clientX, y: e.clientY, start: frame }; e.currentTarget.setPointerCapture(e.pointerId); }}
                      onPointerMove={(e) => {
                        const d = frameDrag.current;
                        if (!d) return;
                        const { width, height } = e.currentTarget.getBoundingClientRect();
                        const clamp = (v: number) => Math.min(100, Math.max(0, v));
                        setFrame({ ...d.start, x: clamp(d.start.x - (e.clientX - d.x) * 100 / width), y: clamp(d.start.y - (e.clientY - d.y) * 100 / height) });
                      }}
                      onLostPointerCapture={() => { frameDrag.current = null; }} />
                    <div>
                      <div className="hl-palettes">{(Object.keys(heroPalettes) as HeroPalette[]).map((key) => <button key={key} type="button" aria-pressed={spec.palette === key} title={key} onClick={() => update({ palette: key })}>
                        {["#18181C", ...heroPalettes[key].slice(1)].map((c) => <i key={c} style={{ background: c }} />)}</button>)}</div>
                      {rect ? <small>{t("სურათი ზუსტად ის ნაწილია, რასაც ყუთი ჩრდილში ფარავს — იმავე ადგილას და ზომით. სილუეტს თუ გადაათრევ ან გაადიდებ, სურათიც თავისით გასწორდება.", "The picture is exactly the part of the photo the box covers in the shadow, same place and scale. Move or resize the silhouette and it follows by itself.", "Картинка — ровно та часть фото, которую коробка закрывает в тени, в том же месте и масштабе. Сдвиньте силуэт — она подстроится сама.")}</small>
                        : <Slider label={t("მასშტაბი", "Zoom", "Масштаб")} value={frame.zoom} unit="%" min={100} max={300} change={(zoom) => setFrame((f) => ({ ...f, zoom }))} />}
                      {!rect && <small>{t("სურათი 4 ფერით დაიბეჭდება. გადაათრიე, რომ სასურველი ნაწილი ჩანდეს.", "The picture is printed in 4 colours. Drag it to show the part you want.", "Картинка печатается в 4 цветах. Перетащите, чтобы выбрать нужную часть.")}</small>}
                    </div>
                  </div>
                </>}
              </div>
              <div className="sl-field"><b>{t("სინათლის ფერი", "Light colour", "Цвет свечения")}</b><div className="sl-options">
                {Object.entries(lightName).map(([k, label]) => { const color = k as ShadowSpec["color"]; return <button key={k} type="button" aria-pressed={spec.color === k} onClick={() => { update({ color }); setView("wall"); setOn(true); }}><i style={{ background: lights[color] }} />{label}</button>; })}
              </div></div>
              <div className="sl-field"><b>{t("ზომა", "Size", "Размер")} · {Math.round(g.w)} × {Math.round(g.h)} {mm}</b><div className="sl-options">
                {lampSizes.map((size) => <button type="button" key={size} aria-pressed={spec.size === size} onClick={() => update({ size })}>{size / 10} × {size * 1.25 / 10} {cm}</button>)}
              </div></div>
              {admin && <details className="sl-details"><summary>{t("დეტალები და LED", "Detail and LED", "Детали и LED")}</summary>
                <div className="sl-options">
                  <button type="button" aria-pressed={spec.detail === "fine"} onClick={() => update({ detail: "fine" })}>{t("წვრილი", "Fine", "Мелкие")}</button>
                  <button type="button" aria-pressed={spec.detail === "bold"} onClick={() => update({ detail: "bold" })}>{t("მსხვილი", "Bold", "Крупные")}</button>
                </div>
                <b>{t("LED-ის დიამეტრი", "LED diameter", "Диаметр LED")}</b>
                <div className="sl-options">{([5, 8, 10] as const).map((led) => <button key={led} type="button" aria-pressed={spec.led === led} onClick={() => update({ led })}>Ø {led} {mm}</button>)}</div>
                <p>{t("ერთი ფართოკუთხიანი LED ღეროს წვერზე დგას, თეთრი თავსახური მის შუქს კედლისკენ აბრუნებს. რაც უფრო პატარაა LED, მით უფრო მკვეთრია ჩრდილი.", "One wide-angle LED stands on the post; the white cap turns its light back to the wall. A smaller LED gives a sharper shadow.", "Один широкоугольный LED стоит на стойке, белый колпачок направляет свет к стене. Чем меньше LED, тем резче тень.")}</p>
              </details>}
              {summary}
              <button type="button" className="b-main" disabled={loading || cutting || !ready || !settings.open} onClick={() => { if (ready) { setOrder(true); setError(""); scroll(true); } }}>{t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу")}<ArrowRight size={17} /></button>
              {admin && <AdminFiles t={t} form={() => {
                const f = form();
                f?.set("format", "3mf");
                return f;
              }} ready={valid && !loading && !cutting} label={t("ერთიანი 3MF", "Complete 3MF", "Единый 3MF")} note="Bambu Studio" />}
              {admin && <AdminFiles t={t} form={() => form()} ready={valid && !loading && !cutting} label={t("საბეჭდი ფაილები", "Print files", "Файлы для печати")} note="6 STL · Bambu 3MF · PNG · ZIP" />}
              <button type="button" className="b-quiet" onClick={() => { setSpec(heroDefaults); setLettering(letteringDefault); setFrame(frameDefault); setLinked(true); lastNumber.current = "10"; setInvert(false); setThreshold(128); setPose(person && person.source === picture ? fitPose(person.figure.image) : picture?.file ? poseDefault : picture ? samplePose(picture) : poseDefault); if (person?.source === picture) setSource("person"); setOn(true); setView("wall"); scroll(); }}><RotateCcw size={15} />{t("პარამეტრების აღდგენა", "Reset settings", "Сбросить настройки")}</button>
              <p className="sl-hint">{t("ფოტო იგზავნება მხოლოდ შეკვეთისას.", "Your photo stays on this device until you order.", "Фото отправляется только при заказе.")}</p>
            </div>}
      </div>
    </div>
  </div>;
}

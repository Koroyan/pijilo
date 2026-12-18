"use client";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Circle, Contrast, ImagePlus, LoaderCircle, Moon, ScanFace, RectangleHorizontal, RectangleVertical, RotateCcw, RotateCw, Square, Sun, X } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { priceFor } from "@/lib/print-lab/model";
import { lampLayout, lampShapes, lampSizes, shadowDefaults, wallDefaults, shadowModel, lampField, type ShadowSpec } from "@/lib/print-lab/shadow";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { AdminFiles, errorText, postOrder, type Config } from "./shared";
import { LampModes, LampViews } from "./LampControls";
import { loadPicture, rotatePicture, type Picture } from "./render";
import { composeLamp, drawLamp, initialPhoto, sampleAdjust, type Adjust } from "./shadow-art";
import { useWallFront } from "./WallFront";
import { frontDefault } from "@/lib/print-lab/wall-front";
const framedDefaults:ShadowSpec={...wallDefaults,front:frontDefault};
const Lamp3D = lazy(() => import("./ShadowObject"));
const shapes = { square: Square, circle: Circle, portrait: RectangleVertical, landscape: RectangleHorizontal };
const lights = { warm: "#ffb754", neutral: "#fff2ca", ice: "#9fd3ff" };
type View = "wall" | "panel" | "3d";

function Slider({ label, value, min, max, unit = "", change }: { label: string; value: number; min: number; max: number; unit?: string; change: (v: number) => void }) {
  return <label className="sl-slider">
    <span>{label}<output>{value}{unit}</output></span>
    <input type="range" min={min} max={max} value={value} onChange={(e) => change(e.currentTarget.valueAsNumber)} />
  </label>;
}

export function ShadowStudio({ locale, settings, admin, projector }: { locale: Locale; settings: Config; admin: boolean; projector: boolean }) {
  const t = (ka: string,en: string,ru: string) => locale === "ka" ? ka : locale === "ru" ? ru : en;
  const mm = t("მმ","mm","мм"), cm = t("სმ","cm","см");
  const product = t("ჩრდილის სანათი","Shadow Lamp","Теневой светильник");
  const [picture, setPicture] = useState<Picture>();
  const [isolated, setIsolated] = useState<{source: Picture; cut: Picture}>();
  const [cutting, setCutting] = useState(false);
  const [cutError, setCutError] = useState(false);
  const [useCut, setUseCut] = useState(false);
  const [spec, setSpec] = useState<ShadowSpec>(projector ? shadowDefaults : framedDefaults);
  const wall = spec.mount === "wall";
  const defaults = wall ? framedDefaults : shadowDefaults;
  const [a, setAdjust] = useState<Adjust>(projector ? sampleAdjust : initialPhoto);
  const other = useRef<{ spec: ShadowSpec; adjust: Adjust; pic?: Picture } | null>(null);
  const wallName = t("კედლის სანათი","Wall lamp","На стене");
  const deskName = t("მაგიდის პროექტორი","Tabletop projector","Проектор");
  const [view,setView] = useState<View>("wall");
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [order,setOrder] = useState(false);
  const [reference,setReference] = useState("");
  const [on,setOn] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  const crop = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const seq = useRef(0), lock = useRef(false);
  const drag = useRef<{ x: number; y: number; start: Adjust } | null>(null);
  const update = (patch: Partial<ShadowSpec>) => setSpec((s) => ({...s,...patch}));
  const adjust = (patch: Partial<Adjust>) => setAdjust((v) => ({...v,...patch}));
  const scroll = (form = false) => requestAnimationFrame(() => (form ? panel : stage).current?.scrollIntoView({ block:"start" }));
  const front=useWallFront(spec,picture,t,front=>{update({front});setOn(true);if(view==="panel")setView("wall");});
  async function load(file?: File, mounted = wall) {
    const id = ++seq.current;
    setLoading(true);
    setCutting(false);
    setCutError(false);
    setError("");
    try {
      const pic = await loadPicture(file, mounted ? "/print-lab/wall-owl.svg" : undefined);
      if (id !== seq.current) return;
      if (other.current?.pic?.file !== file) other.current = null;
      if (!file && picture?.file) { front.reset(); if (mounted) update({front:frontDefault}); }
      setIsolated(undefined);
      setUseCut(false);
      setPicture(pic);
      setAdjust(file || mounted ? initialPhoto : sampleAdjust);
      setView("wall");
      setOn(true);
      if (file) scroll();
    } catch {
      if (id === seq.current) setError("photo");
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }
  const cut = isolated && isolated.source === picture ? isolated.cut : undefined;
  const active = wall && useCut && cut ? cut : picture;
  async function toggleCut() {
    if (!picture || cutting || loading) return;
    if (cut && useCut) {
      setUseCut(false);
      setAdjust(initialPhoto);
      return;
    }
    const id = ++seq.current;
    setCutError(false);
    setCutting(true);
    try {
      const result = cut ?? await (await import("./shadow-portrait")).isolatePeople(picture);
      if (id !== seq.current) return;
      if (!result) { setCutError(true); return; }
      setIsolated({source:picture,cut:result});
      setUseCut(true);
      setAdjust({...initialPhoto, zoom:82, y:46});
      setOn(true);
      setView("wall");
      scroll();
    } catch {
      if (id === seq.current) setCutError(true);
    } finally {
      if (id === seq.current) setCutting(false);
    }
  }
  function changeMode() {
    const prior = other.current;
    const next = prior?.spec ?? (wall ? shadowDefaults : framedDefaults);
    const previous = prior?.pic;
    other.current = { spec, adjust: a, pic: picture };
    setSpec(next);
    setError("");
    setOn(true);
    setView("wall");
    if (previous && previous.file === picture?.file) {
      setPicture(previous);
      setAdjust(prior.adjust);
    } else if (picture?.file) {
      setAdjust(initialPhoto);
    } else {
      setPicture(undefined);
      void load(undefined,!wall);
    }
    const url = new URL(window.location.href);
    url.searchParams.set("mode",wall ? "projector" : "wall");
    window.history.replaceState(null,"",url);
  }
  // The initial sample is loaded once. Subsequent selections can keep the uploaded photo.
  useEffect(() => { void load(undefined,!projector); return () => { seq.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const scene = useMemo(() => active ? composeLamp(active,spec,a) : null,[active,spec,a]);
  const m = useMemo(()=>scene ? {...scene.model,art:front.art} : undefined,[scene,front.art]);
  // Keep sliders and dragging responsive while the detailed STL preview is open.
  const [solid, setSolid] = useState<typeof m>();
  useEffect(() => {
    if (view !== "3d") return;
    const timer = setTimeout(() => setSolid(m), 160);
    return () => clearTimeout(timer);
  }, [view, m]);
  const g = m ?? lampLayout(spec);
  const valid = useMemo(() => !!m && !scene?.blank && !!shadowModel(spec,lampField(m)),[m,scene,spec]);
  const ready = valid && !!picture?.file && !loading && !cutting && !front.busy && error !== "photo";
  const price = priceFor(settings.prices,spec);
  const size = [g.caseW,g.caseH,g.caseD].map((v)=>+v.toFixed(1)).join(" × ")+" "+mm;
  const projected = [g.width,g.height].map((v)=>Math.round(v*g.magnification/10)).join(" × ")+" "+cm;
  const lightName = { warm:t("თბილი","Warm","Тёплый"), neutral:t("თეთრი","White","Белый"), ice:t("ცივი","Cool","Холодный") };
  const shapeName = { square:t("კვადრატი","Square","Квадрат"), circle:t("წრე","Circle","Круг"), portrait:t("პორტრეტი","Portrait","По высоте"), landscape:t("პეიზაჟი","Landscape","По ширине") };
  useEffect(() => {
    if (!m || !screen.current || view === "3d") return;
    const el = screen.current;
    const quick = wall && view === "wall" && on;
    const raf = requestAnimationFrame(() => drawLamp(el,m,view==="panel",on,quick));
    const timer = quick ? setTimeout(()=>drawLamp(el,m,false,on),140) : undefined;
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
  },[m,view,wall,on]);
  useEffect(() => {
    if (!scene || !crop.current) return;
    const c = crop.current;
    c.width = scene.image.width;
    c.height = scene.image.height;
    c.getContext("2d")!.drawImage(scene.image,0,0);
  },[scene,order,reference]);
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (!d || !scene) return;
    const clamp = (value:number) => Math.min(100,Math.max(0,value));
    const { width,height } = e.currentTarget.getBoundingClientRect();
    adjust({
      x: Math.abs(scene.freeX) < .005 ? d.start.x : clamp(d.start.x + (e.clientX-d.x)*100/(width*scene.freeX)),
      y: Math.abs(scene.freeY) < .005 ? d.start.y : clamp(d.start.y + (e.clientY-d.y)*100/(height*scene.freeY)),
    });
  }
  function form(f = new FormData()) {
    if (!m || !valid) return null;
    f.set("spec", JSON.stringify(spec));
    f.set("field", new Blob([lampField(m)]),"field.bin");
    return f;
  }
  async function send(f: FormData) {
    if (!order || lock.current || !ready || !picture?.file || !form(f)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      f.append("photo",picture.file);
      if (front.file) f.append("photo",front.file);
      f.set("locale",locale);
      f.set("price",String(price ?? "quote"));
      setReference(await postOrder(f));
      scroll(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  const notice = error || (!loading && m && !valid ? "flat" : !settings.open ? "closed" : "");
  const alert = notice ? <div className="b-error" role="alert">{errorText(t,notice)}</div> : null;
  const summary = <div className="lt-summary">
    <div className="b-line"><strong>{wall ? wallName : deskName}</strong><strong>{price === null ? t("შეთანხმებით","On request","По запросу") : price+" ₾"}</strong></div>
    <small>{size} · {shapeName[spec.shape]}{admin ? " · LED Ø"+spec.led+" "+mm : ""}</small>
    {spec.front && <small>{t("ფერადი წინა ჩარჩო","Colour photo frame","Цветная рамка")}{admin ? " · AMS 4 · "+spec.front.palette : ""}</small>}
    <small>{wall ? t("მზა სანათი, კედელზე ორი ხრახნით ეკიდება.","A ready lamp that hangs on the wall with two screws.","Готовый светильник, вешается на два шурупа.") : t("მზა პროექტორი მაგიდისთვის: ბნელ ოთახში კედელზე შენს ფოტოს აჩენს.","A ready tabletop projector that shows your photo on the wall in a dark room.","Готовый настольный проектор: в тёмной комнате показывает ваше фото на стене.")}</small>
  </div>;
  return <div className="b-studio sl-studio" id="studio">
    <div className="sl-title">
      <nav className="b-top"><a href={"/"+locale+"/custom-3d"}><ArrowLeft size={15}/>Personalized 3D</a><span>/</span>{product}</nav>
      {!order && !reference && <LampModes t={t} admin={admin} locale={locale} mode={wall ? "wall" : "projector"} busy={loading || cutting || front.busy} switchMode={changeMode} />}
    </div>
    <div className="sl-shell">
      <div className="sl-stage" ref={stage}>
        <div className={"sl-scene sl-"+view} data-mounted={wall} data-light={spec.color} data-on={on || view !== "wall"}>
          {view === "3d" && m ? <Suspense fallback={<LoaderCircle className="lt-spin" />}>{solid ? <Lamp3D model={solid} t={t} admin={admin}/> : <LoaderCircle className="lt-spin"/>}</Suspense>
          : <canvas ref={screen} aria-label={view === "wall" ? t("კედელზე პროექციის ესკიზი","Wall projection preview","Проекция на стене") : t("ფოტო პანელი","Photo panel","Фотопанель")}
              style={{ aspectRatio: wall ? view === "wall" ? "1" : (g.w+5)+"/"+(g.depth+5) : view === "wall" ? g.width+"/"+g.height : g.w+"/"+g.h }} />}
          {view === "wall" && <>{!wall && <div className="sl-wood"/>}<button type="button" className="sl-power" aria-pressed={on} title={t("სინათლე","Light","Свет")} onClick={()=>setOn(!on)}>{on?<Sun size={19}/>:<Moon size={19}/>}</button></>}
          <span className="sl-badge">{!picture?.file ? t("ნიმუში","Sample","Пример") : view === "wall" ? t("პროექცია","Projection","Проекция") : view === "panel" ? t("ფოტო პანელი","Photo panel","Фотопанель") : "3D"}</span>
          {view !== "3d" && <span className="sl-dims">{view === "wall" ? "≈ "+projected : (wall?"4 × ":"")+Math.round(g.w)+" × "+Math.round(wall?g.depth:g.h)+" "+mm}</span>}
          {loading && <div className="sl-message"><LoaderCircle className="lt-spin"/></div>}
        </div>
        <LampViews t={t} admin={admin} single={!wall} view={view} change={(v)=>{setView(v);setOn(true);}} />
        <p className="sl-hint">{wall ? (view==="wall"
          ? t("ასე გამოჩნდება ჩრდილი კედელზე. ბნელ ოთახში უფრო მკვეთრია.","This is how the shadow looks on the wall. It is sharper in a dark room.","Так тень выглядит на стене. В тёмной комнате она чётче.")
          : view==="3d" ? t("მოატრიალე თითით ან მაუსით.","Drag to turn it, pinch or scroll to zoom.","Вращайте пальцем или мышью.")
          : t("შიგნიდან დანახული პანელები · 01 მარჯვენა · 02 ზედა · 03 მარცხენა · 04 ქვედა","Inner faces · 01 right · 02 top · 03 left · 04 bottom","Вид изнутри · 01 справа · 02 сверху · 03 слева · 04 снизу"))
          : view==="wall" ? t("ასე გამოჩნდება ფოტო კედელზე. ბნელ ოთახში უფრო მკვეთრია.","This is how the photo looks on the wall. It is sharper in a dark room.","Так фото выглядит на стене. В тёмной комнате оно чётче.")
          : view==="3d" ? t("მოატრიალე თითით ან მაუსით.","Drag to turn it, pinch or scroll to zoom.","Вращайте пальцем или мышью.")
          : t("ხედი სინათლის წყაროს მხრიდან. ნათელი წერტილები პანელის ხვრელებია.","Viewed from the LED. Bright dots are holes through the panel.","Вид со стороны светодиода. Светлые точки — отверстия.")}</p>
      </div>
      <div ref={panel} className="sl-panel">
        {reference ? <div className="b-stack" role="status"><CheckCircle2 size={42}/><h2>{t("შეკვეთა მიღებულია","Order received","Заказ принят")}</h2><div className="b-code">№ {reference}</div>{summary}
          <p>{t("ფასსა და ვადას ბეჭდვამდე დაგიდასტურებთ.","We’ll confirm price and timing before printing.","Согласуем цену и срок до печати.")}</p>
          <button type="button" className="b-main" onClick={()=>{setReference("");setOrder(false);setSpec(defaults);other.current=null;front.reset();void load();scroll();}}>{t("ახალი სანათი","New lamp","Новый светильник")}<ArrowRight/></button></div>
        : order ? <PersonalizedCheckout t={t} settings={settings} locked={busy} price={price} summary={summary} submit={send} alert={alert}
          approval={t("ფოტოს გამოყენების უფლება მაქვს. ვადასტურებ დიზაინსა და ზომას.","I can use this photo and approve the design and size.","У меня есть право на фото. Подтверждаю дизайн и размер.")}
          edit={t("დიზაინის შეცვლა","Edit design","Изменить дизайн")} back={()=>{setOrder(false);setError("");scroll();}}/>
        : <div className="sl-stack">
          <header><h1>{product}</h1><p>{wall ? t("სანათი კედელზე მაგრდება. შენი ფოტოს ჩრდილი მის გარშემო ოთხივე მხარეს გაიშლება.","Mount the lamp on the wall to cast your photo around it in all four directions.","Светильник крепится к стене. Тень вашего фото расходится от него во все четыре стороны.") : t("ატვირთე ფოტო და ნახე, როგორ გამოჩნდება მისი შუქჩრდილი კედელზე.","Upload a photo to preview its light and shadow on your wall.","Загрузите фото и посмотрите, как свет и тень воссоздадут его на стене.")}</p></header>
          <input hidden type="file" ref={input} accept="image/png,image/jpeg,image/webp" onChange={(e)=>{const file=e.target.files?.[0];e.target.value="";if(file)void load(file);}}/>
          <div className="sl-upload" onDragOver={(e)=>e.preventDefault()} onDrop={(e)=>{e.preventDefault();const file=e.dataTransfer.files[0];if(file)void load(file);}}>
            <button type="button" onClick={()=>input.current?.click()}><ImagePlus size={23}/><span><b>{picture?.file?t("ფოტოს შეცვლა","Replace photo","Заменить фото"):t("ატვირთე ფოტო","Upload photo","Загрузить фото")}</b><small>JPG, PNG, WebP · 300 × 300 px + · ≤ 12 MB</small></span></button>
            {picture?.file && <button type="button" title={t("წაშლა","Remove","Удалить")} onClick={()=>void load()}><X size={19}/></button>}
          </div>
          {wall && picture?.file && <div className="sl-field">
            <div className="sl-options"><button type="button" disabled={loading || cutting} aria-pressed={!!cut && useCut} onClick={toggleCut}>
              {cutting ? <LoaderCircle className="lt-spin" size={17}/> : <ScanFace size={18}/>}
              {cutting ? t("ფონის მოცილება…","Removing background…","Убираем фон…")
                : useCut && cut ? t("ფონის დაბრუნება","Restore background","Вернуть фон")
                : t("ადამიანის გამოყოფა ფონიდან","Isolate people","Отделить людей от фона")}
            </button></div>
            {cutError && <small className="sl-tip" role="status">{t("ადამიანი ვერ გამოვყავით. შეგიძლია გააგრძელო ამ ფოტოთი ან ატვირთო გამჭვირვალე PNG.","Could not isolate a person. Continue with this photo or try a transparent PNG.","Не удалось выделить человека. Продолжайте с этим фото или загрузите прозрачный PNG.")}</small>}
          </div>}
          {alert}
          <div className="sl-edit">
            <canvas ref={crop} className="sl-crop" data-circle={spec.shape==="circle"} title={t("გადაათრიე ფოტო","Drag the photo","Перетащите фото")}
              onPointerDown={(e)=>{drag.current={x:e.clientX,y:e.clientY,start:a};e.currentTarget.setPointerCapture(e.pointerId);}}
              onPointerMove={move} onLostPointerCapture={()=>{drag.current=null;}} />
            <div>
              <div className="sl-options">
                <button type="button" aria-pressed={!a.fill} onClick={()=>adjust({fill:false,zoom:100,x:50,y:50})}>{t("სრულად","Fit","Целиком")}</button>
                <button type="button" aria-pressed={a.fill} onClick={()=>adjust({fill:true,zoom:100,x:50,y:50})}>{t("შევსება","Fill","Заполнить")}</button>
                <button type="button" disabled={cutting} title={t("შემობრუნება","Rotate","Повернуть")} onClick={()=>{if(picture){
                  const rotated=rotatePicture(picture);
                  setPicture(rotated);
                  if(cut)setIsolated({source:rotated,cut:rotatePicture(cut)});
                }adjust({x:50,y:50});}}><RotateCw size={16}/></button>
              </div>
              <Slider label={t("ზუმი","Zoom","Масштаб")} value={a.zoom} unit="%" min={60} max={320} change={zoom=>adjust({zoom})}/>
              <small>{wall ? t("გადაათრიე ფოტო. ოქროსფერი კვადრატი სანათის ადგილს აჩვენებს.","Drag the photo. The gold square marks the lamp.","Перетащите фото. Золотой квадрат обозначает светильник.") : t("კადრის შესაცვლელად გადაათრიე ფოტო.","Drag the photo to reposition.","Перетаскивайте фото для настройки.")}</small>
            </div>
          </div>
          {wall && front.controls}
          <div className="sl-field"><b>{t("გამოსახულება","Image","Изображение")}</b>
            <div className="sl-options">
              <button type="button" aria-pressed={spec.style==="photo"} onClick={()=>update({style:"photo"})}>{t("ფოტო","Photo","Фото")}</button>
              <button type="button" aria-pressed={spec.style==="silhouette"} onClick={()=>update({style:"silhouette"})}>{t("სილუეტი","Silhouette","Силуэт")}</button>
              <button type="button" aria-pressed={a.negative} onClick={()=>adjust({negative:!a.negative})}><Contrast size={15}/>{t("ინვერსია","Invert","Инверсия")}</button>
            </div>
          </div>
          {wall && <div className="sl-field">
            <Slider label={t("ჩრდილის სიმუქე","Shadow depth","Глубина тени")} value={-a.brightness} min={-65} max={65} change={v=>adjust({brightness:-v})}/>
            <small className="sl-tip">{t("მკვეთრი სილუეტისთვის გამოიყენე ფოტო ნათელ ფონზე ან გამჭვირვალე PNG.","For a distinct silhouette, try a light background or a transparent PNG.","Для чёткого силуэта выберите светлый фон или прозрачный PNG.")}</small>
          </div>}
          <div className="sl-field"><b>{t("პროექციის ფორმა","Projection shape","Форма проекции")}</b><div className="sl-options sl-shapes">
            {lampShapes.map((shape)=>{const Icon=shapes[shape];return <button key={shape} type="button" aria-pressed={spec.shape===shape} onClick={()=>update({shape})}><Icon size={20}/>{shapeName[shape]}</button>;})}
          </div></div>
          <div className="sl-field"><b>{t("სინათლის ფერი","Light colour","Цвет свечения")}</b><div className="sl-options">
            {Object.entries(lightName).map(([k,label])=>{const color=k as ShadowSpec["color"];return <button key={k} type="button" aria-pressed={spec.color===k} onClick={()=>{update({color});setView("wall");setOn(true);}}><i style={{background:lights[color]}}/>{label}</button>;})}
          </div></div>
          {wall ? <Slider label={t("ჩრდილის გაშლა","Shadow spread","Размах тени")} value={spec.spread ?? 5} unit="×" min={4} max={7} change={spread=>{update({spread});setView("wall");setOn(true);}}/>
          : <Slider label={t("მანძილი კედლამდე","Distance to wall","До стены")} value={spec.distance} unit={" "+cm} min={15} max={150} change={distance=>{update({distance});setView("wall");setOn(true);}}/>}
          <div className="sl-field"><b>{t("ზომა","Size","Размер")} · {Math.round(g.w)} × {Math.round(g.h)} {mm}</b><div className="sl-options">
            {lampSizes.map((size)=><button type="button" key={size} aria-pressed={spec.size===size} onClick={()=>update({size})}>{size/10} {cm}</button>)}
          </div></div>
          {(admin || !wall || spec.style==="photo") && <details className="sl-details"><summary>{admin ? wall ? t("დეტალები და LED","Detail and LED","Детали и LED") : t("სიკაშკაშე, დეტალები და LED","Tone, detail and LED","Тон, детализация и LED") : t("სიკაშკაშე და კონტრასტი","Brightness and contrast","Яркость и контраст")}</summary>
            {!wall && <Slider label={t("სიკაშკაშე","Brightness","Яркость")} value={a.brightness} min={-65} max={65} change={brightness=>adjust({brightness})}/>}
            {spec.style==="photo" && <Slider label={t("კონტრასტი","Contrast","Контраст")} value={a.contrast} min={30} max={230} change={contrast=>adjust({contrast})}/>}
            {admin && <><div className="sl-options">
              <button type="button" aria-pressed={spec.detail==="fine"} onClick={()=>update({detail:"fine"})}>{t("წვრილი","Fine","Мелкие")}</button>
              <button type="button" aria-pressed={spec.detail==="bold"} onClick={()=>update({detail:"bold"})}>{t("მსხვილი","Bold","Крупные")}</button>
            </div>
            <b>{t("LED-ის დიამეტრი","LED diameter","Диаметр LED")}</b>
            <div className="sl-options">{([5,8,10] as const).map((led)=><button key={led} type="button" aria-pressed={spec.led===led} onClick={()=>update({led})}>Ø {led} {mm}</button>)}</div>
            <p>{wall ? t("ერთი პატარა ფართოკუთხიანი LED წინა საფარში ჯდება და კედლისკენ ანათებს. ფერი არჩეულ LED-ზეა დამოკიდებული.","A small wide-angle LED fits into the front cover facing the wall. Its colour sets the light colour.","Небольшой широкоугольный LED в передней крышке направлен к стене. Цвет зависит от светодиода.") : t("საუკეთესო შედეგისთვის გამოიყენე ერთი პატარა, ფართოკუთხიანი LED ბნელ ოთახში. ფერი არჩეულ LED-ზეა დამოკიდებული.","Use one small, wide-angle LED in a dark room. The LED determines the actual colour.","Используйте один небольшой широкоугольный LED в тёмной комнате. Цвет зависит от светодиода.")}</p></>}
          </details>}
          {summary}
          <button type="button" className="b-main" disabled={loading || (!!picture?.file && (!ready || !settings.open))} onClick={()=>{
            if (!picture?.file) return input.current?.click();
            if (ready) {setOrder(true); setError(""); scroll(true);}
          }}>{picture?.file?t("შეკვეთაზე გადასვლა","Continue to order","Перейти к заказу"):t("შეკვეთისთვის ატვირთე ფოტო","Upload your photo to order","Загрузить фото для заказа")}<ArrowRight size={17}/></button>
          {admin && <>
            <AdminFiles t={t} form={()=>{const f=form();f?.set("format","3mf");return f;}} ready={valid && !loading && !cutting && !front.busy}
              label={t("ერთიანი 3MF","Complete 3MF","Единый 3MF")} note={t("ყველა ნაწილი · Bambu Studio","All parts · Bambu Studio","Все детали · Bambu Studio")}/>
            <AdminFiles t={t} form={()=>form()} ready={valid && !loading && !cutting && !front.busy} label={t("სრული არქივი","Full archive","Полный архив")} note="STL · 3MF · PNG · ZIP"/>
          </>}
          <button type="button" className="b-quiet" onClick={()=>{setSpec(defaults);front.reset();setUseCut(false);setCutError(false);setAdjust(picture?.file||wall?initialPhoto:sampleAdjust);setOn(true);setView("wall");scroll();}}><RotateCcw size={15}/>{t("პარამეტრების აღდგენა","Reset settings","Сбросить настройки")}</button>
          <p className="sl-hint">{t("ფოტო იგზავნება მხოლოდ შეკვეთისას.","Your photo stays on this device until you order.","Фото отправляется только при заказе.")}</p>
        </div>}
      </div>
    </div>
  </div>;
}

"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, CheckCircle2, LoaderCircle, LockKeyhole, Mic, Square, Trash2, Upload, Box, Eye } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { MakerModel } from "@/lib/maker/build";
import {
  filaments,
  filamentKeys,
  filamentLuminance,
  readMaker,
  makerPrice,
  sizes,
  barCount,
  albumPreset,
  type AlbumPreset,
  albumFits,
  albumMotifs,
  type AlbumSpec,
  type Filament,
  type MakerProduct,
  type MakerSpec,
  type OrnamentSpec,
  type KeychainSpec,
  type TopperSpec,
  type PuzzleSpec,
  type DuoSpec,
  type VoiceSpec,
} from "@/lib/maker/spec";
import { cleanText, type FontKey } from "@/lib/maker/text";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import { AdminFiles, errorText, type Config } from "../print-lab/shared";
import { MeshView, type MeshViewHandle, type Orbit } from "./MeshView";
import { prepareVoice, record, MAX_SECONDS, type Voice } from "./audio";
import { albumTheme, AlbumPreviewLink, AlbumPhotos, AlbumSize, AlbumSlider, AlbumCovers, useAlbum } from "./Album";
import type { MakerJob, MakerReply } from "./maker.worker";

type T = (ka: string, en: string, ru: string) => string;
type Draft = MakerSpec;

const sampleBars = Array.from({ length: barCount }, (_, i) => Math.round(8 + 88 * Math.abs(Math.sin(i / 4.3) * Math.sin(i / 19 + 0.6))));

function defaults(product: MakerProduct, locale: Locale, preset = albumPreset({})): Draft {
  const pick = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  switch (product) {
    case "album":
      return { product, ...preset, ...albumTheme(preset.style), title: preset.cover === "title" ? pick("ჩვენ", "Us", "Мы") : "",
        subtitle: "2026", clearance: 0.3, loop: preset.binding === "slide" };
    case "ornament":
      return { product, shape: "ball", size: 85, name: pick("ნინო", "Emma", "Анна"), line2: "2027", font: "sans", colors: ["red", "gold"] };
    case "keychain":
      return { product, style: "bubble", text: pick("მარიამი", "Sophie", "Мария"), font: "sans", size: 13, colors: ["white", "purple"] };
    case "topper":
      return { product, line1: pick("გილოცავ", "Happy Birthday", "С днём рождения"), line2: pick("ნინო 30", "Emma 30", "Анна 30"), font: "serif", width: 150, deco: "heart", colors: ["gold"] };
    case "puzzle":
      return { product, name: pick("ნიკა", "Luca", "Миша"), size: 50, capitals: false, colors: ["wood", "red", "blue", "yellow", "green"] };
    case "duo":
      return { product, a: pick("ნინო", "EMMA", "АННА"), b: pick("გიგა", "NOAH", "ИВАН"), cell: 25, capitals: true, colors: ["white"] };
    case "voice":
      return { product, style: "bars", size: 180, title: pick("მიყვარხარ", "I love you", "Люблю тебя"), subtitle: "14.02.2027", font: "sans", bars: sampleBars, qr: true, colors: ["white", "black"] };
  }
}
const startOrbit = (p: MakerProduct): Orbit => (p === "album" ? { yaw: 18, pitch: 61 } : p === "duo" ? { yaw: 38, pitch: 20 } : { yaw: -12, pitch: 58 });

export function names(t: T): Record<MakerProduct, string> {
  return {
    album: t("შენი ფოტოალბომი", "Your photo book", "Ваш фотоальбом"),
    ornament: t("საახალწლო სათამაშო სახელით", "Name Christmas ornament", "Ёлочная игрушка с именем"),
    keychain: t("სახელიანი ბრელოკი", "Name keychain", "Брелок с именем"),
    topper: t("ტორტის ტოპერი", "Cake topper", "Топпер для торта"),
    puzzle: t("სახელის თავსატეხი", "Name puzzle", "Пазл с именем"),
    duo: t("ორი სახელი ერთ ფიგურაში", "Two names, one sculpture", "Два имени в одной фигуре"),
    voice: t("ხმის ქანდაკება", "Voice sculpture", "Скульптура голоса"),
  };
}

function problem(t: T, code: string) {
  const known: Record<string, string> = {
    "design:long": t("ტექსტი ამ ზომისთვის გრძელია. შეამოკლე ან აირჩიე უფრო დიდი ზომა.", "The text is too long for this size. Shorten it or pick a larger size.", "Текст слишком длинный для этого размера. Сократите его или выберите размер больше."),
    "design:large": t("დიზაინი ძალიან დიდია. აირჩიე უფრო მცირე ზომა ან შეამოკლე ტექსტი.", "Choose a smaller size or shorten the text to fit.", "Уменьшите размер или сократите текст."),
    "design:glyph": t("ერთ-ერთი სიმბოლო შრიფტში არ არის. გამოიყენე ქართული, ლათინური ან კირილიცა.", "A character is missing from the font. Use Georgian, Latin or Cyrillic letters.", "Одного символа нет в шрифте. Используйте грузинские, латинские или русские буквы."),
    "design:text": t("ჩაწერე ტექსტი.", "Type some text.", "Введите текст."),
    "design:geometry": t("მოდელი ვერ აიგო. შეცვალე ტექსტი ან ზომა.", "Could not build the model. Change the text or size.", "Не удалось построить модель. Измените текст или размер."),
    "design:runtime": t("ესკიზი ვერ ჩაიტვირთა. განაახლე გვერდი.", "The preview could not load. Refresh the page.", "Эскиз не загрузился. Обновите страницу."),
    preview: t("ესკიზი ვერ შეინახა. სცადე ხელახლა.", "Could not save the preview. Please retry.", "Не удалось сохранить эскиз. Повторите."),
    audio: t("ჩაწერე ან ატვირთე ხმა (0.5–30 წამი).", "Record or upload a voice clip (0.5–30 seconds).", "Запишите или загрузите голос (0,5–30 секунд)."),
    insecure: t(
      "მიკროფონი მიუწვდომელია. შეგიძლია ატვირთო ხმოვანი შეტყობინება ან ჩანაწერი.",
      "The microphone is unavailable. Upload a voice message or recording.",
      "Микрофон недоступен. Загрузите голосовое сообщение или запись.",
    ),
    denied: t("მიკროფონზე წვდომა არ მოგვცა. ნება დართე ბრაუზერში ან ატვირთე ფაილი.", "Microphone access was blocked. Allow it in the browser or upload a file.", "Доступ к микрофону запрещён. Разрешите его или загрузите файл."),
    silent: t("ჩანაწერში ხმა არ ისმის. სცადე ხელახლა.", "The recording is silent. Please try again.", "В записи нет звука. Попробуйте снова."),
    short: t("ჩანაწერი ძალიან მოკლეა.", "The recording is too short.", "Запись слишком короткая."),
    audioSize: t("ჩანაწერი 40 მბ-ს აჭარბებს. აირჩიე უფრო მოკლე ჩანაწერი.", "The recording is over 40 MB. Try a shorter clip.", "Размер записи больше 40 МБ. Выберите запись покороче."),
    decode: t("ეს აუდიო ფაილი ვერ წავიკითხეთ. სცადე MP3, M4A, WAV ან OGG.", "Could not read this audio file. Try MP3, M4A, WAV or OGG.", "Не удалось прочитать файл. Попробуйте MP3, M4A, WAV или OGG."),
  };
  return known[code] ?? errorText(t, code);
}

function Swatches({ t, label, value, onChange, locale, disabled }: { t: T; label: string; value: Filament; onChange: (f: Filament) => void; locale: Locale; disabled?: (f: Filament) => boolean }) {
  return (
    <fieldset>
      <legend className="b-label">
        {label} <small>{filaments[value][locale]}</small>
      </legend>
      <div className="mk-swatches" role="radiogroup" aria-label={label}>
        {filamentKeys.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value === k}
            aria-label={filaments[k][locale]}
            title={filaments[k][locale]}
            disabled={disabled?.(k)}
            style={{ background: filaments[k].hex }}
            onClick={() => onChange(k)}
          >
            {value === k && <Check aria-hidden size={17} strokeWidth={3} color={filamentLuminance(k) > 150 ? "#173735" : "#fff"} />}
          </button>
        ))}
      </div>
      {disabled && <small className="mk-note">{t("QR კოდი უკეთ იკითხება მუქი ფერით ღია ფონზე.", "A dark QR code on a light background is easier to scan.", "Тёмный QR-код на светлом фоне легче сканировать.")}</small>}
    </fieldset>
  );
}

function Choice<V extends string | number>({ legend, value, options, onChange }: { legend: string; value: V; options: [V, string, string?][]; onChange: (v: V) => void }) {
  return (
    <fieldset>
      <legend className="b-label">{legend}</legend>
      <div className="b-choice pl-sizes">
        {options.map(([v, label, note]) => (
          <button key={String(v)} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
            <span>{label}</span>
            {note && <small>{note}</small>}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function TextField({ label, value, max, onChange, placeholder, required, nameOnly, onFocus }: {
  label: string; value: string; max: number; onChange: (v: string) => void; placeholder?: string;
  required?: boolean; nameOnly?: boolean; onFocus?: () => void;
}) {
  const text = cleanText(value, max);
  const invalid = text === null || (required && !text) || (nameOnly && /[^\p{L}\p{N}]/u.test(value));
  return (
    <label className="mk-field">
      <span className="b-line">
        {label}
        <small>
          {Array.from(value).length}/{max}
        </small>
      </span>
      <input value={value} maxLength={max} required={required} aria-invalid={!!invalid} onFocus={onFocus} placeholder={placeholder} spellCheck={false} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function MakerStudio({
  locale,
  settings,
  admin,
  product,
  qrSample,
  photoLink,
  preset,
  showOpen,
}: {
  locale: Locale;
  settings: Config;
  admin: boolean;
  product: MakerProduct;
  qrSample: string;
  photoLink?: string;
  preset?: AlbumPreset;
  showOpen?: boolean;
}) {
  const t: T = (ka, en, ru) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const mm = t("მმ", "mm", "мм");
  const title = names(t)[product];
  const [draft, setDraft] = useState<Draft>(() => defaults(product, locale, preset));
  const [model, setModel] = useState<MakerModel | null>(null);
  const [building, setBuilding] = useState(true);
  const [buildError, setBuildError] = useState("");
  const [orbit, setOrbit] = useState<Orbit>(startOrbit(product));
  const [voice, setVoice] = useState<Voice | null>(null);
  const [rec, setRec] = useState<{ stop: () => void } | null>(null);
  const [level, setLevel] = useState(0);
  const [recStart, setRecStart] = useState(0);
  const [now, setNow] = useState(0);
  const [audioBusy, setAudioBusy] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(false);
  const album = useAlbum(draft.product === "album" ? draft : null, order, rear => {
    setOrbit(o => rear ? {yaw:180,pitch:-89.9} : o.pitch < 0 ? startOrbit("album") : o);
  },showOpen);
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState("");
  const worker = useRef<Worker | null>(null);
  const job = useRef(0);
  const pending = useRef(false);
  const view = useRef<MeshViewHandle>(null);
  const stage = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);

  const spec = useMemo(() => readMaker(draft), [draft]);
  const key = spec ? JSON.stringify(spec) : "";
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }) as Draft);

  useEffect(() => {
    const w = new Worker(new URL("./maker.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<MakerReply>) => {
      if (e.data.id !== job.current) return;
      setBuilding(false);
      if ("error" in e.data) setBuildError("design:" + e.data.error);
      else {
        setBuildError("");
        setModel(e.data.model);
      }
    };
    w.onerror = (e) => {
      e.preventDefault();
      setBuilding(false);
      setBuildError("design:runtime");
    };
    worker.current = w;
    return () => {
      w.terminate();
      worker.current = null;
    };
  }, []);
  useEffect(() => {
    const id = ++job.current;
    if (!spec) {
      setBuilding(false);
      setBuildError("");
      return;
    }
    setBuilding(true);
    const timer = setTimeout(() => worker.current?.postMessage({ id, spec, qr: qrSample } satisfies MakerJob), 220);
    return () => clearTimeout(timer);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!rec) return;
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [rec]);
  useEffect(
    () => () => {
      if (voice) URL.revokeObjectURL(voice.url);
    },
    [voice],
  );

  const price = spec ? makerPrice(settings.prices, spec) : null;
  const quote = price == null ? t("შეთანხმებით", "On request", "По запросу") : price + " ₾";
  const fresh = !building && !!model && !buildError;
  const needsVoice = product === "voice" && !voice;
  const editingVoice = !!rec || audioBusy;
  const ready = !!spec && fresh && !needsVoice && !editingVoice && album.complete;
  const dims = model ? model.size.slice(0, product === "duo" || product === "album" ? 3 : 2).join(" × ") + " " + mm : "";

  function scroll(toForm = false) {
    requestAnimationFrame(() => (toForm ? form : stage).current?.scrollIntoView({ block: "start" }));
  }
  async function takeAudio(blob: Blob) {
    setAudioBusy(true);
    setError("");
    try {
      const v = await prepareVoice(blob);
      setVoice(v);
      set({ bars: v.bars } as Partial<VoiceSpec>);
    } catch (e) {
      const m = (e as Error).message;
      setError(m === "silent" || m === "short" ? m : "decode");
    } finally {
      setAudioBusy(false);
    }
  }
  async function startRecording() {
    setError("");
    setAudioBusy(true);
    try {
      const r = await record(setLevel);
      setRec(r);
      setAudioBusy(false);
      setRecStart(Date.now());
      setNow(Date.now());
      const blob = await r.done;
      setRec(null);
      setLevel(0);
      await takeAudio(blob);
    } catch (e) {
      setRec(null);
      setAudioBusy(false);
      const m = (e as Error).message;
      setError(m === "insecure" ? "insecure" : (e as DOMException).name === "NotAllowedError" ? "denied" : "insecure");
    }
  }
  async function send(data: FormData) {
    if (!ready || !spec || pending.current || !order) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const png = await view.current?.snapshot();
      if (!png) throw Error("preview");
      data.set("preview", png, "preview.png");
      if (spec.product === "album") album.append(data);
      if (voice) data.set("audio", voice.wav, "voice.wav");
      data.set("locale", locale);
      data.set("spec", JSON.stringify(spec));
      data.set("price", String(price ?? "quote"));
      const res = await fetch("/api/maker", { method: "POST", body: data, headers: { "x-pijilo": "maker" } });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.reference) throw Error(result.error ?? "save");
      setRef(String(result.reference));
      scroll(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const invalid = !spec;
  const notice = error || buildError || (!settings.open ? "closed" : "");
  const alert = notice ? (
    <div className="b-error" role="alert">
      {problem(t, notice)}
    </div>
  ) : null;
  const warnings = Array.from(new Set((fresh && spec ? model?.warnings ?? [] : []).map((w) =>
    w === "scaled"
      ? t("ტექსტი შემცირდა, რომ ზომაში ჩაეტიოს.", "The text was scaled down to fit.", "Текст уменьшен, чтобы поместиться.")
      : w === "small"
        ? t("ასოები პატარაა. შეამოკლე ტექსტი ან აირჩიე დიდი ზომა.", "The letters are small. Shorten the text or choose a larger size.", "Буквы мелкие. Сократите текст или выберите размер больше.")
        : w === "islands" || w === "legibility"
          ? t(
              "სახელები სხვადასხვა სიგრძისაა, ამიტომ ასოები უფრო თხელია. ორივე მხრიდან შეამოწმე, კარგად იკითხება თუ არა.",
              "The names differ in length, so the letters are thinner. Check both views for legibility.",
              "Имена разной длины, поэтому буквы тоньше. Проверьте читаемость с обеих сторон.",
            )
          : w,
  )));
  const colours = Array.from(new Set<Filament>((spec ?? draft).colors));
  const design = spec ?? draft;
  const inscription =
    design.product === "ornament" ? [design.name, design.line2] :
    design.product === "keychain" ? [design.text] :
    design.product === "duo" ? [design.a, design.b] :
    design.product === "voice" && !(design.style === "radial" && design.qr) ? [design.title, design.subtitle] :
    design.product === "album" ? [design.title, design.cover === "title" && design.subtitle] : [];
  const words = inscription.filter(Boolean).join(" / ");
  const relief = t("4 ფერი · 3D", "4-colour 3D", "4 цвета · 3D");
  const photo = t("ფოტოქაღალდი", "Photo paper", "Фотобумага");
  const summary = (
    <div className="lt-summary mk-summary">
      <div className="b-line">
        <strong>{title}</strong>
        <strong>{quote}</strong>
      </div>
      {words && <b className="mk-words">{words}</b>}
      <small>
        {dims && fresh && spec && <>{dims} · </>}
        {admin && "PLA · "}{colours.map((c) => filaments[c][locale]).join(" + ")}
        {design.product === "album" && <>
          <br/>
          {design.binding === "case" ? t("მყარი ყუა","Hard spine","Твёрдый корешок") : design.binding === "book" ? t("წიგნი","Book","Книга") : t("გამოსაწევი","Sliding","Выдвижной")}
          {" · "}{design.count} × {design.width}×{design.height} {mm} · {design.filled
            ? design.pages === "ams" ? relief : photo : t("ცარიელი ჩარჩოები", "Empty frames", "Пустые рамки")}
          <br/>{t("ყდა","Cover","Обложка")} · {design.cover === "ams" ? relief : design.cover === "paper" ? photo : t("წარწერა","Lettering","Надпись")}
          {design.rear !== "plain" && <> · {design.binding==="case" ? t("შიდა ყდა","Inside cover","Внутри") : t("უკანა ყდა","Back","Сзади")} · {design.rear === "ams" ? relief : photo}</>}
        </>}
        {design.product === "voice" && <>
          {" · "}{design.qr ? t("QR კოდით", "With QR", "С QR-кодом") : t("QR-ის გარეშე", "No QR", "Без QR")}
          {voice && " · " + voice.seconds.toFixed(1) + " " + t("წმ", "s", "с")}
        </>}
      </small>
      <span className="pl-dots" aria-hidden>
        {colours.map((c, i) => (
          <i key={i} style={{ background: filaments[c].hex }} />
        ))}
      </span>
    </div>
  );
  const fonts: [FontKey, string][] = [
    ["sans", t("თანამედროვე", "Modern", "Современный")],
    ["serif", t("კლასიკური", "Classic", "Классический")],
    ["script", t("კალიგრაფიული", "Script", "Каллиграфия")],
  ];
  const fontChoice = (value: FontKey, onChange: (f: FontKey) => void) => (
    <Choice legend={t("შრიფტი", "Font", "Шрифт")} value={value} options={fonts} onChange={onChange} />
  );
  const views: [string, Orbit][] =
    product === "duo"
      ? [
          [t("სახელი 1", "Name 1", "Имя 1"), { yaw: 0, pitch: 4 }],
          [t("სახელი 2", "Name 2", "Имя 2"), { yaw: 90, pitch: 4 }],
          ["3D", startOrbit(product)],
        ]
      : [
          [t("ზემოდან", "Top", "Сверху"), { yaw: 0, pitch: 90 }],
          ["3D", startOrbit(product)],
        ];

  // ── Product controls ──
  let controls: React.ReactNode = null;
  if (draft.product === "album") {
    const d = draft;
    const change = (patch: Partial<AlbumSpec>) => set(patch);
    const cover = (patch: Partial<AlbumSpec>) => {
      change(patch);
      album.open(0);
    };
    const motifs = {
      heart: "♥ " + t("გული","Heart","Сердце"),
      daisy: "✿ " + t("გვირილა","Daisy","Ромашка"),
      stars: "✦ " + t("ვარსკვლავები","Stars","Звёзды"),
      none: t("სადა","Plain","Без рисунка"),
    };
    controls = (
      <>
        <fieldset className="ab-binding" disabled={album.loading}>
          <legend className="b-label ab-label">{t("როგორ იხსნება ალბომი?", "How does it open?", "Как открывается альбом?")}<AlbumPreviewLink t={t}/></legend>
          <div className="b-choice">
            {(["case","book","slide"] as const).map(binding=><button type="button" key={binding} aria-pressed={d.binding===binding}
              onClick={()=>{
                const reset = binding!=="book" && d.width>60 ? {width:30,height:40} : {};
                change({binding,...reset,loop:binding==="slide"});
                album.open(1);
              }}>
              {binding !== "slide" ? <BookOpen size={17}/> : <ArrowRight size={17}/>}
              {binding==="case" ? t("მყარი ყუა","Hard spine","С корешком") : binding === "book" ? t("წიგნივით","Page turn","Как книга") : t("გამოსაწევი","Slide out","Выдвижной")}
            </button>)}
          </div>
        </fieldset>
        {d.binding==="case" && <p className="ab-note">{t("გახსენი ყდა წიგნივით და ფოტოები მარჯვნივ გამოაცურე.","Open the cover like a book and slide the photos out to the right.","Откройте обложку и выдвиньте фотографии вправо.")}</p>}
        {d.binding==="book" && d.count % 2 === 1 && <p className="ab-note">{t("კენტი რაოდენობის ფოტოებისას ბოლო გვერდი ცარიელი რჩება.", "With an odd number of photos the last page stays blank.", "Если снимков нечётное число, последняя страница останется пустой.")}</p>}
        <AlbumCovers t={t} s={d} change={change} album={album} admin={admin}/>
        <AlbumSize t={t} s={d} change={change} album={album}/>
        <AlbumPhotos t={t} s={d} change={change} album={album}/>
        <h2 className="ab-heading ab-label">{t("წარწერა და ფერები", "Lettering and colours", "Надпись и цвета")}<AlbumPreviewLink t={t}/></h2>
        {d.cover === "title" && <Choice legend={t("დეკორი","Motif","Декор")} value={d.motif} options={albumMotifs.map(m => [m, motifs[m]])}
          onChange={motif => cover({motif})}/>}
        <TextField label={t("წარწერა", "Title", "Надпись")} value={d.title} max={16} onChange={title => cover({title})}/>
        {d.cover === "title" && <TextField label={t("მეორე ხაზი ან თარიღი","Second line or date","Вторая строка или дата")} value={d.subtitle} max={16} onChange={subtitle => cover({subtitle})}/>}
        {fontChoice(d.font, font => cover({font}))}
        {[t("ყდა","Cover","Обложка"), t("დეკორი და წარწერა","Motif and lettering","Декор и надпись"), t("ჩარჩოები","Frames","Рамки")].map((label, i) =>
          <Swatches key={i} t={t} locale={locale} label={label} value={d.colors[i]} onChange={c => {
            const colors: AlbumSpec["colors"] = [...d.colors];
            colors[i] = c;
            if (i === 2) { change({colors}); album.open(1); }
            else cover({colors});
          }}/>
        )}
        {d.width <= 60 && <Choice legend={t("სამაგრი","Attachment","Крепление")} value={+d.loop} options={[
          [1, t("ბრელოკი","Keychain","Брелок")], [0, t("რგოლის გარეშე","No loop","Без петли")]
        ]} onChange={v => change({loop: !!v})}/>}
        {admin && d.binding !== "book" && <details className="ab-custom">
          <summary>{t("რელსების მორგება","Sliding fit","Зазор направляющих")}</summary>
          <Choice legend={t("ღრეჩო", "Clearance", "Зазор") + " · " + mm} value={d.clearance}
            options={albumFits.map(n => [n, String(n)])} onChange={clearance => change({clearance})}/>
          <small>{t("სტანდარტული ღრეჩოა 0.3 მმ. მეტი ღრეჩოთი ჩარჩო უფრო თავისუფლად მოძრაობს.", "Standard clearance is 0.3 mm. A wider gap gives a looser slide.", "Стандартный зазор 0,3 мм. Чем больше зазор, тем свободнее ход.")}</small>
        </details>}
      </>
    );
  } else if (draft.product === "ornament") {
    const d = draft as OrnamentSpec;
    controls = (
      <>
        {photoLink && (
          <div className="b-choice mk-modes">
            <button type="button" aria-pressed>
              {t("სახელით", "With a name", "С именем")}
            </button>
            <a href={photoLink}>{t("ფოტოთი", "With a photo", "С фото")}</a>
          </div>
        )}
        <Choice
          legend={t("ფორმა", "Shape", "Форма")}
          value={d.shape}
          options={[
            ["ball", t("ბურთი", "Bauble", "Шар")],
            ["star", t("ვარსკვლავი", "Star", "Звезда")],
            ["tree", t("ნაძვი", "Tree", "Ёлка")],
            ["heart", t("გული", "Heart", "Сердце")],
          ]}
          onChange={(shape) => set({ shape })}
        />
        <TextField label={t("სახელი", "Name", "Имя")} value={d.name} max={14} required onChange={(name) => set({ name })} />
        <TextField label={t("მეორე ხაზი (წელი, თარიღი)", "Second line (year, date)", "Вторая строка (год, дата)")} value={d.line2} max={14} onChange={(line2) => set({ line2 })} />
        <Choice legend={t("ზომა", "Size", "Размер") + " · " + mm} value={d.size} options={sizes.ornament.map((s) => [s, String(s)])} onChange={(size) => set({ size })} />
        {fontChoice(d.font, (font) => set({ font }))}
        <Swatches t={t} locale={locale} label={t("ფონი", "Base", "Основа")} value={d.colors[0]} onChange={(c) => set({ colors: [c, d.colors[1]] })} />
        <Swatches t={t} locale={locale} label={t("წარწერა", "Lettering", "Надпись")} value={d.colors[1]} onChange={(c) => set({ colors: [d.colors[0], c] })} />
      </>
    );
  } else if (draft.product === "keychain") {
    const d = draft as KeychainSpec;
    controls = (
      <>
        <Choice
          legend={t("სტილი", "Style", "Стиль")}
          value={d.style}
          options={[
            ["bubble", t("კონტურით", "Outline", "По контуру")],
            ["tag", t("ფირფიტა", "Tag", "Табличка")],
          ]}
          onChange={(style) => set({ style })}
        />
        <TextField label={t("სახელი ან სიტყვა", "Name or word", "Имя или слово")} value={d.text} max={16} required onChange={(text) => set({ text })} />
        <Choice legend={t("ასოს სიმაღლე", "Letter height", "Высота букв") + " · " + mm} value={d.size} options={sizes.keychain.map((s) => [s, String(s)])} onChange={(size) => set({ size })} />
        {fontChoice(d.font, (font) => set({ font }))}
        <Swatches t={t} locale={locale} label={t("ფონი", "Base", "Основа")} value={d.colors[0]} onChange={(c) => set({ colors: [c, d.colors[1]] })} />
        <Swatches t={t} locale={locale} label={t("ასოები", "Letters", "Буквы")} value={d.colors[1]} onChange={(c) => set({ colors: [d.colors[0], c] })} />
      </>
    );
  } else if (draft.product === "topper") {
    const d = draft as TopperSpec;
    const two = d.colors.length === 2;
    controls = (
      <>
        <TextField label={t("პირველი ხაზი", "First line", "Первая строка")} value={d.line1} max={20} onChange={(line1) => set({ line1 })} />
        <TextField label={t("მეორე ხაზი (სურვილისამებრ)", "Second line (optional)", "Вторая строка (необязательно)")} value={d.line2} max={24} onChange={(line2) => set({ line2 })} />
        <Choice
          legend={t("დეკორი", "Decoration", "Декор")}
          value={d.deco}
          options={[
            ["heart", "♥"],
            ["stars", "★"],
            ["rings", "⚭"],
            ["crown", "♛"],
            ["none", t("არა", "None", "Нет")],
          ]}
          onChange={(deco) => set({ deco })}
        />
        <Choice legend={t("სიგანე", "Width", "Ширина") + " · " + mm} value={d.width} options={sizes.topper.map((s) => [s, String(s)])} onChange={(width) => set({ width })} />
        {fontChoice(d.font, (font) => set({ font }))}
        <Choice
          legend={t("ფერები", "Colours", "Цвета")}
          value={two ? "two" : "one"}
          options={[
            ["one", t("ერთი ფერი", "One colour", "Один цвет")],
            ["two", t("ფონი + ასოები", "Backing + letters", "Фон + буквы")],
          ]}
          onChange={(v) => set({ colors: v === "two" ? ["white", d.colors[0]] : [d.colors[d.colors.length - 1]] })}
        />
        {two ? (
          <>
            <Swatches t={t} locale={locale} label={t("ფონი", "Backing", "Фон")} value={d.colors[0]} onChange={(c) => set({ colors: [c, d.colors[1]!] })} />
            <Swatches t={t} locale={locale} label={t("ასოები", "Letters", "Буквы")} value={d.colors[1]!} onChange={(c) => set({ colors: [d.colors[0], c] })} />
          </>
        ) : (
          <Swatches t={t} locale={locale} label={t("ფერი", "Colour", "Цвет")} value={d.colors[0]} onChange={(c) => set({ colors: [c] })} />
        )}
      </>
    );
  } else if (draft.product === "puzzle") {
    const d = draft as PuzzleSpec;
    controls = (
      <>
        <TextField label={t("სახელი (მხოლოდ ასოები)", "Name (letters only)", "Имя (только буквы)")} value={d.name} max={10} onChange={(name) => set({ name: name.replace(/\s/g, "") })} />
        <Choice legend={t("ასოს სიმაღლე", "Letter height", "Высота букв") + " · " + mm} value={d.size} options={sizes.puzzle.map((s) => [s, String(s)])} onChange={(size) => set({ size })} />
        <Choice
          legend={t("ასოები", "Letters", "Буквы")}
          value={d.capitals ? "caps" : "plain"}
          options={[
            ["plain", t("მხედრული", "As typed", "Как введено")],
            ["caps", t("მთავრული", "Georgian capitals", "Заглавные (груз.)")],
          ]}
          onChange={(v) => set({ capitals: v === "caps" })}
        />
        <Swatches t={t} locale={locale} label={t("დაფა", "Board", "Доска")} value={d.colors[0]} onChange={(c) => set({ colors: [c, d.colors[1], d.colors[2], d.colors[3], d.colors[4]] })} />
        {[1, 2, 3, 4].map((i) => (
          <Swatches
            key={i}
            t={t}
            locale={locale}
            label={t("ასოების ფერი", "Letter colour", "Цвет букв") + " " + i}
            value={d.colors[i]}
            onChange={(c) => set({ colors: d.colors.map((x, k) => (k === i ? c : x)) as PuzzleSpec["colors"] })}
          />
        ))}
      </>
    );
  } else if (draft.product === "duo") {
    const d = draft as DuoSpec;
    const n = Math.max(Array.from(d.a).length, Array.from(d.b).length);
    controls = (
      <>
        <TextField label={t("სახელი 1 (წინიდან)", "Name 1 (from the front)", "Имя 1 (спереди)")} value={d.a} max={8} required nameOnly onFocus={() => setOrbit(views[0][1])} onChange={(a) => set({ a: a.replace(/\s/g, "") })} />
        <TextField label={t("სახელი 2 (გვერდიდან)", "Name 2 (from the side)", "Имя 2 (сбоку)")} value={d.b} max={8} required nameOnly onFocus={() => setOrbit(views[1][1])} onChange={(b) => set({ b: b.replace(/\s/g, "") })} />
        {Array.from(d.a).length !== Array.from(d.b).length && (
          <small className="lt-warning">
            {t("საუკეთესო შედეგი ერთნაირი სიგრძის სახელებით გამოდის.", "Names of the same length work best.", "Лучше всего работают имена одинаковой длины.")}
          </small>
        )}
        <Choice
          legend={t("ასოს სიგანე", "Letter width", "Ширина буквы") + " · " + mm}
          value={d.cell}
          options={sizes.duo.map((s) => [s, String(s), n ? n * s + " " + mm : ""])}
          onChange={(cell) => set({ cell })}
        />
        <Choice
          legend={t("ასოები", "Letters", "Буквы")}
          value={d.capitals ? "caps" : "plain"}
          options={[
            ["caps", t("მთავრული", "Capitals", "Заглавные")],
            ["plain", t("მხედრული", "As typed", "Как введено")],
          ]}
          onChange={(v) => set({ capitals: v === "caps" })}
        />
        <Swatches t={t} locale={locale} label={t("ფერი", "Colour", "Цвет")} value={d.colors[0]} onChange={(c) => set({ colors: [c] })} />
      </>
    );
  } else {
    const d = draft as VoiceSpec;
    const dark = (f: Filament) => d.qr && filamentLuminance(f) < filamentLuminance(d.colors[1]) + 80;
    controls = (
      <>
        <fieldset>
          <legend className="b-label">{t("ხმა", "Voice", "Голос")}</legend>
          <div className="mk-voice">
            {rec ? (
              <button type="button" className="mk-rec" data-live onClick={() => rec.stop()}>
                <Square size={16} />
                <span>
                  {t("გაჩერება", "Stop", "Стоп")} · {Math.min(MAX_SECONDS, Math.floor((now - recStart) / 1000))} / {MAX_SECONDS} {t("წმ", "s", "с")}
                </span>
                <i style={{ transform: "scaleX(" + level + ")" }} />
              </button>
            ) : (
              <button type="button" className="mk-rec" id="mk-record" disabled={audioBusy} onClick={() => void startRecording()}>
                {audioBusy ? <LoaderCircle className="lt-spin" size={16} /> : <Mic size={16} />}
                <span>{voice ? t("თავიდან ჩაწერა", "Record again", "Записать заново") : t("ჩაწერა", "Record", "Записать")}</span>
              </button>
            )}
            <label className="mk-rec">
              <Upload size={16} />
              <span>{t("აუდიო ფაილი", "Audio file", "Аудиофайл")}</span>
              <input
                type="file"
                accept="audio/*,.mp3,.m4a,.wav,.ogg,.opus,.aac"
                disabled={audioBusy || !!rec}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f && f.size <= 40 * 1024 * 1024) void takeAudio(f);
                  else if (f) setError("audioSize");
                }}
              />
            </label>
          </div>
          {voice ? (
            <div className="mk-clip">
              <audio controls src={voice.url} preload="metadata" />
              <button
                type="button"
                disabled={editingVoice}
                aria-label={t("წაშლა", "Remove", "Удалить")}
                onClick={() => {
                  setVoice(null);
                  set({ bars: sampleBars } as Partial<VoiceSpec>);
                }}
              >
                <Trash2 size={17} />
              </button>
            </div>
          ) : (
            <small className="mk-note">
              {t(
                "ჩაწერე სიტყვები, სიცილი ან სიმღერა 30 წამამდე. ტალღა ჩანაწერიდან დაიხატება" + (d.qr ? ", QR კი ამ ჩანაწერს გახსნის." : "."),
                "Record words, laughter or a song, up to 30 seconds. The wave is drawn from the recording" + (d.qr ? " and the QR plays it back." : "."),
                "Запишите слова, смех или песню до 30 секунд. Волна строится по записи" + (d.qr ? ", а QR-код её воспроизводит." : "."),
              )}
            </small>
          )}
        </fieldset>
        <Choice
          legend={t("ფორმა", "Shape", "Форма")}
          value={d.style}
          options={[
            ["bars", t("ფირფიტა", "Plaque", "Табличка")],
            ["radial", t("წრე", "Round", "Круг")],
          ]}
          onChange={(style) => set({ style, size: sizes.voice[style][sizes.voice[style].length - 1] })}
        />
        <Choice legend={t("ზომა", "Size", "Размер") + " · " + mm} value={d.size} options={sizes.voice[d.style].map((s) => [s, String(s)])} onChange={(size) => set({ size })} />
        <Choice
          legend="QR"
          value={d.qr ? "yes" : "no"}
          options={[
            ["yes", t("QR ჩანაწერით", "QR to the recording", "QR на запись")],
            ["no", t("QR-ის გარეშე", "No QR", "Без QR")],
          ]}
          onChange={(v) => set({ qr: v === "yes", colors: v === "yes" && filamentLuminance(d.colors[0]) < filamentLuminance(d.colors[1]) + 80 ? ["white", "black"] : d.colors })}
        />
        {d.qr && <small className="mk-note mk-qr-note">{t(
          "ჩანაწერის მოსმენა ყველას შეეძლება, ვისაც QR კოდი ან მისი ბმული ექნება.",
          "Anyone with the QR code or its link will be able to play your recording.",
          "Любой человек с QR-кодом или ссылкой сможет прослушать запись.",
        )}</small>}
        {!(d.style === "radial" && d.qr) && (
          <>
            <TextField label={t("წარწერა", "Title", "Надпись")} value={d.title} max={26} onChange={(title) => set({ title })} />
            <TextField label={t("მეორე ხაზი", "Second line", "Вторая строка")} value={d.subtitle} max={34} onChange={(subtitle) => set({ subtitle })} />
            {fontChoice(d.font, (font) => set({ font }))}
          </>
        )}
        <Swatches t={t} locale={locale} label={t("ფონი", "Plaque", "Основа")} value={d.colors[0]} onChange={(c) => set({ colors: [c, d.colors[1]] })} disabled={d.qr ? dark : undefined} />
        <Swatches
          t={t}
          locale={locale}
          label={t("ტალღა და წარწერა", "Wave and text", "Волна и текст")}
          value={d.colors[1]}
          onChange={(c) => set({ colors: [d.colors[0], c] })}
          disabled={d.qr ? (f) => filamentLuminance(d.colors[0]) < filamentLuminance(f) + 80 : undefined}
        />
      </>
    );
  }

  const intro: Record<MakerProduct, string> = {
    album: t(
      "აირჩიე ალბომი 3–15 ფოტოსთვის. შეგიძლია დაამატო სურათები ან ჩარჩოები ცარიელი დატოვო.",
      "Choose an album for 3–15 photos. Add your pictures or leave the frames empty.",
      "Выберите альбом на 3–15 фото. Добавьте снимки или оставьте рамки пустыми.",
    ),
    ornament: t(
      "ჩაწერე სახელი, დაამატე წელი და შეარჩიე სათამაშოს ფორმა და ფერები.",
      "Add a name and year, then choose the shape and colours of your ornament.",
      "Добавьте имя и год, затем выберите форму и цвета игрушки.",
    ),
    keychain: t(
      "ჩაწერე სახელი ან მოკლე სიტყვა და შეარჩიე ასოების ფერი. ცვლილებებს მაშინვე დაინახავ.",
      "Enter a name or a short word. Try different colours and see your keychain take shape.",
      "Введите имя или короткое слово. Меняйте цвета и сразу смотрите, как выглядит брелок.",
    ),
    topper: t(
      "წარწერა ტორტისთვის, ორი ფეხით. დაიბეჭდება ერთი ან ორი ფერით.",
      "Lettering for the cake on two stakes, in one or two colours.",
      "Надпись для торта на двух ножках, в одном или двух цветах.",
    ),
    puzzle: t(
      "ბავშვის სახელი ფერად ასოებად და დაფა, რომელშიც ყველა ასოს თავისი ადგილი აქვს.",
      "A child's name as coloured letters, with a board where each letter has its own place.",
      "Имя ребёнка цветными буквами и доска, где у каждой буквы своё место.",
    ),
    duo: t(
      "ჩაწერე ორი სახელი. მოატრიალე ფიგურა, რომ წინიდან ერთი წაიკითხო, გვერდიდან კი მეორე.",
      "Enter two names. Rotate the sculpture to read one from the front and the other from the side.",
      "Введите два имени. Поверните фигурку, чтобы прочитать одно спереди, а другое сбоку.",
    ),
    voice: t(
      "ჩაწერე ან ატვირთე ხმა და ნახე შენი ხმის ტალღა 3D-ში. სურვილისამებრ დაამატე QR კოდი მოსასმენად.",
      "Record or upload a voice clip to see your sound wave in 3D. Add a QR code for playback if you like.",
      "Запишите или загрузите голос, чтобы увидеть звуковую волну в 3D. По желанию добавьте QR-код для прослушивания.",
    ),
  };

  return (
    <div className="b-studio lt-studio pl-studio mk-studio" id="studio" data-maker={product}>
      <nav className="b-top">
        <a href={"/" + locale + "/custom-3d"}>
          <ArrowLeft size={15} /> Personalized 3D
        </a>
        <span>/</span>
        {title}
      </nav>
      <div className="b-shell">
        <div className="b-stage" ref={stage} id={product === "album" ? "album-preview" : undefined}>
          <div className="b-picture pl-scene mk-scene">
            <MeshView
              ref={view}
              album={product === "album" ? album.view : undefined}
              model={model}
              orbit={orbit}
              turn={setOrbit}
              label={title + (dims ? " · " + dims : "")}
              fallback={t("3D ხედი ამ ბრაუზერში არ მუშაობს.", "3D view is not available in this browser.", "3D-просмотр недоступен в этом браузере.")}
            />
            {spec && (building || !model) && !buildError && <LoaderCircle className="lt-loader" />}
            <span className="lt-tag">
              <Box size={13} /> {t("3D ესკიზი", "3D preview", "3D-эскиз")}
            </span>
            {dims && <span className="pl-degrees">{dims}</span>}
            <div className="lt-controls">
              {product === "album" && <button type="button" aria-pressed={orbit.pitch < -80} onClick={() => {album.open(0);setOrbit({yaw:180,pitch:-89.9});}}>
                {t("უკანა ყდა","Back cover","Сзади")}
              </button>}
              {views.map(([label, o]) => (
                <button key={label} type="button" aria-pressed={o.yaw === orbit.yaw && o.pitch === orbit.pitch} onClick={() => setOrbit(o)}>
                  {label === "3D" ? <Box size={14} /> : <Eye size={14} />}
                  {label}
                </button>
              ))}
            </div>
          </div>
          {draft.product === "album" && <AlbumSlider t={t} s={draft} album={album}/>}
          <small className="lt-hint mk-hint">
            {product === "duo"
              ? t("შეამოწმე ორივე სახელი ზემოთ მოცემული ღილაკებით.", "Use the buttons above to check each name.", "Нажмите кнопки выше, чтобы проверить оба имени.")
              : t("მოატრიალე თითით ან მაუსით. ფერები შესაძლოა ოდნავ განსხვავდებოდეს.", "Drag to rotate. Colours may vary slightly.", "Поворачивайте пальцем или мышью. Цвета могут немного отличаться.")}
          </small>
        </div>
        <div className="b-form" ref={form}>
          {ref ? (
            <div className="b-stack" role="status">
              <CheckCircle2 size={45} />
              <h1>{t("შეკვეთა მიღებულია", "Order received", "Заказ принят")}</h1>
              <div className="b-code">№ {ref}</div>
              {summary}
              <p>{t("დაგიკავშირდებით ფასისა და დამზადების ვადის დასადასტურებლად.", "We’ll contact you to confirm the price and timing.", "Мы свяжемся с вами для уточнения цены и сроков.")}</p>
              <button
                className="b-main"
                type="button"
                onClick={() => {
                  setRef("");
                  setOrder(false);
                  scroll();
                }}
              >
                {t("ახალი დიზაინი", "New design", "Новый дизайн")}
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
              approval={draft.product === "album" ? t("ვადასტურებ ყდის დიზაინს, ზომას, ჩარჩოების რაოდენობას და ფოტოების არჩევანს.", "I approve the cover, size, number of frames and photo selection.", "Подтверждаю обложку, размер, количество рамок и выбор фото.") : t("ვადასტურებ ესკიზს, ტექსტს, ფერებს და ზომას.", "I approve the preview, text, colours and size.", "Подтверждаю эскиз, текст, цвета и размер.")}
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
                <h1>{title}</h1>
                <p>{intro[product]}</p>
              </div>
              {controls}
              {invalid && (
                <div className="b-error">
                  {t(
                    "შეამოწმე ტექსტი: გამოიყენე ასოები, ციფრები და მარტივი ნიშნები" + (product === "puzzle" ? " (მინიმუმ 2 ასო)." : "."),
                    "Check the text: use letters, digits and simple punctuation" + (product === "puzzle" ? " (at least 2 letters)." : "."),
                    "Проверьте текст: буквы, цифры и простые знаки" + (product === "puzzle" ? " (минимум 2 буквы)." : "."),
                  )}
                </div>
              )}
              {warnings.map((w) => (
                <small key={w} className="lt-warning">
                  {w}
                </small>
              ))}
              {summary}
              {alert}
              <button
                type="button"
                className="b-main"
                disabled={!ready || !settings.open}
                onClick={() => {
                  setOrder(true);
                  setError("");
                  scroll(true);
                }}
              >
                {album.missingRear && !album.missingFront && draft.product==="album" && draft.binding==="case" ? t("დაამატე შიდა ფოტო","Add the inside photo","Добавьте внутреннее фото") : album.missingRear && !album.missingFront ? t("დაამატე უკანა ყდის ფოტო","Add a back photo","Добавьте фото сзади") : album.missingFront ? t("დაამატე ყდის ფოტო","Add a cover photo","Добавьте фото обложки") : !album.complete ? t("შეავსე ყველა ჩარჩო ან აირჩიე ცარიელი", "Fill all frames or choose empty", "Заполните рамки или выберите пустые") : needsVoice ? t("ჯერ ჩაწერე ხმა", "Record a voice first", "Сначала запишите голос") : t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу")}
                <ArrowRight />
              </button>
              {admin && spec?.product === "album" && spec.binding === "case" && (
                <div className="pl-row">
                  <AdminFiles
                    t={t}
                    ready={fresh}
                    url="/api/maker"
                    purpose="maker-files"
                    form={() => {
                      const f = new FormData();
                      f.set("spec", JSON.stringify(spec));
                      f.set("format", "3mf");
                      return f;
                    }}
                    label={t("წიგნი · ერთიანი 3MF", "Book · single 3MF", "Книга · единый 3MF")}
                    note={t("ყდები, ყუა და ჩარჩოები · ფოტოების გარეშე", "Covers, spine and frames · no photos", "Обложки, корешок и рамки · без фото")}
                  />
                </div>
              )}
              {admin && (
                <div className="pl-row">
                  <AdminFiles
                    t={t}
                    ready={!!spec && fresh && album.complete}
                    url="/api/maker"
                    purpose="maker-files"
                    form={() => {
                      if (!spec) return null;
                      const f = new FormData();
                      if (spec.product === "album") album.append(f);
                      f.set("spec", JSON.stringify(spec));
                      return f;
                    }}
                    label={t("საბეჭდი ფაილები", "Print files", "Файлы для печати")}
                    note="Bambu 3MF · STL · ZIP"
                  />
                </div>
              )}
              {admin && <details className="pl-how">
                <summary>{t("როგორ იბეჭდება?", "How is it printed?", "Как это печатается?")}</summary>
                <p>
                  {draft.product==="album" && draft.binding==="case" ? t("ყუა ორივე ყდას ორი 1.75 მმ ფილამენტის ღერძით უერთდება. ჩარჩოები რელსებზე სრიალებს. შიდა ფოტოსთვის ყდაზე ცალკე ჩარჩო მაგრდება.","Two 1.75 mm filament pins join the covers to the spine. Trays slide on internal rails. An optional frame holds the inside cover photo.","Две оси из филамента 1,75 мм соединяют обложки с корешком. Рамки выдвигаются по внутренним направляющим. Внутри обложки есть место для фото.") : draft.product === "album" && draft.binding === "book" ? t("მყარი ყდები და ორმხრივი ფურცლები ხისტ სახსრებზე ტრიალდება, ფილამენტის ღერძზე. არაფერი იღუნება. წიგნი მარცხნივ იშლება. კენტ რაოდენობაზე ბოლო გვერდი უფოტოდ რჩება.", "Hard covers and double-sided leaves turn on rigid knuckle hinges with filament axles, so nothing has to bend. Odd photo counts leave a blank final page.", "Твёрдые обложки и двусторонние листы вращаются на жёстких шарнирах с осями из филамента, ничего не гнётся. При нечётном числе фото последняя страница остаётся пустой.") : product === "album"
                    ? t("ყდა და ჩარჩოები PLA-ით ცალ-ცალკე იბეჭდება. თითო ჩარჩო ორ რელსზე სრიალებს. ქაღალდის ფოტოები იცვლება. ოთხფერიანი რელიეფები ცალკე იბეჭდება და ჩარჩოში მაგრდება. დახურულ ალბომს ქვემოდან მოსახსნელი დამჭერი ერგება.",
                        "The cover and frames print separately in PLA. Each frame slides on two rails. Paper photos are replaceable. Four-colour reliefs are printed separately and mounted in the frames. A removable clip fits over the bottom edge when closed.",
                        "Обложка и рамки печатаются из PLA отдельно. Каждая рамка выдвигается по двум направляющим. Бумажные фото можно менять. Рельефы печатаются отдельно и крепятся в рамки. Съёмный фиксатор надевается снизу на закрытый альбом.")
                    : product === "puzzle"
                    ? t(
                        "დაფა და ასოები PLA-ით იბეჭდება ცალ-ცალკე, თითო ფერი თავის ფირფიტაზე. ასოებს ჯიბეებთან მცირე ღრეჩო აქვს, რომ ადვილად ჩაჯდეს.",
                        "The board and letters are printed in PLA separately, one colour per plate. Letters have a small clearance so they drop in easily.",
                        "Доска и буквы печатаются из PLA отдельно, по цвету на пластину. У букв небольшой зазор, чтобы легко входили.",
                      )
                    : product === "duo"
                      ? t(
                          "ფიგურა ერთი ფერის PLA-ით იბეჭდება საყრდენებით. ორი სახელის ასოების გადაკვეთა ქმნის ფორმას, რომელიც ორი მხრიდან სხვადასხვაგვარად იკითხება.",
                          "Printed in one PLA colour with supports. The letters of both names intersect into a shape that reads differently from two sides.",
                          "Печатается одним цветом PLA с поддержками. Пересечение букв двух имён даёт форму, читаемую по-разному с двух сторон.",
                        )
                      : t(
                          "ფუძე იბეჭდება პირველი ფერით, ამოწეული ნაწილი მეორით. პრინტერი ფილამენტს თავად ცვლის 2.4 მმ სიმაღლეზე.",
                          "The base prints in the first colour and the raised part in the second. The printer swaps the filament by itself at 2.4 mm.",
                          "Основа печатается первым цветом, выпуклая часть вторым. Принтер сам меняет филамент на высоте 2,4 мм.",
                        )}
                </p>
                {product === "topper" && (
                  <p>
                    {t(
                      "ტოპერი PLA-საგან მზადდება. ტორტში ჩასმამდე ფეხები საკვების ფირში შეახვიე.",
                      "Toppers are PLA: wrap the stakes in food film before putting them into the cake.",
                      "Топпер из PLA: оберните ножки пищевой плёнкой перед установкой в торт.",
                    )}
                  </p>
                )}
                {product === "voice" && (
                  <p>
                    {t(
                      "QR კოდი ხსნის PIJILO-ს პირად გვერდს, სადაც შენი ჩანაწერი უკრავს. გვერდი საძიებოებში არ ჩანს.",
                      "The QR code opens a private PIJILO page that plays your recording. Search engines do not list it.",
                      "QR-код открывает личную страницу PIJILO с вашей записью. Поисковики её не показывают.",
                    )}
                  </p>
                )}
              </details>}
              <a className="b-caption" href={"/" + locale + "/info/privacy"} target="_blank" rel="noreferrer">
                <LockKeyhole size={15} />
                {product === "album"
                  ? t("მოჭრილი ფოტოები სახელოსნოს მხოლოდ შეკვეთისას ეგზავნება.", "Cropped photos are shared with the workshop only when you order.", "Обрезанные фото отправляются в мастерскую при заказе.")
                  : product === "voice"
                  ? t("ჩანაწერი იგზავნება მხოლოდ შეკვეთისას.", "Your recording is sent only when you order.", "Запись отправляется только при заказе.")
                  : t("დიზაინი იგზავნება მხოლოდ შეკვეთისას.", "Your design is sent only when you order.", "Дизайн отправляется только при заказе.")}
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

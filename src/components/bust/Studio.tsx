"use client";
import { useState, useRef, useEffect, type FormEvent } from "react";
import dynamic from "next/dynamic";
import {
  ArrowRight,
  ArrowLeft,
  Check,
  UserRound,
  UsersRound,
  ImagePlus,
  X,
  Box,
  LoaderCircle,
  RotateCcw,
  LockKeyhole,
  TriangleAlert,
} from "lucide-react";
import {
  active,
  bases,
  colors,
  heights,
  namePattern,
  views,
  type Base,
  type Config,
  type Spec,
  type Filament,
  type Job,
} from "@/lib/bust/shared";
import { validPhone } from "@/lib/order-input";
const Viewer = dynamic(() => import("./Viewer"), { ssr: false, loading: () => <div className="b-view">…</div> });
type Photo = { file: File; url: string };
const fileUrl = (id: string, file: string) => "/api/bust?id=" + encodeURIComponent(id) + "&file=" + encodeURIComponent(file);

function Plinth({ kind }: { kind: Base }) {
  return (
    <svg
      viewBox="0 0 120 62"
      fill="none"
      width="90"
      height="50"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      aria-hidden
    >
      {kind === "classic" ? (
        <>
          <path d="M14 38v7c0 14 92 14 92 0v-7M30 17v14c0 9 60 9 60 0V17M30 28C-26 42 86 58 105 40Q110 33 90 28" />
          <ellipse cx="60" cy="17" rx="30" ry="7" />
        </>
      ) : kind === "block" ? (
        <>
          <path d="m15 20 28-11 62 7-28 12zM15 20v23l62 10 28-13V16M77 28v25" />
          <path d="m29 33 32 5" />
        </>
      ) : (
        <>
          <path d="M60 44C-36 13 43 1 60 19 77 1 156 13 60 44Z" />
          <path d="M14 20v10q-1 12 46 25 47-13 46-25V20M60 44v11" />
        </>
      )}
    </svg>
  );
}

export function Studio({ locale, config, open }: { locale: Spec["locale"]; config: Config; open: boolean }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "en" ? en : ru);
  const [step, setStep] = useState(0),
    [count, setCount] = useState<1 | 2>(1);
  const [photos, setPhotos] = useState<Photo[][]>([[], []]);
  const [base, setBase] = useState<Base>("classic"),
    [height, setHeight] = useState(120),
    [color, paint] = useState<Filament>("ivory");
  const [inscription, setText] = useState(""),
    [instructions, setNote] = useState(""),
    [consent, setConsent] = useState(false);
  const [job, setJob] = useState<Job | null>(null),
    [busy, setBusy] = useState(true),
    [err, setErr] = useState("");
  const [area, setArea] = useState<"tbilisi" | "regions">("tbilisi");
  const [selected, setSelected] = useState(0);
  const files = useRef(new Set<string>());
  const submitting = useRef(false);
  const phase = job?.stage,
    working = phase && active(phase);
  const spec = job?.spec ?? { count, height, color, base, inscription, instructions };
  const price = job ? job.price : config.prices[count + "-" + height];
  const cm = t("სმ", "cm", "см"),
    caption = t("წარწერა სადგამზე", "Inscription", "Надпись на подставке");
  const labels = {
    classic: t("კლასიკა", "Classic", "Классика"),
    block: t("მინიმალი", "Minimal", "Минимализм"),
    heart: t("გული", "Heart", "Сердце"),
  };
  const palette = {
    ivory: t("სპილოსძვლისფერი", "Ivory", "Слоновая кость"),
    white: t("თეთრი", "White", "Белый"),
    bronze: t("ბრინჯაო", "Bronze", "Бронза"),
    black: t("შავი", "Black", "Чёрный"),
    silver: t("ვერცხლი", "Silver", "Серебро"),
    gold: t("ოქრო", "Gold", "Золотой"),
  };
  const angles = [
    t("წინ", "Front", "Спереди"),
    t("მარცხნივ", "Left", "Слева"),
    t("უკან", "Back", "Сзади"),
    t("მარჯვნივ", "Right", "Справа"),
  ];
  const types = [t("ერთი ადამიანი", "Individual", "Один человек"), t("წყვილი", "Couple", "Пара")];
  const names = [
    t("ფოტოები", "Photos", "Фото"),
    t("დიზაინი", "Design", "Дизайн"),
    t("მოდელი", "Model", "Модель"),
    t("შეკვეთა", "Order", "Заказ"),
  ];
  const invalid = t(
    "ატვირთე 1–3 ფოტო, თითოეული 8 მბ-მდე, მინიმუმ 256 × 256 პიქსელი.",
    "Use 1–3 photos, each up to 8 MB and at least 256 × 256 pixels.",
    "Добавьте 1–3 фото до 8 МБ, минимум 256 × 256 пикселей.",
  );
  const missing = t(
    "შეამოწმე ველები და მობილურის ნომერი.",
    "Check the fields and phone number.",
    "Проверьте поля и номер телефона.",
  );
  const problem = t(
    "კავშირი ვერ დამყარდა. სცადე ხელახლა.",
    "Connection error. Please try again.",
    "Ошибка связи. Повторите попытку.",
  );
  const quote = t("ფასი შეთანხმებით", "Price on request", "Цена по запросу");
  const forget = () => {
    files.current.forEach((url) => URL.revokeObjectURL(url));
    files.current.clear();
  };
  useEffect(() => () => forget(), []);
  function accept(r: Job | null, initial = false) {
    setJob(r);
    if (!r) return;
    if (initial) paint(r.spec.color);
    setStep(r.reference || r.stage === "manual" || r.stage === "failed" ? 3 : 2);
    setSelected((prev) => Math.min(prev, Math.max(0, r.completed - 1)));
  }
  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const res = await fetch("/api/bust", { cache: "no-store" });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (mounted) {
          accept(data.job, true);
          setErr("");
        }
      } catch {
        if (mounted) setErr(problem);
      } finally {
        if (mounted) setBusy(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    if (!working || !job) return;
    let done = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const res = await fetch("/api/bust", { cache: "no-store" });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (done) return;
        if (!data.job || data.job.id !== job?.id) {
          setErr(t("განაახლე გვერდი", "Reload the page", "Обновите страницу"));
          return;
        }
        accept(data.job);
        setErr("");
        if (!active(data.job.stage)) return;
      } catch {
        if (!done) setErr(problem);
      }
      if (!done) timer = setTimeout(poll, 4500);
    }
    timer = setTimeout(poll, 3000);
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [working, job?.id]);
  function jump(n: number) {
    setStep(n);
    setErr("");
    requestAnimationFrame(() =>
      document.querySelector(window.innerWidth < 900 && n !== 2 ? ".b-form" : "#studio")?.scrollIntoView({ block: "start" }),
    );
  }
  function add(i: number, list: FileList | null) {
    if (!list?.length) return;
    const group = Array.from(list);
    if (
      photos[i].length + group.length > 3 ||
      group.some((f) => !["image/jpeg", "image/png", "image/webp"].includes(f.type) || f.size > 8 * 1024 * 1024 || !f.size)
    ) {
      setErr(invalid);
      return;
    }
    const items = group.map((file) => {
      const url = URL.createObjectURL(file);
      files.current.add(url);
      return { file, url };
    });
    setPhotos((p) => p.map((a, k) => (k === i ? [...a, ...items] : a)));
    setErr("");
  }
  async function send(action: string, f = new FormData()) {
    if (submitting.current || busy) return;
    submitting.current = true;
    setBusy(true);
    setErr("");
    if (job) f.set("id", job.id);
    try {
      const res = await fetch("/api/bust?action=" + action, { method: "POST", headers: { "X-Pijilo": "bust" }, body: f });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === "adjustments") {
          setErr(
            t(
              "მობრუნების ლიმიტი ამოიწურა. ცვლილება მიუთითე შეკვეთის კომენტარში.",
              "Rotation limit reached. Add corrections in your order notes.",
              "Лимит поворотов исчерпан. Укажите пожелания в комментарии.",
            ),
          );
          return;
        }
        if (data.error === "limit") {
          setErr(
            t(
              "გენერაციის ლიმიტი ამოიწურა. სცადე მოგვიანებით ან მოითხოვე ფასი.",
              "Generation limit reached. Try later or request a quote.",
              "Лимит исчерпан. Повторите позже или запросите цену.",
            ),
          );
          return;
        }
        if (["photos", "size"].includes(data.error)) {
          setStep(0);
          setErr(invalid);
          return;
        }
        if (data.error === "fields") {
          setErr(missing);
          return;
        }
        if (["missing", "stage", "existing"].includes(data.error)) {
          location.reload();
          return;
        }
        throw Error();
      }
      if (action === "reset") {
        location.reload();
        return;
      }
      accept(data.job, action === "start");
      if (action === "start") {
        forget();
        setPhotos([[], []]);
        setSelected(0);
      }
      if (action === "order" || action === "start" || action === "rotate")
        document
          .querySelector(window.innerWidth < 900 && (action === "order" || data.job.stage === "manual") ? ".b-form" : "#studio")
          ?.scrollIntoView({ block: "start" });
    } catch {
      setErr(problem);
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }
  function start(manual: boolean) {
    if (!consent) return;
    if (!namePattern.test(inscription.trim())) {
      setErr(
        t(
          "გამოიყენე ასოები, ციფრები ან & . - + ( )",
          "Use letters, numbers or & . - + ( )",
          "Используйте буквы, цифры или & . - + ( )",
        ),
      );
      return;
    }
    const f = new FormData();
    Object.entries({
      base,
      inscription,
      instructions,
      count,
      height,
      color,
      locale,
      manual: manual ? "yes" : "no",
      consent: "yes",
    }).forEach(([k, v]) => f.set(k, String(v)));
    photos.slice(0, 1).forEach((a, i) => a.forEach((p) => f.append("photos" + i, p.file)));
    void send("start", f);
  }
  function order(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!validPhone(String(f.get("phone")))) {
      setErr(missing);
      return;
    }
    f.set("area", area);
    f.set("color", color);
    void send("order", f);
  }
  const swatches = (
    <fieldset>
      <legend>
        {t("ფილამენტის ფერი", "Filament color", "Цвет филамента")} <small> · {palette[color]}</small>
      </legend>
      <div className="b-colors">
        {(Object.keys(colors) as Filament[]).map((k) => (
          <button
            key={k}
            type="button"
            title={palette[k]}
            aria-label={palette[k]}
            aria-pressed={color === k}
            style={{ backgroundColor: colors[k] }}
            onClick={() => paint(k)}
          >
            {color === k && <Check size={17} color={k === "black" || k === "bronze" ? "white" : "#183837"} />}
          </button>
        ))}
      </div>
    </fieldset>
  );
  const chosen = [types[spec.count - 1], spec.height / 10 + " " + cm, labels[spec.base], palette[color]].join(" · ");
  const selectedFile =
    job && job.completed > 0 ? fileUrl(job.id, Math.floor(selected / 4) + "-" + views[selected % 4] + ".png") : null;
  const total = price === null ? quote : price + " ₾";
  const next = t("გაგრძელება", "Continue", "Далее");
  const proofGrid = job && job.completed > 0 && (
    <div className="b-grid">
      {Array.from({ length: job.completed }, (_, i) => (
        <button
          type="button"
          aria-pressed={selected === i}
          key={i}
          onClick={() => {
            setSelected(i);
            if (window.innerWidth < 900) document.getElementById("studio")?.scrollIntoView();
          }}
        >
          <img src={fileUrl(job.id, Math.floor(i / 4) + "-" + views[i % 4] + ".png")} alt="" />
          {job.spec.photos.length === 2 ? Math.floor(i / 4) + 1 + " · " : ""}
          {angles[i % 4]}
        </button>
      ))}
    </div>
  );
  const reset = () => {
    if (
      job?.reference ||
      confirm(t("წავშალო ეს მონახაზი და ფოტოები?", "Delete this draft and its photos?", "Удалить черновик и фото?"))
    )
      void send("reset");
  };
  const rotate = job && (
    <div className="b-rotate">
      {Array.from({ length: job.spec.photos.length }, (_, i) => (
        <button
          key={i}
          type="button"
          className="b-quiet"
          disabled={busy}
          onClick={() => {
            const f = new FormData();
            f.set("index", String(i));
            void send("rotate", f);
          }}
        >
          <RotateCcw size={15} />
          {t("ბიუსტი", "Bust", "Бюст")} {job.spec.photos.length > 1 ? i + 1 : ""} · 90°
        </button>
      ))}
    </div>
  );
  const manual = t("ფასის მოთხოვნა AI-ის გარეშე", "Request a quote without AI", "Запросить цену без ИИ");
  return (
    <div className="b-studio" id="studio">
      <div className="b-top">
        <a href={"/" + locale + "/shop"}>
          <ArrowLeft size={15} />
          {t("3D მაღაზია", "3D shop", "3D-магазин")}
        </a>
        <span>/</span> Custom 3D
      </div>
      <div className="b-shell">
        <div className="b-stage">
          <div className="b-picture">
            {phase === "ready" && job ? (
              <Viewer
                poster={fileUrl(job.id, "0-front.png")}
                url={fileUrl(job.id, "preview.stl")}
                color={colors[color]}
                hint={t("გადაატრიალე მოდელი", "Drag to rotate", "Поверните модель")}
                fallback={t(
                  "3D ხედი მიუწვდომელია. სცადე სხვა ბრაუზერი.",
                  "3D unavailable. Try a different browser.",
                  "3D недоступно. Попробуйте другой браузер.",
                )}
              />
            ) : (
              <img
                className={selectedFile ? "proof" : ""}
                src={selectedFile || "/bust/" + (spec.count === 2 ? "couple" : "single") + ".webp"}
                alt={selectedFile ? angles[selected % 4] : types[spec.count - 1] + " · AI"}
              />
            )}
            {phase !== "ready" && (
              <span className="b-badge">{selectedFile ? angles[selected % 4] : t("AI ნიმუში", "AI example", "Пример ИИ")}</span>
            )}
          </div>
          <div className="b-caption">
            <Box size={19} />
            <div>
              {chosen}
              {spec.inscription && <strong>“{spec.inscription}”</strong>}
            </div>
          </div>
        </div>
        <div className="b-form">
          <ol className="b-steps">
            {names.map((n, i) => (
              <li key={n} aria-current={i === step ? "step" : undefined} data-active={i <= step}>
                <span>{step > i ? <Check size={13} /> : i + 1}</span>
                {n}
              </li>
            ))}
          </ol>
          <h1>
            {job?.reference
              ? t("შეკვეთა მიღებულია", "Request received", "Заявка принята")
              : step === 0
                ? t("შენი 3D ბიუსტი", "Your 3D bust", "Ваш 3D-бюст")
                : step === 1
                  ? t("შეარჩიე დეტალები", "Make it yours", "Выберите детали")
                  : step === 2
                    ? phase === "ready"
                      ? t("შენი მოდელი", "Your model", "Ваша модель")
                      : spec.count === 2
                        ? t("წყვილის ოთხი ხედი", "Four views of your couple", "Четыре ракурса пары")
                        : t("ოთხი ხედი", "Four views", "Четыре ракурса")
                    : t("შეკვეთის დეტალები", "Order details", "Детали заказа")}
          </h1>
          {job?.reference ? (
            <div className="b-stack">
              <strong className="b-code">{job.reference}</strong>
              <p>
                {t(
                  "ნომერი შეინახე. ფასს, მსგავსებას და ვადას ბეჭდვამდე დაგიდასტურებთ.",
                  "Save your reference. We’ll confirm price, likeness and timing before printing.",
                  "Сохраните номер. До печати согласуем стоимость, сходство и сроки.",
                )}
              </p>
              <button type="button" className="b-main" onClick={reset} disabled={busy}>
                {t("ახალი ბიუსტი", "New bust", "Новый бюст")}
                <ArrowRight />
              </button>
            </div>
          ) : (
            <>
              {step === 0 && (
                <div className="b-stack">
                  <p>
                    {t(
                      "ატვირთე სახის ფოტო. აირჩიე სადგამი, ფერი და შენი წარწერა.",
                      "Start with a portrait. Choose a base, a filament color and your own inscription.",
                      "Загрузите портрет. Выберите подставку, цвет и надпись.",
                    )}
                  </p>
                  <div className="b-choice">
                    {([1, 2] as const).map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={count === n}
                        onClick={() => {
                          if (n !== count) {
                            forget();
                            setPhotos([[], []]);
                            setCount(n);
                            setErr("");
                          }
                        }}
                      >
                        {n === 1 ? <UserRound /> : <UsersRound />}
                        {types[n - 1]}
                      </button>
                    ))}
                  </div>
                  {photos.slice(0, 1).map((a, i) => (
                    <div className="b-uploads" key={i}>
                      <div className="b-label">
                        {count === 1 ? names[0] : t("წყვილის საერთო ფოტოები", "Photos together", "Совместные фото")}{" "}
                        <small>{a.length} / 3</small>
                      </div>
                      {a.length < 3 && (
                        <label
                          className={"b-drop " + (a.length || count === 2 ? "compact" : "")}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault();
                            add(i, e.dataTransfer.files);
                          }}
                        >
                          <ImagePlus size={25} />
                          <span>
                            {a.length
                              ? t("ფოტოს დამატება", "Add photo", "Добавить фото")
                              : t("ატვირთე ფოტო", "Upload portrait", "Загрузить фото")}
                          </span>
                          <small>JPG, PNG, WebP · 8 MB</small>
                          <input
                            aria-label={names[0] + " " + (i + 1)}
                            type="file"
                            accept="image/jpeg,image/webp,image/png"
                            multiple
                            onChange={(e) => {
                              add(i, e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      )}
                      <div className="b-files">
                        {a.map((p) => (
                          <div key={p.url}>
                            <img alt="" src={p.url} />
                            <button
                              type="button"
                              aria-label={t("წაშლა", "Remove", "Удалить")}
                              onClick={() => {
                                URL.revokeObjectURL(p.url);
                                files.current.delete(p.url);
                                setPhotos((old) => old.map((group) => group.filter((v) => v !== p)));
                              }}
                            >
                              <X size={15} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                  <small>
                    {count === 2
                      ? t(
                          "ატვირთე თქვენი საერთო ფოტო, სადაც ორივეს სახე კარგად ჩანს. ბიუსტზე ერთმანეთთან ახლოს იქნებით, მხრებით შეერთებული, ერთ სადგამზე.",
                          "Upload a photo together with both faces clear. You’ll share one connected bust with touching shoulders on one base.",
                          "Загрузите совместное фото, где хорошо видны оба лица. Вы будете вместе, плечом к плечу, в одном бюсте на общей подставке.",
                        )
                      : t(
                          "პირველი ფოტო პირდაპირი ხედით. პროფილები და უკანა ხედი მსგავსებას აუმჯობესებს. თითოეულ კადრში მხოლოდ ერთი ადამიანი უნდა ჩანდეს.",
                          "Use a clear front photo first. Profiles and a rear view help. Only one person per photo.",
                          "Сначала фото анфас. Профиль и вид сзади улучшают сходство. Один человек в кадре.",
                        )}
                  </small>
                  <button
                    type="button"
                    className="b-main"
                    disabled={busy}
                    onClick={() => (photos.slice(0, 1).some((a) => !a.length) ? setErr(invalid) : jump(1))}
                  >
                    {next}
                    <ArrowRight />
                  </button>
                  <small className="b-private">
                    <LockKeyhole size={14} />
                    {t("ფოტოები საჯაროდ არ გამოჩნდება", "Your photos stay private", "Фото не публикуются")}
                  </small>
                </div>
              )}
              {step === 1 && (
                <div className="b-stack">
                  <fieldset>
                    <legend>{t("სადგამი", "Base", "Подставка")}</legend>
                    <div className="b-choice bases">
                      {bases.map((k) => (
                        <button key={k} type="button" aria-pressed={k === base} onClick={() => setBase(k)}>
                          <Plinth kind={k} />
                          {labels[k]}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset>
                    <legend>{t("სიმაღლე სადგამით", "Height including base", "Высота с подставкой")}</legend>
                    <div className="b-choice">
                      {heights.map((h) => (
                        <button type="button" key={h} aria-pressed={height === h} onClick={() => setHeight(h)}>
                          {h / 10} {cm}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  {swatches}
                  <label>
                    {caption} <small>{inscription.length} / 18</small>
                    <input
                      value={inscription}
                      maxLength={18}
                      placeholder={t("მაგ. ანა & გიო", "e.g. Ana & Gio", "Например, Анна & Георгий")}
                      onChange={(e) => setText(e.target.value)}
                    />
                  </label>
                  <label>
                    {t("დამატებითი სურვილები", "Design notes", "Пожелания")}
                    <textarea
                      maxLength={500}
                      value={instructions}
                      placeholder={t(
                        "ვარცხნილობა, ტანსაცმელი, გამომეტყველება…",
                        "Hair, clothing, expression…",
                        "Причёска, одежда, выражение лица…",
                      )}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                  <div className="b-line">
                    {types[count - 1]} <strong>{total}</strong>
                  </div>
                  {!config.enabled && (
                    <p className="b-note">
                      {t(
                        "ავტომატური გენერაცია გამორთულია. შეგიძლია გაგზავნო შეკვეთა სტუდიაში შესაფასებლად.",
                        "Automatic generation is off. You can still request a studio quote.",
                        "Автогенерация отключена. Можно отправить заявку в студию.",
                      )}
                    </p>
                  )}
                  <label className="b-check">
                    <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                    <span>
                      {t(
                        "ფოტოების გამოყენების უფლება მაქვს და ვეთანხმები მათ დამუშავებას სტუდიაში.",
                        "I have permission to use these photos and agree to studio processing.",
                        "У меня есть разрешение на использование фото и их обработку студией.",
                      )}{" "}
                      {config.enabled &&
                        t(
                          "AI რეჟიმში ფოტოები გადაეცემა OpenAI-ს, დადასტურებული ხედები კი Tripo-ს.",
                          "In AI mode, photos go to OpenAI and approved views to Tripo.",
                          "В режиме ИИ фото отправятся в OpenAI, согласованные виды — в Tripo.",
                        )}{" "}
                      <a href={`/${locale}/info/privacy`} target="_blank" rel="noreferrer">
                        {t("კონფიდენციალურობა", "Privacy", "Конфиденциальность")}
                      </a>
                    </span>
                  </label>
                  {!open && (
                    <p className="b-note">
                      {t(
                        "სტუდია ჯერ არ იღებს შეკვეთებს.",
                        "The studio is not accepting orders yet.",
                        "Студия пока не принимает заказы.",
                      )}
                    </p>
                  )}
                  <div className="b-buttons">
                    <button aria-label={names[0]} disabled={busy} onClick={() => jump(0)}>
                      <ArrowLeft />
                    </button>
                    <button className="b-main" disabled={busy || !consent || !open} onClick={() => start(!config.enabled)}>
                      {config.enabled ? t("ხედების შექმნა", "Generate views", "Создать ракурсы") : next}
                      {busy ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}
                    </button>
                  </div>
                  {config.enabled && (
                    <button className="b-quiet" disabled={busy || !consent || !open} onClick={() => start(true)}>
                      {manual}
                    </button>
                  )}
                </div>
              )}
              {step === 2 && job && (
                <div className="b-stack">
                  {working && (
                    <div role="status">
                      <div className="b-line">
                        <LoaderCircle className="animate-spin" />
                        {phase === "views"
                          ? t("ვქმნით ხედებს", "Rendering views", "Создаём ракурсы")
                          : phase === "model"
                            ? t("Tripo ქმნის მოდელს", "Tripo is building the model", "Tripo создаёт модель")
                            : t("ვამატებთ სადგამს", "Adding the base", "Добавляем подставку")}
                      </div>
                      <progress max={job.spec.photos.length * 5 + 1} value={job.completed + job.models} />
                      <small>
                        {t(
                          "შეგიძლია ამავე ბრაუზერში დაბრუნდე 24 საათის განმავლობაში.",
                          "Return in this browser within 24 hours.",
                          "Вернитесь в этом браузере в течение 24 часов.",
                        )}
                      </small>
                    </div>
                  )}
                  {phase !== "ready" && proofGrid}
                  {phase === "proof" && (
                    <>
                      <p>
                        {t(
                          "შეამოწმე სახე და პროფილები. ფოტოზე უხილავი დეტალები სავარაუდოა. სადგამს და წარწერას მოდელის შექმნის შემდეგ დავამატებთ.",
                          "Check likeness and profiles. Unseen details are inferred. We add the base and lettering after reconstruction.",
                          "Проверьте сходство и профиль. Невидимые детали приблизительны. Подставку и надпись добавим после реконструкции.",
                        )}
                      </p>
                      <button className="b-main" disabled={busy} onClick={() => send("approve")}>
                        {t("ვადასტურებ • შექმენი 3D", "Approve & build 3D", "Подтвердить и создать 3D")}
                        <Box />
                      </button>
                    </>
                  )}
                  {phase === "ready" && (
                    <>
                      <p>
                        {t(
                          "დაატრიალე და შეამოწმე მოდელი. საბოლოო ფერი შეიძლება ოდნავ განსხვავდებოდეს.",
                          "Rotate and inspect your model. Physical filament color may vary.",
                          "Поверните модель. Оттенок филамента может отличаться.",
                        )}
                      </p>
                      <strong>{job.mm?.join(" × ")} mm</strong>
                      {rotate}
                      {swatches}
                      <button className="b-main" disabled={busy} onClick={() => jump(3)}>
                        {names[3]} · {total}
                        <ArrowRight />
                      </button>
                    </>
                  )}
                </div>
              )}
              {step === 3 && job && (
                <form className="b-stack" onSubmit={order}>
                  {phase === "failed" && (
                    <div className="b-note">
                      <TriangleAlert size={18} />{" "}
                      {t(
                        "ავტომატური მოდელი ვერ მომზადდა. შეგიძლია გაუგზავნო მასალა სტუდიას ხელით შესამოწმებლად.",
                        "The automatic model could not be completed. Send the materials to the studio for review.",
                        "Модель не готова. Отправьте материалы в студию для ручной проверки.",
                      )}
                    </div>
                  )}
                  {phase === "failed" && proofGrid}
                  {job.problem === "mesh_review" && rotate}
                  {phase === "ready" && (
                    <button type="button" className="b-quiet" onClick={() => jump(2)}>
                      <ArrowLeft size={15} />
                      {names[2]}
                    </button>
                  )}
                  {swatches}
                  <label>
                    {t("სახელი", "Name", "Имя")}
                    <input required name="name" autoComplete="name" maxLength={80} />
                  </label>
                  <label>
                    {t("ტელეფონი", "Mobile", "Телефон")}
                    <input type="tel" name="phone" autoComplete="tel" required maxLength={32} placeholder="+995 5XX XX XX XX" />
                  </label>
                  <label>
                    {t("მიწოდება", "Delivery", "Доставка")}
                    <select value={area} onChange={(e) => setArea(e.target.value as typeof area)}>
                      <option value="tbilisi">
                        {t("თბილისი", "Tbilisi", "Тбилиси")} · {config.delivery.tbilisi} ₾
                      </option>
                      <option value="regions">
                        {t("რეგიონები", "Regions", "Регионы")} · {config.delivery.regions} ₾
                      </option>
                    </select>
                  </label>
                  <label>
                    {t("მისამართი", "Address", "Адрес")}
                    <input name="address" autoComplete="street-address" required maxLength={180} />
                  </label>
                  <label>
                    {t("კომენტარი", "Order notes", "Комментарий")}
                    <textarea name="notes" maxLength={500} />
                  </label>
                  <div className="b-line">
                    {t("ჯამი", "Total", "Итого")}
                    <strong>{price === null ? quote : (price + config.delivery[area]).toFixed(2) + " ₾"}</strong>
                  </div>
                  <label className="b-check">
                    <input name="confirm" value="yes" type="checkbox" required />
                    {t(
                      "ვადასტურებ დეტალებს. ფასს და ბეჭდვას სტუდიასთან შევათანხმებ. ახლა თანხა არ ჩამომეჭრება.",
                      "I confirm the details. The studio will confirm the price and print. No charge now.",
                      "Подтверждаю детали. Студия согласует цену и печать. Сейчас оплата не взимается.",
                    )}
                  </label>
                  <button className="b-main" type="submit" disabled={busy}>
                    {t("შეკვეთის გაგზავნა", "Submit order", "Отправить заказ")}
                    {busy ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}
                  </button>
                </form>
              )}
              {job && !working && (
                <button className="b-quiet" type="button" disabled={busy} onClick={reset}>
                  <RotateCcw size={14} />
                  {t("თავიდან დაწყება", "Start over", "Начать заново")}
                </button>
              )}
            </>
          )}
          {err && (
            <p className="b-error" role="alert">
              {err}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

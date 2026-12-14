"use client";
import { useState, useRef, useEffect, type FormEvent } from "react";
import dynamic from "next/dynamic";
import {
  ArrowRight,
  ArrowLeft,
  Check,
  UserRound,
  UsersRound,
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
  slots,
  views,
  type Base,
  type Config,
  type Spec,
  type Filament,
  type Job,
  type Slot,
} from "@/lib/bust/shared";
import { validPhone } from "@/lib/order-input";
const Viewer = dynamic(() => import("./Viewer"), { ssr: false, loading: () => <div className="b-view">…</div> });
type Photo = { file: File; url: string };
const fileUrl = (id: string, file: string) => "/api/bust?id=" + encodeURIComponent(id) + "&file=" + encodeURIComponent(file);
const accepted = ["image/jpeg", "image/png", "image/webp"];

/** A small pictogram of the angle a photo should be taken from. */
function Angle({ kind }: { kind: Slot }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden {...common}>
      {kind === "top" ? (
        <>
          <ellipse cx="24" cy="25" rx="12" ry="14" />
          <path d="M24 11v9M21 39l3 4 3-4" />
        </>
      ) : (
        <>
          <path d="M8 45c1-8 7-12 16-12s15 4 16 12" />
          {kind === "front" && (
            <>
              <circle cx="24" cy="18" r="10" />
              <path d="M20 17h.01M28 17h.01M21.5 23q2.5 1.5 5 0" />
            </>
          )}
          {kind === "back" && (
            <>
              <circle cx="24" cy="18" r="10" />
              <path d="M17 11q7 5 14 0M16 17q8 5 16 0" />
            </>
          )}
          {(kind === "left" || kind === "right") && (
            // A profile: the nose points to the side the photo is named after.
            <g transform={kind === "right" ? "matrix(-1 0 0 1 48 0)" : undefined}>
              <circle cx="26" cy="18" r="10" />
              <path d="M16.6 14.8 12.8 20l3.8 1.3M28.5 15.5a2.6 2.6 0 0 1 0 5" />
            </g>
          )}
        </>
      )}
    </svg>
  );
}

// Typical step durations measured on real runs (Dec 2026): the first view ≈ 1.5 min, each other
// view ≈ 3 min (high quality, approximate), Tripo H3.5 detailed ≈ 2.5 min plus uploads, assembly ≈ 10 s.
const TYPICAL = { front: 95_000, view: 185_000, model: 175_000, assemble: 15_000 };
// Moves steadily to 85 % of a step in its typical time, then slows down and never completes it:
// only the server finishing the step does.
const ease = (t: number, typical: number) =>
  t < typical ? (0.85 * t) / typical : 0.85 + 0.12 * (1 - Math.exp(-(t - typical) / typical));
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
/** Progress of the running phase (views, or model + base), the time left and whether it runs long. */
function track(job: Job, extra: number) {
  const t = job.elapsed + extra;
  if (job.stage === "views") {
    const steps = Array.from({ length: job.spec.photos.length * 4 }, (_, i) => (i % 4 ? TYPICAL.view : TYPICAL.front));
    const now = steps[job.completed] ?? TYPICAL.view;
    return {
      fraction: (sum(steps.slice(0, job.completed)) + ease(t, now) * now) / sum(steps),
      left: Math.max(now - t, 15_000) + sum(steps.slice(job.completed + 1)),
      slow: t > now * 1.7,
    };
  }
  const span = TYPICAL.model + TYPICAL.assemble;
  if (job.stage === "model") {
    const real = job.remote;
    const f = real ? real / 100 : ease(t, TYPICAL.model);
    return {
      fraction: (f * TYPICAL.model) / span,
      left: (real && real >= 10 ? (t * (100 - real)) / real : Math.max(TYPICAL.model - t, 20_000)) + TYPICAL.assemble,
      slow: t > TYPICAL.model * 2.2,
    };
  }
  return {
    fraction: (TYPICAL.model + ease(t, TYPICAL.assemble) * TYPICAL.assemble) / span,
    left: Math.max(TYPICAL.assemble - t, 5_000),
    slow: t > TYPICAL.assemble * 6,
  };
}

export function Studio({ locale, config, open }: { locale: Spec["locale"]; config: Config; open: boolean }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "en" ? en : ru);
  const [step, setStep] = useState(0),
    [count, setCount] = useState<1 | 2>(1);
  const [shots, setShots] = useState<Partial<Record<Slot, Photo>>>({});
  const [base, setBase] = useState<Base>("museum"),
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
  // Progress clock: `received` is when the job state arrived, `clock` ticks every second while working.
  const received = useRef(0);
  const [clock, setClock] = useState(0);
  const shown = useRef({ key: "", value: 0 });
  const plainTitle = useRef("");
  const phase = job?.stage,
    working = phase && active(phase);
  const spec = job?.spec ?? { count, height, color, base, inscription, instructions };
  const price = job ? job.price : config.prices[count + "-" + height];
  const cm = t("სმ", "cm", "см"),
    caption = t("წარწერა სადგამზე", "Inscription", "Надпись на подставке");
  const labels = {
    museum: t("მუზეუმი", "Museum", "Музейный"),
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
    "ფოტო უნდა იყოს JPG, PNG ან WebP, 8 მბ-მდე, მინიმუმ 256 × 256 პიქსელი.",
    "Use a JPG, PNG or WebP photo up to 8 MB and at least 256 × 256 pixels.",
    "Фото JPG, PNG или WebP до 8 МБ, минимум 256 × 256 пикселей.",
  );
  const needFront = t(
    "ატვირთე მინიმუმ წინა ფოტო — სახე პირდაპირ კამერისკენ.",
    "Add at least the front photo, facing the camera.",
    "Добавьте хотя бы фото анфас.",
  );
  const slotNames: Record<Slot, string> = {
    front: t("წინიდან", "Front", "Анфас"),
    left: t("მარცხენა პროფილი", "Left profile", "Левый профиль"),
    right: t("მარჯვენა პროფილი", "Right profile", "Правый профиль"),
    back: t("ზურგიდან", "Back", "Сзади"),
    top: t("ზემოდან", "From above", "Сверху"),
  };
  const slotHints: Record<Slot, string> = {
    front: t("სავალდებულო", "Required", "Обязательно"),
    left: t("ცხვირი მარცხნივ", "Nose to the left", "Нос влево"),
    right: t("ცხვირი მარჯვნივ", "Nose to the right", "Нос вправо"),
    back: t("თმა და კეფა", "Hair and nape", "Волосы и затылок"),
    top: t("თავის ზედა ნაწილი", "Top of the head", "Макушка"),
  };
  const baseHints: Record<Base, string> = {
    museum: t("მაღალი პედესტალი · წარწერა წინ", "Tall pedestal · name in front", "Пьедестал · надпись спереди"),
    classic: t("ოვალი · წარწერა წინ", "Oval · name in front", "Овал · надпись спереди"),
    block: t("მართკუთხა · წარწერა წინ", "Rectangle · name in front", "Прямоугольник · надпись спереди"),
    heart: t("ფართო · წარწერა ზემოდან", "Wide · name on top", "Широкая · надпись сверху"),
  };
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
    received.current = Date.now();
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
  // The tick that moves the progress bar between server updates, only while something runs.
  useEffect(() => {
    if (!working) return;
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [working]);
  /** Puts a photo into one angle's slot (or empties it with null), replacing what was there. */
  function put(slot: Slot, file: File | null | undefined) {
    if (file === undefined) return;
    if (file && (!accepted.includes(file.type) || !file.size || file.size > 8 * 1024 * 1024)) {
      setErr(invalid);
      return;
    }
    const old = shots[slot];
    if (old) {
      URL.revokeObjectURL(old.url);
      files.current.delete(old.url);
    }
    let next: Photo | undefined;
    if (file) {
      next = { file, url: URL.createObjectURL(file) };
      files.current.add(next.url);
    }
    setShots((s) => ({ ...s, [slot]: next }));
    setErr("");
  }
  /** Several files dropped at once fill the empty slots in order, starting with the front. */
  function spread(list: FileList | null, from: Slot) {
    if (!list?.length) return;
    const free = [from, ...slots.filter((s) => s !== from && !shots[s])];
    Array.from(list)
      .slice(0, free.length)
      .forEach((file, k) => put(free[k], file));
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
        setShots({});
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
    for (const s of slots) {
      const shot = shots[s];
      if (shot) f.append("photo-" + s, shot.file);
    }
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
  // While views are being drawn, the slots still to come are shown too, the current one animated.
  const proofGrid = job && (job.completed > 0 || phase === "views") && (
    <div className="b-grid">
      {Array.from({ length: phase === "views" ? job.spec.photos.length * 4 : job.completed }, (_, i) =>
        i >= job.completed ? (
          <div key={i} className={"b-pending" + (i === job.completed ? " now" : "")} aria-hidden>
            <span>{i === job.completed && <LoaderCircle className="animate-spin" size={18} />}</span>
            {angles[i % 4]}
          </div>
        ) : (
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
        ),
      )}
    </div>
  );
  // ---- Progress: smooth between server milestones, never backwards, Tripo's own % when known.
  const live = job && working ? track(job, Math.max(0, clock - received.current)) : null;
  let pct: number | null = null;
  if (live && job) {
    const key = job.id + (phase === "views" ? ":views" : ":model");
    if (shown.current.key !== key) shown.current = { key, value: 0 };
    shown.current.value = Math.max(shown.current.value, Math.min(0.99, live.fraction));
    pct = Math.round(shown.current.value * 100);
  }
  const viewNames = [
    t("წინა ხედი", "front view", "вид анфас"),
    t("მარცხენა პროფილი", "left profile", "левый профиль"),
    t("ზურგი", "back view", "вид сзади"),
    t("მარჯვენა პროფილი", "right profile", "правый профиль"),
  ];
  const doing =
    phase === "views" && job
      ? `${t("ხედი", "View", "Ракурс")} ${Math.min(job.completed + 1, job.spec.photos.length * 4)}/${job.spec.photos.length * 4} · ${viewNames[job.completed % 4]}`
      : phase === "model"
        ? job?.remote != null
          ? t("Tripo აგებს 3D მოდელს", "Tripo is building the 3D model", "Tripo строит 3D-модель")
          : t("ვაგზავნით ხედებს Tripo-ში", "Sending the views to Tripo", "Отправляем ракурсы в Tripo")
        : t("ვამატებთ სადგამს და წარწერას", "Adding the base and inscription", "Добавляем подставку и надпись");
  const mins = (ms: number) => Math.max(2, Math.round(ms / 60000));
  const eta = !live
    ? ""
    : live.slow
      ? t("ჩვეულებრივზე დიდხანს გრძელდება, მუშაობა გრძელდება.", "Taking longer than usual, still working.", "Дольше обычного, работа продолжается.")
      : live.left < 30_000
        ? t("თითქმის მზადაა", "Almost done", "Почти готово")
        : live.left < 90_000
          ? t("დარჩა დაახლოებით 1 წუთი", "About 1 minute left", "Осталось около минуты")
          : t(
              `დარჩა დაახლოებით ${mins(live.left)} წუთი`,
              `About ${mins(live.left)} min left`,
              `Осталось около ${mins(live.left)} мин`,
            );
  // The tab title carries the progress, and a ✓ when a result waits in a background tab.
  useEffect(() => {
    if (!plainTitle.current) plainTitle.current = document.title;
    const plain = plainTitle.current;
    if (pct !== null) {
      document.title = `(${pct}%) ${plain}`;
      return;
    }
    if (document.hidden && (phase === "proof" || phase === "ready")) {
      document.title = `✓ ${plain}`;
      const back = () => {
        if (!document.hidden) document.title = plain;
      };
      document.addEventListener("visibilitychange", back);
      return () => document.removeEventListener("visibilitychange", back);
    }
    document.title = plain;
  }, [pct, phase]);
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
        <a href={"/" + locale + "/custom-3d"}>
          <ArrowLeft size={15} />
          Personalized 3D
        </a>
        <span>/</span> {t("3D ბიუსტი", "3D bust", "3D-бюст")}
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
            ) : !job && step === 1 ? (
              // While choosing the design, the chosen base is shown large.
              <img className="stand" src={`/bust/bases/${base}.webp`} alt={labels[base]} />
            ) : (
              <img
                className={selectedFile ? "proof" : ""}
                src={selectedFile || "/bust/" + (spec.count === 2 ? "couple" : "single") + ".webp"}
                alt={selectedFile ? angles[selected % 4] : types[spec.count - 1] + " · AI"}
              />
            )}
            {phase !== "ready" && (
              <span className="b-badge">
                {selectedFile
                  ? angles[selected % 4]
                  : !job && step === 1
                    ? `${labels[base]} · ${t("სადგამის ილუსტრაცია", "base illustration", "иллюстрация подставки")}`
                    : t("AI ნიმუში", "AI example", "Пример ИИ")}
              </span>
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
                            setShots({});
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
                  <div className="b-uploads">
                    <div className="b-label">
                      {count === 1 ? names[0] : t("საერთო ფოტოები", "Photos together", "Совместные фото")}{" "}
                      <small>
                        {slots.filter((s) => shots[s]).length} / {slots.length}
                      </small>
                    </div>
                    <div className="b-slots">
                      {slots.map((s) => {
                        const shot = shots[s];
                        return (
                          <div key={s} className="b-slot" data-slot={s} data-filled={!!shot}>
                            <label
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={(e) => {
                                e.preventDefault();
                                spread(e.dataTransfer.files, s);
                              }}
                            >
                              {shot ? <img src={shot.url} alt="" /> : <Angle kind={s} />}
                              <span>{slotNames[s]}</span>
                              <small>{shot ? t("შეცვლა", "Replace", "Заменить") : slotHints[s]}</small>
                              <input
                                type="file"
                                accept={accepted.join(",")}
                                aria-label={slotNames[s] + " · " + slotHints[s]}
                                onChange={(e) => {
                                  put(s, e.target.files?.[0]);
                                  e.target.value = "";
                                }}
                              />
                            </label>
                            {shot && (
                              <button
                                type="button"
                                aria-label={t("წაშლა", "Remove", "Удалить") + " · " + slotNames[s]}
                                onClick={() => put(s, null)}
                              >
                                <X size={14} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <small>
                    {count === 2
                      ? t(
                          "ყველა ფოტოზე ორივე ერთად უნდა ჩანდეთ. წინა ფოტო სავალდებულოა, დანარჩენი კუთხეები მსგავსებას აუმჯობესებს. ბიუსტზე მხრებით შეერთებული იქნებით, ერთ სადგამზე.",
                          "Both of you together in every photo. The front photo is required; the other angles improve the likeness. You’ll share one bust, shoulders joined, on one base.",
                          "На каждом фото — вы оба. Фото анфас обязательно, другие ракурсы улучшают сходство. Вы будете в одном бюсте, плечом к плечу, на общей подставке.",
                        )
                      : t(
                          "წინა ფოტო სავალდებულოა. პროფილები, ზურგი და ზედა ხედი მსგავსებას მნიშვნელოვნად აუმჯობესებს: თითოეულ კუთხეს შესაბამისი ფოტოს მიხედვით ვხატავთ. კადრში მხოლოდ ერთი ადამიანი, კარგი განათებით.",
                          "The front photo is required. Profiles, back and top views greatly improve the likeness: each angle is drawn from its own photo. One person per photo, in good light.",
                          "Фото анфас обязательно. Профили, вид сзади и сверху заметно улучшают сходство: каждый ракурс рисуется по своему фото. Один человек в кадре, хороший свет.",
                        )}
                  </small>
                  <button
                    type="button"
                    className="b-main"
                    disabled={busy}
                    onClick={() => (shots.front ? jump(1) : setErr(needFront))}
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
                    <div className="b-bases">
                      {bases.map((k) => (
                        <button key={k} type="button" aria-pressed={k === base} onClick={() => setBase(k)}>
                          <img src={`/bust/bases/${k}.webp`} alt="" width={280} height={280} />
                          <span>{labels[k]}</span>
                          <small>{baseHints[k]}</small>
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
                  {working && live && (
                    <div className="b-progress">
                      <div className="b-line">
                        <span className="b-doing" role="status">
                          <LoaderCircle className="animate-spin" size={18} />
                          {doing}
                        </span>
                        <strong>{pct}%</strong>
                      </div>
                      <div
                        className="b-bar"
                        role="progressbar"
                        aria-label={doing}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={pct ?? 0}
                      >
                        <i style={{ width: `${pct}%` }} />
                      </div>
                      <div className="b-line b-eta">
                        <span>{eta}</span>
                        {phase === "model" && !!job.remote && <span>Tripo · {job.remote}%</span>}
                      </div>
                      <small>
                        {phase === "views"
                          ? t(
                              "ხედებს სათითაოდ ვხატავთ, მზა ხედი ქვემოთ გამოჩნდება. შეგიძლია დახურო გვერდი და ამავე ბრაუზერში 24 საათის განმავლობაში დაბრუნდე.",
                              "Views are drawn one by one and appear below as they finish. You can close this page and return in this browser within 24 hours.",
                              "Ракурсы рисуются по одному и появляются ниже. Можно закрыть страницу и вернуться в этом браузере в течение 24 часов.",
                            )
                          : t(
                              "შეგიძლია დახურო გვერდი და ამავე ბრაუზერში 24 საათის განმავლობაში დაბრუნდე.",
                              "You can close this page and return in this browser within 24 hours.",
                              "Можно закрыть страницу и вернуться в этом браузере в течение 24 часов.",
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

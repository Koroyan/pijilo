"use client";
import { useState, useEffect, useRef, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  Sparkles,
  User,
  Users,
  X,
  ZoomIn,
} from "lucide-react";
import { sizes, photoName, pending, type PopConfig, type PopJob, type PopSpec } from "@/lib/pop/shared";
import { validPhone } from "@/lib/order-input";

type Props = { config: PopConfig; open: boolean; locale: PopSpec["locale"] };
const endpoint = "/api/pop";
const file = (job: PopJob, n: number) => endpoint + "?id=" + job.id + "&file=" + (n === -1 ? "preview.png" : photoName(n));
async function request(action?: string, form?: FormData) {
  const res = await fetch(endpoint + (action ? "?action=" + action : ""), {
    cache: "no-store",
    ...(action ? { method: "POST", headers: { "x-pijilo": "pop" }, body: form } : {}),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "error");
  return data.job as PopJob | null;
}
export function PopStudio({ config, open, locale }: Props) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const cm = t("სმ", "cm", "см");
  const quote = t("ფასი შეთანხმებით", "Price on request", "Цена по запросу");
  const [job, setJob] = useState<PopJob | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pics, setPics] = useState<File[]>([]);
  const [local, setLocal] = useState<string[]>([]);
  const [selected, select] = useState(0);
  const [count, setCount] = useState<1 | 2>(1);
  const [height, setHeight] = useState(150);
  const [instructions, setInstructions] = useState("");
  const [inscription, setInscription] = useState("");
  const [consent, setConsent] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [manual, setManual] = useState(!config.enabled);
  const [area, setArea] = useState<"tbilisi" | "regions">("tbilisi");
  const [confirmed, setConfirmed] = useState(false);
  const [seen, setSeen] = useState("");
  const stageRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const waiting = !!job && pending(job.stage);
  const preview = job?.stage === "ready";
  const step = job ? (checkout || job.reference || job.stage === "manual" ? 3 : 2) : 1;
  const price = job ? job.price : config.prices[count + "_" + height];
  const delivery = config.delivery[area];
  const actual = job?.spec ?? { count, height, inscription, instructions };
  const one = t("ერთი ფიგურა", "One figure", "Одна фигурка");
  const two = t("წყვილი", "Couple", "Пара");
  const summary =
    (actual.count === 2 ? t("წყვილი ერთ სადგამზე", "Couple on one base", "Пара на одной подставке") : one) +
    " · " +
    actual.height / 10 +
    " " +
    cm;
  const urls = job ? Array.from({ length: job.spec.photos }, (_, i) => file(job, i)) : local;
  const index = preview && selected === -1 ? -1 : Math.min(Math.max(0, selected), urls.length - 1);
  const source = index < 0 && preview && job ? file(job, -1) : urls[index] || "/pop/couple.webp";
  const ai = t("შენი AI ესკიზი", "Your AI preview", "Ваш ИИ-эскиз");
  const caption =
    index < 0 && preview
      ? ai
      : urls.length
        ? t("შენი ფოტო", "Your photo", "Ваше фото") + " " + (index + 1)
        : t("AI ნიმუში", "AI example", "Пример ИИ");
  const manualQuote = t("ფასის მოთხოვნა", "Request a quote", "Запросить цену");
  const messages: Record<string, string> = {
    photo: t(
      "აირჩიე 1–3 ფოტო. თითოეულის მოკლე გვერდი მინიმუმ 300 პიქსელი უნდა იყოს.",
      "Select 1–3 photos. Each side must be at least 300 pixels.",
      "Выберите 1–3 фото со сторонами от 300 пикселей.",
    ),
    size: t("თითოეული ფოტო 12 მბ-მდე უნდა იყოს.", "Each photo must be under 12 MB.", "Каждое фото до 12 МБ."),
    fields: t("გადაამოწმე შევსებული ველები.", "Check the form fields.", "Проверьте заполненные поля."),
    session: t("ჩართე ქუქი-ფაილები და განაახლე გვერდი.", "Enable cookies and refresh this page.", "Разрешите cookie и обновите страницу."),
    missing: t("ესკიზის ვადა გავიდა. განაახლე გვერდი.", "Draft expired. Refresh the page.", "Срок эскиза истёк. Обновите страницу."),
    stage: t(
      "შეკვეთის ან მიწოდების პირობები შეიცვალა. განაახლე გვერდი.",
      "The order or delivery has changed. Refresh to review.",
      "Данные заказа изменились. Обновите страницу.",
    ),
    limit: t("ბევრი მცდელობაა. მოგვიანებით სცადე.", "Too many attempts. Please try later.", "Слишком много попыток. Попробуйте позже."),
    phone: t("გადაამოწმე ტელეფონის ნომერი.", "Check the phone number.", "Проверьте номер телефона."),
    disabled: t(
      "AI ესკიზი დროებით მიუწვდომელია. შეგიძლია ფასის მოთხოვნა ფოტოთი.",
      "AI preview unavailable. You can request a quote with photos.",
      "ИИ-эскиз недоступен. Можно запросить цену по фото.",
    ),
    budget: t(
      "დღევანდელი ესკიზების ლიმიტი ამოიწურა. შეგიძლია მოითხოვო ფასი ან ხვალ სცადო.",
      "Today’s preview limit has been reached. Request a quote or try tomorrow.",
      "Лимит эскизов на сегодня исчерпан. Запросите цену или попробуйте завтра.",
    ),
    closed: t("შეკვეთების მიღება დროებით შეჩერებულია.", "Orders are temporarily closed.", "Заказы временно приостановлены."),
    network: t(
      "კავშირი შეფერხდა. განაახლე გვერდი შეკვეთის სტატუსის სანახავად.",
      "Connection interrupted. Refresh to check the order status.",
      "Соединение прервано. Обновите страницу для проверки статуса.",
    ),
  };
  useEffect(() => {
    const list = pics.map((p) => URL.createObjectURL(p));
    setLocal(list);
    return () => list.forEach((url) => URL.revokeObjectURL(url));
  }, [pics]);
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const j = await request();
        if (!live) return;
        setLoaded(true);
        setJob(j);
        setError("");
        if (j?.stage === "ready") select(-1);
        if (j && pending(j.stage)) timer = setTimeout(refresh, 2500);
      } catch {
        if (!live) return;
        setError("network");
        timer = setTimeout(refresh, 5000);
      }
    }
    if (!loaded || waiting) void refresh();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [waiting, loaded]);
  function scroll(panel = false) {
    requestAnimationFrame(() => {
      (panel ? panelRef : stageRef).current?.scrollIntoView({ block: "start" });
    });
  }
  function add(files: FileList | null) {
    if (!files?.length) return;
    const next = [...pics, ...Array.from(files)];
    if (next.length > 3 || next.some((f) => !["image/jpeg", "image/png", "image/webp"].includes(f.type))) {
      setError("photo");
      return;
    }
    if (next.some((f) => f.size > 12 * 1024 * 1024)) {
      setError("size");
      return;
    }
    setError("");
    setPics(next);
    select(next.length - 1);
  }
  async function send(action: string, f: FormData) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (job) f.set("id", job.id);
      const next = await request(action, f);
      setJob(next);
      select(next?.stage === "ready" ? -1 : 0);
      setCheckout(false);
      setConfirmed(false);
      setConsent(false);
      if (next) {
        setCount(next.spec.count);
        setHeight(next.spec.height);
        setInstructions(next.spec.instructions);
        setInscription(next.spec.inscription);
      }
      if (action === "reset") {
        if (job?.reference) {
          setPics([]);
          setInstructions("");
          setInscription("");
          setCount(1);
          setHeight(150);
        }
        setManual(!config.enabled);
      }
      scroll(next?.stage === "manual" || !!next?.reference || !next);
    } catch (err) {
      const code = (err as Error).message;
      setError(code);
      if (code === "budget" || code === "disabled") setManual(true);
    } finally {
      setBusy(false);
    }
  }
  function submitDesign(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!pics.length) {
      setError("photo");
      return;
    }
    const f = new FormData();
    for (const p of pics) f.append("photos", p);
    for (const [k, v] of Object.entries({
      locale,
      count,
      height,
      instructions,
      inscription,
      manual: manual ? "yes" : "no",
      consent: consent ? "yes" : "no",
    }))
      f.set(k, String(v));
    void send("start", f);
  }
  function order(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!validPhone(String(f.get("phone")))) {
      setError("phone");
      return;
    }
    f.set("manual", preview ? "no" : "yes");
    f.set("confirm", confirmed ? "yes" : "no");
    f.set("area", area);
    f.set("delivery", String(delivery));
    void send("order", f);
  }
  function reset() {
    void send("reset", new FormData());
  }
  const warning = error ? (
    <div className="b-error" role="alert">
      {messages[error] || messages.network}
    </div>
  ) : null;
  const privacy = (
    <a href={"/" + locale + "/info/privacy"} target="_blank" rel="noreferrer">
      {t("კონფიდენციალურობა", "Privacy", "Конфиденциальность")}
    </a>
  );
  const change = (
    <button type="button" className="pop-link" onClick={reset} disabled={busy}>
      {job?.reference
        ? t("ახალი ფიგურის შექმნა", "Create another", "Создать ещё")
        : t("ესკიზის წაშლა და თავიდან დაწყება", "Discard draft and start over", "Удалить эскиз и начать заново")}
    </button>
  );
  const specs = (
    <div className="pop-summary">
      <strong>{summary}</strong>
      {actual.inscription && <span>“{actual.inscription}”</span>}
      {actual.instructions && <span>{actual.instructions}</span>}
    </div>
  );
  return (
    <div className="b-studio pop-studio" id="studio">
      <div className="b-top">
        <a href={"/" + locale + "/custom-3d"}>
          <ArrowLeft size={15} /> Personalized 3D
        </a>
        <span>/</span> PIJILO Pop
      </div>
      <div className="b-shell">
        <div className="b-stage" ref={stageRef}>
          <div className="b-picture">
            <img
              key={source}
              src={source}
              alt={caption}
              className="proof"
              onLoad={() => {
                if (index === -1 && preview) setSeen(job.id);
              }}
              onError={() => {
                if (preview && index === -1) setError("network");
              }}
            />
            <span className="b-badge">{caption}</span>
            <button
              type="button"
              className="pop-zoom"
              aria-label={t("გადიდება", "Enlarge", "Увеличить")}
              onClick={() => dialog.current?.showModal()}
            >
              <ZoomIn size={20} />
            </button>
            {waiting && (
              <div className="pop-progress">
                <LoaderCircle className="pop-spin" />
                {t("ესკიზი მზადდება", "Creating preview", "Создаём эскиз")}
              </div>
            )}
          </div>
          <dialog ref={dialog} className="pop-dialog" onClick={() => dialog.current?.close()}>
            <img src={source} alt={caption} />
            <button type="button" aria-label={t("დახურვა", "Close", "Закрыть")}>
              <X />
            </button>
          </dialog>
          {job && (
            <div className="pop-switch">
              {preview && (
                <button type="button" aria-pressed={index === -1} onClick={() => select(-1)}>
                  <Sparkles size={16} />
                  {t("ესკიზი", "Preview", "Эскиз")}
                </button>
              )}
              {urls.map((url, i) => (
                <button type="button" key={url} onClick={() => select(i)} aria-pressed={index === i}>
                  <img src={url} alt={t("ფოტო", "Photo", "Фото") + " " + (i + 1)} />
                </button>
              ))}
              {preview && (
                <a
                  href={file(job, -1) + "&download=1"}
                  download="PIJILO-Pop.png"
                  aria-label={t("ესკიზის ჩამოტვირთვა", "Download preview", "Скачать эскиз")}
                >
                  <Download size={16} /> PNG
                </a>
              )}
            </div>
          )}
          <div className="b-caption">
            <LockKeyhole size={17} />
            <span>
              {t(
                "შენი მონახაზი ამ ბრაუზერში 24 საათით ინახება.",
                "Your draft is available in this browser for 24 hours.",
                "Эскиз доступен в этом браузере 24 часа.",
              )}
            </span>
          </div>
        </div>
        <div className="b-form" ref={panelRef}>
          <ol className="b-steps">
            {[t("დიზაინი", "Design", "Дизайн"), t("ესკიზი", "Preview", "Эскиз"), t("შეკვეთა", "Order", "Заказ")].map((v, i) => (
              <li key={v} data-active={i < step} aria-current={step === i + 1 ? "step" : undefined}>
                <span>{i + 1 < step ? <Check size={14} /> : i + 1}</span>
                {v}
              </li>
            ))}
          </ol>
          {!job ? (
            <form className="b-stack" onSubmit={submitDesign}>
              <div>
                <h1>PIJILO Pop</h1>
                <p>
                  {t(
                    "ნახე, როგორი იქნები Funko Pop-ის სტილის ფიგურად. ატვირთე ფოტო და შეკვეთამდე შეათვალიერე ესკიზი.",
                    "See yourself as a Funko Pop–style figure. Upload a photo and review your design before ordering.",
                    "Посмотрите на себя в стиле Funko Pop. Загрузите фото и оцените эскиз до заказа.",
                  )}
                </p>
              </div>
              <fieldset>
                <legend>{t("ვის ვქმნით?", "Who’s in your design?", "Для кого фигурка?")}</legend>
                <div className="b-choice">
                  <button type="button" aria-pressed={count === 1} onClick={() => setCount(1)}>
                    <User size={18} />
                    {one}
                  </button>
                  <button type="button" aria-pressed={count === 2} onClick={() => setCount(2)}>
                    <Users size={18} />
                    {two}
                  </button>
                </div>
              </fieldset>
              <div className="pop-upload">
                <div className="b-label b-line">
                  <span>{t("ფოტოები", "Photos", "Фотографии")}</span>
                  <small>{pics.length} / 3</small>
                </div>
                {!!pics.length && (
                  <div className="pop-files">
                    {pics.map((p, i) => (
                      <div key={p.name + i}>
                        <button type="button" aria-pressed={index === i} onClick={() => select(i)}>
                          <img src={local[i]} alt={p.name} />
                        </button>
                        <button
                          type="button"
                          aria-label={t("წაშლა", "Remove", "Удалить") + " " + (i + 1)}
                          onClick={() => {
                            setPics(pics.filter((_, n) => n !== i));
                            select(0);
                          }}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {pics.length < 3 && (
                  <label
                    className="b-drop-file"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      add(e.dataTransfer.files);
                    }}
                  >
                    <ImagePlus size={23} />
                    <span>
                      {t("ატვირთე ფოტო", "Upload a photo", "Загрузить фото")}
                      <small>JPG, PNG, WebP · 12 MB</small>
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        add(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
                <small>
                  {count === 1
                    ? t(
                        "აირჩიე ნათელი ფოტო, სადაც სახე კარგად ჩანს. შეგიძლია დაამატო ტანსაცმლის ფოტოც.",
                        "Use a well-lit portrait. Add a full-length shot to show your outfit.",
                        "Выберите чёткий портрет. Можно добавить фото в полный рост.",
                      )
                    : t(
                        "ატვირთე საერთო ფოტო ან თითო ადამიანის ცალკე ფოტო. ორივე ერთ სადგამზე იქნება.",
                        "Upload one photo together or one per person. Both figures share one base.",
                        "Загрузите общее фото или по одному на каждого. Обе фигурки на одной подставке.",
                      )}
                </small>
              </div>
              <fieldset>
                <legend>{t("სიმაღლე", "Height", "Высота")}</legend>
                <div className="b-choice">
                  {sizes.map((h) => (
                    <button key={h} type="button" aria-pressed={height === h} onClick={() => setHeight(h)}>
                      {h / 10} {cm}
                    </button>
                  ))}
                </div>
              </fieldset>
              <details className="pop-options">
                <summary>{t("წარწერა და სხვა სურვილები", "Inscription & design notes", "Надпись и пожелания")}</summary>
                <div className="b-stack">
                  <label>
                    {t("წარწერა სადგამზე", "Base inscription", "Надпись на подставке")}
                    <input
                      maxLength={32}
                      value={inscription}
                      onChange={(e) => setInscription(e.target.value)}
                      placeholder={t("მაგ. ნინო და ლუკა", "e.g. Ana & Leo", "Например, Анна и Лев")}
                    />
                  </label>
                  <label>
                    {t("ჩაცმულობა, პოზა, აქსესუარები", "Outfit, pose, accessories", "Одежда, поза, аксессуары")}
                    <textarea
                      value={instructions}
                      maxLength={500}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder={t("მაგ. მარჯვენა ხელში ყავის ჭიქით", "e.g. A coffee in the right hand", "Например, кофе в правой руке")}
                    />
                  </label>
                </div>
              </details>
              {!open ? (
                <div className="b-note">{messages.closed}</div>
              ) : (
                <>
                  {manual && <div className="b-note">{messages.disabled}</div>}
                  <div className="b-line">
                    {t("ფიგურა", "Figure", "Фигурка")}
                    <strong>{price === null || manual ? quote : price + " ₾"}</strong>
                  </div>
                  <label className="b-check">
                    <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
                    <span>
                      {manual
                        ? t(
                            "ფოტოების გამოყენების უფლება მაქვს.",
                            "I have permission to use these photos.",
                            "У меня есть разрешение на использование фото.",
                          )
                        : t(
                            "ფოტოების გამოყენების უფლება მაქვს და ვეთანხმები ფოტოების და მითითებების OpenAI-ში გაგზავნას ესკიზის შესაქმნელად.",
                            "I have permission to use these photos and agree to send them and my design notes to OpenAI for a preview.",
                            "Разрешаю передать фото и пожелания в OpenAI для эскиза. У меня есть согласие всех на фото.",
                          )}{" "}
                      {privacy}
                    </span>
                  </label>
                  {warning}
                  <button type="submit" className="b-main" disabled={!loaded || busy || !consent || !pics.length}>
                    {busy
                      ? t("იტვირთება…", "Uploading…", "Загрузка…")
                      : manual
                        ? manualQuote
                        : t("შექმენი AI ესკიზი", "Generate AI preview", "Создать ИИ-эскиз")}
                    {manual ? <ArrowRight /> : <Sparkles />}
                  </button>
                </>
              )}
            </form>
          ) : job.reference ? (
            <div className="b-stack" role="status">
              <CheckCircle2 size={38} />
              <h1>{t("შეკვეთა მიღებულია", "Order received", "Заказ принят")}</h1>
              <strong className="b-code">№ {job.reference}</strong>
              {specs}
              <p>
                {t(
                  "დაგიკავშირდებით ფასის, დეტალებისა და ვადის დასადასტურებლად.",
                  "We’ll contact you to confirm the price, details and delivery date.",
                  "Мы свяжемся с вами для уточнения цены, деталей и срока.",
                )}
              </p>
              {change}
              {warning}
            </div>
          ) : waiting ? (
            <div className="b-stack" role="status">
              <h1>{t("ვქმნით შენს ფიგურას", "Creating your figure", "Создаём вашу фигурку")}</h1>
              <p>
                {t(
                  "ამას შეიძლება რამდენიმე წუთი დასჭირდეს. ამავე ბრაუზერით მოგვიანებითაც შეგიძლია დაბრუნდე.",
                  "This can take a few minutes. Come back in this browser to see the result.",
                  "Это может занять несколько минут. Можно вернуться позже в этом браузере.",
                )}
              </p>
              {specs}
              {warning}
            </div>
          ) : step === 2 ? (
            <div className="b-stack" aria-live="polite">
              <h1>{preview ? ai : t("ესკიზი ვერ შეიქმნა", "Preview unavailable", "Не удалось создать эскиз")}</h1>
              <p>
                {preview
                  ? t(
                      "შეადარე ესკიზი ფოტოებს. ხელით შეღებილი ფიგურის ფერები და წვრილი დეტალები შეიძლება ოდნავ განსხვავდებოდეს.",
                      "Compare the preview with your photos. Fine details and colors may vary on the hand-painted figure.",
                      "Сравните эскиз с фото. При ручной росписи мелкие детали и цвета могут немного отличаться.",
                    )
                  : t(
                      "შეგიძლია გამოგვიგზავნო ფოტოები ფასის შესათანხმებლად ან თავიდან დაიწყო.",
                      "Request a quote with your photos or start again.",
                      "Можно запросить цену по фото или начать заново.",
                    )}
              </p>
              {specs}
              {warning}
              <button
                type="button"
                className="b-main"
                disabled={busy || (preview && seen !== job.id)}
                onClick={() => {
                  if (preview) select(-1);
                  setCheckout(true);
                  scroll(true);
                }}
              >
                {preview ? t("მომწონს, შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу") : manualQuote}
                <ArrowRight />
              </button>
              {change}
            </div>
          ) : (
            <form className="b-stack" onSubmit={order}>
              <h1>{preview ? t("შენი შეკვეთა", "Your order", "Ваш заказ") : manualQuote}</h1>
              {specs}
              <label>
                {t("სახელი და გვარი", "Full name", "Имя и фамилия")}
                <input name="name" autoComplete="name" maxLength={80} required />
              </label>
              <label>
                {t("ტელეფონი", "Phone number", "Телефон")}
                <input name="phone" type="tel" autoComplete="tel" placeholder="+995 5__ __ __ __" maxLength={32} required />
              </label>
              <fieldset>
                <legend>{t("მიწოდება", "Delivery", "Доставка")}</legend>
                <div className="b-choice">
                  {(["tbilisi", "regions"] as const).map((a) => (
                    <button key={a} type="button" aria-pressed={area === a} onClick={() => setArea(a)}>
                      {a === "tbilisi" ? t("თბილისი", "Tbilisi", "Тбилиси") : t("რეგიონები", "Regions", "Регионы")} · {config.delivery[a]} ₾
                    </button>
                  ))}
                </div>
              </fieldset>
              <label>
                {t("მისამართი", "Delivery address", "Адрес")}
                <input name="address" autoComplete="street-address" maxLength={180} required />
              </label>
              <label>
                {t("შენიშვნა (არასავალდებულო)", "Notes (optional)", "Примечания (необязательно)")}
                <textarea name="notes" maxLength={500} />
              </label>
              <div className="b-line">
                {t("ჯამი", "Total", "Итого")}
                <strong>
                  {preview && price !== null ? Math.round((price + delivery) * 100) / 100 + " ₾" : quote + " + " + delivery + " ₾"}
                </strong>
              </div>
              <label className="b-check">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} required />
                <span>
                  {preview
                    ? t("ვადასტურებ ესკიზს და შეკვეთას.", "I approve the preview and my order.", "Подтверждаю эскиз и заказ.")
                    : t(
                        "მსურს ფასის შეთანხმება ესკიზის გარეშე.",
                        "Request a quote without an AI preview.",
                        "Запрашиваю цену без ИИ-эскиза.",
                      )}{" "}
                  {t(
                    "მონაცემები და სურათები გაეგზავნება სახელოსნოს, მათ შორის Telegram-ით.",
                    "Order details and images go to the studio, including via Telegram.",
                    "Данные и фото поступят в мастерскую, в том числе через Telegram.",
                  )}{" "}
                  {privacy}
                </span>
              </label>
              {warning}
              <button className="b-main" type="submit" disabled={busy || !confirmed || !open}>
                {busy
                  ? t("იგზავნება…", "Submitting…", "Отправка…")
                  : preview
                    ? t("შეკვეთის გაგზავნა", "Submit order", "Отправить заказ")
                    : manualQuote}
                <ArrowRight />
              </button>
              {job.stage === "manual" ? (
                change
              ) : (
                <button
                  className="pop-link"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setConfirmed(false);
                    setCheckout(false);
                    scroll();
                  }}
                >
                  {t("უკან", "Back", "Назад")}
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

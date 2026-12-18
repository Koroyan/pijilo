"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Download, LockKeyhole, LoaderCircle, RotateCcw, Sparkles, ZoomIn, X } from "lucide-react";
import { busy, filename, original, heights, type Project, type Settings, type Design, type Height, type Subject } from "@/lib/figurine/shared";
import { DesignForm } from "./Design";
import { Checkout } from "./Checkout";

async function request(action?: string, body?: FormData): Promise<Project | null> {
  const res = await fetch("/api/pijilo" + (action ? "?action=" + action : ""), {
    cache: "no-store",
    ...(action ? { method: "POST", headers: { "x-pijilo": "figurine" }, body } : {}),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error ?? "network");
  return data.job;
}
export function FigurineStudio({ locale, settings, subject = "person" }: { locale: Design["locale"]; settings: Settings; subject?: Subject }) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "ru" ? ru : en);
  const [job, setJob] = useState<Project | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [checkout, setCheckout] = useState(false);
  const [selected, setSelected] = useState<Height>(20);
  const [count, setCount] = useState<1 | 2>(1);
  const [manual, setManual] = useState(!settings.enabled);
  const [seen, setSeen] = useState("");
  const [reference, setReference] = useState("");
  const [zoom, setZoom] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // One draft per browser: a person draft can show up on the pet page and the other way round.
  const pet = job ? job.spec.subject === "pet" : subject === "pet";
  const foreign = !!job && !job.reference && pet !== (subject === "pet");
  const name = pet ? t("ცხოველის ფიგურა", "Pet figurine", "Фигурка питомца") : "PIJILO";
  const sheets = job?.sheets ?? [];
  const waiting = sheets.some(busy);
  const complete = sheets.filter((s) => s.state === "ready").length;
  const cm = job?.selected ?? selected;
  const sheet = sheets.find((s) => s.cm === cm);
  const ready = sheet?.state === "ready";
  const manualOrder = job?.manual || (sheet?.state === "failed" && !complete);
  const unit = t("სმ", "cm", "см");
  const sizeLabel = cm + " " + unit;
  const step = !job ? 1 : checkout || job.reference ? 3 : 2;
  const locked = working || !loaded;
  const priceList = job?.prices ?? settings.prices[count];
  const price = (n: Height) => (priceList[n] === null ? t("შეთანხმებით", "On request", "По запросу") : priceList[n] + " ₾");
  const label = {
    front: t("წინიდან", "Front", "Спереди"),
    back: t("უკნიდან", "Back", "Сзади"),
    left: t("მარცხნიდან", "Left", "Слева"),
    right: t("მარჯვნიდან", "Right", "Справа"),
  };
  const file = (name: string) => "/api/pijilo?id=" + job?.id + "&file=" + name;
  const preview = ready ? file(filename(cm)) : "";
  const src = !job ? (pet ? "/maker/pet-steps.webp" : "/pijilo/four-views.webp") : reference || preview || file(original("front"));
  const shownAngle = job?.spec.angles.find((a) => src === file(original(a)));
  const badge = !job
    ? pet
      ? t("ფოტოდან ოთხ ხედამდე", "From photo to four views", "От фото к четырём видам")
      : t("AI ნიმუში", "AI example", "Пример ИИ")
    : !reference && ready
      ? cm + " " + unit + " · " + t("ოთხი ხედი", "Four views", "Четыре вида")
      : label[shownAngle ?? "front"];
  const errors: Record<string, string> = {
    photo: t(
      "საჭიროა JPG, PNG ან WebP. მოკლე გვერდი მინიმუმ 300 პიქსელი, ფოტო 12 მბ-მდე.",
      "Use JPG, PNG or WebP, at least 300 px on the short side, up to 12 MB.",
      "Нужно фото JPG, PNG или WebP от 300 пикселей по короткой стороне, до 12 МБ.",
    ),
    front: t("ატვირთე წინა ფოტო.", "Upload the front photo.", "Загрузите фото спереди."),
    budget: t(
      "დღევანდელი ლიმიტი ამოიწურა. სცადე ხვალ ან გამოგვიგზავნე ფოტოები.",
      "Daily limit reached. Try tomorrow or send the photos to us.",
      "Дневной лимит исчерпан. Попробуйте завтра или отправьте фото.",
    ),
    disabled: t("AI დროებით მიუწვდომელია.", "AI is temporarily unavailable.", "ИИ временно недоступен."),
    limit: t("ბევრი მცდელობაა. მოგვიანებით სცადე.", "Too many attempts. Try again later.", "Слишком много попыток. Попробуйте позже."),
    fields: t("გადაამოწმე შევსებული ველები.", "Check the form fields.", "Проверьте поля формы."),
    session: t("ჩართე ქუქი-ფაილები და განაახლე გვერდი.", "Enable cookies and reload.", "Разрешите cookie и обновите страницу."),
    missing: t("მონახაზის ვადა გავიდა. განაახლე გვერდი.", "Draft expired. Please reload.", "Срок эскиза истёк. Обновите страницу."),
    stage: t("მონაცემები შეიცვალა. განაახლე გვერდი.", "Details have changed. Please refresh.", "Данные изменились. Обновите страницу."),
    network: t(
      "კავშირი შეფერხდა. განაახლე გვერდი სტატუსის სანახავად.",
      "Connection interrupted. Reload to check progress.",
      "Прервано соединение. Обновите страницу для проверки.",
    ),
  };
  const alert = error ? (
    <div className="b-error" role="alert">
      {errors[error] ?? errors.network}
    </div>
  ) : null;
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const data = await request();
        if (!live) return;
        setJob(data);
        setLoaded(true);
        setError("");
        if (data && !loaded) {
          setCount(data.spec.count);
          const first = data.sheets.find((s) => s.state === "ready");
          setSelected(data.selected ?? data.sheets.find(busy)?.cm ?? data.spec.initialCm ?? first?.cm ?? 20);
        }
        if (data?.sheets.some(busy)) timer = setTimeout(poll, 2800);
      } catch {
        if (!live) return;
        setError("network");
        timer = setTimeout(poll, 5000);
      }
    };
    if (!loaded || waiting) void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [loaded, waiting]);
  function scroll(toForm = false) {
    requestAnimationFrame(() => {
      (toForm ? panel : stage).current?.scrollIntoView({ block: "start" });
    });
  }
  async function submit(action: string, body = new FormData()) {
    if (locked) return;
    setWorking(true);
    setError("");
    try {
      if (job) body.set("id", job.id);
      body.set("cm", String(cm));
      if (action === "retry" || action === "generate") body.set("consent", "yes");
      const data = await request(action, body);
      setJob(data);
      setReference("");
      setCheckout(false);
      if (!data) {
        setSelected(20);
        setManual(!settings.enabled);
        setSeen("");
      }
      if (data?.selected) setSelected(data.selected);
      else if (data && action === "start") setSelected(data.spec.initialCm ?? data.sheets[0]?.cm ?? cm);
      scroll(!data || !!data.reference || !!data.manual);
    } catch (e) {
      const code = (e as Error).message;
      setError(code);
      if (!job && (code === "budget" || code === "disabled")) setManual(true);
    } finally {
      setWorking(false);
    }
  }
  const reset = (
    <button className="fig-link" disabled={locked || waiting} type="button" onClick={() => void submit("reset")}>
      {job?.reference ? t("ახალი ფიგურის შექმნა", "Make another", "Создать ещё") : t("მონახაზის წაშლა", "Delete draft", "Удалить эскиз")}
    </button>
  );
  const selector = (
    <div className="fig-sizes">
      {heights.map((n) => {
        const s = sheets.find((s) => s.cm === n);
        const content = (
          <>
            <strong>
              {n} {unit}
            </strong>
            <span>{price(n)}</span>
            {job && !job.manual && !s && <small>{t("ახალი", "New", "Новый")}</small>}
            {s && (
              <small>
                {s.state === "ready" ? (
                  <>
                    <Check size={13} />
                    {t("მზადაა", "Ready", "Готово")}
                  </>
                ) : s.state === "failed" ? (
                  t("ვერ შეიქმნა", "Failed", "Ошибка")
                ) : s.state === "running" ? (
                  <>
                    <LoaderCircle className="fig-spin" size={13} />
                    {t("იქმნება", "Creating", "Создаём")}
                  </>
                ) : (
                  t("რიგშია", "Queued", "В очереди")
                )}
              </small>
            )}
          </>
        );
        return (
          <button
            type="button"
            key={n}
            disabled={locked || waiting}
            aria-pressed={cm === n}
            data-cm={n}
            onClick={() => {
              setSelected(n);
              setReference("");
              setError("");
            }}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
  return (
    <div className="b-studio fig-studio" id="studio">
      <nav className="b-top">
        <a href={"/" + locale + "/custom-3d"}>
          <ArrowLeft size={15} /> Personalized 3D
        </a>
        <span>/</span>
        {name}
      </nav>
      <div className="b-shell">
        <div className="b-stage" ref={stage}>
          <div className="b-picture" data-review={!!job}>
            <img
              key={src}
              src={src}
              className="proof"
              alt={badge}
              onLoad={() => {
                if (ready && src === preview) setSeen(src);
              }}
              onError={() => setError("network")}
            />
            <span className="b-badge">{badge}</span>
            <button
              type="button"
              className="fig-zoom"
              aria-label={t("გადიდება", "Enlarge", "Увеличить")}
              onClick={() => {
                setZoom(false);
                dialog.current?.showModal();
              }}
            >
              <ZoomIn size={19} />
            </button>
            {waiting && !ready && !reference && (
              <div className="fig-progress">
                <LoaderCircle size={18} className="fig-spin" />
                {t("ესკიზი მზადდება", "Preparing preview", "Создаём эскиз")} · {sizeLabel}
              </div>
            )}
          </div>
          <dialog
            className="fig-dialog"
            ref={dialog}
            onClick={(e) => {
              if (e.target === dialog.current) dialog.current?.close();
            }}
          >
            <button type="button" className="fig-close" aria-label={t("დახურვა", "Close", "Закрыть")} onClick={() => dialog.current?.close()}>
              <X />
            </button>
            <button type="button" className="fig-detail" data-zoom={zoom} onClick={() => setZoom(!zoom)}>
              <img src={src} alt={badge} />
            </button>
          </dialog>
          {job && (
            <div className="fig-refs">
              {ready && (
                <button type="button" aria-pressed={!reference} onClick={() => setReference("")}>
                  {t("ესკიზი", "Preview", "Эскиз")}
                </button>
              )}
              {job.spec.angles.map((a) => (
                <button key={a} type="button" aria-pressed={src === file(original(a))} onClick={() => setReference(file(original(a)))}>
                  <img src={file(original(a))} alt={label[a]} />
                </button>
              ))}
              {ready && (
                <a
                  href={preview + "&download=1"}
                  download={filename(cm)}
                  aria-label={t("ესკიზის ჩამოტვირთვა", "Download preview", "Скачать эскиз")}
                >
                  <Download size={17} />
                  PNG
                </a>
              )}
            </div>
          )}
          <div className="b-caption">
            <LockKeyhole size={15} />
            {t(
              "მონახაზი ამ ბრაუზერში 24 საათით ინახება.",
              "Your draft is available in this browser for 24 hours.",
              "Эскиз доступен в этом браузере 24 часа.",
            )}
          </div>
        </div>
        <div className="b-form" ref={panel}>
          <ol className="b-steps">
            {[t("ფოტოები", "Photos", "Фото"), t("ესკიზი", "Preview", "Эскиз"), t("შეკვეთა", "Order", "Заказ")].map((v, i) => (
              <li key={v} data-active={i < step} aria-current={step === i + 1 ? "step" : undefined}>
                <span>{step > i + 1 ? <Check size={14} /> : i + 1}</span>
                {v}
              </li>
            ))}
          </ol>
          {!job ? (
            <DesignForm
              t={t}
              locale={locale}
              settings={settings}
              locked={locked}
              manual={manual}
              sizePicker={selector}
              sizeLabel={sizeLabel}
              count={count}
              choose={setCount}
              pet={subject === "pet"}
              alert={alert}
              submit={(body) => void submit("start", body)}
            />
          ) : job.reference ? (
            <div role="status" className="b-stack">
              <CheckCircle2 size={39} />
              <h1>{t("შეკვეთა მიღებულია", "Order received", "Заказ принят")}</h1>
              <div className="b-code">№ {job.reference}</div>
              <strong>
                {name} · {cm} {unit} · {price(cm)}
              </strong>
              <p>
                {t(
                  "დაგიკავშირდებით დეტალებისა და ვადის დასადასტურებლად.",
                  "We’ll contact you to confirm details and timing.",
                  "Мы свяжемся с вами, чтобы подтвердить детали и сроки.",
                )}
              </p>
              {alert}
              {reset}
            </div>
          ) : checkout ? (
            <Checkout
              t={t}
              settings={settings}
              job={job}
              cm={cm}
              locked={locked}
              approved={ready}
              alert={alert}
              back={() => {
                setCheckout(false);
                scroll();
              }}
              submit={(body) => void submit("order", body)}
            />
          ) : (
            <div className="b-stack">
              <div>
                <h1>
                  {waiting
                    ? pet
                      ? t("ვქმნით ფიგურის ესკიზს", "Creating your pet preview", "Создаём эскиз фигурки")
                      : t("ვქმნით შენს პიჭილოს", "Creating your PIJILO", "Создаём вашу PIJILO")
                    : job.manual
                      ? t("აირჩიე ზომა", "Choose a size", "Выберите размер")
                      : ready
                        ? pet
                          ? t("შენი ცხოველის ფიგურა", "Your pet figurine", "Фигурка вашего питомца")
                          : t("შენი პიჭილო", "Your PIJILO", "Ваша PIJILO")
                        : t("ფიგურის ესკიზი", "Figure preview", "Эскиз фигурки")}
                </h1>
                {foreign && (
                  <div className="b-note">
                    {pet
                      ? t(
                          "ამ ბრაუზერში დაუსრულებელი ცხოველის ფიგურის მონახაზი გაქვს. ახალი პიჭილოს დასაწყებად ჯერ ის წაშალე.",
                          "This browser has an unfinished pet figurine draft. Delete it to start a new PIJILO.",
                          "В этом браузере есть незавершённый эскиз фигурки питомца. Удалите его, чтобы начать новую PIJILO.",
                        )
                      : t(
                          "ამ ბრაუზერში დაუსრულებელი პიჭილოს მონახაზი გაქვს. ცხოველის ფიგურის დასაწყებად ჯერ ის წაშალე.",
                          "This browser has an unfinished PIJILO draft. Delete it to start a pet figurine.",
                          "В этом браузере есть незавершённый эскиз PIJILO. Удалите его, чтобы начать фигурку питомца.",
                        )}
                  </div>
                )}
                {waiting && (
                  <p role="status">
                    {sizeLabel} ·{" "}
                    {t(
                      "ამას შეიძლება რამდენიმე წუთი დასჭირდეს. ამავე ბრაუზერით მოგვიანებითაც შეგიძლია დაბრუნდე.",
                      "This may take a few minutes. You can return in the same browser later.",
                      "Это займёт несколько минут. Можно вернуться позже в том же браузере.",
                    )}
                  </p>
                )}
              </div>
              {selector}
              {job.spec.comment && <p className="fig-comment">{job.spec.comment}</p>}
              {ready && (
                <p>
                  {t(
                    "შეამოწმე ოთხივე ხედი. AI გამოტოვებულ კუთხეებს თვითონ ავსებს. ხელით შეღებილი ფიგურის დეტალები შეიძლება ოდნავ განსხვავდებოდეს.",
                    "Review all four angles. AI estimates missing views. Hand-painted details may vary slightly.",
                    "Проверьте все четыре вида. ИИ воссоздаёт недостающие ракурсы. Детали ручной росписи могут немного отличаться.",
                  )}
                </p>
              )}
              {!waiting && !job.manual && !sheet && (
                <>
                  <p>
                    {settings.enabled
                      ? t(
                          "ამ ზომის ესკიზი ჯერ არ შექმნილა. ღილაკზე დაჭერით OpenAI-ს ხელახლა გადავცემთ ფოტოებს, კომენტარს და პირველ მზა ესკიზს, თუ ის უკვე გაქვს.",
                          "No preview yet for this size. Creating one sends your photos, comment and first available preview to OpenAI.",
                          "Для этого размера ещё нет эскиза. При создании мы передадим в OpenAI ваши фото, комментарий и первый готовый эскиз, если он есть.",
                        )
                      : errors.disabled}
                  </p>
                  {settings.enabled && (
                    <button type="button" className="b-main" disabled={locked || !settings.open} onClick={() => void submit("generate")}>
                      {t("შექმენი ესკიზი", "Create preview", "Создать эскиз")} · {sizeLabel}
                      <Sparkles />
                    </button>
                  )}
                </>
              )}
              {sheet?.state === "failed" && (
                <>
                  <div className="b-note">
                    {t(
                      "ესკიზი ვერ შეიქმნა. ხელახლა ცდისას OpenAI-ს ისევ გავუგზავნით ამ ზომის ესკიზისთვის საჭირო მასალას.",
                      "The preview failed. Retrying sends the references for this size to OpenAI again.",
                      "Эскиз не получился. При повторе мы снова отправим материалы для этого размера в OpenAI.",
                    )}
                  </div>
                  {settings.enabled && !waiting && (
                    <button type="button" className="fig-retry" disabled={locked || !settings.open} onClick={() => void submit("retry")}>
                      <RotateCcw size={15} />
                      {t("ხელახლა შექმენი", "Retry", "Повторить")} · {cm} {unit}
                    </button>
                  )}
                </>
              )}
              {alert}
              {!waiting && (ready || manualOrder) && (
                <button
                  type="button"
                  className="b-main"
                  disabled={locked || !settings.open || (ready && seen !== preview)}
                  onClick={() => {
                    setReference("");
                    setCheckout(true);
                    scroll(true);
                  }}
                >
                  {ready
                    ? t("ამ ზომის შეკვეთა", "Order this size", "Заказать этот размер")
                    : t("შეკვეთა ესკიზის გარეშე", "Order without preview", "Заказ без эскиза")}{" "}
                  · {cm} {unit}
                  <ArrowRight />
                </button>
              )}
              {!waiting && reset}
            </div>
          )}
          {!job && (
            <a className="fig-direct" href={"/" + locale + "/order#order"}>
              {t("შეკვეთა AI-ის გარეშე", "Order without AI", "Заказ без ИИ")}
              <ArrowRight size={14} />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

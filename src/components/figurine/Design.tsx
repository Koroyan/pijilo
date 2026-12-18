"use client";
import { Cat, Check, ImagePlus, PawPrint, ScanFace, Sparkles, User, Users, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { angles, type Angle, type Design, type Settings } from "@/lib/figurine/shared";

type Props = {
  t: (ka: string, en: string, ru: string) => string;
  settings: Settings;
  locale: Design["locale"];
  locked: boolean;
  sizePicker: React.ReactNode;
  sizeLabel: string;
  count: 1 | 2;
  choose: (count: 1 | 2) => void;
  manual: boolean;
  alert: React.ReactNode;
  submit: (body: FormData) => void;
  pet?: boolean;
};
type Upload = { file: File; url: string };
function Slot({
  angle,
  label,
  t,
  onSelect,
  upload,
}: {
  angle: Angle;
  label: string;
  t: Props["t"];
  onSelect: (file?: File) => void;
  upload?: Upload;
}) {
  const required = angle === "front";
  const hint = required ? t("სავალდებულო", "Required", "Обязательно") : angle === "left" ? "← 90°" : angle === "right" ? "90° →" : "180°";
  return (
    <div className="fig-field" data-required={required} data-filled={!!upload}>
      <label
        className="fig-slot"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length) onSelect(e.dataTransfer.files[0]);
        }}
      >
        {upload ? <img src={upload.url} alt={label} /> : required ? <ScanFace size={29} /> : <ImagePlus size={22} />}
        <input
          type="file"
          name={angle}
          accept="image/jpeg,image/webp,image/png"
          aria-label={label}
          aria-required={required}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onSelect(f);
            e.target.value = "";
          }}
        />
        <span>{label}</span>
      </label>
      {upload && (
        <button type="button" aria-label={t("წაშლა", "Remove", "Удалить") + " · " + label} onClick={() => onSelect()}>
          <X size={15} />
        </button>
      )}
      <small>{upload ? <Check size={16} /> : hint}</small>
    </div>
  );
}
export function DesignForm({ t, settings, locale, locked, sizePicker, sizeLabel, count, choose, manual, alert, submit, pet }: Props) {
  const [uploads, setUploads] = useState<Partial<Record<Angle, Upload>>>({});
  const [comment, setComment] = useState("");
  const [consent, setConsent] = useState(false);
  const [bad, setBad] = useState(false);
  // Each new selection owns one object URL. Release it on replacement or unmount.
  const front = uploads.front?.url,
    back = uploads.back?.url,
    left = uploads.left?.url,
    right = uploads.right?.url;
  useEffect(
    () => () => {
      if (front) URL.revokeObjectURL(front);
    },
    [front],
  );
  useEffect(
    () => () => {
      if (back) URL.revokeObjectURL(back);
    },
    [back],
  );
  useEffect(
    () => () => {
      if (left) URL.revokeObjectURL(left);
    },
    [left],
  );
  useEffect(
    () => () => {
      if (right) URL.revokeObjectURL(right);
    },
    [right],
  );
  function select(a: Angle, file?: File) {
    if (file && (!file.size || file.size > 12 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
      setBad(true);
      return;
    }
    setBad(false);
    const next = file ? { file, url: URL.createObjectURL(file) } : undefined;
    setUploads((old) => ({ ...old, [a]: next }));
  }
  function start(e: FormEvent) {
    e.preventDefault();
    if (locked || !consent || !uploads.front) return;
    const form = new FormData();
    for (const a of angles) {
      const photo = uploads[a];
      if (photo) form.set(a, photo.file);
    }
    form.set("locale", locale);
    form.set("count", String(count));
    form.set("comment", comment);
    form.set("consent", "yes");
    form.set("manual", manual ? "yes" : "no");
    if (pet) form.set("subject", "pet");
    submit(form);
  }
  const labels = {
    front: t("წინიდან", "Front", "Спереди"),
    back: t("უკნიდან", "Back", "Сзади"),
    left: t("მარცხნიდან", "Left", "Слева"),
    right: t("მარჯვნიდან", "Right", "Справа"),
  };
  return (
    <form className="b-stack fig-design" onSubmit={start}>
      <div>
        <h1>{pet ? t("შენი ცხოველის ფიგურა", "Your pet figurine", "Фигурка вашего питомца") : t("შენი პიჭილო", "Your PIJILO", "Ваша PIJILO")}</h1>
        <p>
          {pet
            ? t(
                "ატვირთე შენი ძაღლის, კატის ან სხვა შინაური ცხოველის ფოტო. ერთ სურათზე ფიგურას წინიდან, უკნიდან და ორივე გვერდიდან ნახავ.",
                "Upload a photo of your dog, cat or other pet. See the figure from the front, back and both sides in one image.",
                "Загрузите фото собаки, кошки или другого питомца. На одном изображении вы увидите фигурку спереди, сзади и с обоих боков.",
              )
            : manual
            ? t(
                "ატვირთე ფოტოები და მოგვწერე, როგორი ფიგურა გსურს.",
                "Upload photos and tell us how you would like your figure to look.",
                "Загрузите фото и опишите желаемую фигурку.",
              )
            : t(
                "აირჩიე ზომა და ატვირთე ფოტო. ერთ სურათზე შენს პიჭილოს წინიდან, უკნიდან და ორივე გვერდიდან ნახავ.",
                "Choose a size and upload a photo. See the front, back and both sides of your figure in one image.",
                "Выберите размер и загрузите фото. На одном изображении вы увидите фигурку спереди, сзади и с обоих боков.",
              )}
        </p>
      </div>
      <fieldset>
        <legend>{t("კომპოზიცია", "Composition", "Композиция")}</legend>
        <div className="b-choice">
          <button type="button" aria-pressed={count === 1} onClick={() => choose(1)}>
            {pet ? <Cat size={18} /> : <User size={18} />}
            {pet ? t("ერთი ცხოველი", "One pet", "Один питомец") : t("ერთი ადამიანი", "One person", "Один человек")}
          </button>
          <button type="button" aria-pressed={count === 2} onClick={() => choose(2)}>
            {pet ? <PawPrint size={18} /> : <Users size={18} />}
            {pet ? t("ორი ცხოველი", "Two pets", "Два питомца") : t("წყვილი", "Couple", "Пара")}
          </button>
        </div>
      </fieldset>
      <fieldset>
        <legend>{t("ფიგურის სიმაღლე", "Figure height", "Высота фигурки")}</legend>
        {sizePicker}
      </fieldset>
      <fieldset>
        <legend>{t("ატვირთე ფოტოები", "Upload photos", "Загрузите фото")}</legend>
        <div className="fig-slots">
          {angles.map((a) => (
            <Slot key={a} angle={a} label={labels[a]} t={t} upload={uploads[a]} onSelect={(f) => select(a, f)} />
          ))}
        </div>
        <small>
          {pet
            ? count === 1
              ? t(
                  "აუცილებელია მხოლოდ წინა ფოტო: მთლიანი ცხოველი, კარგი შუქით. გვერდითი და უკანა ფოტოები ბეწვის ფერებსა და ლაქებს ზუსტად გადმოგვცემს.",
                  "Only the front photo is required: the whole animal in good light. Side and back photos help us match the coat colours and markings.",
                  "Обязательно только фото спереди: животное целиком, при хорошем свете. Фото сбоку и сзади помогут точно передать окрас.",
                )
              : t(
                  "წინა ფოტოზე ორივე ცხოველი უნდა ჩანდეს. ისინი ერთად, ერთ სადგამზე განთავსდება.",
                  "Both pets must be in the front photo. They’ll share one base.",
                  "На фото спереди должны быть оба питомца. Они будут на одной подставке.",
                )
            : count === 1
            ? t(
                "აუცილებელია მხოლოდ წინა ფოტო. სხვა ხედები მსგავსების შენარჩუნებაში გვეხმარება.",
                "Only the front is required. Additional angles help preserve likeness.",
                "Обязателен только вид спереди. Другие ракурсы помогут сохранить сходство.",
              )
            : t(
                "წინა ფოტოზე ორივე უნდა ჩანდეთ. ფიგურები ერთად, ერთ სადგამზე განთავსდება.",
                "Both people must be in the front photo. They’ll share one base.",
                "На фото спереди нужны оба человека. Обе фигурки будут на одной подставке.",
              )}{" "}
          JPG, PNG, WebP · {t("თითო 12 მბ-მდე", "12 MB each", "до 12 МБ каждое")}
        </small>
        {bad && (
          <div className="b-error" role="alert">
            {t("შეამოწმე ფოტოს ფორმატი და ზომა.", "Check the file type and size.", "Проверьте формат и размер фото.")}
          </div>
        )}
      </fieldset>
      <label>
        {t("კომენტარი AI-სთვის", "Design comment for AI", "Комментарий для ИИ")}{" "}
        <small>· {t("სურვილისამებრ", "optional", "необязательно")}</small>
        <textarea
          name="comment"
          value={comment}
          maxLength={500}
          onChange={(e) => setComment(e.target.value)}
          placeholder={
            pet
              ? t(
                  "მაგ. ზის, წითელი საყელო, მარჯვენა ყური ოდნავ ჩამოკიდებული",
                  "e.g. Sitting, red collar, right ear slightly folded",
                  "Например, сидит, красный ошейник, правое ухо слегка опущено",
                )
              : t(
                  "მაგ. ლურჯი პერანგი, თეთრი ფეხსაცმელი და ყავის ჭიქა მარჯვენა ხელში",
                  "e.g. Blue shirt, white shoes and a coffee in the right hand",
                  "Например, синяя рубашка, белые кеды и кофе в правой руке",
                )
          }
        />
        <small className="fig-count">{comment.length} / 500</small>
      </label>
      {!settings.open || manual ? (
        <div className="b-note">
          {!settings.open
            ? t("შეკვეთების მიღება დროებით შეჩერებულია.", "Orders are temporarily closed.", "Приём заказов временно закрыт.")
            : t(
                "AI ესკიზები ამჟამად მიუწვდომელია. შეგიძლია შეკვეთა პირდაპირ სახელოსნოს გაუგზავნო.",
                "AI previews are unavailable. You can send a request to the studio.",
                "ИИ-эскизы сейчас недоступны. Можно отправить заявку в мастерскую.",
              )}
        </div>
      ) : null}
      {settings.open && (
        <label className="b-check">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
          <span>
            {manual
              ? t(
                  "ფოტოების გამოყენების ნებართვა მაქვს.",
                  "I have permission to use these photos.",
                  "У меня есть разрешение на использование фото.",
                )
              : t(
                  "ფოტოების გამოყენების ნებართვა მაქვს. ვეთანხმები ფოტოების და კომენტარის OpenAI-სთვის გადაცემას არჩეული ზომის ესკიზის შესაქმნელად.",
                  "I have permission to use these photos and agree to send them and my comment to OpenAI for a preview of the selected size.",
                  "У меня есть разрешение на использование фото. Я соглашаюсь передать их и комментарий в OpenAI для создания эскиза выбранного размера.",
                )}{" "}
            <a href={"/" + locale + "/info/privacy"} target="_blank" rel="noreferrer">
              {t("კონფიდენციალურობა", "Privacy", "Конфиденциальность")}
            </a>
          </span>
        </label>
      )}
      {alert}
      {settings.open && (
        <button type="submit" className="b-main" disabled={locked || !uploads.front || !consent || bad}>
          {manual ? t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу") : t("შექმენი ესკიზი", "Create preview", "Создать эскиз")} ·{" "}
          {sizeLabel}
          <Sparkles />
        </button>
      )}
    </form>
  );
}

"use client";
import { useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { validPhone } from "@/lib/order-input";
type Props = {
  t: (ka: string, en: string, ru: string) => string;
  settings: { open: boolean; delivery: { tbilisi: number; regions: number } };
  price: number | null;
  summary: React.ReactNode;
  approval: React.ReactNode;
  edit: string;
  locked: boolean;
  submit: (f: FormData) => void;
  alert: React.ReactNode;
  back: () => void;
};
export function PersonalizedCheckout({ t, settings, price, summary, approval, edit, locked, submit, alert, back }: Props) {
  const [area, setArea] = useState<"tbilisi" | "regions">("tbilisi");
  const [invalid, setInvalid] = useState(false);
  const [agree, setAgree] = useState(false);
  const delivery = settings.delivery[area];
  function place(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked || !agree) return;
    const f = new FormData(e.currentTarget);
    if (!validPhone(String(f.get("phone")))) {
      setInvalid(true);
      return;
    }
    f.set("delivery", String(delivery));
    f.set("area", area);
    f.set("confirm", "yes");
    f.set("consent", "yes");
    submit(f);
  }
  return (
    <form className="b-stack" onSubmit={place}>
      <div>
        <h1>{t("შენი შეკვეთა", "Your order", "Ваш заказ")}</h1>
        {summary}
      </div>
      <label>
        {t("სახელი და გვარი", "Full name", "Имя и фамилия")}
        <input required name="name" autoComplete="name" maxLength={80} />
      </label>
      <label>
        {t("ტელეფონი", "Phone", "Телефон")}
        <input type="tel" required name="phone" autoComplete="tel" maxLength={32} onChange={() => setInvalid(false)} aria-invalid={invalid} />
        {invalid && (
          <span className="b-error" role="alert">
            {t("შეამოწმე ნომერი.", "Check your phone number.", "Проверьте номер телефона.")}
          </span>
        )}
      </label>
      <fieldset>
        <legend>{t("მიწოდება", "Delivery", "Доставка")}</legend>
        <div className="b-choice">
          {(["tbilisi", "regions"] as const).map((a) => (
            <button
              key={a}
              disabled={locked}
              type="button"
              aria-pressed={a === area}
              onClick={() => {
                setArea(a);
                setAgree(false);
              }}
            >
              {a === "tbilisi" ? t("თბილისი", "Tbilisi", "Тбилиси") : t("რეგიონები", "Regions", "Регионы")} · {settings.delivery[a]} ₾
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        {t("მისამართი", "Address", "Адрес")}
        <input required name="address" autoComplete="street-address" maxLength={180} />
      </label>
      <label>
        {t("შეკვეთის შენიშვნა (სურვილისამებრ)", "Order notes (optional)", "Примечания (необязательно)")}
        <textarea name="notes" maxLength={500} />
      </label>
      <div className="b-line">
        {t("ჯამი", "Total", "Итого")}
        <strong>
          {price === null ? t("შეთანხმებით", "On request", "По запросу") + " + " + delivery : Math.round((price + delivery) * 100) / 100} ₾
        </strong>
      </div>
      <label className="b-check">
        <input required type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>
          {approval}{" "}
          {t(
            "ჩემი მონაცემები და სურათები გადაეცემა სახელოსნოს, მათ შორის Telegram-ით.",
            "Order details and images will reach the studio, including via Telegram.",
            "Данные заказа и изображения поступят в мастерскую, в том числе через Telegram.",
          )}
        </span>
      </label>
      {alert}
      <button type="submit" className="b-main" disabled={locked || !agree || !settings.open}>
        {t("შეკვეთის გაგზავნა", "Submit order", "Отправить заказ")}
        <ArrowRight />
      </button>
      <button type="button" className="fig-link" disabled={locked} onClick={back}>
        {edit}
      </button>
    </form>
  );
}

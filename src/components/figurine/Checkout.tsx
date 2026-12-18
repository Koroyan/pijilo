"use client";
import { PersonalizedCheckout } from "../PersonalizedCheckout";
import type { Height, Settings, Project } from "@/lib/figurine/shared";

type Props = {
  t: (ka: string, en: string, ru: string) => string;
  settings: Settings;
  job: Project;
  cm: Height;
  locked: boolean;
  approved: boolean;
  submit: (f: FormData) => void;
  alert: React.ReactNode;
  back: () => void;
};
export function Checkout({ t, settings, job, cm, locked, approved, submit, alert, back }: Props) {
  return (
    <PersonalizedCheckout
      t={t}
      settings={settings}
      locked={locked}
      price={job.prices[cm]}
      summary={
        <>
          <p>
            {job.spec.subject === "pet" ? t("ცხოველის ფიგურა", "Pet figurine", "Фигурка питомца") : "PIJILO"} · {cm} {t("სმ", "cm", "см")} ·{" "}
            {job.spec.subject === "pet"
              ? job.spec.count === 2
                ? t("ორი ცხოველი ერთ სადგამზე", "Two pets on one base", "Два питомца на одной подставке")
                : t("ერთი ცხოველი", "One pet", "Один питомец")
              : job.spec.count === 2
                ? t("წყვილი ერთ სადგამზე", "Couple on one base", "Пара на одной подставке")
                : t("ერთი ფიგურა", "One figure", "Одна фигурка")}
          </p>
          {job.spec.comment && <p className="fig-comment">{job.spec.comment}</p>}
        </>
      }
      approval={
        approved
          ? t(
              "ვადასტურებ არჩეულ ზომასა და ოთხივე ხედს.",
              "I approve the selected size and all four views.",
              "Подтверждаю размер и все четыре вида.",
            )
          : t("ვაგზავნი შეკვეთას AI ესკიზის გარეშე.", "Submit without an AI preview.", "Отправляю заказ без ИИ-эскиза.")
      }
      edit={t("ზომის შეცვლა", "Change size", "Изменить размер")}
      submit={(f) => {
        f.set("manual", approved ? "no" : "yes");
        f.set("cm", String(cm));
        submit(f);
      }}
      alert={alert}
      back={back}
    />
  );
}

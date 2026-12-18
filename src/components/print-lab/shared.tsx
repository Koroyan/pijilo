"use client";
import { useRef, useState } from "react";
import { Download, LoaderCircle } from "lucide-react";

export type T = (ka: string, en: string, ru: string) => string;
export type Config = { prices: Record<string, number | null>; open: boolean; delivery: { regions: number; tbilisi: number } };

export function errorText(t: T, code: string) {
  const known: Record<string, string> = {
    photo: t(
      "ატვირთე JPG, PNG ან WebP, მინიმუმ 300 × 300 პიქსელი, 12 მბ-მდე.",
      "Choose a JPG, PNG or WebP, at least 300 × 300 px and up to 12 MB.",
      "Нужен JPG, PNG или WebP от 300 × 300 пикселей, до 12 МБ.",
    ),
    price: t("ფასი შეიცვალა. განაახლე გვერდი და გადაამოწმე.", "The price changed. Reload the page to check it.", "Цена изменилась. Обновите страницу."),
    limit: t("შეკვეთების ლიმიტი ამოიწურა. მოგვიანებით სცადე.", "Too many submissions. Please try later.", "Слишком много заявок. Повторите позже."),
    flat: t(
      "კადრში დეტალები არ ჩანს. შეცვალე კადრი ან ფოტო.",
      "No detail in this crop. Adjust it or choose another photo.",
      "На фото нет деталей. Измените кадр или фото.",
    ),
    closed: t("შეკვეთების მიღება დროებით შეჩერებულია.", "Orders are temporarily closed.", "Приём заказов временно закрыт."),
    fields: t("გადაამოწმე შეკვეთის ველები.", "Check the order details.", "Проверьте данные заказа."),
    files: t("ფაილები ვერ შეიქმნა. სცადე ხელახლა.", "Could not create the files. Please retry.", "Не удалось создать файлы. Повторите."),
  };
  return known[code] ?? t("შეკვეთა ვერ დადასტურდა. ხელახლა სცადე.", "Could not confirm the order. Please retry.", "Не удалось подтвердить заказ. Повторите попытку.");
}

/** Sends an order to /api/print-lab and resolves with its reference, or throws the server's error code. */
export async function postOrder(data: FormData) {
  const res = await fetch("/api/print-lab", { method: "POST", body: data, headers: { "x-pijilo": "print-lab" } });
  const result = await res.json().catch(() => ({}));
  if (!res.ok || !result.reference) throw Error(result.error ?? "save");
  return String(result.reference);
}

/** Workshop only: the same print files the order would produce, straight from the current design. */
export function AdminFiles({
  t,
  label,
  note,
  form,
  ready,
  url = "/api/print-lab",
  purpose = "print-lab-files",
}: {
  t: T;
  label: string;
  note: string;
  form: () => FormData | null;
  ready: boolean;
  url?: string;
  purpose?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);
  async function run() {
    const data = form();
    if (!data || lock.current) return;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch(url, { method: "POST", body: data, headers: { "x-pijilo": purpose } });
      if (!res.ok) throw Error();
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "PIJILO-Print-Lab.zip";
      const link = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), { href: link, download: name });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(link), 90000);
    } catch {
      setFailed(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="pl-admin">
      <button type="button" disabled={busy || !ready} onClick={run}>
        {busy ? <LoaderCircle className="lt-spin" size={17} /> : <Download size={17} />}
        <span>{label}</span>
        <small>{note}</small>
      </button>
      {failed && <span className="b-error">{errorText(t, "files")}</span>}
    </div>
  );
}

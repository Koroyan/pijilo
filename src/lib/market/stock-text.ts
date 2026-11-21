import type { Locale } from "@/i18n/config";
import { fill } from "@/lib/format";
import type { StockState } from "./catalog";

/**
 * Availability wording for the market in all three languages (cards, product page, cart, checkout).
 * {lead} = the delivery time for products brought in to order (admin → Settings, e.g. 30 days → "1 month").
 */

type Unit = "day" | "week" | "month";

function split(days: number): { n: number; unit: Unit } {
  const d = Math.max(1, Math.round(days));
  if (d >= 28 && d % 30 === 0) return { n: d / 30, unit: "month" };
  if (d >= 7 && d % 7 === 0) return { n: d / 7, unit: "week" };
  return { n: d, unit: "day" };
}

const ruPlural = (n: number, one: string, few: string, many: string) => {
  const a = n % 10;
  const b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
};

/** "~1 თვე" / "~1 month" / "~1 мес." — short, for badges. */
export function leadShort(days: number, locale: Locale) {
  const { n, unit } = split(days);
  if (locale === "ka") return `~${n} ${{ day: "დღე", week: "კვირა", month: "თვე" }[unit]}`;
  if (locale === "ru") return `~${n} ${{ day: "дн.", week: "нед.", month: "мес." }[unit]}`;
  return `~${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** "დაახლოებით 1 თვეში" / "in about 1 month" / "примерно через 1 месяц" — for sentences. */
export function leadLong(days: number, locale: Locale) {
  const { n, unit } = split(days);
  if (locale === "ka") return `დაახლოებით ${n} ${{ day: "დღეში", week: "კვირაში", month: "თვეში" }[unit]}`;
  if (locale === "ru") {
    const w =
      unit === "month" ? ruPlural(n, "месяц", "месяца", "месяцев") : unit === "week" ? ruPlural(n, "неделю", "недели", "недель") : ruPlural(n, "день", "дня", "дней");
    return `примерно через ${n} ${w}`;
  }
  return `in about ${n} ${unit}${n === 1 ? "" : "s"}`;
}

const TEXT = {
  ka: {
    in: "მარაგშია · {count} ც.",
    low: "დარჩა მხოლოდ {count} ც.",
    preorder: "შეკვეთით · {lead}",
    out: "ამოიწურა",
    preorderTitle: "მარაგში არ არის — შეკვეთით",
    preorderText: "შეუკვეთე ახლა და სპეციალურად შენთვის ჩამოვიტანთ — მიწოდება {lead}.",
    inTitle: "მარაგშია · {count} ც.",
    inText: "მზადაა გასაგზავნად.",
    partial: "{now} ც. მარაგშია, დანარჩენი {rest} ც. ჩამოვა {lead}.",
    lineAll: "შეკვეთით · ჩამოვა {lead}",
    linePart: "{rest} ც. შეკვეთით · {lead}",
    checkoutNote: "შენს კალათაში არის პროდუქტი, რომელიც მარაგში არ არის — სპეციალურად შენთვის ჩამოვიტანთ {lead}. მიწოდების დროს ტელეფონით შეგითანხმებთ.",
    inStockOnly: "მხოლოდ მარაგში",
    strip: "არ არის მარაგში? შეკვეთით · {lead}",
  },
  en: {
    in: "In stock · {count}",
    low: "Only {count} left",
    preorder: "To order · {lead}",
    out: "Sold out",
    preorderTitle: "Not in stock — available to order",
    preorderText: "Order now and we'll bring it in especially for you — delivery {lead}.",
    inTitle: "In stock · {count} pcs",
    inText: "Ready to ship.",
    partial: "{now} in stock, the other {rest} arrive {lead}.",
    lineAll: "To order · arrives {lead}",
    linePart: "{rest} to order · {lead}",
    checkoutNote: "Your cart includes items that aren't in stock — we'll bring them in for you, {lead}. We'll agree the delivery time with you by phone.",
    inStockOnly: "In stock only",
    strip: "Not in stock? Order it · {lead}",
  },
  ru: {
    in: "В наличии · {count} шт.",
    low: "Осталось {count} шт.",
    preorder: "Под заказ · {lead}",
    out: "Распродано",
    preorderTitle: "Нет в наличии — под заказ",
    preorderText: "Закажите сейчас — мы привезём специально для вас, доставка {lead}.",
    inTitle: "В наличии · {count} шт.",
    inText: "Готово к отправке.",
    partial: "{now} шт. в наличии, остальные {rest} шт. поступят {lead}.",
    lineAll: "Под заказ · поступит {lead}",
    linePart: "{rest} шт. под заказ · {lead}",
    checkoutNote: "В корзине есть товары не из наличия — мы привезём их специально для вас, {lead}. Время доставки согласуем по телефону.",
    inStockOnly: "Только в наличии",
    strip: "Нет в наличии? Под заказ · {lead}",
  },
} satisfies Record<Locale, Record<string, string>>;

export type StockText = (typeof TEXT)["ka"];
export const stockText = (locale: Locale): StockText => TEXT[locale];

/** Short label for a product card / list. */
export function stockLabel(state: StockState, count: number, leadDays: number, locale: Locale) {
  const t = TEXT[locale];
  return fill(t[state], { count, lead: leadShort(leadDays, locale) });
}

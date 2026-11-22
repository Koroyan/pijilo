import type { Locale } from "@/i18n/config";
import { fill } from "@/lib/format";
import type { StockState } from "./catalog";

/**
 * Availability wording for the market in all three languages (cards, product page, cart, checkout, delivery info).
 *
 * Products that are not on the shelf are sold "by individual order": the owner brings them in from the supplier.
 * The delivery time is optional (admin → Settings → leadDays):
 *  - null (default) → no time is promised: "Special order — we'll agree the delivery time with you after you order";
 *  - a number of days → "To order · ~1 month".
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

/** Wording that does not depend on the delivery time. */
const BASE = {
  ka: {
    in: "მარაგშია · {count} ც.",
    low: "დარჩა მხოლოდ {count} ც.",
    out: "ამოიწურა",
    inTitle: "მარაგშია · {count} ც.",
    inText: "მზადაა გასაგზავნად.",
    availability: "ხელმისაწვდომობა",
    allProducts: "ყველა პროდუქტი",
    inStock: "მარაგშია",
    inStockHint: "მზადაა გასაგზავნად",
  },
  en: {
    in: "In stock · {count}",
    low: "Only {count} left",
    out: "Sold out",
    inTitle: "In stock · {count} pcs",
    inText: "Ready to ship.",
    availability: "Availability",
    allProducts: "All products",
    inStock: "In stock",
    inStockHint: "Ready to ship",
  },
  ru: {
    in: "В наличии · {count} шт.",
    low: "Осталось {count} шт.",
    out: "Распродано",
    inTitle: "В наличии · {count} шт.",
    inText: "Готово к отправке.",
    availability: "Наличие",
    allProducts: "Все товары",
    inStock: "В наличии",
    inStockHint: "Готово к отправке",
  },
} satisfies Record<Locale, Record<string, string>>;

type LeadKey = "preorder" | "preorderTitle" | "preorderText" | "partial" | "lineAll" | "linePart" | "checkoutNote" | "strip" | "leadPolicy";

/** Not in stock, no delivery time promised (the default). */
const OPEN: Record<Locale, Record<LeadKey, string>> = {
  ka: {
    preorder: "ინდივიდუალური შეკვეთით",
    preorderTitle: "მარაგში არ არის — ინდივიდუალური შეკვეთით",
    preorderText: "შეუკვეთე და სპეციალურად შენთვის ჩამოვიტანთ. მიწოდების ვადას შეკვეთის შემდეგ ინდივიდუალურად შეგითანხმებთ.",
    partial: "{now} ც. მარაგშია, დანარჩენი {rest} ც. — ინდივიდუალური შეკვეთით.",
    lineAll: "ინდივიდუალური შეკვეთით",
    linePart: "{rest} ც. ინდივიდუალური შეკვეთით",
    checkoutNote:
      "შენს კალათაში არის პროდუქტი, რომელიც მარაგში არ არის — სპეციალურად შენთვის ჩამოვიტანთ. შეკვეთის შემდეგ დაგიკავშირდებით და მიწოდების ვადას ინდივიდუალურად შეგითანხმებთ.",
    strip: "არ არის მარაგში? ინდივიდუალური შეკვეთით",
    leadPolicy: "მიწოდების ვადას შეკვეთის შემდეგ ინდივიდუალურად შეგითანხმებთ.",
  },
  en: {
    preorder: "Special order",
    preorderTitle: "Not in stock — special order",
    preorderText: "Order it and we'll bring it in especially for you. We'll agree the delivery time with you individually after you order.",
    partial: "{now} in stock, the other {rest} by special order.",
    lineAll: "Special order",
    linePart: "{rest} by special order",
    checkoutNote:
      "Your cart includes items that aren't in stock — we'll bring them in especially for you. After you order, we'll contact you to agree the delivery time.",
    strip: "Not in stock? Special order",
    leadPolicy: "We'll agree the delivery time with you individually after you order.",
  },
  ru: {
    preorder: "Под заказ",
    preorderTitle: "Нет в наличии — под заказ",
    preorderText: "Закажите, и мы привезём товар специально для вас. Срок доставки согласуем индивидуально после заказа.",
    partial: "{now} шт. в наличии, остальные {rest} шт. — под заказ.",
    lineAll: "Под заказ",
    linePart: "{rest} шт. под заказ",
    checkoutNote: "В корзине есть товары не из наличия — мы привезём их специально для вас. После заказа мы свяжемся с вами и согласуем срок доставки.",
    strip: "Нет в наличии? Под заказ",
    leadPolicy: "Срок доставки согласуем индивидуально после заказа.",
  },
};

/** Not in stock, with a delivery time set in admin. {soon} = "~1 month", {when} = "in about 1 month". */
const TIMED: Record<Locale, Record<LeadKey, string>> = {
  ka: {
    preorder: "შეკვეთით · {soon}",
    preorderTitle: "მარაგში არ არის — შეკვეთით",
    preorderText: "შეუკვეთე ახლა და სპეციალურად შენთვის ჩამოვიტანთ — მიწოდება {when}.",
    partial: "{now} ც. მარაგშია, დანარჩენი {rest} ც. ჩამოვა {when}.",
    lineAll: "შეკვეთით · ჩამოვა {soon}",
    linePart: "{rest} ც. შეკვეთით · {soon}",
    checkoutNote: "შენს კალათაში არის პროდუქტი, რომელიც მარაგში არ არის — სპეციალურად შენთვის ჩამოვიტანთ {when}. მიწოდების დროს ტელეფონით შეგითანხმებთ.",
    strip: "არ არის მარაგში? შეკვეთით · {soon}",
    leadPolicy: "მიწოდების სავარაუდო ვადაა {soon}; თუ გაგრძელდება, წინასწარ შეგატყობინებთ.",
  },
  en: {
    preorder: "To order · {soon}",
    preorderTitle: "Not in stock — available to order",
    preorderText: "Order now and we'll bring it in especially for you — delivery {when}.",
    partial: "{now} in stock, the other {rest} arrive {when}.",
    lineAll: "To order · arrives {soon}",
    linePart: "{rest} to order · {soon}",
    checkoutNote: "Your cart includes items that aren't in stock — we'll bring them in for you, {when}. We'll agree the delivery time with you by phone.",
    strip: "Not in stock? Order it · {soon}",
    leadPolicy: "The expected delivery time is {soon}; if it takes longer, we'll let you know in advance.",
  },
  ru: {
    preorder: "Под заказ · {soon}",
    preorderTitle: "Нет в наличии — под заказ",
    preorderText: "Закажите сейчас — мы привезём специально для вас, доставка {when}.",
    partial: "{now} шт. в наличии, остальные {rest} шт. поступят {when}.",
    lineAll: "Под заказ · поступит {soon}",
    linePart: "{rest} шт. под заказ · {soon}",
    checkoutNote: "В корзине есть товары не из наличия — мы привезём их специально для вас, {when}. Время доставки согласуем по телефону.",
    strip: "Нет в наличии? Под заказ · {soon}",
    leadPolicy: "Ориентировочный срок доставки — {soon}; если он увеличится, мы заранее сообщим.",
  },
};

export type StockText = (typeof BASE)["ka"] & Record<LeadKey, string>;

/**
 * All availability strings for a locale, with the delivery time already filled in.
 * Only {count}, {now} and {rest} are left for the caller.
 */
export function stockText(locale: Locale, leadDays: number | null): StockText {
  const days = leadDays && leadDays > 0 ? leadDays : null;
  const lead: Record<string, string> = days ? { soon: leadShort(days, locale), when: leadLong(days, locale) } : {};
  const variant = days ? TIMED[locale] : OPEN[locale];
  const out = { ...BASE[locale] } as StockText;
  for (const k of Object.keys(variant) as LeadKey[]) out[k] = fill(variant[k], lead);
  return out;
}

/** Short label for a product card / list. */
export function stockLabel(state: StockState, count: number, leadDays: number | null, locale: Locale) {
  return fill(stockText(locale, leadDays)[state], { count });
}

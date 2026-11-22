/** Display helpers for the admin panel (Georgian, Tbilisi time). */

export function gel(n: number | null | undefined, opts: { decimals?: boolean } = {}) {
  const v = Number(n ?? 0);
  const fixed = opts.decimals || !Number.isInteger(Math.round(v * 100) / 100) ? v.toFixed(2) : String(Math.round(v));
  const [int, dec] = fixed.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${grouped}${dec && dec !== "00" ? `.${dec}` : ""} ₾`;
}

export const num = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

export const pct = (n: number) => `${Math.round(n)}%`;

const dateTime = new Intl.DateTimeFormat("ka-GE", { timeZone: "Asia/Tbilisi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const dateOnly = new Intl.DateTimeFormat("ka-GE", { timeZone: "Asia/Tbilisi", day: "numeric", month: "short", year: "numeric" });
const dayShort = new Intl.DateTimeFormat("ka-GE", { timeZone: "UTC", day: "numeric", month: "short" });

export const fmtDateTime = (iso: string | null | undefined) => (iso ? dateTime.format(new Date(iso)) : "—");
export const fmtDate = (iso: string | null | undefined) => (iso ? dateOnly.format(new Date(iso)) : "—");
/** "2026-11-21" → "21 ნოე." */
export const fmtDay = (day: string) => dayShort.format(new Date(`${day}T00:00:00Z`));

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "ახლახან";
  if (s < 3600) return `${Math.floor(s / 60)} წთ წინ`;
  if (s < 86400) return `${Math.floor(s / 3600)} სთ წინ`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} დღის წინ`;
  return fmtDate(iso);
}

/** Georgian mobile → international digits for WhatsApp / Telegram links. */
export function intlPhone(phone: string | null | undefined) {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length === 9 && d.startsWith("5")) return `995${d}`;
  return d;
}

export const ORDER_STATUS_LABEL: Record<string, string> = {
  pending: "ელოდება გადახდას",
  paid: "ახალი · გადახდილი",
  shipped: "გაგზავნილი",
  completed: "დასრულებული",
  cancelled: "გაუქმებული",
  refunded: "თანხა დაბრუნდა",
};

export const ORDER_STATUS_TONE: Record<string, "blue" | "amber" | "green" | "gray" | "red" | "violet"> = {
  pending: "amber",
  paid: "blue",
  shipped: "violet",
  completed: "green",
  cancelled: "gray",
  refunded: "red",
};

export const REQUEST_STATUS_LABEL: Record<string, string> = {
  new: "ახალი",
  contacted: "დავუკავშირდით",
  in_progress: "მზადდება",
  done: "დასრულებული",
  cancelled: "გაუქმებული",
};

export const REQUEST_STATUS_TONE: Record<string, "blue" | "amber" | "green" | "gray" | "red" | "violet"> = {
  new: "blue",
  contacted: "amber",
  in_progress: "violet",
  done: "green",
  cancelled: "gray",
};

export const PAYMENT_LABEL: Record<string, string> = { card: "ბარათი", cash: "ნაღდი", transfer: "გადმორიცხვა" };

/** "ბარათი (ონლაინ)" for web orders, "ბარათი" for the shop terminal. */
export const paymentLabel = (method: string | null, channel: string) =>
  method === "card" && channel === "online" ? "ბარათი (ონლაინ)" : (PAYMENT_LABEL[method ?? ""] ?? "—");
export const CHANNEL_LABEL: Record<string, string> = { online: "საიტი", store: "მაღაზია" };
export const DELIVERY_LABEL: Record<string, string> = { tbilisi: "თბილისი", regions: "რეგიონები" };

export const STOCK_REASON_LABEL: Record<string, string> = {
  receive: "მიღება",
  sale: "გაყიდვა",
  adjust: "კორექტირება",
  return: "დაბრუნება",
  cancel: "გაუქმება (დაბრუნდა მარაგში)",
  count: "აღწერა",
};

/** Delivery time of products sold "to order": null → "ვადა ინდივიდუალურად", 30 → "~1 თვე", 14 → "~2 კვირა", 10 → "~10 დღე". */
export function leadLabel(days: number | null) {
  if (!days) return "ვადა ინდივიდუალურად";
  if (days >= 28 && days % 30 === 0) return `~${days / 30} თვე`;
  if (days >= 7 && days % 7 === 0) return `~${days / 7} კვირა`;
  return `~${days} დღე`;
}

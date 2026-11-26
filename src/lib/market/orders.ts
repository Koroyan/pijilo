import "server-only";
import { market } from "@/config/market";
import { lines } from "@/config/market-taxonomy";
import { site } from "@/config/site";
import { getCatalog } from "@/lib/server/catalog";
import { adminLink, notifyOwner, notifyPaymentFailed, orderButtons, orderLines } from "@/lib/server/notify";
import { markOrderPaid, markOrderUnpaid, orderExists } from "@/lib/server/sales";
import { getDelivery } from "@/lib/server/settings";
import { formatPrice } from "@/lib/format";
import { escapeHtml, telegramConfigured } from "@/lib/telegram";
import { onHand, toOrderQty, type MarketProduct } from "./catalog";

export type DeliveryMethod = "tbilisi" | "regions";

export type CheckoutInput = {
  items: { id: string; qty: number }[];
  customer: { name: string; phone: string; email?: string; delivery: DeliveryMethod; city?: string; address: string; note?: string };
  locale: string;
};

export type PricedOrder = {
  lines: { product: MarketProduct; qty: number; total: number }[];
  subtotal: number;
  shipping: number;
  total: number;
};

/** Prices always come from the live catalog on the server — never from the browser. */
export function priceOrder(input: CheckoutInput): PricedOrder | null {
  const { byId } = getCatalog();
  const seen = new Set<string>();
  const out: PricedOrder["lines"] = [];
  for (const it of input.items.slice(0, 60)) {
    const product = byId.get(String(it.id));
    const qty = Math.floor(Number(it.qty));
    if (!product || seen.has(product.id) || !(qty >= 1)) continue;
    seen.add(product.id);
    const q = Math.min(market.maxQty, qty);
    out.push({ product, qty: q, total: product.price * q });
  }
  if (!out.length) return null;
  const subtotal = out.reduce((s, l) => s + l.total, 0);
  const fees = getDelivery();
  const shipping = input.customer.delivery === "regions" ? fees.regions : fees.tbilisi;
  return { lines: out, subtotal, shipping, total: subtotal + shipping };
}

/** "Only from stock" products ordered beyond what is on the shelf → how many are left (0 = sold out). */
export function stockShortage(order: PricedOrder): Record<string, number> | null {
  const short: Record<string, number> = {};
  for (const l of order.lines) {
    if (!l.product.preorder && l.qty > onHand(l.product)) short[l.product.id] = onHand(l.product);
  }
  return Object.keys(short).length ? short : null;
}

export const newOrderId = () =>
  `PJ-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

/** Owner-facing Telegram summary (Georgian). */
export function orderMessage(orderId: string, order: PricedOrder, input: CheckoutInput, test: boolean) {
  const c = input.customer;
  const items = order.lines.map(({ product: p, qty, total }) => {
    const later = toOrderQty(p, qty);
    const tag = later ? ` ⏳ <i>${later === qty ? "ინდივიდუალური შეკვეთით" : `${later} ც. ინდივიდუალური შეკვეთით`}</i>` : "";
    return `• ${escapeHtml(lines[p.line]?.name.en ?? p.brand)} ${p.ref} ${escapeHtml(p.name)}${p.vol ? ` (${escapeHtml(p.vol)})` : ""} × ${qty} — ${formatPrice(total)}${tag}`;
  });
  return [
    `🛒 <b>Vallejo მარკეტი — ახალი შეკვეთა</b>`,
    `№ <code>${orderId}</code> · <i>ელოდება გადახდას</i>${test ? " · 🧪 სატესტო" : ""}`,
    "",
    ...items,
    "",
    `პროდუქცია: ${formatPrice(order.subtotal)}`,
    `მიწოდება (${c.delivery === "regions" ? "რეგიონები" : "თბილისი"}): ${formatPrice(order.shipping)}`,
    `<b>სულ: ${formatPrice(order.total)}</b>`,
    "",
    `<b>სახელი:</b> ${escapeHtml(c.name)}`,
    `<b>ტელეფონი:</b> ${escapeHtml(c.phone)}`,
    c.email ? `<b>ელფოსტა:</b> ${escapeHtml(c.email)}` : null,
    `<b>მისამართი:</b> ${escapeHtml([c.delivery === "regions" ? c.city : "თბილისი", c.address].filter(Boolean).join(", "))}`,
    c.note ? `<b>კომენტარი:</b> ${escapeHtml(c.note)}` : null,
    `<b>ენა:</b> ${escapeHtml(input.locale.toUpperCase())}`,
  ]
    .filter((l): l is string => l !== null)
    .join("\n");
}

/**
 * Public origin for links Flitt calls back: the configured site address in production (NEXT_PUBLIC_SITE_URL),
 * otherwise the address this request came in on (local network, ngrok tunnels while testing).
 */
export function requestOrigin(request: Request) {
  if (process.env.NEXT_PUBLIC_SITE_URL && !/\/\/(localhost|127\.|192\.168\.|10\.)/.test(site.url)) return site.url;
  const h = request.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") || host?.match(/^\d+\.\d+\.\d+\.\d+/) ? "http" : "https");
  return host ? `${proto.split(",")[0]}://${host.split(",")[0]}` : site.url;
}

export const isOrderId = (id: string) => /^PJ-[A-Z0-9]{4,16}-[A-Z0-9]{2,6}$/.test(id);

// Telegram "paid" notice is sent once per order, whichever arrives first:
// Flitt's server callback (needs a public URL) or the customer landing on the result page.
const g = globalThis as unknown as { __pjPaid?: Set<string> };
const paid = (g.__pjPaid ??= new Set<string>());

/**
 * Payment received: marks the order paid (once) and sends the owner the whole order — products, customer,
 * address, what to bring in from the supplier — so it can be packed straight from Telegram.
 */
export async function notifyPaidOnce(info: { orderId: string; amount: number; maskedCard?: string; paymentId?: string; test: boolean }) {
  // The order in the database turns "paid" (and takes stock) exactly once.
  const first = markOrderPaid(info.orderId, { amount: info.amount, maskedCard: info.maskedCard, paymentId: info.paymentId });
  const known = orderExists(info.orderId);
  if ((known ? !first : paid.has(info.orderId)) || !telegramConfigured()) return;
  paid.add(info.orderId);
  let details: string[] | null = null;
  try {
    details = orderLines(info.orderId);
  } catch {
    /* no database: the short version below */
  }
  const sent = await notifyOwner(
    "webPaid",
    [
      `✅ <b>ახალი გადახდილი შეკვეთა</b> · Vallejo მარკეტი${info.test ? " · 🧪 სატესტო" : ""}`,
      `№ <code>${escapeHtml(info.orderId)}</code>`,
      "",
      ...(details ?? [`თანხა: <b>${info.amount.toFixed(2)} ₾</b>`, info.maskedCard ? `ბარათი: ${escapeHtml(info.maskedCard)}` : null]),
      "",
      details ? "📦 მოამზადე და გააგზავნე, მერე დააჭირე „✅ გაგზავნილია“ ↓" : "📦 მოამზადე და გააგზავნე — გაგზავნის შემდეგ ადმინში მონიშნე „გაგზავნილია“.",
      adminLink(`/admin/orders/${encodeURIComponent(info.orderId)}`),
    ],
    // The button needs the order in the database (it changes its status there).
    details ? orderButtons(info.orderId, "paid") : undefined,
  );
  if (!sent) paid.delete(info.orderId);
}

/** Market: the payment was declined or expired (once per order) — tell the owner, there's a customer to call back. */
export async function paymentFailed(orderId: string, test: boolean) {
  if (markOrderUnpaid(orderId)) await notifyPaymentFailed(orderId, test);
}

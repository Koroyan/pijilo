import "server-only";
import { site } from "@/config/site";
import { DELIVERY_LABEL, gel, PAYMENT_LABEL } from "@/lib/admin/format";
import { escapeHtml, sendOrderToTelegram, telegramConfigured, type Keyboard } from "@/lib/telegram";
import { getOrder } from "./sales";
import { getNotify, type NotifySettings } from "./settings";

/**
 * Every order reaches the owner's Telegram (admin → Settings → Telegram turns single kinds off):
 * figurine requests (with photos, api/order), market orders before payment, paid market orders with
 * everything needed to pack and ship, failed payments (a customer to call back) and in-store sales.
 */

/** A link to the admin panel — only on the live https site (a local address can't be opened from the phone). */
export const adminLink = (path: string) => (site.url.startsWith("https://") ? `👉 <a href="${site.url}${path}">ადმინში გახსნა</a>` : null);

/**
 * Buttons under an order in Telegram (the bot handles the taps, lib/server/bot.ts):
 * paid → "sent"; sent → "delivered" or "undo" (a slip of the finger is one tap away from being fixed).
 */
export function orderButtons(orderId: string, status: string): Keyboard {
  if (status === "paid") return [[{ text: "✅ გაგზავნილია", callback_data: `s:${orderId}` }]];
  if (status === "shipped")
    return [
      [
        { text: "🏁 ჩაბარდა", callback_data: `d:${orderId}` },
        { text: "↩️ გაგზავნის გაუქმება", callback_data: `u:${orderId}` },
      ],
    ];
  return [];
}

/** Sends one notification if Telegram is set up and this kind is switched on. Never throws. */
export async function notifyOwner(kind: keyof NotifySettings, lines: (string | null | false | undefined)[], buttons?: Keyboard) {
  if (!telegramConfigured()) return false;
  try {
    if (!getNotify()[kind]) return false;
  } catch {
    /* no settings table — send */
  }
  try {
    await sendOrderToTelegram(lines.filter((l): l is string => typeof l === "string").join("\n"), [], buttons);
    return true;
  } catch (error) {
    console.error(`[telegram] ${kind}:`, (error as Error).message);
    return false;
  }
}

/** Products, totals and the customer of a saved order, ready for a Telegram message. */
export function orderLines(orderId: string): string[] | null {
  const data = getOrder(orderId);
  if (!data) return null;
  const { order: o, items } = data;
  const later = items.filter((it) => it.backorder > 0);
  const paid = ["paid", "shipped", "completed"].includes(o.status);
  return [
    ...items.map(
      (it) =>
        `• ${it.ref ? `${escapeHtml(it.ref)} ` : ""}${escapeHtml(it.name)} × ${it.qty} — ${gel(it.price * it.qty)}` +
        (it.backorder > 0 ? ` ⏳ <i>${it.backorder === it.qty ? "ინდივიდუალური შეკვეთით" : `${it.backorder} ც. ინდივიდუალური შეკვეთით`}</i>` : ""),
    ),
    "",
    o.shipping > 0 || o.discount > 0 ? `პროდუქცია: ${gel(o.subtotal)}` : null,
    o.shipping > 0 ? `მიწოდება (${DELIVERY_LABEL[o.delivery ?? ""] ?? "—"}): ${gel(o.shipping)}` : null,
    o.discount > 0 ? `ფასდაკლება: −${gel(o.discount)}` : null,
    `<b>სულ: ${gel(o.total)}</b>${paid && o.payment_method ? ` · ${PAYMENT_LABEL[o.payment_method] ?? o.payment_method}${o.masked_card ? ` ${escapeHtml(o.masked_card)}` : ""}` : ""}`,
    o.customer_name || o.phone ? "" : null,
    o.customer_name ? `<b>სახელი:</b> ${escapeHtml(o.customer_name)}` : null,
    o.phone ? `<b>ტელეფონი:</b> ${escapeHtml(o.phone)}` : null,
    o.email ? `<b>ელფოსტა:</b> ${escapeHtml(o.email)}` : null,
    o.address || o.city
      ? `<b>მისამართი:</b> ${escapeHtml([o.delivery === "regions" ? o.city : o.delivery === "tbilisi" ? "თბილისი" : o.city, o.address].filter(Boolean).join(", "))}`
      : null,
    o.note ? `<b>კომენტარი:</b> ${escapeHtml(o.note)}` : null,
    o.locale ? `<b>ენა:</b> ${escapeHtml(o.locale.toUpperCase())}` : null,
    ...(later.length
      ? ["", "⏳ <b>მომწოდებლისგან ჩამოსატანი:</b>", ...later.map((it) => `• ${escapeHtml(it.ref ?? "")} ${escapeHtml(it.name)} × ${it.backorder}`)]
      : []),
  ].filter((l): l is string => l !== null);
}

/** Market: payment declined or expired — the customer may need a hand. */
export async function notifyPaymentFailed(orderId: string, test: boolean) {
  const details = orderLines(orderId);
  if (!details) return false;
  return notifyOwner("webFailed", [
    `❌ <b>გადახდა ვერ შედგა</b> · Vallejo მარკეტი${test ? " · 🧪 სატესტო" : ""}`,
    `№ <code>${escapeHtml(orderId)}</code>`,
    "",
    ...details,
    "",
    "მყიდველს გადახდა არ გამოუვიდა — შეგიძლია დაურეკო და დაეხმარო.",
    adminLink(`/admin/orders/${encodeURIComponent(orderId)}`),
  ]);
}

/** In-store sale from the scanner. */
export async function notifyStoreSale(orderId: string) {
  const details = orderLines(orderId);
  if (!details) return false;
  return notifyOwner("store", [`🏪 <b>მაღაზიაში გაყიდვა</b>`, `№ <code>${escapeHtml(orderId)}</code>`, "", ...details, adminLink(`/admin/orders/${encodeURIComponent(orderId)}`)]);
}

/** Admin → Settings → "send a test message". Returns Telegram's own error text if it fails. */
export async function sendTestMessage(): Promise<{ ok: boolean; error?: string }> {
  if (!telegramConfigured()) return { ok: false, error: "Telegram არ არის დაყენებული (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID)." };
  try {
    await sendOrderToTelegram(
      [
        "🔔 <b>PIJILO — სატესტო შეტყობინება</b>",
        "თუ ამას ხედავ, ყველაფერი მუშაობს ✓",
        "აქ მოვა ყველა შეკვეთა: ფიგურები, Vallejo მარკეტი და მაღაზიის გაყიდვები.",
        "",
        "📊 სტატისტიკისთვის დაწერე /start — გამოჩნდება ღილაკები.",
      ].join("\n"),
      [],
    );
    return { ok: true };
  } catch (error) {
    return { ok: false, error: (error as Error).message.replace(/bot\d+:[\w-]+/g, "bot…") };
  }
}

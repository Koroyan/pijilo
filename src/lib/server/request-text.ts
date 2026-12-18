import "server-only";
import { site } from "@/config/site";
import { gel, REQUEST_STATUS_LABEL, timeAgo } from "@/lib/admin/format";
import { escapeHtml, type Keyboard } from "@/lib/telegram";
import { orderHeader, requestButtons, STATUS_ICON, type RequestStatusKey } from "@/lib/order-categories";
import { parseItems, parsePhotos, requestCategory, type RequestRow } from "./requests";

/** The admin page of an order, only on the live https site (a local address can't be opened from the phone). */
export const adminRequestUrl = (id: string) => (site.url.startsWith("https://") ? `${site.url}/admin/requests/${encodeURIComponent(id)}` : null);

/** Telegram allows 4096 characters; a long text is cut at a line break (every line closes its own tags). */
/** A tap-to-write link in the customer's chosen app (a Georgian mobile "5XX…" gets the 995 country code). */
function quickReply(phone: string | null, channel: string | null) {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 9 && digits.startsWith("5")) digits = `995${digits}`;
  if (digits.length < 9) return null;
  if (/whats\s*app/i.test(channel ?? "")) return `<a href="https://wa.me/${digits}">✉️ WhatsApp-ზე მიწერა</a>`;
  if (/telegram/i.test(channel ?? "")) return `<a href="https://t.me/+${digits}">✉️ Telegram-ზე მიწერა</a>`;
  return null;
}

export function fitTelegram(text: string, max = 4000) {
  if (text.length <= max) return text;
  const cut = text.lastIndexOf("\n", max - 2);
  return `${text.slice(0, cut > 0 ? cut : max - 2)}\n…`;
}

/**
 * One personalized order as a Telegram message, the same for every studio:
 * category, №, #hashtags, what was ordered, the customer, the price, and buttons for the next status.
 * "new" is the notification when the order arrives; "card" is the bot's answer later, with the current status.
 */
export function requestMessage(r: RequestRow, mode: "new" | "card"): { text: string; keyboard: Keyboard } {
  const category = requestCategory(r);
  const items = parseItems(r);
  const ship = items.find((i) => i.title === "მიწოდება");
  const goods = items.filter((i) => i !== ship);
  const photos = parsePhotos(r);
  const status = r.status as RequestStatusKey;
  const e = (s: string | null | undefined) => escapeHtml(String(s ?? ""));
  const area = ship ? (ship.variant === "regions" ? "რეგიონები" : "თბილისი") : null;
  const productSum = goods.reduce((s, i) => s + (i.lineTotal ?? 0), 0);
  const price = r.has_quote
    ? `💰 ფასი: ${productSum ? gel(productSum) + " + " : ""}შეთანხმებით${ship ? ` · მიწოდება ${gel(ship.lineTotal)}` : " + მიწოდება"}`
    : ship
      ? `💰 ${gel(productSum)} + მიწოდება ${gel(ship.lineTotal)} = <b>${gel(r.total)}</b>`
      : `💰 <b>${gel(r.total)}</b> + მიწოდება`;
  const lines = [
    ...orderHeader(category, r.id, mode === "new" ? "ახალი შეკვეთა" : `${STATUS_ICON[status] ?? ""} ${REQUEST_STATUS_LABEL[status] ?? status}`),
    "",
    ...goods.map(
      (i) =>
        `🖼 <b>${e(i.title)}</b> · ${e(i.variant)}${i.qty > 1 ? ` × ${i.qty}` : ""}` +
        (goods.length > 1 ? ` — ${i.lineTotal === null ? "შეთანხმებით" : gel(i.lineTotal)}` : ""),
    ),
    ...(r.notes ?? "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => `• ${e(l)}`),
    "",
    `👤 <b>${e(r.name) || "—"}</b>`,
    r.phone ? `📞 ${e(r.phone)}` : null,
    r.channel || r.facebook ? `💬 ${[r.channel && "დაკავშირება: " + e(r.channel), r.facebook && "Facebook: " + e(r.facebook)].filter(Boolean).join(" · ")}` : null,
    area || r.address ? `📍 ${[area, e(r.address)].filter(Boolean).join(" — ")}` : null,
    quickReply(r.phone, r.channel),
    "",
    price,
    mode === "new" ? "💳 გადახდა ჯერ არ მიღებულა — ფასი და ვადა მყიდველს დაუდასტურე." : `🕒 ${timeAgo(r.created_at)} · 📷 ${photos.length} ფოტო`,
    mode === "card" && r.admin_note ? `🗒 შენიშვნა: ${e(r.admin_note)}` : null,
  ].filter((l): l is string => l !== null);
  return { text: fitTelegram(lines.join("\n")), keyboard: requestButtons(r.id, status, adminRequestUrl(r.id)) };
}

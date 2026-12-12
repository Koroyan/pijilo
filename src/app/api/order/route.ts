import { MAX_PHOTOS, PHOTO_BYTES, validPhone } from "@/lib/order-input";
import { isImageFile } from "@/lib/server/uploads";
import { NextResponse } from "next/server";
import { parseCart, priceCart } from "@/lib/cart";
import { formatPrice } from "@/lib/format";
import { adminLink } from "@/lib/server/notify";
import { allow, ipFrom } from "@/lib/server/rate-limit";
import { saveRequest } from "@/lib/server/requests";
import { escapeHtml, sendOrderToTelegram, telegramConfigured } from "@/lib/telegram";

export const runtime = "nodejs";


const CHANNELS = { whatsapp: "WhatsApp", telegram: "Telegram", messenger: "Messenger" } as const;

const text = (form: FormData, key: string, max: number) => String(form.get(key) ?? "").trim().slice(0, max);

/** International digits for chat links: a Georgian mobile "5XX XX XX XX" becomes 9955XXXXXXXX. */
function intlDigits(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 9 && digits.startsWith("5")) return `995${digits}`;
  return digits;
}

/** Receives an order (cart + photos + contact details): saves it for the admin panel and forwards it to the owner's Telegram. */
export async function POST(request: Request) {
  // A person sends one order, maybe a correction: 6 per 10 minutes per visitor, 60 per 10 minutes for everyone.
  const ip = ipFrom(request.headers);
  if (!allow(`order:${ip}`, 6, 10 * 60_000) || !allow("order:*", 60, 10 * 60_000)) {
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }

  if (Number(request.headers.get("content-length")) > MAX_PHOTOS * PHOTO_BYTES + 65536) {
    return NextResponse.json({ ok: false, error: "invalid_photos" }, { status: 413 });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }

  // Honeypot: real visitors never fill this hidden field.
  if (text(form, "company", 100)) return NextResponse.json({ ok: true });

  const name = text(form, "name", 60);
  const phone = text(form, "phone", 30);
  const address = text(form, "address", 150);
  const facebook = text(form, "facebook", 100);
  const notes = text(form, "notes", 500);
  const locale = text(form, "locale", 2).toUpperCase() || "KA";
  const channelKey = text(form, "channel", 12) as keyof typeof CHANNELS;
  const channel = Object.hasOwn(CHANNELS, channelKey) ? CHANNELS[channelKey] : null;

  // Prices always come from the catalog on the server, never from the browser.
  let rawItems: unknown = [];
  try {
    rawItems = JSON.parse(text(form, "items", 4000) || "[]");
  } catch {
    /* ignore */
  }
  const cart = priceCart(parseCart(rawItems));

  if (!cart.lines.length || !Array.isArray(rawItems) || rawItems.length !== cart.lines.length ||
      cart.lines.some(({ item }, i) => item.qty !== rawItems[i].qty)) {
    return NextResponse.json({ ok: false, error: "items_required" }, { status: 400 });
  }
  if (!name) return NextResponse.json({ ok: false, error: "name_required" }, { status: 400 });
  if (!validPhone(phone)) return NextResponse.json({ ok: false, error: "phone_required" }, { status: 400 });

  // Decode every attachment before accepting the order. Re-encode to strip EXIF and
  // keep both the stored copy and Telegram album in a known, consistent format.
  const attachments = form.getAll("photos");
  const invalid = () => NextResponse.json({ ok: false, error: "invalid_photos" }, { status: 400 });
  if (!attachments.length || attachments.length > MAX_PHOTOS) return invalid();
  const photos: File[] = [];
  const sharp = (await import("sharp")).default;
  for (const photo of attachments) {
    if (!isImageFile(photo) || photo.size > PHOTO_BYTES) return invalid();
    try {
      const source = sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 48_000_000 });
      const meta = await source.metadata();
      if (!["jpeg", "webp", "png", "gif", "heif"].includes(meta.format ?? "")) return invalid();
      const bytes = await source.rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "white" }).jpeg({ quality: 94 }).toBuffer();
      if (bytes.length > PHOTO_BYTES) return invalid();
      photos.push(new File([new Uint8Array(bytes)], `photo-${photos.length + 1}.jpg`, { type: "image/jpeg" }));
    } catch {
      return invalid();
    }
  }

  // Quick-reply link for the owner, based on the customer's preferred channel.
  const digits = intlDigits(phone);
  const quickLink =
    channelKey === "whatsapp"
      ? `<a href="https://wa.me/${digits}">✉️ WhatsApp-ზე მიწერა</a>`
      : channelKey === "telegram"
        ? `<a href="https://t.me/+${digits}">✉️ Telegram-ზე მიწერა</a>`
        : null;

  const itemLines = cart.lines.map(
    ({ item, product, variant, lineTotal }) =>
      `• ${escapeHtml(product.title.ka)} — ${escapeHtml(variant.label.ka)} × ${item.qty} — ${lineTotal === null ? "ფასი შეთანხმებით" : formatPrice(lineTotal)}`,
  );
  const totalLine = `<b>ჯამი:</b> ${cart.total > 0 ? formatPrice(cart.total) : ""}${cart.hasQuote ? `${cart.total > 0 ? " + " : ""}შეთანხმებით` : ""} + მიწოდება`;

  // Owner-facing summary (always in Georgian).
  const lines = [
    "🎁 <b>ახალი შეკვეთა საიტიდან</b>",
    "",
    ...itemLines,
    totalLine,
    "",
    `<b>სახელი:</b> ${escapeHtml(name)}`,
    `<b>ტელეფონი:</b> ${escapeHtml(phone)}`,
    channel ? `<b>დაკავშირება:</b> ${channel}` : null,
    facebook ? `<b>Facebook:</b> ${escapeHtml(facebook)}` : null,
    address ? `<b>მისამართი:</b> ${escapeHtml(address)}` : null,
    `<b>ფოტო:</b> ${photos.length}   <b>ენა:</b> ${escapeHtml(locale)}`,
    notes ? `\n📝 ${escapeHtml(notes)}` : null,
    quickLink ? `\n${quickLink}` : null,
  ].filter((l): l is string => l !== null);

  // 1) Admin panel (/admin/requests) — the photos are kept there too.
  const saved = await saveRequest({
    name,
    phone,
    channel,
    facebook,
    address,
    notes,
    items: cart.lines.map(({ item, product, variant, lineTotal }) => ({ title: product.title.ka, variant: variant.label.ka, qty: item.qty, lineTotal })),
    total: cart.total,
    hasQuote: cart.hasQuote,
    locale,
    photos,
  });

  // 2) Telegram notification with the photos.
  if (!telegramConfigured()) {
    return saved ? NextResponse.json({ ok: true, reference: saved }) : NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
  }
  try {
    const text = [saved ? `№ <code>${saved}</code>` : null, ...lines, saved ? adminLink(`/admin/requests/${encodeURIComponent(saved)}`) : null]
      .filter(Boolean)
      .join("\n");
    await sendOrderToTelegram(text, photos);
    return NextResponse.json({ ok: true, reference: saved });
  } catch (error) {
    console.error("[order] telegram delivery failed:", (error as Error).message);
    // Saved in the admin panel — the customer's order is not lost.
    return saved ? NextResponse.json({ ok: true, reference: saved }) : NextResponse.json({ ok: false, error: "delivery_failed" }, { status: 502 });
  }
}

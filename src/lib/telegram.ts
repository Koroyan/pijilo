import "server-only";

/**
 * New orders and figurine requests are also sent to the owner's Telegram (they are always kept in the
 * admin panel). Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID (see .env.example / README).
 */
export const telegramConfigured = () => Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);

// TELEGRAM_API_URL: optional, for a self-hosted Bot API server (or a local stand-in while testing).
const api = (method: string) => `${(process.env.TELEGRAM_API_URL || "https://api.telegram.org").replace(/\/$/, "")}/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`;

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const CAPTION_LIMIT = 1000; // Telegram allows 1024 characters in a photo caption

async function call(method: string, body: FormData | Record<string, unknown>) {
  const isForm = body instanceof FormData;
  const res = await fetch(api(method), {
    method: "POST",
    headers: isForm ? undefined : { "content-type": "application/json" },
    body: isForm ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(25_000),
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
  if (!res.ok || !data?.ok) throw new Error(`Telegram ${method}: ${data?.description ?? res.status}`);
}

/** Sends the order text plus photos (as one album) to the owner's chat. */
export async function sendOrderToTelegram(text: string, photos: File[]) {
  const chatId = process.env.TELEGRAM_CHAT_ID as string;
  const textFitsCaption = text.length <= CAPTION_LIMIT;

  if (photos.length === 1) {
    const form = new FormData();
    form.set("chat_id", chatId);
    if (textFitsCaption) {
      form.set("caption", text);
      form.set("parse_mode", "HTML");
    }
    form.set("photo", photos[0], photos[0].name || "photo-1.jpg");
    await call("sendPhoto", form);
  } else if (photos.length > 1) {
    // An album needs 2–10 items; a caption on the first one is shown for the whole album.
    const form = new FormData();
    form.set("chat_id", chatId);
    form.set(
      "media",
      JSON.stringify(
        photos.map((_, i) => ({
          type: "photo",
          media: `attach://photo${i}`,
          ...(i === 0 && textFitsCaption ? { caption: text, parse_mode: "HTML" } : {}),
        })),
      ),
    );
    photos.forEach((file, i) => form.set(`photo${i}`, file, file.name || `photo-${i + 1}.jpg`));
    await call("sendMediaGroup", form);
  }

  if (photos.length === 0 || !textFitsCaption) {
    await call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  }
}

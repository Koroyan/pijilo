import "server-only";

/**
 * New orders and figurine requests are also sent to the owner's Telegram (they are always kept in the
 * admin panel), and the same bot answers the owner's commands (see lib/server/bot.ts).
 * Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID (see .env.example / README).
 */
export const telegramConfigured = () => Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim() && ownerChat());

/** The owner's chat (private chat or a group) — the only one the bot sends to and answers. */
export const ownerChat = () => (process.env.TELEGRAM_CHAT_ID ?? "").trim();

// TELEGRAM_API_URL: optional, for a self-hosted Bot API server (or a local stand-in while testing).
const api = (method: string) => `${(process.env.TELEGRAM_API_URL || "https://api.telegram.org").replace(/\/$/, "")}/bot${process.env.TELEGRAM_BOT_TOKEN?.trim()}/${method}`;

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Buttons under a message: a row is an array; a button either calls the bot back or opens a link. */
export type InlineButton = { text: string; callback_data: string } | { text: string; url: string };
export type Keyboard = InlineButton[][];

const CAPTION_LIMIT = 1000; // Telegram allows 1024 characters in a photo caption

/**
 * Calls a Bot API method and returns its result. Errors carry Telegram's own description, never the token.
 * Large uploads (an STL file) pass a longer timeout.
 */
export async function telegram<T = unknown>(method: string, body: FormData | Record<string, unknown>, timeoutMs = 25_000): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(api(method), {
    method: "POST",
    headers: isForm ? undefined : { "content-type": "application/json" },
    body: isForm ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "error",
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string; result?: T; error_code?: number; parameters?: {retry_after?:number} } | null;
  if (!res.ok || !data?.ok) throw Object.assign(new Error(`Telegram ${method}: ${data?.description ?? res.status}`),{
    telegramCode: data?.error_code ?? res.status, retryAfter: data?.parameters?.retry_after
  });
  return data.result as T;
}

/** Sends the order text plus photos (as one album) to the owner's chat; buttons go under a text message. */
export async function sendOrderToTelegram(text: string, photos: File[], buttons?: Keyboard) {
  const chatId = ownerChat();
  const textFitsCaption = text.length <= CAPTION_LIMIT;

  if (photos.length === 1) {
    const form = new FormData();
    form.set("chat_id", chatId);
    if (textFitsCaption) {
      form.set("caption", text);
      form.set("parse_mode", "HTML");
    }
    form.set("photo", photos[0], photos[0].name || "photo-1.jpg");
    await telegram("sendPhoto", form, 90_000);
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
    await telegram("sendMediaGroup", form, 90_000);
  }

  if (photos.length === 0 || !textFitsCaption) {
    await telegram("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(buttons?.length ? { reply_markup: { inline_keyboard: buttons } } : {}),
    });
  }
}

import { createHmac } from "node:crypto";
import { site } from "@/config/site";

/**
 * How the owner's Telegram messages reach the bot (started once per server by src/instrumentation.ts):
 *
 * - Live https site: Telegram delivers them to POST /api/telegram (webhook, checked with a secret header),
 *   and a timer asks the same route for the evening and monthly summaries.
 * - On a computer (no https address): the bot fetches messages itself (long polling) and hands each one to
 *   /api/telegram on this same server — both ways run the same code (lib/server/bot.ts). When the live site
 *   has its webhook set, Telegram refuses polling and this copy stays quiet: two copies never answer twice.
 *
 * No "server-only" imports here: the instrumentation hook loads this file outside the app's own bundles.
 */

export const BOT_COMMANDS = [
  { command: "orders", description: "ყველა შეკვეთა კატეგორიებით" },
  { command: "today", description: "დღეს: შემოსავალი, მოგება, გასაგზავნი" },
  { command: "month", description: "ეს თვე: შემოსავალი, მოგება, ტოპ პროდუქტები" },
  { command: "ship", description: "გასაგზავნი შეკვეთები" },
  { command: "restock", description: "რა შევუკვეთო Vallejo-ს, რა იწურება" },
  { command: "demand", description: "რას ათვალიერებენ და ეძებენ საიტზე" },
  { command: "help", description: "ბრძანებები და ღილაკები" },
];

/** Tbilisi time (UTC+4) when the automatic summaries go out. */
export const DAILY_HOUR = 21;
export const MONTHLY_HOUR = 10;

const UPDATES = ["message", "callback_query"];

/** Proves that a request to /api/telegram comes from Telegram (webhook) or from this server (polling, timers). */
export const botSecret = () => createHmac("sha256", process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "").update("pijilo/telegram-webhook").digest("hex");

export type BotState = {
  /** webhook = the live site receives messages; polling = this computer fetches them; elsewhere = another copy (the live site) answers. */
  mode: "webhook" | "polling" | "elsewhere" | "off";
  error: string | null;
  lastUpdate: number | null;
};

// Shared through globalThis: the instrumentation hook and the app's routes are separate bundles in one process.
const g = globalThis as unknown as { __pjBot?: BotState };
export const botState = (): BotState => g.__pjBot ?? { mode: "off", error: null, lastUpdate: null };
const patch = (p: Partial<BotState>) => {
  if (g.__pjBot) Object.assign(g.__pjBot, p);
};
/** Called by /api/telegram for every message from Telegram. */
export const noteUpdate = () => patch({ lastUpdate: Date.now(), error: null });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const clean = (message: string) => message.replace(/bot\d+:[\w-]+/g, "bot…");

class TelegramError extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message);
  }
}

async function tg<T>(method: string, body: Record<string, unknown>, timeoutMs = 20_000): Promise<T> {
  const base = (process.env.TELEGRAM_API_URL || "https://api.telegram.org").replace(/\/$/, "");
  const res = await fetch(`${base}/bot${process.env.TELEGRAM_BOT_TOKEN?.trim()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "error",
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string; error_code?: number } | null;
  if (!data?.ok) throw new TelegramError(clean(data?.description ?? `HTTP ${res.status}`), data?.error_code ?? res.status);
  return data.result as T;
}

const refused = (error: unknown) => (error as { cause?: { code?: string } })?.cause?.code === "ECONNREFUSED";
let host = "127.0.0.1";

/** Hands a message (or a timer job) to /api/telegram on this server. */
async function toSite(body: unknown): Promise<{ ok?: boolean; sent?: boolean }> {
  const port = process.env.PORT || "3000";
  let failure: unknown;
  for (const h of [host, host === "127.0.0.1" ? "[::1]" : "127.0.0.1"]) {
    try {
      const res = await fetch(`http://${h}:${port}/api/telegram`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": botSecret() },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90_000), // the first request after a start may wait for the route to compile
      });
      host = h;
      if (!res.ok) throw new Error(`/api/telegram → ${res.status}`);
      return (await res.json().catch(() => ({}))) as { ok?: boolean; sent?: boolean };
    } catch (error) {
      failure = error;
      if (!refused(error)) break; // only a refused connection is worth trying the other loopback address
    }
  }
  throw failure;
}

async function deliver(update: unknown) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      await toSite(update);
      return;
    } catch (error) {
      if (attempt === 4) console.error("[bot] could not hand a message to /api/telegram:", clean((error as Error).message));
      else await sleep(attempt * 2_000);
    }
  }
}

/** On a computer: fetch the owner's messages from Telegram (long polling) and pass them on. */
async function poll() {
  let offset = 0;
  let backoff = 2_000;
  for (;;) {
    let updates: { update_id: number }[];
    try {
      updates = await tg("getUpdates", { offset, timeout: 50, allowed_updates: UPDATES }, 65_000);
      const s = botState();
      if (s.mode !== "polling" || s.error) patch({ mode: "polling", error: null });
      backoff = 2_000;
    } catch (error) {
      const e = error as TelegramError;
      if (e.code === 409 && /webhook/i.test(e.message)) {
        // The live site receives the messages: this copy stays quiet and looks again later.
        if (botState().mode !== "elsewhere") console.log("[bot] the live site answers the bot (webhook) — this copy stays quiet");
        patch({ mode: "elsewhere", error: null });
        await sleep(10 * 60_000);
      } else if (e.code === 409) {
        patch({ error: "ბოტს ამავე დროს სხვა ასლიც უსმენს (მეორე კომპიუტერი ან სერვერი)." });
        await sleep(30_000);
      } else if (e.code === 401 || e.code === 404) {
        patch({ error: "Telegram-მა ბოტის ტოკენი არ მიიღო — შეამოწმე TELEGRAM_BOT_TOKEN." });
        await sleep(30 * 60_000);
      } else {
        patch({ error: `Telegram-თან კავშირი ვერ დამყარდა (${clean(e.message)}). ვცდი თავიდან…` });
        await sleep(backoff);
        backoff = Math.min(backoff * 2, 60_000);
      }
      continue;
    }
    for (const u of updates) {
      await deliver(u);
      offset = u.update_id + 1;
    }
  }
}

/** Live site: Telegram sends the messages to /api/telegram. */
async function useWebhook() {
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      await tg("setWebhook", { url: `${site.url}/api/telegram`, secret_token: botSecret(), allowed_updates: UPDATES, max_connections: 4 });
      patch({ mode: "webhook", error: null });
      return;
    } catch (error) {
      patch({ error: `ბოტის მიერთება ვერ მოხერხდა: ${clean((error as Error).message)}` });
      await sleep(attempt * 30_000);
    }
  }
}

const tbilisi = () => {
  const d = new Date(Date.now() + 4 * 3600_000);
  return { day: d.toISOString().slice(0, 10), month: d.toISOString().slice(0, 7), date: d.getUTCDate(), hour: d.getUTCHours() };
};

/** Live site: the evening summary (21:00) and last month's summary (the 1st, 10:00). The route sends each once. */
function schedule() {
  const done: Record<string, string> = {};
  const job = async (name: "daily" | "monthly", key: string) => {
    if (done[name] === key) return;
    done[name] = key;
    try {
      await toSite({ pijilo: name });
    } catch (error) {
      delete done[name]; // try again next minute
      console.warn(`[bot] ${name} summary:`, clean((error as Error).message));
    }
  };
  const tick = () => {
    const t = tbilisi();
    if (t.hour >= DAILY_HOUR) void job("daily", t.day);
    if (t.date === 1 && t.hour >= MONTHLY_HOUR) void job("monthly", t.month);
  };
  setInterval(tick, 60_000).unref();
}

async function setCommands() {
  try {
    await tg("setMyCommands", { commands: BOT_COMMANDS });
  } catch (error) {
    console.warn("[bot] commands menu:", clean((error as Error).message));
  }
}

/**
 * Live site, admin → Settings: Telegram's own view of the webhook — set to this site? failing to deliver?
 * (e.g. the domain does not point here yet, or an SSL problem). null = fine or not applicable.
 */
export async function webhookProblem(): Promise<string | null> {
  if (!g.__pjBot || g.__pjBot.mode !== "webhook" || g.__pjBot.error) return null;
  try {
    const info = await tg<{ url?: string; last_error_date?: number; last_error_message?: string }>("getWebhookInfo", {}, 3_000);
    if (info.url !== `${site.url}/api/telegram`) return "ბოტი ამ საიტს არ არის მიერთებული — გადატვირთე საიტი (სერვერი).";
    // An old delivery error is over once a message has arrived after it.
    const failedAt = (info.last_error_date ?? 0) * 1000;
    if (failedAt && Date.now() - failedAt < 24 * 3600_000 && (g.__pjBot.lastUpdate ?? 0) < failedAt)
      return `Telegram ვერ აწვდის შეტყობინებებს საიტს: ${clean(info.last_error_message ?? "უცნობი შეცდომა")}`;
    return null;
  } catch {
    return null; // Telegram did not answer in time: say nothing rather than guess
  }
}

/** Starts the bot once per server process (nothing happens without TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID). */
export function startBot() {
  if (g.__pjBot || !process.env.TELEGRAM_BOT_TOKEN?.trim() || !process.env.TELEGRAM_CHAT_ID?.trim()) return;
  const live = site.url.startsWith("https://");
  g.__pjBot = { mode: live ? "webhook" : "polling", error: null, lastUpdate: null };
  console.log(live ? `[bot] Telegram commands: webhook ${site.url}/api/telegram + summaries` : "[bot] Telegram commands: polling (local)");
  void setCommands();
  if (live) {
    void useWebhook();
    schedule();
  } else {
    void poll();
  }
}

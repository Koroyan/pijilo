import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { handleUpdate, runJob, type TgUpdate } from "@/lib/server/bot";
import { botSecret, noteUpdate } from "@/lib/server/bot-runner";
import { telegramConfigured } from "@/lib/telegram";

/**
 * The owner's bot: Telegram's webhook on the live site, or messages handed over by this server's own poller
 * (lib/server/bot-runner.ts). Both prove themselves with the secret header derived from the bot token.
 */

const sameSecret = (given: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(botSecret());
  return a.length === b.length && timingSafeEqual(a, b);
};

export async function POST(request: Request) {
  if (!telegramConfigured()) return new Response(null, { status: 404 });
  if (!sameSecret(request.headers.get("x-telegram-bot-api-secret-token") ?? "")) return new Response(null, { status: 401 });

  const body = (await request.json().catch(() => null)) as (TgUpdate & { pijilo?: unknown }) | null;
  if (!body || typeof body !== "object") return Response.json({ ok: true });

  // Timer jobs from bot-runner.ts (the evening and monthly summaries).
  if (body.pijilo === "daily" || body.pijilo === "monthly") {
    try {
      return Response.json({ ok: true, sent: await runJob(body.pijilo) });
    } catch {
      return Response.json({ ok: false }, { status: 503 }); // the runner tries again next minute
    }
  }

  // Answer after the response: Telegram should not wait (or resend) while the bot looks things up.
  noteUpdate();
  after(() => handleUpdate(body));
  return Response.json({ ok: true });
}

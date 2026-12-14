// npm run telegram:check is read-only. npm run telegram:setup explicitly sends a test to the configured destination.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
const path = ".env.local";
const file = existsSync(path) ? readFileSync(path, "utf8") : "";
const env = { ...parseEnv(file), ...process.env };
const token = env.TELEGRAM_BOT_TOKEN?.trim();
const destination = env.TELEGRAM_CHAT_ID?.trim();
const check = process.argv.includes("--check");
const base = (env.TELEGRAM_API_URL || "https://api.telegram.org").replace(/\/$/, "");
async function call(method, body = {}) {
  const res = await fetch(base + "/bot" + token + "/" + method, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json();
  if (!data.ok) throw Error("Telegram " + method + " (" + res.status + ")");
  return data.result;
}
async function main() {
  if (!token) throw Error("Set TELEGRAM_BOT_TOKEN in .env.local");
  const bot = await call("getMe");
  console.log("Bot connected @" + bot.username);
  let target = destination;
  if (!target) {
    if (check) throw Error("Set TELEGRAM_CHAT_ID. Send /start in your bot chat first.");
    const updates = await call("getUpdates");
    const choices = new Set(updates.map((u) => u.message?.chat?.id ?? u.channel_post?.chat?.id).filter(Boolean));
    if (choices.size !== 1) throw Error("Send /start to the bot, then set TELEGRAM_CHAT_ID explicitly. No chat was selected.");
    target = String([...choices][0]);
    // Do not route customer information to a stranger who happened to contact the bot.
    const { createInterface } = await import("node:readline/promises");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const answer = await rl.question("Type your intended chat ID to confirm " + target + " or press Enter to cancel: ");
      if (answer.trim() !== target) throw Error("Cancelled. No changes.");
    } finally {
      rl.close();
    }
  }
  const chat = await call("getChat", { chat_id: target });
  if (!chat?.id) throw Error("Cannot access the destination chat.");
  console.log("Chat accessible. Check bot posting permissions if delivery fails.");
  if (check) return;
  await call("sendMessage", { chat_id: target, text: "✅ PIJILO — შეკვეთების ბოტი დაკავშირებულია!" });
  if (!destination) {
    const next = /^TELEGRAM_CHAT_ID=.*$/m.test(file)
      ? file.replace(/^TELEGRAM_CHAT_ID=.*$/m, "TELEGRAM_CHAT_ID=" + target)
      : file.trimEnd() + "\nTELEGRAM_CHAT_ID=" + target + "\n";
    writeFileSync(path, next, { mode: 0o600 });
  }
  console.log("Test sent. Restart PIJILO after changing .env.local.");
}
main().catch((e) => {
  console.error(/^(Set |Telegram |Cannot |Send |Cancelled)/.test(e.message) ? e.message : "Telegram is unreachable. Check network access.");
  process.exitCode = 1;
});

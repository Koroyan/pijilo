// Connects the order form to your Telegram.
// Usage: put TELEGRAM_BOT_TOKEN in .env.local, send any message to your bot, then run:
//   npm run telegram:setup
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const envPath = resolve(process.cwd(), ".env.local");
const env = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
const get = (key) => env.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1]?.trim().replace(/^["']|["']$/g, "") ?? "";

async function main() {
const token = get("TELEGRAM_BOT_TOKEN");
if (!token) {
  console.log("\n✋ TELEGRAM_BOT_TOKEN is empty in .env.local");
  console.log("   Telegram → @BotFather → /newbot → copy the token → paste it after TELEGRAM_BOT_TOKEN= in .env.local\n");
  process.exitCode = 1;
  return;
}

const call = async (method, body) => {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
};

const me = await call("getMe");
if (!me.ok) {
  console.log("\n❌ Telegram did not accept this token. Copy it again from @BotFather.\n");
  process.exitCode = 1;
  return;
}
console.log(`\n✅ Bot found: @${me.result.username}`);

const updates = await call("getUpdates");
if (!updates.ok) {
  // The running site reads the bot's messages itself (bot commands).
  console.log(`\n✋ Telegram: ${updates.description}`);
  console.log("   Send /start to the bot from the chat you want — the running site's bot replies with that chat's ID —");
  console.log("   then put it after TELEGRAM_CHAT_ID= in .env.local (or stop the site and run this again).\n");
  process.exitCode = 1;
  return;
}
const chats = new Map();
for (const u of updates.result ?? []) {
  const chat = (u.message ?? u.edited_message ?? u.channel_post ?? u.my_chat_member)?.chat;
  if (chat) chats.set(chat.id, chat);
}

if (chats.size === 0) {
  console.log(`\n✋ No messages yet. Open https://t.me/${me.result.username} in Telegram, press Start / send "hi", then run this again.`);
  console.log("   (If the site is running, it may have read the message already — stop the site first.)\n");
  process.exitCode = 1;
  return;
}

const chat = [...chats.values()].at(-1);
const label = chat.title ?? [chat.first_name, chat.last_name].filter(Boolean).join(" ") ?? chat.username;
const next = /^TELEGRAM_CHAT_ID=.*$/m.test(env)
  ? env.replace(/^TELEGRAM_CHAT_ID=.*$/m, `TELEGRAM_CHAT_ID=${chat.id}`)
  : `${env.trimEnd()}\nTELEGRAM_CHAT_ID=${chat.id}\n`;
writeFileSync(envPath, next);
console.log(`✅ Orders will go to: ${label} (chat ${chat.id}) — saved to .env.local`);

const test = await call("sendMessage", {
  chat_id: chat.id,
  text: "✅ PIJILO — შეკვეთების ბოტი დაკავშირებულია! საიტიდან გამოგზავნილი შეკვეთები აქ მოვა.",
});
console.log(test.ok ? "✅ Test message sent — check Telegram.\n" : `⚠️ Could not send test message: ${test.description}\n`);
}

await main();

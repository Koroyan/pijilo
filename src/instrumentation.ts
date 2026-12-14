/** Runs once when the server starts: connects the Telegram bot (commands, summaries — see lib/server/bot-runner.ts). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return; // `next build` workers: no bot
  const { startBot } = await import("./lib/server/bot-runner");
  startBot();
  const { startBustWorker } = await import("./lib/bust/worker");
  startBustWorker();
  const { startStringArt } = await import("./lib/string-art/jobs");
  startStringArt();
  const { startTelegramQueue } = await import("./lib/server/request-telegram");
  startTelegramQueue();
  const { startPop } = await import("./lib/pop/worker");
  startPop();
  const { startFigurines } = await import("./lib/figurine/worker");
  startFigurines();
}

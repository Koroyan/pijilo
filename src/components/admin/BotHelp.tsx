import { timeAgo } from "@/lib/admin/format";
import type { BotState } from "@/lib/server/bot-runner";

/** Admin → Settings → Telegram: what the bot answers, and whether it is listening right now. */
export function BotHelp({ state, problem }: { state: BotState; problem: string | null }) {
  const error = state.error ?? problem;
  const status = error
    ? { className: "bg-bad/10 text-bad", text: `⚠️ ${error}` }
    : state.mode === "off"
      ? { className: "bg-sun/15 text-[#7a5200]", text: "ბოტი ჯერ არ ჩართულა — გადატვირთე საიტი (სერვერი)." }
      : state.mode === "elsewhere"
        ? { className: "bg-canvas text-muted", text: "ბრძანებებს ახლა ინტერნეტში გაშვებული საიტი პასუხობს." }
        : {
            className: "bg-good/10 text-good",
            text: `✓ ბოტი უსმენს ბრძანებებს${state.lastUpdate ? ` · ბოლო ბრძანება: ${timeAgo(new Date(state.lastUpdate).toISOString())}` : ""}`,
          };
  return (
    <div className="mt-4 space-y-2.5 border-t border-line pt-4 text-[13.5px]">
      <p className="font-semibold">🤖 ბოტის ბრძანებები</p>
      <p className="text-muted">
        Telegram-ში გახსენი ბოტი და დაწერე <b className="text-ink">/start</b> — ქვემოთ გამოჩნდება ღილაკები: 📊 დღეს · 📅 ეს თვე · 📦 გასაგზავნი · 🧾
        შესაკვეთი · 🔥 მოთხოვნადი.
      </p>
      <ul className="list-disc space-y-1 pl-5 text-muted">
        <li>პროდუქტის კოდი, შტრიხკოდი ან სახელი → ფასი, მარაგი, 30 დღის გაყიდვები</li>
        <li>შეკვეთის № → შეკვეთის დეტალები</li>
        <li>გადახდილ შეკვეთაზე „✅ გაგზავნილია“ — სტატუსი პირდაპირ Telegram-იდან იცვლება</li>
      </ul>
      <p className={`rounded-xl px-3 py-2 text-[13px] font-semibold ${status.className}`}>{status.text}</p>
      <p className="a-hint">ბოტი მხოლოდ შენს ჩატს პასუხობს — სხვა ვერაფერს ნახავს.</p>
    </div>
  );
}

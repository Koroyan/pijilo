import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/auth";
import { telegramConfigured } from "@/lib/telegram";
import { drainTelegram, retryTelegram, telegramStatus } from "@/lib/server/request-telegram";
import { Card } from "./ui";

export function RequestDelivery({ reference }: { reference: string }) {
  const status = telegramStatus(reference);
  if (!status) return null;
  const ready = telegramConfigured();
  const labels = {
    pending: "გაგზავნის რიგშია",
    sending: "იგზავნება…",
    sent: "გაგზავნილია ✓",
    failed: "ვერ გაიგზავნა",
    unconfigured: "გაგზავნა გამოტოვებულია",
  };
  async function retry() {
    "use server";
    await requireAdmin();
    if (retryTelegram(reference)) after(drainTelegram);
    revalidatePath("/admin/requests/" + reference);
  }
  return (
    <Card title="Telegram">
      <div className="space-y-2 text-[14px]">
        <strong>{labels[status.state]}</strong>
        {status.attempts > 0 && <span className="ml-2">· ცდა {status.attempts}</span>}
        {status.problem && <p>{status.problem}</p>}
        {!ready && status.state !== "sent" && <p>მიუთითე TELEGRAM_BOT_TOKEN და TELEGRAM_CHAT_ID სერვერზე და გადატვირთე საიტი.</p>}
        {ready && (status.state === "unconfigured" || status.state === "failed") && (
          <form action={retry}>
            <button className="a-btn-ghost min-h-9" type="submit">
              დარჩენილი ნაწილების გაგზავნა
            </button>
          </form>
        )}
        {(status.state === "pending" || status.state === "sending") && (
          <a className="block underline" href={"/admin/requests/" + reference}>
            სტატუსის განახლება
          </a>
        )}
      </div>
    </Card>
  );
}

import "server-only";
import { one, run, tx } from "./db";
import { readUpload } from "./uploads";
import { escapeHtml, ownerChat, sendOrderToTelegram, telegramConfigured } from "../telegram";
import type { StringOrder } from "../string-art/notify";
import { site } from "@/config/site";

type Payload =
  | { kind: "pop" | "pijilo" | "lithophane" }
  | { kind: "regular"; text: string }
  | { kind: "bust"; area: "regions" | "tbilisi"; notes: string }
  | Omit<StringOrder, "reference" | "name" | "phone" | "address">;
type Job = {
  reference: string;
  payload: string;
  attempts: number;
  due: number;
  done: string;
  problem: string | null;
  state: "pending" | "sending" | "sent" | "failed" | "unconfigured";
};
type Contact = { name: string; phone: string; address: string; photos: string; notes: string; items: string; total: number | null };
export type SendPart = (key: string, work: () => Promise<unknown>) => Promise<boolean>;
export function enqueueTelegram(reference: string, payload: Payload) {
  run(
    `INSERT INTO request_telegram(reference,payload,state) VALUES(?,?,?)
 ON CONFLICT(reference) DO UPDATE SET payload=excluded.payload,state=excluded.state,done='[]',attempts=0,due=0,problem=NULL`,
    reference,
    JSON.stringify(payload),
    telegramConfigured() ? "pending" : "unconfigured",
  );
}
export function telegramStatus(reference: string) {
  return one<Pick<Job, "state" | "attempts" | "problem">>("SELECT state,attempts,problem FROM request_telegram WHERE reference=?", reference);
}
export function retryTelegram(reference: string) {
  if (!telegramConfigured()) return false;
  return !!run(
    "UPDATE request_telegram SET state='pending',attempts=0,due=0,problem=NULL WHERE reference=? AND state IN ('failed','unconfigured')",
    reference,
  ).changes;
}
function claim() {
  const now = Date.now();
  const job = one<Job>("SELECT * FROM request_telegram WHERE state IN ('pending','sending') AND due<=? ORDER BY due,rowid LIMIT 1", now);
  if (!job) return;
  const due = now + 600000;
  run("UPDATE request_telegram SET state='sending',attempts=attempts+1,due=? WHERE reference=?", due, job.reference);
  return { ...job, due };
}
async function deliver(job: Job, part: SendPart) {
  const { reference } = job;
  const p: Payload = JSON.parse(job.payload);
  const c = one<Contact>("SELECT name,phone,address,notes,photos,items,total FROM requests WHERE id=?", reference);
  if (!c) return;
  const contact = { reference, name: c.name, phone: c.phone, address: c.address };
  if (p.kind === "bust") {
    const { notifyBustOrder } = await import("../bust/notify");
    await notifyBustOrder({ ...p, ...contact }, part);
  } else if (p.kind === "thread" || p.kind === "print") {
    const { notifyStringArt } = await import("../string-art/notify");
    await notifyStringArt({ ...p, ...contact }, part);
  } else {
    const [item, shipping] = JSON.parse(c.items);
    const photos: string[] = JSON.parse(c.photos);
    const body =
      p.kind === "regular"
        ? p.text
        : [
            "🎁 <b>" + escapeHtml(item.title) + "</b> · " + escapeHtml(item.variant),
            "მიწოდება: " + (shipping.variant === "regions" ? "რეგიონები" : "თბილისი") + " · " + shipping.lineTotal + " ₾",
            c.total === null ? "ფასი შეთანხმებით" : "ჯამი: " + c.total + " ₾",
            "",
            escapeHtml(c.name) + " · " + escapeHtml(c.phone),
            escapeHtml(c.address),
            "",
            escapeHtml(c.notes),
          ].join("\n");
    const ref = "№ <code>" + escapeHtml(reference) + "</code>";
    const link = site.url.startsWith("https://")
      ? '👉 <a href="' + site.url + "/admin/requests/" + encodeURIComponent(reference) + '">ადმინში გახსნა</a>'
      : "";
    const text = [ref, body, link].filter(Boolean).join("\n");
    // Telegram counts characters after entity parsing. Keep valid HTML intact on unusually long requests.
    await part("details", () =>
      sendOrderToTelegram(
        text.length < 4080
          ? text
          : [ref, escapeHtml([item.title, c.name, c.phone, c.address, c.notes].join("\n").slice(0, 2600)), link].join("\n"),
        [],
      ),
    );
    if (photos.length)
      await part("photos", async () => {
        const files = await Promise.all(
          photos.map(async (path) => {
            const f = await readUpload(path);
            if (!f) throw Error("missing photo");
            return new File([new Uint8Array(f.data)], path.split("/").at(-1)!, { type: f.type });
          }),
        );
        await sendOrderToTelegram(ref, files);
      });
  }
}
const state = globalThis as typeof globalThis & { __pjSending?: boolean; __pjMessages?: NodeJS.Timeout };
async function processJob(job: Job) {
  const done = new Set<string>(JSON.parse(job.done));
  let failure = "",
    delay = 5000 * 4 ** job.attempts,
    stop = false,
    wait = false;
  function record(e: unknown) {
    const err = e as { telegramCode?: number; retryAfter?: number };
    const code = err?.telegramCode ?? 0;
    if (code === 429) {
      wait = true;
      delay = Math.max(delay, 1000 * (err.retryAfter || 10));
    }
    if (code >= 400 && code < 500 && ![408, 429].includes(code)) stop = true;
    failure =
      code === 401
        ? "შეამოწმე ბოტის ტოკენი."
        : code === 403
          ? "გახსენი ბოტი, დააჭირე Start-ს და შეამოწმე ჩატის უფლებები."
          : code === 400
            ? "შეამოწმე ჩატის ID და დანართები."
            : code === 429
              ? "Telegram-ის დროებითი ლიმიტი."
              : "Telegram-თან კავშირი ან ფაილის გაგზავნა ვერ მოხერხდა.";
  }
  const part: SendPart = async (key, work) => {
    if (done.has(key)) return true;
    if (wait) return false;
    try {
      await work();
      done.add(key);
      run("UPDATE request_telegram SET done=? WHERE reference=? AND due=?", JSON.stringify([...done]), job.reference, job.due);
      return true;
    } catch (e) {
      record(e);
      return false;
    }
  };
  try {
    await deliver(job, part);
  } catch (e) {
    record(e);
  }
  const next = !failure ? "sent" : stop || job.attempts >= 3 ? "failed" : "pending";
  run(
    "UPDATE request_telegram SET state=?,problem=?,due=? WHERE reference=? AND due=?",
    next,
    failure || null,
    next === "pending" ? Date.now() + delay : 0,
    job.reference,
    job.due,
  );
  if (failure) console.warn("[telegram]", job.reference, next, failure);
}
export async function drainTelegram() {
  if (state.__pjSending || !telegramConfigured() || !ownerChat()) return;
  state.__pjSending = true;
  try {
    for (;;) {
      const job = tx(claim);
      if (!job) break;
      await processJob(job);
    }
  } catch {
    console.error("[telegram] request queue unavailable");
  } finally {
    state.__pjSending = false;
  }
}
export function startTelegramQueue() {
  if (state.__pjMessages || !telegramConfigured()) return;
  void drainTelegram();
  state.__pjMessages = setInterval(() => void drainTelegram(), 5000);
  state.__pjMessages.unref();
}

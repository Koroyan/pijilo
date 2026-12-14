import "server-only";
import { enqueueTelegram } from "./request-telegram";
import { rm } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { uploadsDir, all, nowIso, one, run, tx } from "./db";
import { saveImage } from "./uploads";

/** Personalized figurine requests sent from the website's order form. */
export type RequestStatus = "new" | "contacted" | "in_progress" | "done" | "cancelled";
export const REQUEST_STATUSES: RequestStatus[] = ["new", "contacted", "in_progress", "done", "cancelled"];

export type RequestRow = {
  id: string;
  created_at: string;
  updated_at: string;
  status: RequestStatus;
  name: string | null;
  phone: string | null;
  channel: string | null;
  facebook: string | null;
  address: string | null;
  notes: string | null;
  items: string | null;
  total: number | null;
  has_quote: number;
  photos: string | null;
  locale: string | null;
  admin_note: string | null;
};

export type RequestItem = { title: string; variant: string; qty: number; lineTotal: number | null };

/** Saves a request and its photos. Never throws — the Telegram message is the primary channel. */
export async function saveRequest(input: {
  name: string;
  phone: string;
  channel: string | null;
  facebook: string;
  address: string;
  notes: string;
  items: RequestItem[];
  total: number;
  hasQuote: boolean;
  locale: string;
  photos: File[];
  notification?: string;
}): Promise<string | null> {
  const id = `RQ-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;
  try {
    const saved: string[] = [];
    for (const p of input.photos) {
      saved.push(await saveImage(p, `requests/${id}`));
    }
    const now = nowIso();
    tx(() => {
      run(
        `INSERT INTO requests (id, created_at, updated_at, status, name, phone, channel, facebook, address, notes, items, total, has_quote, photos, locale)
       VALUES (?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        now,
        now,
        input.name,
        input.phone,
        input.channel,
        input.facebook || null,
        input.address || null,
        input.notes || null,
        JSON.stringify(input.items),
        input.total,
        input.hasQuote ? 1 : 0,
        JSON.stringify(saved),
        input.locale,
      );
      if (input.notification) enqueueTelegram(id, { kind: "regular", text: input.notification });
    });
    return id;
  } catch (error) {
    await rm(path.join(/* turbopackIgnore: true */ uploadsDir, "requests", id), { recursive: true, force: true }).catch(() => {});
    console.error("[requests] could not save:", (error as Error).message);
    return null;
  }
}

export function listRequests(opts: { status?: string; q?: string; limit?: number; offset?: number }) {
  const where = ["1=1"];
  const params: (string | number)[] = [];
  if (opts.status && opts.status !== "all") {
    where.push("status = ?");
    params.push(opts.status);
  }
  if (opts.q?.trim()) {
    const q = `%${opts.q.trim()}%`;
    where.push("(id LIKE ? OR name LIKE ? OR phone LIKE ? OR notes LIKE ?)");
    params.push(q, q, q, q);
  }
  return all<RequestRow>(`SELECT * FROM requests WHERE ${where.join(" AND ")} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`, ...params, opts.limit ?? 100, opts.offset ?? 0);
}

export const getRequest = (id: string) => one<RequestRow>("SELECT * FROM requests WHERE id = ?", id) ?? null;

export function requestCounts() {
  const rows = all<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM requests GROUP BY status");
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)])) as Partial<Record<RequestStatus, number>>;
}

export function updateRequest(id: string, update: { status?: RequestStatus; adminNote?: string | null }) {
  if (update.status) run("UPDATE requests SET status = ?, updated_at = ? WHERE id = ?", update.status, nowIso(), id);
  if (update.adminNote !== undefined) run("UPDATE requests SET admin_note = ?, updated_at = ? WHERE id = ?", update.adminNote, nowIso(), id);
}

export const parseItems = (r: RequestRow): RequestItem[] => {
  try {
    return JSON.parse(r.items ?? "[]");
  } catch {
    return [];
  }
};

export const parsePhotos = (r: RequestRow): string[] => {
  try {
    return JSON.parse(r.photos ?? "[]");
  } catch {
    return [];
  }
};

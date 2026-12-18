import "server-only";
import { enqueueTelegram } from "./request-telegram";
import { rm } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { uploadsDir, all, nowIso, one, run, tx } from "./db";
import { saveImage } from "./uploads";
import { CATEGORIES, CATEGORY_SQL, categoryOf, type Category } from "../order-categories";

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

/** Waiting for the workshop: not finished and not cancelled. */
export const OPEN_STATUSES: RequestStatus[] = ["new", "contacted", "in_progress"];

export function listRequests(opts: { status?: string; category?: string; q?: string; limit?: number; offset?: number }) {
  const where = ["1=1"];
  const params: (string | number)[] = [];
  if (opts.status === "open") {
    where.push(`status IN (${OPEN_STATUSES.map(() => "?").join(",")})`);
    params.push(...OPEN_STATUSES);
  } else if (opts.status === "closed") {
    where.push("status IN ('done','cancelled')");
  } else if (opts.status && opts.status !== "all") {
    where.push("status = ?");
    params.push(opts.status);
  }
  if (opts.category && opts.category !== "all") {
    where.push(`${CATEGORY_SQL} = ?`);
    params.push(opts.category);
  }
  if (opts.q?.trim()) {
    const q = `%${opts.q.trim()}%`;
    where.push("(id LIKE ? OR name LIKE ? OR phone LIKE ? OR notes LIKE ?)");
    params.push(q, q, q, q);
  }
  return all<RequestRow>(`SELECT * FROM requests WHERE ${where.join(" AND ")} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`, ...params, opts.limit ?? 100, opts.offset ?? 0);
}

export const getRequest = (id: string) => one<RequestRow>("SELECT * FROM requests WHERE id = ?", id) ?? null;

export function requestCounts(category?: string) {
  const filtered = category && category !== "all";
  const rows = all<{ status: string; n: number }>(
    `SELECT status, COUNT(*) AS n FROM requests${filtered ? ` WHERE ${CATEGORY_SQL} = ?` : ""} GROUP BY status`,
    ...(filtered ? [category] : []),
  );
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)])) as Partial<Record<RequestStatus, number>>;
}

/** Per category: all orders, open ones (new, contacted, in progress) and new ones, optionally within one status. */
export function categoryCounts(status?: string) {
  const out = Object.fromEntries(CATEGORIES.map((c) => [c, { all: 0, open: 0, new: 0 }])) as Record<Category, { all: number; open: number; new: number }>;
  const rows = all<{ c: Category; status: RequestStatus; n: number }>(`SELECT ${CATEGORY_SQL} AS c, status, COUNT(*) AS n FROM requests GROUP BY c, status`);
  for (const r of rows) {
    const slot = out[r.c] ?? out.other;
    const n = Number(r.n);
    if (status && status !== "all" && !(status === "open" ? OPEN_STATUSES.includes(r.status) : r.status === status)) continue;
    slot.all += n;
    if (OPEN_STATUSES.includes(r.status)) slot.open += n;
    if (r.status === "new") slot.new += n;
  }
  return out;
}

export const requestCategory = (r: Pick<RequestRow, "id" | "items">) => categoryOf(r.id, parseItems(r as RequestRow)[0]?.title);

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

import "server-only";
import { market } from "@/config/market";
import { all, run } from "./db";

/**
 * Anonymous demand statistics for the owner (admin → Analytics): which products are opened and added
 * to the cart, what people search for in the market (and don't find). Only daily counters are stored —
 * no IP addresses, no cookies, no visitor profiles.
 */

export type TrackStep = "market" | "product" | "cart" | "checkout" | "pay";
export const FUNNEL: TrackStep[] = ["market", "product", "cart", "checkout", "pay"];

/** Today in Tbilisi (UTC+4, no daylight saving) — the same day boundaries as the sales statistics. */
export const tbilisiDay = (t = Date.now()) => new Date(t + 4 * 3600_000).toISOString().slice(0, 10);
/** First day of the last `days` days (today included). */
export const sinceDay = (days: number) => tbilisiDay(Date.now() - (days - 1) * 86400_000);

/** Search text as stored: lower case, single spaces, at most 60 characters. */
export function normalizeTerm(q: string) {
  return q.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim().slice(0, 60);
}

/** Never store anything that looks like personal data (an e-mail, a phone number) typed into the search box. */
export const looksPersonal = (term: string) => /@/.test(term) || (/\d{9,}/.test(term.replace(/[\s.-]/g, "")) && !/^8429551/.test(term.replace(/\D/g, "")));

const swallow = (fn: () => void) => {
  try {
    fn();
  } catch (error) {
    console.warn("[insights]", (error as Error).message);
  }
};

export function countProduct(productId: string, field: "views" | "carts", by = 1) {
  swallow(() =>
    run(
      `INSERT INTO product_daily (day, product_id, ${field}) VALUES (?, ?, ?)
       ON CONFLICT(day, product_id) DO UPDATE SET ${field} = ${field} + excluded.${field}`,
      tbilisiDay(),
      productId,
      by,
    ),
  );
}

export function countSearch(term: string, results: number) {
  swallow(() =>
    run(
      `INSERT INTO search_daily (day, term, count, zero, results) VALUES (?, ?, 1, ?, ?)
       ON CONFLICT(day, term) DO UPDATE SET count = count + 1, zero = zero + excluded.zero, results = excluded.results`,
      tbilisiDay(),
      term,
      results === 0 ? 1 : 0,
      results,
    ),
  );
}

export function countStep(step: TrackStep) {
  swallow(() =>
    run(
      `INSERT INTO funnel_daily (day, step, count) VALUES (?, ?, 1) ON CONFLICT(day, step) DO UPDATE SET count = count + 1`,
      tbilisiDay(),
      step,
    ),
  );
}

// ───────────────────────────── reports ─────────────────────────────

/** Views and add-to-cart per product in the period. */
export function productInterest(days: number) {
  const rows = all<{ product_id: string; views: number; carts: number }>(
    "SELECT product_id, SUM(views) AS views, SUM(carts) AS carts FROM product_daily WHERE day >= ? GROUP BY product_id",
    sinceDay(days),
  );
  return new Map(rows.map((r) => [r.product_id, { views: Number(r.views), carts: Number(r.carts) }]));
}

/** Units and revenue sold per product (paid / shipped / completed), web + store. Test payments only count in test mode. */
export function salesByProduct(days: number) {
  const since = new Date(Date.parse(`${sinceDay(days)}T00:00:00+04:00`)).toISOString();
  const rows = all<{ product_id: string; units: number; revenue: number; orders: number }>(
    `SELECT oi.product_id, SUM(oi.qty) AS units, SUM(oi.qty * oi.price) AS revenue, COUNT(DISTINCT o.id) AS orders
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.status IN ('paid','shipped','completed') AND o.created_at >= ?${market.payment.testMode ? "" : " AND o.test = 0"}
     GROUP BY oi.product_id`,
    since,
  );
  return new Map(rows.map((r) => [r.product_id, { units: Number(r.units), revenue: Number(r.revenue), orders: Number(r.orders) }]));
}

export function topSearches(days: number, limit = 40) {
  return all<{ term: string; count: number; zero: number; results: number }>(
    `SELECT term, SUM(count) AS count, SUM(zero) AS zero, MAX(results) AS results FROM search_daily
     WHERE day >= ? GROUP BY term ORDER BY count DESC, term LIMIT ?`,
    sinceDay(days),
    limit,
  ).map((r) => ({ term: r.term, count: Number(r.count), zero: Number(r.zero), results: Number(r.results) }));
}

/** Searches that found nothing — products or words the shop is missing. */
export function missedSearches(days: number, limit = 30) {
  return all<{ term: string; count: number }>(
    `SELECT term, SUM(zero) AS count FROM search_daily WHERE day >= ? GROUP BY term HAVING SUM(zero) > 0 ORDER BY count DESC, term LIMIT ?`,
    sinceDay(days),
    limit,
  ).map((r) => ({ term: r.term, count: Number(r.count) }));
}

export function funnelTotals(days: number): Record<TrackStep, number> {
  const rows = all<{ step: TrackStep; n: number }>("SELECT step, SUM(count) AS n FROM funnel_daily WHERE day >= ? GROUP BY step", sinceDay(days));
  const out = Object.fromEntries(FUNNEL.map((s) => [s, 0])) as Record<TrackStep, number>;
  for (const r of rows) if (r.step in out) out[r.step] = Number(r.n);
  return out;
}

/** Product views per day (for the chart). */
export function dailyViews(days: number) {
  const rows = all<{ day: string; views: number; carts: number }>(
    "SELECT day, SUM(views) AS views, SUM(carts) AS carts FROM product_daily WHERE day >= ? GROUP BY day",
    sinceDay(days),
  );
  const byDay = new Map(rows.map((r) => [r.day, { views: Number(r.views), carts: Number(r.carts) }]));
  return Array.from({ length: days }, (_, i) => {
    const day = tbilisiDay(Date.now() - (days - 1 - i) * 86400_000);
    return { day, ...(byDay.get(day) ?? { views: 0, carts: 0 }) };
  });
}

/** Total searches in the period. */
export function searchCount(days: number) {
  const r = all<{ n: number }>("SELECT SUM(count) AS n FROM search_daily WHERE day >= ?", sinceDay(days))[0];
  return Number(r?.n ?? 0);
}

/** Web orders paid in the period (the last step of the funnel). */
export function paidOnlineOrders(days: number) {
  const since = new Date(Date.parse(`${sinceDay(days)}T00:00:00+04:00`)).toISOString();
  const r = all<{ n: number }>(
    `SELECT COUNT(*) AS n FROM orders o WHERE o.channel = 'online' AND o.status IN ('paid','shipped','completed') AND o.created_at >= ?${market.payment.testMode ? "" : " AND o.test = 0"}`,
    since,
  )[0];
  return Number(r?.n ?? 0);
}

/**
 * How many to bring in from Vallejo: units already sold "to order" (stock below zero) + what the period's
 * demand suggests (units sold, half of the add-to-carts, one for a product many people open) − what is on the shelf.
 */
export function suggestedQty(stock: number | null, s: { views: number; carts: number; sold: number }) {
  const owed = Math.max(0, -(stock ?? 0));
  const onShelf = Math.max(0, stock ?? 0);
  const expected = Math.max(s.sold, Math.ceil(s.carts / 2), s.views >= 8 ? 1 : 0);
  return owed + Math.max(0, expected - onShelf);
}

/** One number to rank demand by: a sale weighs most, then add-to-cart, then a view. */
export const demandScore = (s: { views: number; carts: number; sold: number }) => s.sold * 6 + s.carts * 3 + s.views;

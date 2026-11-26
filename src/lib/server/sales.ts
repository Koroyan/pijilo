import "server-only";
import { market } from "@/config/market";
import type { MarketProduct } from "@/lib/market/catalog";
import { catalogChanged, getCatalog } from "./catalog";
import { all, nowIso, one, run, tx } from "./db";
import { adjustStock, adminCatalog } from "./products";
import { getPricing } from "./settings";

/** Order life cycle. Online orders start as "pending" (waiting for payment); in-store sales are "completed" at once. */
export type OrderStatus = "pending" | "paid" | "shipped" | "completed" | "cancelled" | "refunded";
export const ORDER_STATUSES: OrderStatus[] = ["pending", "paid", "shipped", "completed", "cancelled", "refunded"];
/** Statuses that count as a sale (revenue, stock taken). */
export const SOLD: OrderStatus[] = ["paid", "shipped", "completed"];
const SOLD_SQL = "('paid','shipped','completed')";

export type OrderRow = {
  id: string;
  created_at: string;
  updated_at: string;
  channel: "online" | "store";
  status: OrderStatus;
  customer_name: string | null;
  phone: string | null;
  email: string | null;
  delivery: string | null;
  city: string | null;
  address: string | null;
  note: string | null;
  locale: string | null;
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
  cost: number;
  payment_method: string | null;
  payment_ref: string | null;
  masked_card: string | null;
  test: number;
  paid_at: string | null;
  stock_applied: number;
  admin_note: string | null;
};

export type OrderItemRow = {
  order_id: string;
  product_id: string;
  name: string;
  ref: string | null;
  category: string | null;
  qty: number;
  price: number;
  cost: number;
  /** Units this line took off the stock count (given back if the order is cancelled). */
  stock_taken: number;
  /** Units that were not on the shelf when the order was paid — to bring in from the supplier. */
  backorder: number;
};

/** Unit cost in GEL at the time of sale (Vallejo partner price × today's rate, or the owner's cost). */
function unitCost(p: MarketProduct, customCost: Map<string, number>) {
  if (p.custom) return customCost.get(p.id) ?? 0;
  return Math.round(p.unitEur * getPricing().eurToGel * 100) / 100;
}

function customCosts(): Map<string, number> {
  return new Map(adminCatalog().filter((p) => p.custom).map((p) => [p.id, p.cost]));
}

type Line = { product: MarketProduct; qty: number; price: number };

function insertOrder(o: {
  id: string;
  channel: "online" | "store";
  status: OrderStatus;
  customer?: { name?: string; phone?: string; email?: string; delivery?: string; city?: string; address?: string; note?: string };
  locale?: string;
  lines: Line[];
  shipping: number;
  discount: number;
  paymentMethod: string;
  test: boolean;
}) {
  const costs = customCosts();
  const now = nowIso();
  const subtotal = o.lines.reduce((s, l) => s + l.price * l.qty, 0);
  const cost = o.lines.reduce((s, l) => s + unitCost(l.product, costs) * l.qty, 0);
  const total = Math.max(0, subtotal + o.shipping - o.discount);
  run(
    `INSERT INTO orders (id, created_at, updated_at, channel, status, customer_name, phone, email, delivery, city, address, note, locale,
      subtotal, shipping, discount, total, cost, payment_method, test, paid_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    o.id,
    now,
    now,
    o.channel,
    o.status,
    o.customer?.name ?? null,
    o.customer?.phone ?? null,
    o.customer?.email ?? null,
    o.customer?.delivery ?? null,
    o.customer?.city ?? null,
    o.customer?.address ?? null,
    o.customer?.note ?? null,
    o.locale ?? null,
    subtotal,
    o.shipping,
    o.discount,
    total,
    Math.round(cost * 100) / 100,
    o.paymentMethod,
    o.test ? 1 : 0,
    o.status === "completed" || o.status === "paid" ? now : null,
  );
  for (const l of o.lines) {
    run(
      "INSERT INTO order_items (order_id, product_id, name, ref, category, qty, price, cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      o.id,
      l.product.id,
      l.product.vol ? `${l.product.name} (${l.product.vol})` : l.product.name,
      l.product.ref || null,
      l.product.category,
      l.qty,
      l.price,
      unitCost(l.product, costs),
    );
  }
}

/** Saves a web order before the customer is sent to the payment page. Never throws (payment must not depend on it). */
export function recordOnlineOrder(input: {
  id: string;
  lines: { product: MarketProduct; qty: number }[];
  shipping: number;
  customer: { name: string; phone: string; email?: string; delivery: string; city?: string; address: string; note?: string };
  locale: string;
  test: boolean;
}) {
  try {
    tx(() =>
      insertOrder({
        id: input.id,
        channel: "online",
        status: "pending",
        customer: input.customer,
        locale: input.locale,
        lines: input.lines.map((l) => ({ product: l.product, qty: l.qty, price: l.product.price })),
        shipping: input.shipping,
        discount: 0,
        paymentMethod: "card",
        test: input.test,
      }),
    );
  } catch (error) {
    console.error("[orders] could not save order", input.id, (error as Error).message);
  }
}

/**
 * Takes stock for a sold order (sign -1) or gives it back (sign +1, cancel / refund).
 * Online orders may sell more than is on the shelf ("to order"): the count goes below zero and the
 * missing units show up in the supplier list until they are received. A store sale hands over what is
 * physically there, so it never pushes the count below zero.
 */
export const orderItems = (orderId: string) => all<OrderItemRow>("SELECT * FROM order_items WHERE order_id = ?", orderId);

function applyStock(orderId: string, sign: -1 | 1) {
  const order = one<{ channel: string }>("SELECT channel FROM orders WHERE id = ?", orderId);
  const items = all<OrderItemRow & { rid: number }>("SELECT rowid AS rid, * FROM order_items WHERE order_id = ?", orderId);
  let changed = false;
  for (const it of items) {
    if (sign < 0) {
      const cur = one<{ stock: number | null }>("SELECT stock FROM products WHERE id = ?", it.product_id)?.stock ?? 0;
      const fromShelf = Math.min(it.qty, Math.max(0, cur));
      const store = order?.channel === "store";
      const take = store ? fromShelf : it.qty;
      if (take > 0) {
        adjustStock(it.product_id, -take, "sale", { orderId });
        changed = true;
      }
      run("UPDATE order_items SET stock_taken = ?, backorder = ? WHERE rowid = ?", take, store ? 0 : it.qty - fromShelf, it.rid);
    } else {
      if (it.stock_taken > 0) {
        adjustStock(it.product_id, it.stock_taken, "cancel", { orderId });
        changed = true;
      }
      run("UPDATE order_items SET stock_taken = 0, backorder = 0 WHERE rowid = ?", it.rid);
    }
  }
  run("UPDATE orders SET stock_applied = ? WHERE id = ?", sign < 0 ? 1 : 0, orderId);
  return changed;
}

/** Marks an online order as paid (idempotent). Returns true the first time. */
export function markOrderPaid(orderId: string, info: { amount?: number; maskedCard?: string; paymentId?: string }): boolean {
  try {
    const changed = tx(() => {
      const o = one<OrderRow>("SELECT * FROM orders WHERE id = ?", orderId);
      if (!o || !["pending", "cancelled"].includes(o.status)) return null;
      const now = nowIso();
      run(
        "UPDATE orders SET status = 'paid', paid_at = ?, updated_at = ?, masked_card = COALESCE(?, masked_card), payment_ref = COALESCE(?, payment_ref) WHERE id = ?",
        now,
        now,
        info.maskedCard || null,
        info.paymentId || null,
        orderId,
      );
      return o.stock_applied ? false : applyStock(orderId, -1);
    });
    if (changed === null) return false;
    if (changed) catalogChanged();
    return true;
  } catch (error) {
    console.error("[orders] could not mark paid", orderId, (error as Error).message);
    return false;
  }
}

/** Payment declined / expired: the order stays in the list as cancelled. Returns true the first time. */
export function markOrderUnpaid(orderId: string): boolean {
  try {
    return Number(run("UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'pending'", nowIso(), orderId).changes) > 0;
  } catch {
    return false;
  }
}

export function setOrderStatus(orderId: string, status: OrderStatus, adminNote?: string | null) {
  const changed = tx(() => {
    const o = one<OrderRow>("SELECT * FROM orders WHERE id = ?", orderId);
    if (!o) return false;
    const now = nowIso();
    run(
      "UPDATE orders SET status = ?, updated_at = ?, paid_at = COALESCE(paid_at, CASE WHEN ? IN ('paid','shipped','completed') THEN ? END) WHERE id = ?",
      status,
      now,
      status,
      now,
      orderId,
    );
    if (adminNote !== undefined) run("UPDATE orders SET admin_note = ? WHERE id = ?", adminNote, orderId);
    const sold = SOLD.includes(status);
    if (sold && !o.stock_applied) return applyStock(orderId, -1);
    if (!sold && o.stock_applied) return applyStock(orderId, 1);
    return false;
  });
  if (changed) catalogChanged();
}

export function saveOrderNote(orderId: string, note: string) {
  run("UPDATE orders SET admin_note = ?, updated_at = ? WHERE id = ?", note || null, nowIso(), orderId);
}

/** In-store sale (scanner / quick sale). Takes stock at once. */
export function recordStoreSale(input: { items: { id: string; qty: number; price?: number }[]; discount: number; paymentMethod: "cash" | "card" | "transfer"; note?: string; customer?: string; phone?: string }) {
  const catalog = getCatalog();
  const lines: Line[] = [];
  for (const it of input.items) {
    const p = catalog.byId.get(it.id) ?? adminCatalog().find((x) => x.id === it.id);
    const qty = Math.floor(it.qty);
    if (!p || !(qty >= 1)) continue;
    lines.push({ product: p, qty, price: typeof it.price === "number" && it.price >= 0 ? it.price : p.price });
  }
  if (!lines.length) throw new Error("empty");
  const id = `ST-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const changed = tx(() => {
    insertOrder({
      id,
      channel: "store",
      status: "completed",
      customer: { name: input.customer || undefined, phone: input.phone || undefined, note: input.note || undefined },
      lines,
      shipping: 0,
      discount: Math.max(0, input.discount || 0),
      paymentMethod: input.paymentMethod,
      test: false,
    });
    return applyStock(id, -1);
  });
  if (changed) catalogChanged();
  return id;
}

// ─────────────────────────────── queries ───────────────────────────────

/** Test-mode orders count in the statistics only while payments are in test mode. */
const testFilter = () => (market.payment.testMode ? "" : " AND o.test = 0");

export function listOrders(opts: { status?: string; channel?: string; q?: string; limit?: number; offset?: number }) {
  const where: string[] = ["1=1"];
  const params: (string | number)[] = [];
  if (opts.status && opts.status !== "all") {
    if (opts.status === "open") where.push("o.status = 'paid'");
    else {
      where.push("o.status = ?");
      params.push(opts.status);
    }
  }
  if (opts.channel && opts.channel !== "all") {
    where.push("o.channel = ?");
    params.push(opts.channel);
  }
  if (opts.q?.trim()) {
    const q = `%${opts.q.trim()}%`;
    where.push("(o.id LIKE ? OR o.customer_name LIKE ? OR o.phone LIKE ? OR o.email LIKE ? OR o.address LIKE ?)");
    params.push(q, q, q, q, q);
  }
  const sql = `SELECT o.*, (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) AS units, (SELECT SUM(backorder) FROM order_items WHERE order_id = o.id) AS waiting FROM orders o WHERE ${where.join(" AND ")} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`;
  const rows = all<OrderRow & { units: number; waiting: number | null }>(sql, ...params, opts.limit ?? 50, opts.offset ?? 0);
  const total = one<{ n: number }>(`SELECT COUNT(*) AS n FROM orders o WHERE ${where.join(" AND ")}`, ...params)?.n ?? 0;
  return { rows, total: Number(total) };
}

export function orderExists(id: string) {
  try {
    return Boolean(one("SELECT 1 AS x FROM orders WHERE id = ?", id));
  } catch {
    return false;
  }
}

/** Status of an order in the shop's own records (null = unknown / no database). */
export function orderStatus(id: string): OrderStatus | null {
  try {
    return one<{ status: OrderStatus }>("SELECT status FROM orders WHERE id = ?", id)?.status ?? null;
  } catch {
    return null;
  }
}

/** Orders paid with the Flitt TEST merchant (no real money) — the owner clears them before going live. */
export function testOrderCount() {
  try {
    return Number(one<{ n: number }>("SELECT COUNT(*) AS n FROM orders WHERE test = 1")?.n ?? 0);
  } catch {
    return 0;
  }
}

/** Deletes every test order; stock they took is given back. Returns how many were removed. */
export function deleteTestOrders() {
  const ids = all<{ id: string; stock_applied: number }>("SELECT id, stock_applied FROM orders WHERE test = 1");
  if (!ids.length) return 0;
  const changed = tx(() => {
    let stock = false;
    for (const o of ids) {
      if (o.stock_applied) stock = applyStock(o.id, 1) || stock;
      run("DELETE FROM order_items WHERE order_id = ?", o.id);
      run("DELETE FROM orders WHERE id = ?", o.id);
    }
    return stock;
  });
  if (changed) catalogChanged();
  return ids.length;
}

export function getOrder(id: string) {
  const order = one<OrderRow>("SELECT * FROM orders WHERE id = ?", id);
  if (!order) return null;
  const items = all<OrderItemRow>("SELECT * FROM order_items WHERE order_id = ?", id);
  return { order, items };
}

export function orderCounts() {
  const rows = all<{ status: string; n: number }>("SELECT status, COUNT(*) AS n FROM orders GROUP BY status");
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)])) as Partial<Record<OrderStatus, number>>;
}

/** Georgia is UTC+4 all year: days and "today" follow Tbilisi time. */
const TZ = "+4 hours";

export function dayKey(date: Date) {
  return new Date(date.getTime() + 4 * 3600_000).toISOString().slice(0, 10);
}

export function startOfDayIso(daysAgo: number) {
  const now = new Date();
  const local = new Date(now.getTime() + 4 * 3600_000);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - 4 * 3600_000 - daysAgo * 86400_000).toISOString();
}

export type Summary = { revenue: number; orders: number; units: number; cost: number; profit: number; aov: number; shipping: number };

export function summary(sinceIso: string, untilIso = "9999"): Summary {
  const r = one<{ revenue: number | null; orders: number; cost: number | null; shipping: number | null }>(
    `SELECT SUM(o.total) AS revenue, COUNT(*) AS orders, SUM(o.cost) AS cost, SUM(o.shipping) AS shipping FROM orders o
     WHERE o.status IN ${SOLD_SQL} AND o.created_at >= ? AND o.created_at < ?${testFilter()}`,
    sinceIso,
    untilIso,
  );
  const u = one<{ units: number | null }>(
    `SELECT SUM(oi.qty) AS units FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.status IN ${SOLD_SQL} AND o.created_at >= ? AND o.created_at < ?${testFilter()}`,
    sinceIso,
    untilIso,
  );
  const revenue = Number(r?.revenue ?? 0);
  const orders = Number(r?.orders ?? 0);
  const cost = Number(r?.cost ?? 0);
  const shipping = Number(r?.shipping ?? 0);
  return { revenue, orders, units: Number(u?.units ?? 0), cost, shipping, profit: revenue - shipping - cost, aov: orders ? revenue / orders : 0 };
}

export function dailySeries(days: number) {
  const since = startOfDayIso(days - 1);
  const rows = all<{ day: string; channel: string; revenue: number; orders: number }>(
    `SELECT date(o.created_at, '${TZ}') AS day, o.channel, SUM(o.total) AS revenue, COUNT(*) AS orders FROM orders o
     WHERE o.status IN ${SOLD_SQL} AND o.created_at >= ?${testFilter()} GROUP BY day, o.channel`,
    since,
  );
  const out: { day: string; online: number; store: number; orders: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = dayKey(new Date(Date.now() - i * 86400_000));
    out.push({ day, online: 0, store: 0, orders: 0 });
  }
  const byDay = new Map(out.map((d) => [d.day, d]));
  for (const r of rows) {
    const d = byDay.get(r.day);
    if (!d) continue;
    if (r.channel === "store") d.store += Number(r.revenue);
    else d.online += Number(r.revenue);
    d.orders += Number(r.orders);
  }
  return out;
}

export function topProducts(sinceIso: string, limit = 10, untilIso = "9999") {
  return all<{ product_id: string; name: string; ref: string | null; units: number; revenue: number; profit: number }>(
    `SELECT oi.product_id, MAX(oi.name) AS name, MAX(oi.ref) AS ref, SUM(oi.qty) AS units, SUM(oi.qty * oi.price) AS revenue,
            SUM(oi.qty * (oi.price - oi.cost)) AS profit
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.status IN ${SOLD_SQL} AND o.created_at >= ? AND o.created_at < ?${testFilter()}
     GROUP BY oi.product_id ORDER BY revenue DESC LIMIT ?`,
    sinceIso,
    untilIso,
    limit,
  ).map((r) => ({ ...r, units: Number(r.units), revenue: Number(r.revenue), profit: Number(r.profit) }));
}

export function byCategory(sinceIso: string) {
  return all<{ category: string | null; units: number; revenue: number }>(
    `SELECT oi.category, SUM(oi.qty) AS units, SUM(oi.qty * oi.price) AS revenue
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.status IN ${SOLD_SQL} AND o.created_at >= ?${testFilter()}
     GROUP BY oi.category ORDER BY revenue DESC`,
    sinceIso,
  ).map((r) => ({ ...r, units: Number(r.units), revenue: Number(r.revenue) }));
}

export function byChannel(sinceIso: string, untilIso = "9999") {
  return all<{ channel: string; payment_method: string | null; orders: number; revenue: number }>(
    `SELECT o.channel, o.payment_method, COUNT(*) AS orders, SUM(o.total) AS revenue FROM orders o
     WHERE o.status IN ${SOLD_SQL} AND o.created_at >= ? AND o.created_at < ?${testFilter()} GROUP BY o.channel, o.payment_method ORDER BY revenue DESC`,
    sinceIso,
    untilIso,
  ).map((r) => ({ ...r, orders: Number(r.orders), revenue: Number(r.revenue) }));
}

/** Paid online orders waiting to be packed and sent, oldest first. */
export function ordersToShip(limit = 12) {
  const rows = all<OrderRow>("SELECT * FROM orders WHERE status = 'paid' ORDER BY created_at LIMIT ?", limit);
  const totals = one<{ n: number; sum: number | null }>("SELECT COUNT(*) AS n, SUM(total) AS sum FROM orders WHERE status = 'paid'");
  return { rows, count: Number(totals?.n ?? 0), sum: Number(totals?.sum ?? 0) };
}

export function customers(limit = 200) {
  return all<{ phone: string; name: string; orders: number; spent: number; last: string; email: string | null }>(
    `SELECT o.phone, MAX(o.customer_name) AS name, MAX(o.email) AS email, COUNT(*) AS orders, SUM(o.total) AS spent, MAX(o.created_at) AS last
     FROM orders o WHERE o.status IN ${SOLD_SQL} AND o.phone IS NOT NULL AND o.phone != ''${testFilter()}
     GROUP BY o.phone ORDER BY spent DESC LIMIT ?`,
    limit,
  ).map((r) => ({ ...r, orders: Number(r.orders), spent: Number(r.spent) }));
}

export function recentOrders(limit = 6) {
  return all<OrderRow>("SELECT * FROM orders ORDER BY created_at DESC LIMIT ?", limit);
}

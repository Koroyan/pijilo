import "server-only";
import { randomBytes } from "node:crypto";
import { lines } from "@/config/market-taxonomy";
import { buildCatalog, type MarketProduct } from "@/lib/market/catalog";
import { getPatch, productRows, type ProductRow } from "./catalog";
import { all, nowIso, one, run, tx } from "./db";
import { getPricing, getSettings } from "./settings";

export type AdminProduct = MarketProduct & {
  hidden: boolean;
  /** Purchase cost per unit in GEL (Vallejo partner price × rate, or what the owner entered). */
  cost: number;
  /** The formula price (before any manual price). */
  autoPrice: number | null;
  manualPrice: boolean;
  /** Own setting for selling when not in stock: null = shop default, 1 = yes, 0 = only from stock. */
  backorder: 0 | 1 | null;
};

export type ProductFilter = "all" | "instock" | "low" | "owed" | "stockonly" | "hidden" | "custom" | "sale" | "manual";

/** Every product incl. hidden ones, with admin-only fields. */
export function adminCatalog(): AdminProduct[] {
  const patch = getPatch({ includeHidden: true });
  const withHidden = buildCatalog(patch, { includeHidden: true });
  const plain = buildCatalog({ ...patch, over: Object.fromEntries(Object.entries(patch.over).map(([k, v]) => [k, { ...v, price: undefined }])) }, { includeHidden: true });
  const rows = new Map(productRows().map((r) => [r.id, r]));
  const rate = patch.pricing.eurToGel;
  return withHidden.products.map((p) => {
    const r = rows.get(p.id);
    const auto = p.custom ? null : (plain.byId.get(p.id)?.price ?? null);
    return {
      ...p,
      hidden: Boolean(r?.hidden),
      cost: p.custom ? (r?.cost ?? 0) : Math.round(p.unitEur * rate * 100) / 100,
      autoPrice: auto,
      manualPrice: p.custom ? true : r?.price !== null && r?.price !== undefined,
      backorder: r?.backorder === 0 || r?.backorder === 1 ? r.backorder : null,
    };
  });
}

export function filterProducts(list: AdminProduct[], opts: { q?: string; filter?: ProductFilter; category?: string }) {
  const low = getSettings().lowStock;
  const q = (opts.q ?? "").trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  return list.filter((p) => {
    if (opts.category && p.category !== opts.category) return false;
    switch (opts.filter) {
      case "instock":
        if (!(p.stock !== null && p.stock > 0)) return false;
        break;
      case "low":
        if (p.stock === null || p.stock <= 0 || p.stock > low) return false;
        break;
      case "owed":
        if (!(p.stock !== null && p.stock < 0)) return false;
        break;
      case "stockonly":
        if (p.preorder) return false;
        break;
      case "hidden":
        if (!p.hidden) return false;
        break;
      case "custom":
        if (!p.custom) return false;
        break;
      case "sale":
        if (!p.compareAt) return false;
        break;
      case "manual":
        if (!p.manualPrice || p.custom) return false;
        break;
    }
    if (!words.length) return true;
    const hay = searchText(p);
    return words.every((w) => hay.includes(w));
  });
}

/** Text the admin search looks through (name, codes, brand, series, size). */
export const searchText = (p: MarketProduct) =>
  `${p.name} ${p.ref} ${p.ref.replace(/\./g, "")} ${p.barcode ?? ""} ${p.brand} ${lines[p.line]?.name.en ?? ""} ${p.vol ?? ""} ${p.range ?? ""}`.toLowerCase();

export function adminProduct(id: string): AdminProduct | null {
  return adminCatalog().find((p) => p.id === id) ?? null;
}

/** Acrylicos Vallejo's GS1 company prefix: every Vallejo EAN-13 is 8429551 + 5-digit product code + check digit (70.950 → 842955170950 7). */
export const VALLEJO_PREFIX = "8429551";

/** EAN-13 / UPC-A / EAN-8 check digit test (catches misread barcodes). */
export function validGtin(code: string) {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const d = code.split("").map(Number);
  const check = d.pop()!;
  const sum = d.reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** For a Vallejo barcode: the product code it encodes ("70950"), else null. */
export function vallejoCodeFromBarcode(code: string): string | null {
  const c = code.length === 14 && code.startsWith("0") ? code.slice(1) : code;
  if (c.length !== 13 || !c.startsWith(VALLEJO_PREFIX) || !validGtin(c)) return null;
  return c.slice(7, 12);
}

/** A product code without dots/spaces, lower case ("70.950" → "70950"). */
export const digitsOfRef = (s: string) => s.replace(/[^0-9A-Za-z]/g, "").toLowerCase();
const digitsOf = digitsOfRef;

export function findByBarcode(code: string): AdminProduct | null {
  const c = code.trim().replace(/\s+/g, "");
  if (!c) return null;
  const list = adminCatalog();
  const vallejo = vallejoCodeFromBarcode(c);
  return (
    list.find((p) => p.barcode === c) ??
    // EAN-13 scanned for a UPC-A code (leading zero), GTIN-14 with a leading zero, and vice versa.
    list.find((p) => p.barcode && (p.barcode === `0${c}` || `0${p.barcode}` === c)) ??
    // A Vallejo barcode we don't have yet (new label): the product code is inside it.
    (vallejo ? list.find((p) => !p.custom && digitsOf(p.ref) === vallejo) : undefined) ??
    // A product code typed instead of a barcode (70.740 / 70740 / T04001).
    list.find((p) => p.ref && digitsOf(p.ref) === digitsOf(c)) ??
    null
  );
}

function ensureRow(id: string) {
  const now = nowIso();
  run("INSERT OR IGNORE INTO products (id, custom, created_at, updated_at) VALUES (?, 0, ?, ?)", id, now, now);
}

export type ProductUpdate = Partial<{
  name: string;
  brand: string;
  category: string;
  vol: string | null;
  ref: string | null;
  barcode: string | null;
  description: string | null;
  image: string | null;
  cost: number | null;
  price: number | null;
  compareAt: number | null;
  hidden: boolean;
  backorder: 0 | 1 | null;
}>;

const COLUMN: Record<keyof ProductUpdate, string> = {
  name: "name",
  brand: "brand",
  category: "category",
  vol: "vol",
  ref: "ref",
  barcode: "barcode",
  description: "description",
  image: "image",
  cost: "cost",
  price: "price",
  compareAt: "compare_at",
  hidden: "hidden",
  backorder: "backorder",
};

export function updateProduct(id: string, update: ProductUpdate) {
  const entries = Object.entries(update).filter(([, v]) => v !== undefined) as [keyof ProductUpdate, unknown][];
  if (!entries.length) return;
  tx(() => {
    ensureRow(id);
    for (const [key, value] of entries) {
      const v = typeof value === "boolean" ? (value ? 1 : 0) : (value as string | number | null);
      run(`UPDATE products SET ${COLUMN[key]} = ?, updated_at = ? WHERE id = ?`, v, nowIso(), id);
    }
  });
}

const slugPart = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 40);

export function createCustomProduct(input: {
  name: string;
  brand: string;
  category: string;
  vol: string | null;
  ref: string | null;
  barcode: string | null;
  description: string | null;
  image: string | null;
  cost: number | null;
  price: number;
  compareAt: number | null;
  stock: number | null;
  backorder: 0 | 1 | null;
}): string {
  const id = `c-${slugPart(input.name) || "item"}-${randomBytes(3).toString("hex")}`;
  const now = nowIso();
  tx(() => {
    run(
      `INSERT INTO products (id, custom, name, brand, category, vol, ref, barcode, description, image, cost, price, compare_at, stock, backorder, hidden, created_at, updated_at)
       VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      id,
      input.name,
      input.brand,
      input.category,
      input.vol,
      input.ref,
      input.barcode,
      input.description,
      input.image,
      input.cost,
      input.price,
      input.compareAt,
      input.stock,
      input.backorder,
      now,
      now,
    );
    if (input.stock !== null && input.stock !== 0) {
      run(
        "INSERT INTO stock_moves (product_id, delta, stock_after, reason, note, created_at) VALUES (?, ?, ?, 'receive', ?, ?)",
        id,
        input.stock,
        input.stock,
        "საწყისი მარაგი",
        now,
      );
    }
  });
  return id;
}

export type StockReason = "receive" | "sale" | "adjust" | "return" | "cancel" | "count";

/** Changes stock by delta (turns tracking on for untracked products). Returns the new stock. */
export function adjustStock(id: string, delta: number, reason: StockReason, opts: { note?: string; orderId?: string } = {}): number {
  return tx(() => {
    ensureRow(id);
    const cur = one<{ stock: number | null }>("SELECT stock FROM products WHERE id = ?", id)?.stock ?? 0;
    const next = cur + delta;
    run("UPDATE products SET stock = ?, updated_at = ? WHERE id = ?", next, nowIso(), id);
    run(
      "INSERT INTO stock_moves (product_id, delta, stock_after, reason, order_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      id,
      delta,
      next,
      reason,
      opts.orderId ?? null,
      opts.note ?? null,
      nowIso(),
    );
    return next;
  });
}

/** Sets an exact stock count (stocktake). null turns tracking off ("always available"). */
export function setStock(id: string, value: number | null, note?: string) {
  tx(() => {
    ensureRow(id);
    const cur = one<{ stock: number | null }>("SELECT stock FROM products WHERE id = ?", id)?.stock ?? null;
    run("UPDATE products SET stock = ?, updated_at = ? WHERE id = ?", value, nowIso(), id);
    if (value !== null && value !== cur) {
      run(
        "INSERT INTO stock_moves (product_id, delta, stock_after, reason, note, created_at) VALUES (?, ?, ?, 'count', ?, ?)",
        id,
        value - (cur ?? 0),
        value,
        note ?? null,
        nowIso(),
      );
    }
  });
}

export function deleteCustomProduct(id: string): "deleted" | "hidden" | "missing" {
  const row = one<ProductRow>("SELECT * FROM products WHERE id = ? AND custom = 1", id);
  if (!row) return "missing";
  const sold = one<{ n: number }>("SELECT COUNT(*) AS n FROM order_items WHERE product_id = ?", id)?.n ?? 0;
  if (sold > 0) {
    run("UPDATE products SET hidden = 1, updated_at = ? WHERE id = ?", nowIso(), id);
    return "hidden";
  }
  run("DELETE FROM products WHERE id = ?", id);
  return "deleted";
}

/** Goods receipt: adds several products to stock at once (one transaction). Returns the new counts. */
export function receiveStock(items: { id: string; qty: number }[], note?: string): { id: string; stock: number }[] {
  return tx(() =>
    items
      .filter((it) => Number.isInteger(it.qty) && it.qty > 0 && it.qty <= 10000)
      .map((it) => ({ id: it.id, stock: adjustStock(it.id, it.qty, "receive", { note: note || "მიღება სკანერით" }) })),
  );
}

export type WaitingOrder = { order_id: string; product_id: string; qty: number; customer_name: string | null; created_at: string; status: string };

/** Paid online orders still waiting for products that were sold "to order". */
export function waitingOrders(productIds?: string[]): WaitingOrder[] {
  const rows = all<WaitingOrder>(
    `SELECT oi.order_id, oi.product_id, oi.backorder AS qty, o.customer_name, o.created_at, o.status
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE oi.backorder > 0 AND o.status = 'paid' ORDER BY o.created_at`,
  ).map((r) => ({ ...r })); // plain objects: these are sent to the browser (scanner)
  return productIds ? rows.filter((r) => productIds.includes(r.product_id)) : rows;
}

/** What to order from the supplier: every product with units sold but not on the shelf (stock below zero). */
export function purchaseList() {
  const waiting = waitingOrders();
  return adminCatalog()
    .filter((p) => p.stock !== null && p.stock < 0)
    .map((p) => ({ product: p, qty: -(p.stock ?? 0), orders: waiting.filter((w) => w.product_id === p.id) }))
    .sort((a, b) => a.product.ref.localeCompare(b.product.ref, undefined, { numeric: true }));
}

export type StockMove = { id: number; delta: number; stock_after: number | null; reason: StockReason; order_id: string | null; note: string | null; created_at: string };

export const stockMoves = (id: string, limit = 30) =>
  all<StockMove>("SELECT id, delta, stock_after, reason, order_id, note, created_at FROM stock_moves WHERE product_id = ? ORDER BY id DESC LIMIT ?", id, limit);

/** Units sold per product (paid/shipped/completed orders) since a date. */
export function unitsSold(sinceIso: string): Map<string, number> {
  const rows = all<{ product_id: string; n: number }>(
    `SELECT oi.product_id, SUM(oi.qty) AS n FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.status IN ('paid','shipped','completed') AND o.created_at >= ? GROUP BY oi.product_id`,
    sinceIso,
  );
  return new Map(rows.map((r) => [r.product_id, Number(r.n)]));
}

export const currentRate = () => getPricing().eurToGel;

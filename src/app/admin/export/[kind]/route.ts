import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { categories, lines } from "@/config/market-taxonomy";
import { isAdmin } from "@/lib/admin/auth";
import { CHANNEL_LABEL, ORDER_STATUS_LABEL, paymentLabel } from "@/lib/admin/format";
import { all, dataDir, db } from "@/lib/server/db";
import { adminCatalog, purchaseList } from "@/lib/server/products";
import { customers, type OrderRow } from "@/lib/server/sales";

export const runtime = "nodejs";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV with a BOM so Excel opens Georgian text correctly. */
function csv(name: string, header: string[], rows: unknown[][]) {
  const body = [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  return new Response(`﻿${body}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="pijilo-${name}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}

const local = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 4 * 3600_000).toISOString().replace("T", " ").slice(0, 16) : "");
const catName = (id: string | null) => categories.find((c) => c.id === id)?.name.ka ?? (id ? "სხვა" : "");

export async function GET(_request: Request, { params }: { params: Promise<{ kind: string }> }) {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  const { kind } = await params;

  if (kind === "orders") {
    const rows = all<OrderRow & { units: number }>("SELECT o.*, (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) AS units FROM orders o ORDER BY o.created_at DESC");
    return csv(
      "orders",
      ["ნომერი", "თარიღი", "არხი", "სტატუსი", "სახელი", "ტელეფონი", "ელფოსტა", "ქალაქი", "მისამართი", "ცალი", "პროდუქცია", "მიწოდება", "ფასდაკლება", "სულ", "თვითღირებულება", "გადახდა", "ტესტი"],
      rows.map((o) => [
        o.id,
        local(o.created_at),
        CHANNEL_LABEL[o.channel] ?? o.channel,
        ORDER_STATUS_LABEL[o.status] ?? o.status,
        o.customer_name,
        o.phone,
        o.email,
        o.city,
        o.address,
        o.units,
        o.subtotal,
        o.shipping,
        o.discount,
        o.total,
        o.cost,
        paymentLabel(o.payment_method, o.channel),
        o.test ? "კი" : "",
      ]),
    );
  }

  if (kind === "sales") {
    const rows = all<{ created_at: string; id: string; channel: string; status: string; product_id: string; name: string; ref: string | null; category: string | null; qty: number; price: number; cost: number }>(
      `SELECT o.created_at, o.id, o.channel, o.status, oi.product_id, oi.name, oi.ref, oi.category, oi.qty, oi.price, oi.cost
       FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.status IN ('paid','shipped','completed') ORDER BY o.created_at DESC`,
    );
    return csv(
      "sales",
      ["თარიღი", "შეკვეთა", "არხი", "პროდუქტი", "კოდი", "კატეგორია", "ცალი", "ფასი", "ჯამი", "თვითღირებულება", "მოგება"],
      rows.map((r) => [local(r.created_at), r.id, CHANNEL_LABEL[r.channel] ?? r.channel, r.name, r.ref, catName(r.category), r.qty, r.price, r.qty * r.price, r.qty * r.cost, r.qty * (r.price - r.cost)]),
    );
  }

  if (kind === "products") {
    const list = adminCatalog();
    return csv(
      "products",
      ["ID", "სახელი", "ბრენდი", "კოდი", "შტრიხკოდი", "მოცულობა", "კატეგორია", "ფასი", "ძველი ფასი", "თვითღირებულება", "მარაგი", "შესაკვეთი", "შეკვეთით გაყიდვა", "დამალული", "ჩემი"],
      list.map((p) => [
        p.id,
        p.name,
        p.brand,
        p.ref,
        p.barcode,
        p.vol,
        catName(p.category),
        p.price,
        p.compareAt,
        p.cost,
        Math.max(0, p.stock ?? 0),
        p.stock !== null && p.stock < 0 ? -p.stock : "",
        p.preorder ? "კი" : "არა",
        p.hidden ? "კი" : "",
        p.custom ? "კი" : "",
      ]),
    );
  }

  if (kind === "purchase") {
    // Supplier order: products sold "to order" that are not on the shelf yet.
    return csv(
      "purchase",
      ["კოდი", "შტრიხკოდი", "სახელი", "ბრენდი", "სერია", "მოცულობა", "რაოდენობა", "ფასი €", "ჯამი €", "თვითღირებულება ₾", "შეკვეთები"],
      purchaseList().map(({ product: p, qty, orders }) => [
        p.ref,
        p.barcode,
        p.name,
        p.brand,
        lines[p.line]?.name.en ?? "",
        p.vol,
        qty,
        p.custom ? "" : p.unitEur,
        p.custom ? "" : Math.round(p.unitEur * qty * 100) / 100,
        p.custom ? Math.round(p.cost * qty * 100) / 100 : "",
        orders.map((o) => o.order_id).join(" "),
      ]),
    );
  }

  if (kind === "customers") {
    return csv(
      "customers",
      ["სახელი", "ტელეფონი", "ელფოსტა", "შეკვეთები", "დახარჯული", "ბოლო შეკვეთა"],
      customers(5000).map((c) => [c.name, c.phone, c.email, c.orders, c.spent, local(c.last)]),
    );
  }

  if (kind === "backup") {
    const tmp = path.join(/* turbopackIgnore: true */ dataDir, `backup-${Date.now()}.db`);
    db().exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const data = await readFile(tmp);
    await rm(tmp, { force: true });
    return new Response(new Uint8Array(data), {
      headers: {
        "content-type": "application/vnd.sqlite3",
        "content-disposition": `attachment; filename="pijilo-backup-${new Date().toISOString().slice(0, 10)}.db"`,
        "cache-control": "no-store",
      },
    });
  }

  return new Response("Not found", { status: 404 });
}

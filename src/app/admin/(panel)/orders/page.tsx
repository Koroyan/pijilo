import type { Metadata } from "next";
import Link from "next/link";
import { Download, Receipt, Search, ShoppingCart } from "lucide-react";
import { CHANNEL_LABEL, fmtDateTime, gel, ORDER_STATUS_LABEL, ORDER_STATUS_TONE, paymentLabel } from "@/lib/admin/format";
import { listOrders, orderCounts } from "@/lib/server/sales";
import { Badge, Empty, FilterTabs, PageHeader, Pager } from "@/components/admin/ui";

export const metadata: Metadata = { title: "შეკვეთები" };

const PER = 30;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const status = sp.status ?? "all";
  const channel = sp.channel ?? "all";
  const q = sp.q ?? "";
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, total } = listOrders({ status, channel, q, limit: PER, offset: (page - 1) * PER });
  const counts = orderCounts();
  const all = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);

  const link = (patch: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const merged = { status, channel, q, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v && v !== "all" && !(k === "page" && String(v) === "1")) p.set(k, String(v));
    const s = p.toString();
    return `/admin/orders${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="შეკვეთები"
        subtitle={`სულ ${all} · საიტიდან და მაღაზიიდან`}
        actions={
          <>
            <a href="/admin/export/orders" className="a-btn-ghost">
              <Download className="size-4" />
              Excel (CSV)
            </a>
            <Link href="/admin/scan?mode=sell" className="a-btn-primary">
              <ShoppingCart className="size-4" />
              ახალი გაყიდვა
            </Link>
          </>
        }
      />

      <FilterTabs
        active={status}
        items={[
          { key: "all", label: "ყველა", href: link({ status: "all", page: 1 }), count: all },
          { key: "paid", label: "გასაგზავნი", href: link({ status: "paid", page: 1 }), count: counts.paid },
          { key: "pending", label: "ელოდება გადახდას", href: link({ status: "pending", page: 1 }), count: counts.pending },
          { key: "shipped", label: "გაგზავნილი", href: link({ status: "shipped", page: 1 }), count: counts.shipped },
          { key: "completed", label: "დასრულებული", href: link({ status: "completed", page: 1 }), count: counts.completed },
          { key: "cancelled", label: "გაუქმებული", href: link({ status: "cancelled", page: 1 }), count: counts.cancelled },
          { key: "refunded", label: "დაბრუნებული", href: link({ status: "refunded", page: 1 }), count: counts.refunded },
        ]}
      />

      <form className="mb-4 flex flex-wrap gap-2" action="/admin/orders">
        {status !== "all" && <input type="hidden" name="status" value={status} />}
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input name="q" defaultValue={q} placeholder="ნომერი, სახელი, ტელეფონი…" className="a-input pl-10" />
        </div>
        <select name="channel" defaultValue={channel} className="a-input w-auto">
          <option value="all">ყველა არხი</option>
          <option value="online">საიტი</option>
          <option value="store">მაღაზია</option>
        </select>
        <button type="submit" className="a-btn-dark">
          ძებნა
        </button>
      </form>

      <div className="a-card overflow-hidden">
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((o) => (
              <li key={o.id}>
                <Link href={`/admin/orders/${encodeURIComponent(o.id)}`} className="grid gap-1 px-4 py-3.5 hover:bg-canvas/60 sm:grid-cols-[1.3fr_1fr_auto] sm:items-center sm:gap-4 sm:px-5">
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[14px] font-bold text-ink">{o.customer_name || (o.channel === "store" ? "მაღაზიის გაყიდვა" : "—")}</span>
                      <Badge tone={ORDER_STATUS_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                      {o.test ? <Badge tone="amber">ტესტი</Badge> : null}
                      {o.status === "paid" && Number(o.waiting) > 0 ? <Badge tone="amber">შეკვეთით</Badge> : null}
                    </span>
                    <span className="nums mt-0.5 block text-[12.5px] text-muted">
                      {o.id} · {fmtDateTime(o.created_at)}
                    </span>
                  </span>
                  <span className="nums text-[12.5px] text-muted">
                    {CHANNEL_LABEL[o.channel]} · {paymentLabel(o.payment_method, o.channel)} · {o.units ?? 0} ც.
                    {o.phone ? ` · ${o.phone}` : ""}
                  </span>
                  <span className="nums text-[15px] font-bold sm:text-right">{gel(o.total)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            icon={<Receipt className="size-5" />}
            title={q || status !== "all" ? "ვერაფერი მოიძებნა" : "შეკვეთები ჯერ არ არის"}
            text={q || status !== "all" ? "სცადე სხვა ფილტრი." : "როცა ვინმე იყიდის საიტზე ან მაღაზიაში გაყიდი სკანერით, აქ გამოჩნდება."}
          />
        )}
      </div>
      <Pager page={page} pages={Math.ceil(total / PER)} href={(p) => link({ page: p })} />
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { categories } from "@/config/market-taxonomy";
import { CHANNEL_LABEL, fmtDay, gel, num, paymentLabel } from "@/lib/admin/format";
import { adminCatalog, unitsSold } from "@/lib/server/products";
import { byCategory, byChannel, dailySeries, startOfDayIso, summary, topProducts } from "@/lib/server/sales";
import { Bars, BarChart, Card, Empty, FilterTabs, PageHeader, Stat } from "@/components/admin/ui";

export const metadata: Metadata = { title: "სტატისტიკა" };

const RANGES = { "7": 7, "30": 30, "90": 90, "365": 365 } as const;

export default async function StatsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const key = (sp.range && sp.range in RANGES ? sp.range : "30") as keyof typeof RANGES;
  const days = RANGES[key];
  const since = startOfDayIso(days - 1);
  const s = summary(since);
  const prev = summary(startOfDayIso(days * 2 - 1), since);
  const daily = dailySeries(days);
  const top = topProducts(since, 15);
  const cats = byCategory(since);
  const channels = byChannel(since);

  // Long ranges: weekly bars.
  const chart =
    days > 90
      ? Array.from({ length: Math.ceil(daily.length / 7) }, (_, i) => {
          const chunk = daily.slice(i * 7, i * 7 + 7);
          return { label: fmtDay(chunk[0].day), a: chunk.reduce((x, d) => x + d.online, 0), b: chunk.reduce((x, d) => x + d.store, 0) };
        }).map((d) => ({ ...d, title: `${d.label} კვირა — ${gel(d.a + d.b)}` }))
      : daily.map((d) => ({ label: fmtDay(d.day), a: d.online, b: d.store, title: `${fmtDay(d.day)} — ${gel(d.online + d.store)} · ${d.orders} გაყიდვა` }));

  // Inventory value + slow movers (tracked stock that did not sell in the period).
  const products = adminCatalog();
  const tracked = products.filter((p) => p.stock !== null && p.stock > 0);
  const stockCost = tracked.reduce((x, p) => x + p.cost * (p.stock ?? 0), 0);
  const stockRetail = tracked.reduce((x, p) => x + p.price * (p.stock ?? 0), 0);
  const sold = unitsSold(since);
  const slow = tracked
    .filter((p) => !sold.has(p.id))
    .sort((a, b) => b.cost * (b.stock ?? 0) - a.cost * (a.stock ?? 0))
    .slice(0, 8);

  const delta = (a: number, b: number) => (b > 0 ? `${a >= b ? "▲" : "▼"} ${Math.abs(Math.round(((a - b) / b) * 100))}% წინა პერიოდთან` : undefined);
  const margin = s.revenue - s.shipping > 0 ? Math.round((s.profit / (s.revenue - s.shipping)) * 100) : 0;

  return (
    <>
      <PageHeader
        title="სტატისტიკა"
        subtitle="გაყიდვები საიტიდან და მაღაზიიდან (გადახდილი, გაგზავნილი, დასრულებული)"
        actions={
          <>
            <a href="/admin/export/sales" className="a-btn-ghost">
              <Download className="size-4" />
              გაყიდვები CSV
            </a>
            <a href="/admin/export/orders" className="a-btn-ghost">
              <Download className="size-4" />
              შეკვეთები CSV
            </a>
          </>
        }
      />
      <FilterTabs
        active={key}
        items={[
          { key: "7", label: "7 დღე", href: "/admin/stats?range=7" },
          { key: "30", label: "30 დღე", href: "/admin/stats?range=30" },
          { key: "90", label: "90 დღე", href: "/admin/stats?range=90" },
          { key: "365", label: "წელი", href: "/admin/stats?range=365" },
        ]}
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <Stat tone="brand" label="შემოსავალი" value={gel(s.revenue)} hint={delta(s.revenue, prev.revenue)} />
        <Stat label="გაყიდვები" value={num(s.orders)} hint={`${num(s.units)} ცალი`} />
        <Stat label="საშუალო ჩეკი" value={gel(s.aov)} hint={delta(s.aov, prev.aov)} />
        <Stat label="მოგება" value={gel(s.profit)} hint={`მარჟა ${margin}% · მიწოდების გარეშე`} />
      </div>

      <Card
        className="mt-3"
        title="დინამიკა"
        action={
          <span className="flex items-center gap-3 text-[12px] text-muted">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-brand" />
              საიტი
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-sun" />
              მაღაზია
            </span>
          </span>
        }
      >
        <BarChart data={chart} />
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card title="კატეგორიების მიხედვით">
          {cats.length ? (
            <Bars rows={cats.map((c) => ({ label: categories.find((x) => x.id === c.category)?.name.ka ?? "სხვა", value: c.revenue, display: `${gel(c.revenue)} · ${num(c.units)} ც.` }))} />
          ) : (
            <Empty title="მონაცემი ჯერ არ არის" />
          )}
        </Card>
        <Card title="არხი და გადახდა">
          {channels.length ? (
            <Bars
              rows={channels.map((c) => ({
                label: `${CHANNEL_LABEL[c.channel] ?? c.channel} · ${paymentLabel(c.payment_method, c.channel)}`,
                value: c.revenue,
                display: `${gel(c.revenue)} · ${c.orders}`,
              }))}
            />
          ) : (
            <Empty title="მონაცემი ჯერ არ არის" />
          )}
        </Card>
      </div>

      <Card className="mt-3" title="ყველაზე გაყიდვადი" pad={false}>
        {top.length ? (
          <div className="overflow-x-auto">
            <table className="nums w-full min-w-[560px] text-[13.5px]">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-muted">
                  <th className="px-4 py-2.5 font-semibold sm:px-5">#</th>
                  <th className="px-2 py-2.5 font-semibold">პროდუქტი</th>
                  <th className="px-2 py-2.5 text-right font-semibold">ცალი</th>
                  <th className="px-2 py-2.5 text-right font-semibold">შემოსავალი</th>
                  <th className="px-4 py-2.5 text-right font-semibold sm:px-5">მოგება</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {top.map((t, i) => (
                  <tr key={t.product_id}>
                    <td className="px-4 py-2.5 text-muted sm:px-5">{i + 1}</td>
                    <td className="px-2 py-2.5">
                      <Link href={`/admin/products/${encodeURIComponent(t.product_id)}`} className="font-semibold hover:underline">
                        {t.name}
                      </Link>
                      <span className="block text-[12px] text-muted">{t.ref}</span>
                    </td>
                    <td className="px-2 py-2.5 text-right">{num(t.units)}</td>
                    <td className="px-2 py-2.5 text-right font-semibold">{gel(t.revenue)}</td>
                    <td className={`px-4 py-2.5 text-right sm:px-5 ${t.profit >= 0 ? "text-good" : "text-bad"}`}>{gel(t.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="ამ პერიოდში გაყიდვა არ არის" />
        )}
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card title="საწყობის ღირებულება">
          <dl className="nums grid grid-cols-2 gap-3 text-[14px]">
            <div className="rounded-xl bg-canvas p-3">
              <dt className="text-[12px] text-muted">თვითღირებულებით</dt>
              <dd className="text-[20px] font-bold">{gel(stockCost)}</dd>
            </div>
            <div className="rounded-xl bg-canvas p-3">
              <dt className="text-[12px] text-muted">გასაყიდი ფასით</dt>
              <dd className="text-[20px] font-bold">{gel(stockRetail)}</dd>
            </div>
          </dl>
          <p className="a-hint mt-3">მხოლოდ პროდუქტები, რომლებსაც მარაგი აქვთ მითითებული ({tracked.length}).</p>
        </Card>
        <Card title="ნელა იყიდება (ამ პერიოდში არ გაყიდულა)" pad={false}>
          {slow.length ? (
            <ul className="divide-y divide-line">
              {slow.map((p) => (
                <li key={p.id}>
                  <Link href={`/admin/products/${encodeURIComponent(p.id)}`} className="flex items-center gap-3 px-4 py-2.5 text-[13.5px] hover:bg-canvas/60 sm:px-5">
                    <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                    <span className="nums text-muted">
                      {p.stock} ც. · {gel(p.cost * (p.stock ?? 0))}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-6 text-[13.5px] text-muted">ასეთი პროდუქტი არ არის.</p>
          )}
        </Card>
      </div>
    </>
  );
}

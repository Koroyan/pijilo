import type { Metadata } from "next";
import Link from "next/link";
import { Download, Eye, Search, SearchX, ShieldCheck, ShoppingCart, Sparkles, Truck } from "lucide-react";
import { categories, colorFamilies, lines } from "@/config/market-taxonomy";
import { fmtDay, gel, num } from "@/lib/admin/format";
import {
  dailyViews,
  demandScore,
  funnelTotals,
  missedSearches,
  paidOnlineOrders,
  productInterest,
  salesByProduct,
  searchCount,
  suggestedQty,
  topSearches,
} from "@/lib/server/insights";
import { adminCatalog, type AdminProduct } from "@/lib/server/products";
import { getSettings } from "@/lib/server/settings";
import { ProductVisual } from "@/components/market/ProductVisual";
import { Badge, BarChart, Card, Empty, FilterTabs, PageHeader, Stat } from "@/components/admin/ui";

export const metadata: Metadata = { title: "ანალიტიკა" };

const PERIODS = [
  { days: 7, label: "7 დღე" },
  { days: 30, label: "30 დღე" },
  { days: 90, label: "90 დღე" },
  { days: 365, label: "წელი" },
];
const SORTS = { demand: "მოთხოვნით", views: "ნახვით", carts: "კალათით", sold: "გაყიდვით" } as const;
type SortKey = keyof typeof SORTS;

type Row = { p: AdminProduct; views: number; carts: number; sold: number; revenue: number; score: number };
type Group = { key: string; label: string; swatch?: string; views: number; carts: number; sold: number; score: number };

const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");

function groupBy(rows: Row[], key: (r: Row) => string | null, label: (k: string) => string, swatch?: (k: string) => string | undefined): Group[] {
  const map = new Map<string, Group>();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    const g = map.get(k) ?? { key: k, label: label(k), swatch: swatch?.(k), views: 0, carts: 0, sold: 0, score: 0 };
    g.views += r.views;
    g.carts += r.carts;
    g.sold += r.sold;
    g.score += r.score;
    map.set(k, g);
  }
  return [...map.values()].sort((a, b) => b.score - a.score);
}

/** Demand: what visitors open, add to the cart, search for and buy — and what to order from Vallejo next. */
export default async function InsightsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const days = PERIODS.some((p) => p.days === Number(sp.days)) ? Number(sp.days) : 30;
  const sort: SortKey = typeof sp.sort === "string" && sp.sort in SORTS ? (sp.sort as SortKey) : "demand";

  const interest = productInterest(days);
  const sales = salesByProduct(days);
  const low = getSettings().lowStock;
  const rows: Row[] = adminCatalog()
    .map((p) => {
      const i = interest.get(p.id) ?? { views: 0, carts: 0 };
      const s = sales.get(p.id) ?? { units: 0, revenue: 0 };
      const r = { views: i.views, carts: i.carts, sold: s.units };
      return { p, ...r, revenue: s.revenue, score: demandScore(r) };
    })
    .filter((r) => r.score > 0);

  const totals = rows.reduce((t, r) => ({ views: t.views + r.views, carts: t.carts + r.carts, sold: t.sold + r.sold, revenue: t.revenue + r.revenue }), { views: 0, carts: 0, sold: 0, revenue: 0 });
  const searches = searchCount(days);
  const searchTop = topSearches(days, 30);
  const missed = missedSearches(days, 25);
  const funnel = funnelTotals(days);
  const paid = paidOnlineOrders(days);
  const chart = dailyViews(days);

  const ranked = [...rows].sort((a, b) => (sort === "demand" ? b.score - a.score : b[sort] - a[sort]) || b.score - a.score).slice(0, 40);
  const toOrder = rows
    .filter((r) => !r.p.custom && (r.p.stock ?? 0) <= low)
    .map((r) => ({ ...r, qty: suggestedQty(r.p.stock, r) }))
    .filter((r) => r.qty > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 30);

  const byColor = groupBy(
    rows,
    (r) => r.p.family,
    (k) => colorFamilies.find((c) => c.id === k)?.name.ka ?? k,
    (k) => colorFamilies.find((c) => c.id === k)?.swatch,
  ).slice(0, 14);
  const byLine = groupBy(rows, (r) => (r.p.custom ? null : r.p.line), (k) => lines[k]?.name.ka ?? k).slice(0, 12);
  const byCategory = groupBy(rows, (r) => r.p.category, (k) => categories.find((c) => c.id === k)?.name.ka ?? k).slice(0, 12);

  const href = (patch: { days?: number; sort?: SortKey }) => {
    const q = new URLSearchParams({ days: String(patch.days ?? days) });
    const s = patch.sort ?? sort;
    if (s !== "demand") q.set("sort", s);
    return `/admin/insights?${q}`;
  };
  const empty = rows.length === 0 && searches === 0;

  const steps = [
    { label: "მარკეტი გახსნეს", value: funnel.market },
    { label: "პროდუქტი ნახეს", value: funnel.product },
    { label: "კალათაში ჩადეს", value: funnel.cart },
    { label: "გადახდის გვერდი", value: funnel.checkout },
    { label: "გადახდა დაიწყეს", value: funnel.pay },
    { label: "გადაიხადეს", value: paid },
  ];
  const stepMax = Math.max(1, ...steps.map((s) => s.value));

  return (
    <>
      <PageHeader
        title="ანალიტიკა"
        subtitle="რას ათვალიერებენ, ეძებენ და ყიდულობენ მარკეტში — რომ იცოდე, რა შეუკვეთო Vallejo-ს."
        actions={
          <a href={`/admin/export/demand?days=${days}`} className="a-btn-ghost">
            <Download className="size-4" />
            შესაკვეთი სია (CSV)
          </a>
        }
      />
      <FilterTabs items={PERIODS.map((p) => ({ key: String(p.days), label: p.label, href: href({ days: p.days }) }))} active={String(days)} />

      {empty ? (
        <div className="a-card">
          <Empty
            icon={<Sparkles className="size-5" />}
            title="სტატისტიკა ახლა იწყება"
            text="როგორც კი მყიდველები მარკეტს დაათვალიერებენ — პროდუქტის გახსნა, კალათაში დამატება, ძიება — აქ გამოჩნდება ყველაზე მოთხოვნადი პროდუქტები, ფერები, სერიები და ძიების სიტყვები."
          />
        </div>
      ) : (
        <>
          {totals.views === 0 && searches === 0 && (
            <div className="mb-3 flex gap-3 rounded-2xl bg-brand-soft/70 p-4 text-[13.5px] leading-relaxed text-ink ring-1 ring-brand/20">
              <Eye className="mt-0.5 size-5 shrink-0 text-brand" />
              <p>
                <b>ნახვები და ძიებები ჯერ არ არის.</b> ითვლება მხოლოდ მყიდველების მოქმედება — შენი დათვალიერება, როცა ამ ბრაუზერში ადმინში ხარ შესული,
                არ ითვლება (რომ სტატისტიკა არ გააფუჭოს). შესამოწმებლად გახსენი მარკეტი <b>ინკოგნიტო ფანჯარაში</b> (Ctrl+Shift+N) ან ტელეფონზე, ნახე
                რამდენიმე პროდუქტი, მოძებნე რამე, დაამატე კალათაში — და ეს გვერდი განაახლე. გაყიდვები (✓) შეკვეთებიდან ითვლება, ამიტომ ისინი უკვე ჩანს.
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            <Stat tone="brand" icon={<Eye className="size-4" />} label="პროდუქტის ნახვა" value={num(totals.views)} hint={`${num(rows.filter((r) => r.views).length)} სხვადასხვა პროდუქტი`} />
            <Stat icon={<ShoppingCart className="size-4" />} label="კალათაში დამატება" value={num(totals.carts)} hint={`${pct(funnel.cart, funnel.product)} ნახვიდან`} />
            <Stat icon={<Search className="size-4" />} label="ძიება" value={num(searches)} hint={missed.length ? `${num(missed.reduce((s, m) => s + m.count, 0))} — ვერ იპოვეს` : "ყველაფერი მოიძებნა"} />
            <Stat icon={<Truck className="size-4" />} label="გაყიდული ცალი" value={num(totals.sold)} hint={`${gel(totals.revenue)} · საიტი + მაღაზია`} />
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-[1.25fr_1fr]">
            <Card title="რა შევუკვეთო Vallejo-ს" action={<span className="text-[12px] text-muted">მოთხოვნადი და მარაგში ცოტაა / არ არის</span>} pad={false}>
              {toOrder.length ? (
                <ul className="divide-y divide-line">
                  {toOrder.map((r) => (
                    <li key={r.p.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                      <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#f4f0eb] p-1">
                        <ProductVisual product={r.p} size="thumb" />
                      </span>
                      <Link href={`/admin/products/${encodeURIComponent(r.p.id)}`} className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-bold text-ink">{r.p.name}</span>
                        <span className="nums block truncate text-[12px] text-muted">
                          {r.p.ref}
                          {r.p.vol ? ` · ${r.p.vol}` : ""} · 👁 {r.views} · 🛒 {r.carts} · ✓ {r.sold}
                        </span>
                      </Link>
                      <span className="shrink-0 text-right">
                        <span className="nums block text-[17px] font-bold leading-none">× {r.qty}</span>
                        <span className="mt-1 block">
                          {(r.p.stock ?? 0) < 0 ? (
                            <Badge tone="amber">{-(r.p.stock ?? 0)} ც. გაყიდულია</Badge>
                          ) : (r.p.stock ?? 0) === 0 ? (
                            <Badge tone="red">არ არის</Badge>
                          ) : (
                            <Badge tone="amber">{r.p.stock} ც.</Badge>
                          )}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty icon={<Truck className="size-5" />} title="ჯერ შესაკვეთი არაფერია" text="აქ გამოჩნდება პროდუქტები, რომლებსაც ხშირად ნახულობენ ან ყიდულობენ, მარაგში კი ცოტაა ან არ არის." />
              )}
              <p className="border-t border-line px-4 py-2.5 text-[12px] text-muted sm:px-5">
                რაოდენობა = უკვე გაყიდული შეკვეთით + მოსალოდნელი მოთხოვნა (გაყიდვა, კალათის ნახევარი, ხშირად ნახვადს — 1) − თაროზე არსებული.
              </p>
            </Card>

            <Card title="მყიდველის გზა">
              <ul className="space-y-2.5">
                {steps.map((s, i) => (
                  <li key={s.label}>
                    <div className="flex items-baseline justify-between gap-3 text-[13px]">
                      <span className="font-semibold text-ink">{s.label}</span>
                      <span className="nums shrink-0 text-muted">
                        <b className="text-ink">{num(s.value)}</b>
                        {/* Share of the previous step (people also land on products straight from Google — then there is no share). */}
                        {i > 0 && steps[i - 1].value > 0 && s.value <= steps[i - 1].value && ` · ${pct(s.value, steps[i - 1].value)}`}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-canvas">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(1.5, (s.value / stepMax) * 100)}%`, opacity: 1 - i * 0.11 }} />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="a-hint mt-3">პროცენტი — წინა ნაბიჯიდან რამდენი გადავიდა შემდეგზე. ყველაზე დიდი ვარდნა გაჩვენებს, სად კარგავ მყიდველს.</p>
            </Card>
          </div>

          <div className="mt-3">
            <Card
              title="ყველაზე მოთხოვნადი პროდუქტები"
              action={
                <span className="flex flex-wrap gap-1">
                  {(Object.keys(SORTS) as SortKey[]).map((k) => (
                    <Link key={k} href={href({ sort: k })} className={`a-chip min-h-8 px-2.5 text-[12px] ${k === sort ? "bg-ink text-white ring-ink" : "bg-white text-ink hover:bg-canvas"}`}>
                      {SORTS[k]}
                    </Link>
                  ))}
                </span>
              }
              pad={false}
            >
              {ranked.length ? (
                <div className="overflow-x-auto">
                  <table className="nums w-full min-w-[560px] text-[13px]">
                    <thead>
                      <tr className="border-b border-line text-left text-[12px] text-muted">
                        <th className="px-4 py-2 font-semibold sm:px-5">#</th>
                        <th className="py-2 font-semibold">პროდუქტი</th>
                        <th className="px-2 py-2 text-right font-semibold">👁 ნახვა</th>
                        <th className="px-2 py-2 text-right font-semibold">🛒 კალათა</th>
                        <th className="px-2 py-2 text-right font-semibold">✓ გაყიდული</th>
                        <th className="px-4 py-2 text-right font-semibold sm:px-5">მარაგი</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {ranked.map((r, i) => (
                        <tr key={r.p.id} className="hover:bg-canvas/60">
                          <td className="px-4 py-2 text-muted sm:px-5">{i + 1}</td>
                          <td className="max-w-0 py-2">
                            <Link href={`/admin/products/${encodeURIComponent(r.p.id)}`} className="flex min-w-0 items-center gap-2.5">
                              <span className="size-4 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: r.p.color ?? "#e7e5e4" }} />
                              <span className="min-w-0 truncate">
                                <b className="font-semibold text-ink">{r.p.name}</b> <span className="text-muted">{r.p.ref}</span>
                              </span>
                            </Link>
                          </td>
                          <td className="px-2 py-2 text-right">{r.views || "—"}</td>
                          <td className="px-2 py-2 text-right">{r.carts || "—"}</td>
                          <td className="px-2 py-2 text-right font-semibold">{r.sold || "—"}</td>
                          <td className="px-4 py-2 text-right sm:px-5">
                            {(r.p.stock ?? 0) > 0 ? <span className="text-good">{r.p.stock}</span> : <span className={(r.p.stock ?? 0) < 0 ? "text-[#a86b00]" : "text-muted"}>{r.p.stock ?? 0}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty icon={<Eye className="size-5" />} title="ჯერ მონაცემი არ არის" />
              )}
            </Card>
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <Card title="რას ეძებენ" action={<span className="text-[12px] text-muted">სიტყვა · რამდენჯერ · ნაპოვნი</span>} pad={false}>
              {searchTop.length ? (
                <ul className="divide-y divide-line">
                  {searchTop.map((s) => (
                    <li key={s.term} className="flex items-center gap-3 px-4 py-2 sm:px-5">
                      <a href={`/ka/market?q=${encodeURIComponent(s.term)}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink hover:underline">
                        {s.term}
                      </a>
                      {s.results === 0 ? <Badge tone="red">ვერ იპოვეს</Badge> : <span className="nums text-[12px] text-muted">{num(s.results)} შედეგი</span>}
                      <span className="nums w-10 text-right text-[13.5px] font-bold">{s.count}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty icon={<Search className="size-5" />} title="ჯერ არავის უძებნია" />
              )}
            </Card>

            <Card title="ეძებდნენ, მაგრამ ვერ იპოვეს" pad={false}>
              {missed.length ? (
                <>
                  <ul className="divide-y divide-line">
                    {missed.map((s) => (
                      <li key={s.term} className="flex items-center gap-3 px-4 py-2 sm:px-5">
                        <SearchX className="size-4 shrink-0 text-bad" />
                        <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">{s.term}</span>
                        <span className="nums text-[13.5px] font-bold">{s.count}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="border-t border-line px-4 py-2.5 text-[12px] text-muted sm:px-5">
                    ეს არის მოთხოვნა, რომელიც მაღაზიას ჯერ არ აქვს: ახალი პროდუქტი შენი პროდუქტების სიაში ან სიტყვა, რომელსაც ძიება ჯერ ვერ ცნობს.
                  </p>
                </>
              ) : (
                <Empty icon={<SearchX className="size-5" />} title="ყველაფერი მოიძებნა" text="როცა ვინმე იპოვის ნულ შედეგს, ის სიტყვა აქ გამოჩნდება." />
              )}
            </Card>
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            <GroupCard title="ფერების მიხედვით" groups={byColor} />
            <GroupCard title="სერიების მიხედვით" groups={byLine} />
            <GroupCard title="კატეგორიების მიხედვით" groups={byCategory} />
          </div>

          <div className="mt-3">
            <Card title={`პროდუქტის ნახვები დღეების მიხედვით · ${days} დღე`}>
              <BarChart data={chart.map((d) => ({ label: fmtDay(d.day), a: d.views, title: `${fmtDay(d.day)} — ${d.views} ნახვა · ${d.carts} კალათაში` }))} />
            </Card>
          </div>
        </>
      )}

      <p className="mt-4 flex items-start gap-2 text-[12.5px] text-muted">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" />
        ითვლება ანონიმურად: მხოლოდ დღიური რიცხვები (ნახვა, კალათა, ძიების სიტყვა) — IP მისამართები, cookie-ები და პირადი მონაცემები არ ინახება. ერთი და იგივე ადამიანის განმეორებითი ნახვა 30 წუთში ერთხელ ითვლება, ბოტები და შენი (ადმინის) დათვალიერება — არა.
      </p>
    </>
  );
}

function GroupCard({ title, groups }: { title: string; groups: Group[] }) {
  const max = Math.max(1, ...groups.map((g) => g.score));
  return (
    <Card title={title}>
      {groups.length ? (
        <ul className="space-y-3">
          {groups.map((g) => (
            <li key={g.key}>
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                  {g.swatch && <span className="size-3.5 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: g.swatch }} />}
                  <span className="truncate">{g.label}</span>
                </span>
                <span className="nums shrink-0 text-[12px] text-muted">
                  👁 {g.views} · 🛒 {g.carts} · ✓ {g.sold}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-canvas">
                <div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(2, (g.score / max) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted">ჯერ მონაცემი არ არის.</p>
      )}
    </Card>
  );
}

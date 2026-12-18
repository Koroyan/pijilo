import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Gift, Package, Plus, Receipt, ScanBarcode, ShoppingCart, TriangleAlert, TrendingUp, Truck, Wallet } from "lucide-react";
import { CHANNEL_LABEL, fmtDay, gel, num, ORDER_STATUS_LABEL, ORDER_STATUS_TONE, timeAgo } from "@/lib/admin/format";
import { adminCatalog, purchaseList } from "@/lib/server/products";
import { categoryCounts, listRequests, requestCategory, requestCounts } from "@/lib/server/requests";
import { CATEGORIES, CATEGORY } from "@/lib/order-categories";
import { dailySeries, orderCounts, recentOrders, startOfDayIso, summary, topProducts } from "@/lib/server/sales";
import { imageUsageToday } from "@/lib/server/image-model";
import { getSettings } from "@/lib/server/settings";
import { LaunchChecklist } from "@/components/admin/LaunchChecklist";
import { Badge, BarChart, Card, Empty, PageHeader, Stat } from "@/components/admin/ui";

export const metadata: Metadata = { title: "მთავარი" };

export default async function Dashboard() {
  const usage = imageUsageToday();
  const today = summary(startOfDayIso(0));
  const week = summary(startOfDayIso(6));
  const month = summary(startOfDayIso(29));
  const prevMonth = summary(startOfDayIso(59), startOfDayIso(29));
  const series = dailySeries(30);
  const top = topProducts(startOfDayIso(29), 5);
  const recent = recentOrders(6);
  const counts = orderCounts();
  const reqCounts = requestCounts();
  const perCategory = categoryCounts();
  const newRequests = listRequests({ status: "new", limit: 3 });
  const low = getSettings().lowStock;
  const toBuy = purchaseList();
  const toBuyUnits = toBuy.reduce((s, l) => s + l.qty, 0);
  const lowStock = adminCatalog()
    .filter((p) => p.stock !== null && p.stock >= 0 && p.stock <= low && !p.hidden)
    .sort((a, b) => (a.stock ?? 0) - (b.stock ?? 0))
    .slice(0, 6);

  const growth = prevMonth.revenue > 0 ? Math.round(((month.revenue - prevMonth.revenue) / prevMonth.revenue) * 100) : null;
  const toShip = counts.paid ?? 0;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tbilisi", hour: "numeric" }).format(new Date()));
  const greeting = hour < 12 ? "დილა მშვიდობისა" : hour < 18 ? "გამარჯობა" : "საღამო მშვიდობისა";

  return (
    <>
      <PageHeader
        title={`${greeting} 👋`}
        subtitle="მოკლედ — როგორ მიდის გაყიდვები"
        actions={
          <>
            <Link href="/admin/scan?mode=sell" className="a-btn-ghost">
              <ShoppingCart className="size-4" />
              გაყიდვა
            </Link>
            <Link href="/admin/products/new" className="a-btn-primary">
              <Plus className="size-4" />
              პროდუქტის დამატება
            </Link>
          </>
        }
      />

      <LaunchChecklist />

      {/* to-do strip */}
      {(toShip > 0 || (reqCounts.new ?? 0) > 0 || lowStock.length > 0 || toBuy.length > 0) && (
        <div className="mb-5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {toShip > 0 && (
            <Link href="/admin/orders?status=paid" className="a-card flex items-center gap-3 p-4 ring-brand/30 transition-colors hover:bg-brand-soft/50">
              <span className="grid size-10 place-items-center rounded-xl bg-brand text-white">
                <Receipt className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-bold text-ink">{toShip} შეკვეთა გასაგზავნი</span>
                <span className="block text-[12.5px] text-muted">გადახდილია — მოამზადე და გააგზავნე</span>
              </span>
              <ArrowUpRight className="size-4 text-muted" />
            </Link>
          )}
          {(reqCounts.new ?? 0) > 0 && (
            <Link href="/admin/requests?status=new" className="a-card flex items-center gap-3 p-4 transition-colors hover:bg-canvas">
              <span className="grid size-10 place-items-center rounded-xl bg-flame text-white">
                <Gift className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-bold text-ink">{reqCounts.new} ახალი პერსონალური შეკვეთა</span>
                <span className="block truncate text-[12.5px] text-muted">
                  {CATEGORIES.filter((c) => perCategory[c].new > 0)
                    .map((c) => `${CATEGORY[c].emoji} ${CATEGORY[c].label} ${perCategory[c].new}`)
                    .join(" · ")}
                </span>
              </span>
              <ArrowUpRight className="size-4 text-muted" />
            </Link>
          )}
          {toBuy.length > 0 && (
            <Link href="/admin/purchase" className="a-card flex items-center gap-3 p-4 transition-colors hover:bg-canvas">
              <span className="grid size-10 place-items-center rounded-xl bg-sun text-ink">
                <Truck className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-bold text-ink">მომწოდებლისგან შესაკვეთი</span>
                <span className="nums block text-[12.5px] text-muted">
                  {toBuy.length} პროდუქტი · {toBuyUnits} ც. — გაყიდულია შეკვეთით
                </span>
              </span>
              <ArrowUpRight className="size-4 text-muted" />
            </Link>
          )}
          {lowStock.length > 0 && (
            <Link href="/admin/products?filter=low" className="a-card flex items-center gap-3 p-4 transition-colors hover:bg-canvas">
              <span className="grid size-10 place-items-center rounded-xl bg-sun text-ink">
                <TriangleAlert className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-bold text-ink">მარაგი იწურება</span>
                <span className="block text-[12.5px] text-muted">{lowStock.length}+ პროდუქტი · შეუკვეთე დროულად</span>
              </span>
              <ArrowUpRight className="size-4 text-muted" />
            </Link>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <Stat tone="brand" icon={<Wallet className="size-4" />} label="დღეს" value={gel(today.revenue)} hint={`${today.orders} გაყიდვა`} />
        <Stat icon={<TrendingUp className="size-4" />} label="ბოლო 7 დღე" value={gel(week.revenue)} hint={`${week.orders} გაყიდვა · ${num(week.units)} ცალი`} />
        <Stat
          label="ბოლო 30 დღე"
          value={gel(month.revenue)}
          hint={growth === null ? `${month.orders} გაყიდვა` : `${growth >= 0 ? "▲" : "▼"} ${Math.abs(growth)}% წინა 30 დღესთან`}
        />
        <Stat label="მოგება · 30 დღე" value={gel(month.profit)} hint={`საშუალო ჩეკი ${gel(month.aov)}`} />
      </div>

      {usage.length > 0 && (
        <div className="mt-3">
          <Card title="OpenAI · დღეს">
            <div className="grid gap-3 sm:grid-cols-3">
              {usage.map(({ product, edits, measured, micros }) => (
                <div key={product} className="rounded-xl bg-canvas p-3">
                  <div className="text-sm font-semibold text-ink">{{ pijilo: "პიჭილო", pop: "PIJILO Pop", bust: "ბიუსტი" }[product]}</div>
                  <div className="nums my-1 text-lg font-bold text-ink">{measured ? "≈ $" + (micros / 1e6).toFixed(3) : "—"}</div>
                  <div className="text-xs text-muted">სურათები · {edits} · ფასი დათვლილია {measured}/{edits}</div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">
              თბილისის დროით. შეფასება ეფუძნება OpenAI-ს მიერ დაბრუნებულ ტოკენებს და Sunburst-ის სტანდარტულ ტარიფს.
              ქეშის ფასდაკლება და Tripo-ს ხარჯი გამორიცხულია. ბიუსტის თითო ხედი ცალკე ითვლება.
            </p>
          </Card>
        </div>
      )}

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <Card
          title="შემოსავალი · 30 დღე"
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
          <BarChart data={series.map((d) => ({ label: fmtDay(d.day), a: d.online, b: d.store, title: `${fmtDay(d.day)} — ${gel(d.online + d.store)} · ${d.orders} გაყიდვა` }))} />
        </Card>

        <Card title="ტოპ პროდუქტები · 30 დღე" action={<Link href="/admin/stats" className="text-[13px] font-semibold text-brand">ყველა →</Link>} pad={false}>
          {top.length ? (
            <ol className="divide-y divide-line">
              {top.map((t, i) => (
                <li key={t.product_id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <span className="nums grid size-7 shrink-0 place-items-center rounded-lg bg-canvas text-[12px] font-bold text-muted">{i + 1}</span>
                  <Link href={`/admin/products/${encodeURIComponent(t.product_id)}`} className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold text-ink">{t.name}</span>
                    <span className="nums block text-[12px] text-muted">
                      {t.ref} · {num(t.units)} ცალი
                    </span>
                  </Link>
                  <span className="nums text-[13.5px] font-bold">{gel(t.revenue)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty icon={<TrendingUp className="size-5" />} title="ჯერ გაყიდვა არ არის" text="პირველი გაყიდვის შემდეგ აქ გამოჩნდება ყველაზე პოპულარული პროდუქტები." />
          )}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <Card title="ბოლო შეკვეთები" action={<Link href="/admin/orders" className="text-[13px] font-semibold text-brand">ყველა →</Link>} pad={false}>
          {recent.length ? (
            <ul className="divide-y divide-line">
              {recent.map((o) => (
                <li key={o.id}>
                  <Link href={`/admin/orders/${encodeURIComponent(o.id)}`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas/60 sm:px-5">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[13.5px] font-semibold text-ink">{o.customer_name || CHANNEL_LABEL[o.channel]}</span>
                        <Badge tone={ORDER_STATUS_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                        {o.test ? <Badge tone="amber">ტესტი</Badge> : null}
                      </span>
                      <span className="nums mt-0.5 block text-[12px] text-muted">
                        {o.id} · {CHANNEL_LABEL[o.channel]} · {timeAgo(o.created_at)}
                      </span>
                    </span>
                    <span className="nums text-[14px] font-bold">{gel(o.total)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={<Receipt className="size-5" />} title="შეკვეთები ჯერ არ არის" text="საიტიდან შეკვეთა და მაღაზიაში გაყიდვა აქ გამოჩნდება." />
          )}
        </Card>

        <div className="space-y-3">
          <Card title="მარაგი იწურება" action={<Link href="/admin/products?filter=low" className="text-[13px] font-semibold text-brand">ყველა →</Link>} pad={false}>
            {lowStock.length ? (
              <ul className="divide-y divide-line">
                {lowStock.map((p) => (
                  <li key={p.id}>
                    <Link href={`/admin/products/${encodeURIComponent(p.id)}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-canvas/60 sm:px-5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold">{p.name}</span>
                        <span className="nums block text-[12px] text-muted">
                          {p.ref}
                          {p.vol ? ` · ${p.vol}` : ""}
                        </span>
                      </span>
                      <Badge tone={(p.stock ?? 0) <= 0 ? "red" : "amber"}>{(p.stock ?? 0) <= 0 ? "ამოიწურა" : `${p.stock} ც.`}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty icon={<Package className="size-5" />} title="ყველაფერი რიგზეა" text="აქ გამოჩნდება მარაგში არსებული პროდუქტები, რომლებიც იწურება." />
            )}
          </Card>

          {newRequests.length > 0 && (
            <Card title="ახალი პერსონალური შეკვეთები" pad={false}>
              <ul className="divide-y divide-line">
                {newRequests.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/requests/${encodeURIComponent(r.id)}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-canvas/60 sm:px-5">
                      <span className="text-[17px]" title={CATEGORY[requestCategory(r)].label} aria-hidden>
                        {CATEGORY[requestCategory(r)].emoji}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold">
                        {r.name} <span className="font-normal text-muted">· {CATEGORY[requestCategory(r)].label}</span>
                      </span>
                      <span className="text-[12px] text-muted">{timeAgo(r.created_at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Link href="/admin/scan" className="a-card flex items-center gap-3 p-4 transition-colors hover:bg-canvas">
            <span className="grid size-10 place-items-center rounded-xl bg-ink text-white">
              <ScanBarcode className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-bold">სკანერი</span>
              <span className="block text-[12.5px] text-muted">მარაგის მიღება, გაყიდვა, ახალი პროდუქტი</span>
            </span>
            <ArrowUpRight className="size-4 text-muted" />
          </Link>
        </div>
      </div>
    </>
  );
}

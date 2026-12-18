import type { Metadata } from "next";
import Link from "next/link";
import { Gift, ImageIcon, Search, ShoppingBag } from "lucide-react";
import { fmtDateTime, gel, REQUEST_STATUS_LABEL, REQUEST_STATUS_TONE } from "@/lib/admin/format";
import { CATEGORIES, CATEGORY, isCategory } from "@/lib/order-categories";
import { categoryCounts, listRequests, parseItems, parsePhotos, requestCategory, requestCounts } from "@/lib/server/requests";
import { orderCounts } from "@/lib/server/sales";
import { Badge, Empty, FilterTabs, PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "პერსონალური შეკვეთები" };

export default async function RequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const status = sp.status ?? "all";
  const category = isCategory(sp.category) ? sp.category : "all";
  const q = sp.q ?? "";
  const page = Math.max(1, Math.min(100000, Math.trunc(Number(sp.page)) || 1));
  const size = 30;
  const result = listRequests({ status, category, q, limit: size + 1, offset: (page - 1) * size });
  const rows = result.slice(0, size);
  const counts = requestCounts(category);
  const perCategory = categoryCounts();
  const all = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);
  const open = (counts.new ?? 0) + (counts.contacted ?? 0) + (counts.in_progress ?? 0);
  const everything = Object.values(perCategory).reduce((s, c) => s + c.all, 0);
  const everythingOpen = Object.values(perCategory).reduce((s, c) => s + c.open, 0);
  const market = orderCounts();
  const href = (s: string, c: string = category, n = 1) => {
    const params = new URLSearchParams();
    if (c !== "all") params.set("category", c);
    if (s !== "all") params.set("status", s);
    if (q) params.set("q", q);
    if (n > 1) params.set("page", String(n));
    return "/admin/requests" + (params.size ? "?" + params : "");
  };
  const tile = (on: boolean, empty: boolean) =>
    `flex min-w-0 items-center gap-3 rounded-2xl border px-3.5 py-3 transition ${
      on ? "border-ink bg-ink text-white" : empty ? "border-line bg-white/60 text-muted hover:bg-white" : "border-line bg-white hover:border-ink"
    }`;

  return (
    <>
      <PageHeader title="პერსონალური შეკვეთები" subtitle="ყველა შეკვეთა საიტიდან, კატეგორიებით. ღია = ახალი, დაკავშირებული ან მზადდება." />
      <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4" aria-label="კატეგორიები">
        <Link href={href(status, "all")} className={tile(category === "all", false)} aria-current={category === "all" ? "page" : undefined}>
          <span className="text-2xl" aria-hidden>
            🗂
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-bold">ყველა</span>
            <span className="nums block text-[12px] opacity-75">
              ღია {everythingOpen} · სულ {everything}
            </span>
          </span>
        </Link>
        {CATEGORIES.filter((c) => c !== "other" || perCategory.other.all > 0).map((c) => {
          const n = perCategory[c];
          return (
            <Link key={c} href={href(status, c)} className={tile(category === c, !n.all)} aria-current={category === c ? "page" : undefined}>
              <span className="text-2xl" aria-hidden>
                {CATEGORY[c].emoji}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-bold">{CATEGORY[c].label}</span>
                <span className="nums block text-[12px] opacity-75">
                  {n.all ? `ღია ${n.open} · სულ ${n.all}` : "ჯერ არ არის"}
                  {n.new > 0 && <span className={`ml-1.5 rounded-full px-1.5 font-bold ${category === c ? "bg-white/25" : "bg-blue-100 text-blue-800"}`}>{n.new} ახალი</span>}
                </span>
              </span>
            </Link>
          );
        })}
        <Link href="/admin/orders" className={tile(false, false)}>
          <ShoppingBag className="size-6 shrink-0" aria-hidden />
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-bold">Vallejo მარკეტი →</span>
            <span className="nums block text-[12px] opacity-75">
              გასაგზავნი {market.paid ?? 0} · გადასახდელი {market.pending ?? 0}
            </span>
          </span>
        </Link>
      </div>
      <FilterTabs
        active={status}
        items={[
          { key: "all", label: "ყველა", href: href("all"), count: all },
          { key: "open", label: "ღია", href: href("open"), count: open },
          { key: "new", label: "ახალი", href: href("new"), count: counts.new },
          { key: "contacted", label: "დავუკავშირდით", href: href("contacted"), count: counts.contacted },
          { key: "in_progress", label: "მზადდება", href: href("in_progress"), count: counts.in_progress },
          { key: "done", label: "დასრულებული", href: href("done"), count: counts.done },
          { key: "cancelled", label: "გაუქმებული", href: href("cancelled"), count: counts.cancelled },
        ]}
      />
      <form className="mb-4 flex gap-2" action="/admin/requests">
        {status !== "all" && <input type="hidden" name="status" value={status} />}
        {category !== "all" && <input type="hidden" name="category" value={category} />}
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input name="q" defaultValue={q} placeholder="სახელი, ტელეფონი, ნომერი…" className="a-input pl-10" />
        </div>
        <button className="a-btn-dark">ძებნა</button>
      </form>

      <div className="a-card overflow-hidden">
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((r) => {
              const items = parseItems(r);
              const photos = parsePhotos(r);
              const c = CATEGORY[requestCategory(r)];
              return (
                <li key={r.id}>
                  <Link href={`/admin/requests/${encodeURIComponent(r.id)}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-canvas/60 sm:px-5">
                    {photos[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/admin/media/${photos[0]}`} alt="" className="size-14 shrink-0 rounded-xl object-cover" loading="lazy" />
                    ) : (
                      <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-canvas text-muted">
                        <ImageIcon className="size-5" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-canvas px-2 py-0.5 text-[12px] font-semibold">
                          {c.emoji} {c.label}
                        </span>
                        <span className="truncate text-[14px] font-bold">{r.name}</span>
                        <Badge tone={REQUEST_STATUS_TONE[r.status]}>{REQUEST_STATUS_LABEL[r.status]}</Badge>
                      </span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-muted">
                        {items
                          .filter((i) => i.title !== "მიწოდება")
                          .map((i) => `${i.title} ${i.variant}${i.qty > 1 ? ` ×${i.qty}` : ""}`)
                          .join(", ")}
                      </span>
                      <span className="nums block text-[12px] text-muted">
                        {r.id} · {fmtDateTime(r.created_at)} · {photos.length} ფოტო · {r.phone}
                      </span>
                    </span>
                    <span className="nums hidden text-[14px] font-bold sm:block">
                      {r.total ? gel(r.total) : ""}
                      {r.has_quote ? (r.total ? " +" : "შეთანხმებით") : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty
            icon={<Gift className="size-5" />}
            title={category !== "all" && !q ? `${CATEGORY[category].label}: შეკვეთა ჯერ არ არის` : "შეკვეთა ვერ მოიძებნა"}
            text="სცადე სხვა სიტყვა ან შეცვალე ფილტრი."
          />
        )}
      </div>
      <nav className="mt-4 flex flex-wrap items-center gap-3 text-sm" aria-label="გვერდები">
        {(q || status !== "all" || category !== "all") && (
          <Link href="/admin/requests" className="a-btn">
            ფილტრების გასუფთავება
          </Link>
        )}
        {page > 1 && (
          <Link className="a-btn" href={href(status, category, page - 1)}>
            ← წინა
          </Link>
        )}
        {(page > 1 || result.length > size) && <span>გვერდი {page}</span>}
        {result.length > size && (
          <Link className="a-btn" href={href(status, category, page + 1)}>
            შემდეგი →
          </Link>
        )}
      </nav>
    </>
  );
}

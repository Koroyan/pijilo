import type { Metadata } from "next";
import Link from "next/link";
import { Gift, ImageIcon, Search } from "lucide-react";
import { fmtDateTime, gel, REQUEST_STATUS_LABEL, REQUEST_STATUS_TONE } from "@/lib/admin/format";
import { listRequests, parseItems, parsePhotos, requestCounts } from "@/lib/server/requests";
import { Badge, Empty, FilterTabs, PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "ფიგურების მოთხოვნები" };

export default async function RequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const status = sp.status ?? "all";
  const q = sp.q ?? "";
  const page = Math.max(1, Math.min(100000, Math.trunc(Number(sp.page)) || 1));
  const size = 30;
  const result = listRequests({ status, q, limit: size + 1, offset: (page - 1) * size });
  const rows = result.slice(0, size);
  const counts = requestCounts();
  const all = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);
  const href = (s: string, n = 1) => {
    const params = new URLSearchParams();
    if (s !== "all") params.set("status", s);
    if (q) params.set("q", q);
    if (n > 1) params.set("page", String(n));
    return "/admin/requests" + (params.size ? "?" + params : "");
  };

  return (
    <>
      <PageHeader title="ფიგურების მოთხოვნები" subtitle="პერსონალური ფიგურის შეკვეთები საიტის ფორმიდან — ფოტოებით" />
      <FilterTabs
        active={status}
        items={[
          { key: "all", label: "ყველა", href: href("all"), count: all },
          { key: "new", label: "ახალი", href: href("new"), count: counts.new },
          { key: "contacted", label: "დავუკავშირდით", href: href("contacted"), count: counts.contacted },
          { key: "in_progress", label: "მზადდება", href: href("in_progress"), count: counts.in_progress },
          { key: "done", label: "დასრულებული", href: href("done"), count: counts.done },
          { key: "cancelled", label: "გაუქმებული", href: href("cancelled"), count: counts.cancelled },
        ]}
      />
      <form className="mb-4 flex gap-2" action="/admin/requests">
        {status !== "all" && <input type="hidden" name="status" value={status} />}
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
                        <span className="truncate text-[14px] font-bold">{r.name}</span>
                        <Badge tone={REQUEST_STATUS_TONE[r.status]}>{REQUEST_STATUS_LABEL[r.status]}</Badge>
                      </span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-muted">
                        {items.map((i) => `${i.title} ${i.variant}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ")}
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
          <Empty icon={<Gift className="size-5" />} title="მოთხოვნა ვერ მოიძებნა" text="სცადე სხვა სიტყვა ან შეცვალე ფილტრი." />
        )}
      </div>
      <nav className="mt-4 flex flex-wrap items-center gap-3 text-sm" aria-label="გვერდები">
        {(q || status !== "all") && <Link href="/admin/requests" className="a-btn">ფილტრების გასუფთავება</Link>}
        {page > 1 && <Link className="a-btn" href={href(status, page - 1)}>← წინა</Link>}
        {(page > 1 || result.length > size) && <span>გვერდი {page}</span>}
        {result.length > size && <Link className="a-btn" href={href(status, page + 1)}>შემდეგი →</Link>}
      </nav>
    </>
  );
}

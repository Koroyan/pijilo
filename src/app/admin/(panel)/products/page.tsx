import type { Metadata } from "next";
import Link from "next/link";
import { Download, EyeOff, Package, Plus, ScanBarcode, Search } from "lucide-react";
import { categories } from "@/config/market-taxonomy";
import { gel } from "@/lib/admin/format";
import { adminCatalog, filterProducts, type ProductFilter } from "@/lib/server/products";
import { getSettings } from "@/lib/server/settings";
import { ProductVisual } from "@/components/market/ProductVisual";
import { StockStepper } from "@/components/admin/StockStepper";
import { Badge, Empty, FilterTabs, PageHeader, Pager } from "@/components/admin/ui";

export const metadata: Metadata = { title: "პროდუქტები" };

const PER = 40;
const FILTERS: ProductFilter[] = ["all", "instock", "low", "owed", "stockonly", "sale", "custom", "manual", "hidden"];

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = sp.q ?? "";
  const filter = (FILTERS.includes(sp.filter as ProductFilter) ? sp.filter : "all") as ProductFilter;
  const category = sp.cat ?? "";
  const page = Math.max(1, Number(sp.page) || 1);

  const all = adminCatalog();
  const list = filterProducts(all, { q, filter, category: category || undefined });
  const rows = list.slice((page - 1) * PER, page * PER);
  const low = getSettings().lowStock;
  const count = (f: ProductFilter) => filterProducts(all, { filter: f, category: category || undefined }).length;

  const link = (patch: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const merged = { q, filter, cat: category, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v && v !== "all" && !(k === "page" && String(v) === "1")) p.set(k, String(v));
    const s = p.toString();
    return `/admin/products${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="პროდუქტები"
        subtitle={`${all.length} პროდუქტი · ${all.filter((p) => p.custom).length} შენი დამატებული`}
        actions={
          <>
            <a href="/admin/export/products" className="a-btn-ghost">
              <Download className="size-4" />
              CSV
            </a>
            <Link href="/admin/scan?mode=receive" className="a-btn-ghost">
              <ScanBarcode className="size-4" />
              მარაგის მიღება
            </Link>
            <Link href="/admin/products/new" className="a-btn-primary">
              <Plus className="size-4" />
              ახალი პროდუქტი
            </Link>
          </>
        }
      />

      <FilterTabs
        active={filter}
        items={[
          { key: "all", label: "ყველა", href: link({ filter: "all", page: 1 }) },
          { key: "instock", label: "მარაგშია", href: link({ filter: "instock", page: 1 }), count: count("instock") },
          { key: "low", label: "იწურება", href: link({ filter: "low", page: 1 }), count: count("low") },
          { key: "owed", label: "შესაკვეთი", href: link({ filter: "owed", page: 1 }), count: count("owed") },
          { key: "stockonly", label: "მხოლოდ მარაგიდან", href: link({ filter: "stockonly", page: 1 }), count: count("stockonly") },
          { key: "sale", label: "ფასდაკლებით", href: link({ filter: "sale", page: 1 }), count: count("sale") },
          { key: "custom", label: "ჩემი დამატებული", href: link({ filter: "custom", page: 1 }), count: count("custom") },
          { key: "manual", label: "ხელით ფასი", href: link({ filter: "manual", page: 1 }), count: count("manual") },
          { key: "hidden", label: "დამალული", href: link({ filter: "hidden", page: 1 }), count: count("hidden") },
        ]}
      />

      <form className="mb-4 flex flex-wrap gap-2" action="/admin/products">
        {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
        <div className="relative min-w-0 flex-[2_1_220px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input name="q" defaultValue={q} placeholder="სახელი, კოდი ან შტრიხკოდი…" className="a-input pl-10" />
        </div>
        <select name="cat" defaultValue={category} className="a-input min-w-0 flex-[1_1_160px]">
          <option value="">ყველა კატეგორია</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name.ka}
            </option>
          ))}
          <option value="other">სხვა</option>
        </select>
        <button type="submit" className="a-btn-dark">
          ძებნა
        </button>
      </form>

      <p className="nums mb-2 text-[13px] text-muted">{list.length} შედეგი</p>

      <div className="a-card overflow-hidden">
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((p) => {
              const margin = p.price > 0 && p.cost > 0 ? Math.round(((p.price - p.cost) / p.price) * 100) : null;
              return (
                <li key={p.id} className="flex items-center gap-3 px-3 py-3 sm:px-5">
                  <Link href={`/admin/products/${encodeURIComponent(p.id)}`} className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#f4f0eb] p-1.5">
                    <ProductVisual product={p} size="thumb" />
                  </Link>
                  <Link href={`/admin/products/${encodeURIComponent(p.id)}`} className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[14px] font-bold text-ink">{p.name}</span>
                      {p.hidden && (
                        <Badge>
                          <EyeOff className="size-3" />
                          დამალული
                        </Badge>
                      )}
                      {p.custom && <Badge tone="blue">შენი</Badge>}
                      {!p.preorder && <Badge>მხოლოდ მარაგიდან</Badge>}
                      {p.compareAt && <Badge tone="red">ფასდაკლება</Badge>}
                    </span>
                    <span className="nums mt-0.5 block truncate text-[12.5px] text-muted">
                      {p.brand} · {p.ref}
                      {p.vol ? ` · ${p.vol}` : ""}
                      {p.barcode && p.barcode !== p.ref ? ` · ${p.barcode}` : ""}
                    </span>
                    <span className="nums mt-0.5 block text-[12.5px]">
                      <span className="font-bold text-ink">{gel(p.price)}</span>
                      {p.compareAt && <s className="ml-1.5 text-muted">{gel(p.compareAt)}</s>}
                      {p.manualPrice && !p.custom && <span className="ml-1.5 text-brand">· ხელით</span>}
                      <span className="text-muted"> · თვითღ. {gel(p.cost)}</span>
                      {margin !== null && <span className={margin >= 40 ? "text-good" : margin >= 15 ? "text-muted" : "text-bad"}> · {margin}%</span>}
                    </span>
                  </Link>
                  <div className="shrink-0">
                    <StockStepper id={p.id} stock={p.stock} low={low} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty
            icon={<Package className="size-5" />}
            title="ვერაფერი მოიძებნა"
            text={filter === "custom" ? "შენი პროდუქტები აქ გამოჩნდება — დაამატე შტრიხკოდის სკანერით ან ხელით." : "სცადე სხვა სიტყვა ან ფილტრი."}
            action={
              <Link href="/admin/products/new" className="a-btn-primary">
                <Plus className="size-4" />
                ახალი პროდუქტი
              </Link>
            }
          />
        )}
      </div>
      <Pager page={page} pages={Math.ceil(list.length / PER)} href={(n) => link({ page: n })} />
    </>
  );
}

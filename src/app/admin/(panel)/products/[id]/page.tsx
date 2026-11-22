import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { categories, lines } from "@/config/market-taxonomy";
import { fmtDateTime, gel, STOCK_REASON_LABEL } from "@/lib/admin/format";
import { adminProduct, stockMoves, unitsSold } from "@/lib/server/products";
import { getPreorder, getPricing } from "@/lib/server/settings";
import { startOfDayIso } from "@/lib/server/sales";
import { deleteProductAction } from "@/app/admin/actions";
import { ProductVisual } from "@/components/market/ProductVisual";
import { ProductForm } from "@/components/admin/ProductForm";
import { Badge, Card, PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "პროდუქტი" };

export default async function ProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const p = adminProduct(decodeURIComponent(id));
  if (!p) notFound();
  const moves = stockMoves(p.id, 25);
  const sold30 = unitsSold(startOfDayIso(29)).get(p.id) ?? 0;
  const sold90 = unitsSold(startOfDayIso(89)).get(p.id) ?? 0;
  const perDay = sold30 / 30;
  const cover = p.stock !== null && p.stock > 0 && perDay > 0 ? Math.floor(p.stock / perDay) : null;
  const owed = p.stock !== null && p.stock < 0 ? -p.stock : 0;

  return (
    <>
      <PageHeader
        back={{ href: "/admin/products", label: "პროდუქტები" }}
        title={p.name}
        subtitle={
          <span className="nums flex flex-wrap items-center gap-2">
            {p.brand} · {p.ref}
            {p.vol ? ` · ${p.vol}` : ""}
            {p.hidden && <Badge>დამალული</Badge>}
            {p.custom && <Badge tone="blue">შენი პროდუქტი</Badge>}
          </span>
        }
      />

      {sp.created && <p className="mb-4 rounded-xl bg-good/10 px-4 py-3 text-[14px] font-semibold text-good">პროდუქტი დაემატა და უკვე ჩანს მარკეტში ✓</p>}

      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="a-card flex items-center gap-3 p-3">
          <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#f4f0eb] p-1.5">
            <ProductVisual product={p} size="thumb" />
          </span>
          <span className="min-w-0">
            <span className="block text-[12px] text-muted">ფასი</span>
            <span className="nums block text-[18px] font-bold">{gel(p.price)}</span>
          </span>
        </div>
        <div className="a-card p-3">
          <span className="block text-[12px] text-muted">მარაგი</span>
          <span className={`nums block text-[18px] font-bold ${(p.stock ?? 0) > 0 ? "text-good" : ""}`}>{Math.max(0, p.stock ?? 0)} ც.</span>
          {owed > 0 ? (
            <Link href="/admin/purchase" className="nums text-[12px] font-semibold text-[#a16a00]">
              + {owed} ც. შესაკვეთი →
            </Link>
          ) : cover !== null ? (
            <span className="nums text-[12px] text-muted">≈ {cover} დღეს ეყოფა</span>
          ) : (p.stock ?? 0) <= 0 ? (
            <span className="text-[12px] text-muted">{p.preorder ? "იყიდება ინდივიდუალური შეკვეთით" : "საიტზე „ამოიწურა“"}</span>
          ) : null}
        </div>
        <div className="a-card p-3">
          <span className="block text-[12px] text-muted">გაიყიდა</span>
          <span className="nums block text-[18px] font-bold">{sold30} ც.</span>
          <span className="nums text-[12px] text-muted">30 დღე · 90 დღეში {sold90}</span>
        </div>
        <div className="a-card p-3">
          <span className="block text-[12px] text-muted">მარჟა</span>
          <span className="nums block text-[18px] font-bold">{p.price > 0 && p.cost > 0 ? `${Math.round(((p.price - p.cost) / p.price) * 100)}%` : "—"}</span>
          <span className="nums text-[12px] text-muted">მოგება ცალზე {gel(p.price - p.cost)}</span>
        </div>
      </div>

      <ProductForm
        shopPreorder={getPreorder()}
        multiplier={getPricing().multiplier}
        categories={[...categories.map((c) => ({ id: c.id, name: c.name.ka })), { id: "other", name: "სხვა" }]}
        product={{
          id: p.id,
          custom: p.custom,
          name: p.name,
          brand: p.brand,
          category: p.category,
          vol: p.vol,
          ref: p.ref,
          barcode: p.barcode,
          description: p.description,
          image: p.image,
          cost: p.cost,
          price: p.price,
          autoPrice: p.autoPrice,
          manualPrice: p.manualPrice,
          compareAt: p.compareAt,
          stock: p.stock,
          backorder: p.backorder,
          hidden: p.hidden,
          unitEur: p.unitEur,
          lineName: lines[p.line]?.name.ka ?? null,
          slug: p.slug,
        }}
      />

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card title="მარაგის ისტორია" pad={false}>
          {moves.length ? (
            <ul className="divide-y divide-line">
              {moves.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-4 py-2.5 text-[13.5px] sm:px-5">
                  <span className={`nums w-12 shrink-0 font-bold ${m.delta > 0 ? "text-good" : "text-bad"}`}>{m.delta > 0 ? `+${m.delta}` : m.delta}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{STOCK_REASON_LABEL[m.reason] ?? m.reason}</span>
                    {m.order_id && (
                      <Link href={`/admin/orders/${encodeURIComponent(m.order_id)}`} className="nums ml-1.5 text-brand">
                        {m.order_id}
                      </Link>
                    )}
                    {m.note && <span className="text-muted"> · {m.note}</span>}
                    <span className="nums block text-[12px] text-muted">{fmtDateTime(m.created_at)}</span>
                  </span>
                  <span className="nums text-muted">= {m.stock_after}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-6 text-[13.5px] text-muted">ჯერ ცვლილება არ ყოფილა.</p>
          )}
        </Card>

        {p.custom && (
          <Card title="წაშლა">
            <form action={deleteProductAction} className="space-y-3">
              <input type="hidden" name="id" value={p.id} />
              <p className="text-[13.5px] text-muted">თუ პროდუქტი უკვე გაყიდულია, ისტორიისთვის წაშლის ნაცვლად დაიმალება.</p>
              <button type="submit" className="a-btn-danger">
                <Trash2 className="size-4" />
                პროდუქტის წაშლა
              </button>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}

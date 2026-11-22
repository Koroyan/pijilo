import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, Download, Euro, Package, ScanBarcode, Truck } from "lucide-react";
import { lines } from "@/config/market-taxonomy";
import { fmtDate, gel, leadLabel, num } from "@/lib/admin/format";
import { purchaseList } from "@/lib/server/products";
import { getPreorder, getPricing } from "@/lib/server/settings";
import { ProductVisual } from "@/components/market/ProductVisual";
import { PrintButton } from "@/components/admin/PrintButton";
import { Badge, Empty, PageHeader, Stat } from "@/components/admin/ui";

export const metadata: Metadata = { title: "შესაკვეთი" };

const eur = (n: number) => `${(Math.round(n * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/**
 * Supplier order list: products sold online "to order" (stock below zero).
 * Order them from Vallejo; when the box arrives, scan it in (Scanner → Receive) and the list empties itself.
 */
export default async function PurchasePage() {
  const list = purchaseList();
  const rate = getPricing().eurToGel;
  const lead = getPreorder().leadDays;
  const units = list.reduce((s, l) => s + l.qty, 0);
  const vallejo = list.filter((l) => !l.product.custom);
  const own = list.filter((l) => l.product.custom);
  const totalEur = vallejo.reduce((s, l) => s + l.qty * l.product.unitEur, 0);
  const ownCost = own.reduce((s, l) => s + l.qty * l.product.cost, 0);
  const orders = new Set(list.flatMap((l) => l.orders.map((o) => o.order_id)));

  // Group Vallejo products by series (the way Vallejo's own order forms are laid out).
  const groups = new Map<string, typeof list>();
  for (const l of vallejo) {
    const key = lines[l.product.line]?.name.ka ?? "Vallejo";
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  if (own.length) groups.set("სხვა ბრენდები / ჩემი პროდუქტები", own);

  return (
    <>
      <PageHeader
        title="მომწოდებლისგან შესაკვეთი"
        subtitle={`პროდუქტები, რომლებიც საიტზე გაიყიდა ინდივიდუალური შეკვეთით${lead ? ` (მიწოდება მომხმარებელთან ${leadLabel(lead)})` : ""} და ჯერ არ ჩამოსულა.`}
        actions={
          list.length ? (
            <>
              <a href="/admin/export/purchase" className="a-btn-ghost">
                <Download className="size-4" />
                CSV
              </a>
              <PrintButton />
              <Link href="/admin/scan?mode=receive" className="a-btn-primary">
                <ScanBarcode className="size-4" />
                ჩამოვიდა — მიღება
              </Link>
            </>
          ) : undefined
        }
      />

      {list.length === 0 ? (
        <div className="a-card">
          <Empty
            icon={<CircleCheck className="size-5" />}
            title="შესაკვეთი არაფერია"
            text="როცა საიტზე გაიყიდება პროდუქტი, რომელიც მარაგში არ გაქვს, აქ გამოჩნდება — კოდით, რაოდენობით და Vallejo-ს ფასით."
          />
        </div>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            <Stat tone="warn" icon={<Package className="size-4" />} label="პროდუქტი" value={num(list.length)} hint={`${num(units)} ცალი`} />
            <Stat icon={<Truck className="size-4" />} label="ელოდება შეკვეთა" value={num(orders.size)} hint="გადახდილი, გასაგზავნი" />
            <Stat icon={<Euro className="size-4" />} label="Vallejo-ს ფასით" value={eur(totalEur)} hint={`≈ ${gel(totalEur * rate)} · კურსი ${rate}`} />
            <Stat label="სხვა პროდუქტები" value={gel(ownCost)} hint="თვითღირებულებით" />
          </div>

          <div className="space-y-3">
            {[...groups.entries()].map(([group, rows]) => (
              <section key={group} className="a-card overflow-hidden">
                <h2 className="flex items-center justify-between border-b border-line px-4 py-3 text-[14px] font-bold sm:px-5">
                  {group}
                  <span className="nums text-[12.5px] font-semibold text-muted">{num(rows.reduce((s, l) => s + l.qty, 0))} ც.</span>
                </h2>
                <ul className="divide-y divide-line">
                  {rows.map(({ product: p, qty, orders: waiting }) => (
                    <li key={p.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                      <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#f4f0eb] p-1.5">
                        <ProductVisual product={p} size="thumb" />
                      </span>
                      <Link href={`/admin/products/${encodeURIComponent(p.id)}`} className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-bold text-ink">{p.name}</span>
                        <span className="nums block truncate text-[12.5px] text-muted">
                          <b className="text-ink">{p.ref}</b>
                          {p.vol ? ` · ${p.vol}` : ""}
                          {p.barcode ? ` · ${p.barcode}` : ""}
                        </span>
                        {waiting.length > 0 && (
                          <span className="mt-1 flex flex-wrap gap-1">
                            {waiting.map((w) => (
                              <Badge key={w.order_id + w.product_id} tone="amber">
                                {w.order_id} · {w.qty} ც. · {fmtDate(w.created_at)}
                              </Badge>
                            ))}
                          </span>
                        )}
                      </Link>
                      <span className="shrink-0 text-right">
                        <span className="nums block text-[20px] font-bold leading-none">× {qty}</span>
                        <span className="nums mt-1 block text-[12px] text-muted">{p.custom ? gel(p.cost * qty) : eur(p.unitEur * qty)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <p className="no-print mt-4 text-[13px] text-muted">
            როცა ამანათი ჩამოვა, გახსენი <b>სკანერი → მიღება</b>, დაასკანერე ყველა ბოთლი და დაადასტურე — სია თავისით განახლდება, ხოლო მომლოდინე შეკვეთები გამოჩნდება გასაგზავნად.
          </p>
        </>
      )}
    </>
  );
}

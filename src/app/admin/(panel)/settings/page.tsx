import type { Metadata } from "next";
import { Database, Download, KeyRound } from "lucide-react";
import { market } from "@/config/market";
import { categories, lines } from "@/config/market-taxonomy";
import { adminCatalog } from "@/lib/server/products";
import { getSettings } from "@/lib/server/settings";
import { DeliveryForm, PricingForm, PromoForm, StockForm } from "@/components/admin/SettingsForms";
import { Card, PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "პარამეტრები" };

export default async function SettingsPage() {
  const s = getSettings();
  const all = adminCatalog();
  const lineCount = new Map<string, number>();
  const catCount = new Map<string, number>();
  const saleCount = new Map<string, number>();
  for (const p of all) {
    if (p.line) lineCount.set(p.line, (lineCount.get(p.line) ?? 0) + 1);
    catCount.set(p.category, (catCount.get(p.category) ?? 0) + 1);
    if (p.compareAt) {
      const k = lines[p.line]?.name.ka ?? categories.find((c) => c.id === p.category)?.name.ka ?? "სხვა";
      saleCount.set(k, (saleCount.get(k) ?? 0) + 1);
    }
  }

  return (
    <>
      <PageHeader title="პარამეტრები" subtitle="ფასები, მიწოდება, ფასდაკლებები და მონაცემები" />
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="ფასების ფორმულა (Vallejo)">
          <PricingForm pricing={s.pricing} />
        </Card>

        <div className="space-y-3">
          <Card title="მარაგი და შეკვეთით გაყიდვა">
            <StockForm preorder={s.preorder} lowStock={s.lowStock} />
          </Card>
          <Card title="მიწოდების ფასები">
            <DeliveryForm delivery={s.delivery} />
          </Card>
          <Card title="ფასდაკლება სერიაზე ან კატეგორიაზე">
            <PromoForm
              lines={Object.entries(lines)
                .filter(([id]) => lineCount.get(id))
                .map(([id, l]) => ({ id, name: l.name.ka, count: lineCount.get(id) ?? 0 }))}
              categories={categories.filter((c) => catCount.get(c.id)).map((c) => ({ id: c.id, name: c.name.ka, count: catCount.get(c.id) ?? 0 }))}
              active={[...saleCount.entries()].map(([label, count]) => ({ label, count }))}
            />
          </Card>
        </div>

        <Card title="მონაცემები და უსაფრთხოება">
          <div className="space-y-4 text-[14px]">
            <div className="flex gap-3">
              <Database className="mt-0.5 size-5 shrink-0 text-muted" />
              <div>
                <p className="font-semibold">სარეზერვო ასლი</p>
                <p className="text-[13px] text-muted">შეკვეთები, მარაგი, შენი პროდუქტები და პარამეტრები — ერთ ფაილში. ჩამოტვირთე დროდადრო.</p>
                <a href="/admin/export/backup" className="a-btn-ghost mt-2">
                  <Download className="size-4" />
                  ბაზის ჩამოტვირთვა
                </a>
              </div>
            </div>
            <div className="flex gap-3">
              <KeyRound className="mt-0.5 size-5 shrink-0 text-muted" />
              <div>
                <p className="font-semibold">პაროლი</p>
                <p className="text-[13px] text-muted">
                  პაროლი ინახება სერვერის პარამეტრში <code className="rounded bg-canvas px-1">ADMIN_PASSWORD</code>. შეცვლის შემდეგ ყველა მოწყობილობიდან გამოსვლა მოხდება.
                </p>
              </div>
            </div>
            <div className="rounded-xl bg-canvas p-3 text-[13px] text-muted">
              ონლაინ გადახდა: <span className="font-semibold text-ink">{market.payment.testMode ? "სატესტო რეჟიმი" : "რეალური (Flitt)"}</span>
              {market.payment.testMode && " — რეალურისთვის საჭიროა FLITT_MERCHANT_ID, FLITT_SECRET_KEY და FLITT_TEST_MODE=false."}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { categories } from "@/config/market-taxonomy";
import { findByBarcode } from "@/lib/server/products";
import { getPreorder, getPricing } from "@/lib/server/settings";
import { ProductForm } from "@/components/admin/ProductForm";
import { PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "ახალი პროდუქტი" };

export default async function NewProductPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const barcode = (sp.barcode ?? "").replace(/\s/g, "").slice(0, 64);
  // Already in the catalog? Open it instead of creating a duplicate.
  if (barcode) {
    const existing = findByBarcode(barcode);
    if (existing) redirect(`/admin/products/${encodeURIComponent(existing.id)}`);
  }
  const clean = (v: string | undefined, max: number) => (v ?? "").trim().slice(0, max) || undefined;
  const initial = { brand: clean(sp.brand, 60), ref: clean(sp.ref, 40), category: categories.some((c) => c.id === sp.category) ? sp.category : undefined };

  return (
    <>
      <PageHeader
        back={{ href: "/admin/products", label: "პროდუქტები" }}
        title="ახალი პროდუქტი"
        subtitle={
          <>
            დაასკანერე შტრიხკოდი, შეავსე სახელი და ფასი — პროდუქტი მაშინვე გამოჩნდება მარკეტში.{" "}
            <Link href="/admin/scan?mode=receive" className="font-semibold text-brand">
              ბევრი პროდუქტი გაქვს? სკანერი →
            </Link>
          </>
        }
      />
      <ProductForm
        initialBarcode={barcode}
        initial={initial}
        shopPreorder={getPreorder()}
        multiplier={getPricing().multiplier}
        categories={[...categories.map((c) => ({ id: c.id, name: c.name.ka })), { id: "other", name: "სხვა" }]}
      />
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { categories } from "@/config/market-taxonomy";
import { findByBarcode } from "@/lib/server/products";
import { getPricing } from "@/lib/server/settings";
import { ProductForm } from "@/components/admin/ProductForm";
import { PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "ახალი პროდუქტი" };

export default async function NewProductPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const barcode = (sp.barcode ?? "").replace(/\s/g, "").slice(0, 64);
  // Already in the catalog? Open it instead of creating a duplicate.
  if (barcode) {
    const existing = findByBarcode(barcode);
    if (existing && existing.barcode === barcode) redirect(`/admin/products/${encodeURIComponent(existing.id)}`);
  }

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
        multiplier={getPricing().multiplier}
        categories={[...categories.map((c) => ({ id: c.id, name: c.name.ka })), { id: "other", name: "სხვა" }]}
      />
    </>
  );
}

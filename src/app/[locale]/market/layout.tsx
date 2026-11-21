import type { Viewport } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { getPatch } from "@/lib/server/catalog";
import { MarketCatalogProvider } from "@/components/market/CatalogContext";
import { MarketCartProvider } from "@/components/market/MarketCart";
import { MarketCartDrawer } from "@/components/market/MarketCartDrawer";

export const viewport: Viewport = { themeColor: "#0e0e0f" };

export default async function MarketLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <MarketCatalogProvider patch={getPatch()}>
    <MarketCartProvider>
      <div className="vx min-h-dvh bg-ivory text-espresso">{children}</div>
      <MarketCartDrawer
        locale={locale}
        t={{
          title: dict.cart.title,
          close: dict.cart.close,
          empty: dict.cart.empty,
          browse: dict.cart.continue,
          checkout: dict.cart.checkout,
          continue: dict.cart.continue,
          remove: dict.cart.remove,
          decrease: dict.cart.decrease,
          increase: dict.cart.increase,
          total: dict.cart.total,
          deliveryNote: dict.cart.deliveryNote,
          items: dict.cart.items,
          added: dict.market.added,
          view: dict.cart.view,
        }}
      />
    </MarketCartProvider>
    </MarketCatalogProvider>
  );
}

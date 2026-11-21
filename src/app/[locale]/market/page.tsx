import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BadgeCheck, Clock, Lock, Truck } from "lucide-react";
import { market } from "@/config/market";
import { getDictionary } from "@/i18n";
import { isLocale, locales } from "@/i18n/config";
import { headerLabels } from "@/i18n/labels";
import { fill, formatPrice } from "@/lib/format";
import { getCatalog } from "@/lib/server/catalog";
import { getDelivery } from "@/lib/server/settings";
import { lineMedia, mediaUrl } from "@/lib/market/media";
import { leadShort, stockText } from "@/lib/market/stock-text";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { Logo } from "@/components/Logo";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { MarketStore } from "@/components/market/MarketStore";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).market;
  return {
    title: t.metaTitle,
    description: t.metaDescription,
    alternates: {
      canonical: `/${locale}/market`,
      languages: { ...Object.fromEntries(locales.map((l) => [l, `/${l}/market`])), "x-default": "/ka/market" },
    },
    openGraph: { title: t.metaTitle, description: t.metaDescription, url: `/${locale}/market` },
  };
}

export default async function MarketPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = dict.market;
  const banner = lineMedia("market")?.banner;
  const { products, preorder } = getCatalog();
  const count = products.length;
  const delivery = getDelivery();

  return (
    <>
      <SiteHeader
        locale={locale}
        page="market"
        logo={<Logo />}
        labels={headerLabels(dict)}
      />

      <main id="main" className="pt-[calc(4rem+env(safe-area-inset-top))] md:pt-[76px]">
        {/* hero — artwork from the Vallejo Model Color chart */}
        <section className="relative isolate overflow-hidden border-b border-white/5">
          {banner && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mediaUrl(banner)} alt="" className="absolute inset-0 -z-10 size-full object-cover object-[50%_55%] opacity-95" fetchPriority="high" />
          )}
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ivory via-ivory/35 to-transparent" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ivory/70 via-transparent to-transparent" />
          <div className="mx-auto max-w-[1320px] px-4 pb-7 pt-4 sm:px-6 sm:pb-10 sm:pt-6 lg:px-10">
            <Breadcrumbs
              label={dict.nav.breadcrumb}
              items={[
                { label: dict.nav.homeLink, href: `/${locale}` },
                { label: dict.nav.market, href: `/${locale}/market` },
              ]}
            />
            <div className="mt-10 flex flex-wrap items-end justify-between gap-x-10 gap-y-5 sm:mt-16 lg:mt-20">
              <div>
                {market.officialPartner && (
                  <span className="vx-tag mb-4">
                    <BadgeCheck className="mr-1.5 size-3.5" strokeWidth={2} />
                    {t.officialPartner}
                  </span>
                )}
                <h1 className="vx-title text-[4rem] text-espresso drop-shadow-[0_4px_24px_rgb(0_0_0/0.5)] sm:text-[6rem] lg:text-[7.5rem]">
                  {t.title}
                </h1>
                <p className="vx-kicker mt-3 text-[11.5px] text-espresso/80 sm:text-[12.5px]">
                  {t.tagline} <span className="nums text-rose-deep">· {fill(t.products, { count })}</span>
                </p>
              </div>
              <ul className="hidden gap-x-6 gap-y-1.5 text-[12.5px] text-espresso/80 sm:flex">
                <li className="flex items-center gap-1.5">
                  <Truck className="size-4 text-rose-deep" strokeWidth={1.8} />
                  {dict.shipping.tbilisi.label} {formatPrice(delivery.tbilisi)} · {dict.shipping.regions.label} {formatPrice(delivery.regions)}
                </li>
                <li className="flex items-center gap-1.5">
                  <Lock className="size-4 text-rose-deep" strokeWidth={1.8} />
                  {t.securePayment}
                </li>
                {preorder.enabled && (
                  <li className="nums flex items-center gap-1.5">
                    <Clock className="size-4 text-rose-deep" strokeWidth={1.8} />
                    {fill(stockText(locale).strip, { lead: leadShort(preorder.leadDays, locale) })}
                  </li>
                )}
              </ul>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-[1320px] px-4 pb-20 pt-2 sm:px-6 lg:px-10">
          <MarketStore
            locale={locale}
            t={{
              products: t.products,
              all: t.all,
              search: t.search,
              clearSearch: t.clearSearch,
              sortLabel: t.sortLabel,
              sort: t.sort,
              filters: t.filters,
              category: t.category,
              line: t.line,
              color: t.color,
              finish: t.finish,
              price: t.price,
              min: t.min,
              max: t.max,
              clearAll: t.clearAll,
              showResults: t.showResults,
              results: t.results,
              loadMore: t.loadMore,
              shown: t.shown,
              empty: t.empty,
              add: t.add,
              added: t.added,
              ranges: t.ranges,
              outOfStock: t.outOfStock,
              newBadge: t.newBadge,
            }}
          />
        </div>
      </main>

      <SiteFooter dict={dict} locale={locale} logo={<Logo className="h-7 sm:h-8" />} />
    </>
  );
}

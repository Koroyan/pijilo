import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { market } from "@/config/market";
import { site } from "@/config/site";
import { getDictionary } from "@/i18n";
import { isLocale, locales } from "@/i18n/config";
import { headerLabels } from "@/i18n/labels";
import { getDelivery } from "@/lib/server/settings";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { Logo } from "@/components/Logo";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { CheckoutForm } from "@/components/market/CheckoutForm";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).market.checkout;
  return { title: `${t.title} | ${site.name}`, robots: { index: false, follow: false } };
}

export default async function CheckoutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = dict.market.checkout;

  return (
    <>
      <SiteHeader
        locale={locale}
        page="market"
        logo={<Logo />}
        labels={headerLabels(dict)}
      />
      <main id="main" className="pt-[calc(4rem+env(safe-area-inset-top))] md:pt-[76px]">
        <div className="mx-auto max-w-[1180px] px-4 pb-20 pt-5 sm:px-6 sm:pt-7 lg:px-10">
          <Breadcrumbs
            label={dict.nav.breadcrumb}
            items={[
              { label: dict.nav.homeLink, href: `/${locale}` },
              { label: dict.nav.market, href: `/${locale}/market` },
              { label: t.title },
            ]}
          />
          <h1 className="mb-7 mt-4 text-[28px] font-semibold tracking-tight text-espresso sm:mb-9 sm:text-[34px]">{t.title}</h1>
          <CheckoutForm
            locale={locale}
            fees={getDelivery()}
            testMode={market.payment.testMode}
            t={{
              ...t,
              stockError: dict.market.stockError,
              agree: { lead: dict.legal.agree, terms: dict.legal.terms, returns: dict.legal.returns },
              items: dict.cart.items,
              remove: dict.cart.remove,
              decrease: dict.cart.decrease,
              increase: dict.cart.increase,
            }}
          />
        </div>
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo className="h-7 sm:h-8" />} />
    </>
  );
}

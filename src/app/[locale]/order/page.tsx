import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { brandLogos } from "@/config/images";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale, locales } from "@/i18n/config";
import { findPublicFile } from "@/lib/images";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { Delight } from "@/components/Delight";
import { Faq } from "@/components/Faq";
import { Logo } from "@/components/Logo";
import { OrderProvider } from "@/components/OrderContext";
import { OrderSection } from "@/components/OrderSection";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

const firstExisting = (candidates: string[]) => candidates.map(findPublicFile).find(Boolean) ?? null;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).orderPage;
  return {
    title: t.title,
    description: t.description,
    alternates: {
      canonical: `/${locale}/order`,
      languages: { ...Object.fromEntries(locales.map((l) => [l, `/${l}/order`])), "x-default": "/ka/order" },
    },
    openGraph: { title: t.title, description: t.description, url: `/${locale}/order` },
  };
}

/** Direct order page — a short link for the Instagram bio, stories and ads: /ka/order */
export default async function OrderPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);

  const mascot = firstExisting(brandLogos.mascot);

  return (
    <>
      <SiteHeader locale={locale} page="order" logo={<Logo />} labels={headerLabels(dict)} />

      <main id="main" className="pt-[calc(4rem+env(safe-area-inset-top))] md:pt-[76px]">
        <div className="mx-auto max-w-[1240px] px-4 pt-4 sm:px-6 sm:pt-7 lg:px-10">
          <Breadcrumbs
            label={dict.nav.breadcrumb}
            items={[
              { label: dict.nav.homeLink, href: `/${locale}` },
              { label: dict.nav.order, href: `/${locale}/order` },
            ]}
          />
        </div>
        <OrderProvider>
          <OrderSection dict={dict} locale={locale} logo={mascot} standalone />
        </OrderProvider>
        <Faq dict={dict} />
      </main>

      <SiteFooter dict={dict} locale={locale} logo={<Logo className="h-7 sm:h-8" />} />
      <Delight />
    </>
  );
}

import type { Metadata } from "next";
import { ArrowRight, Sparkles } from "lucide-react";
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
          <a href={`/${locale}/custom-3d/pijilo`} className="mt-5 flex items-center gap-3 rounded-2xl bg-[#183d3d] px-4 py-4 text-sm font-semibold text-white sm:px-6 sm:text-base">
            <Sparkles className="size-5 shrink-0" />
            <span className="grow">
              {{ ka: "შეკვეთამდე ნახე შენი პიჭილო ოთხივე მხრიდან · 15, 20 და 25 სმ", en: "Preview your PIJILO from four angles before ordering · 15, 20 and 25 cm", ru: "Посмотрите свою PIJILO с четырёх сторон до заказа · 15, 20 и 25 см" }[locale]}
            </span>
            <ArrowRight className="size-5 shrink-0" />
          </a>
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

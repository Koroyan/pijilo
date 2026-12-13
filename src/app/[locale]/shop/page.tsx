import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { minPrice, products } from "@/config/products";
import { site } from "@/config/site";
import { getDelivery } from "@/lib/server/settings";
import { getDictionary } from "@/i18n";
import { isLocale, locales } from "@/i18n/config";
import { headerLabels } from "@/i18n/labels";
import { formatPrice } from "@/lib/format";
import { resolveImage } from "@/lib/images";
import { Accent } from "@/components/Accent";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { CartBar } from "@/components/CartBar";
import { Delight } from "@/components/Delight";
import { Faq } from "@/components/Faq";
import { Logo } from "@/components/Logo";
import { Reveal } from "@/components/Reveal";
import { ShopGrid } from "@/components/ShopGrid";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { Heart, IconGlobe, IconMap, IconPin, Sparkle } from "@/components/art";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).shop;
  return {
    title: t.metaTitle,
    description: t.metaDescription,
    alternates: {
      canonical: `/${locale}/shop`,
      languages: { ...Object.fromEntries(locales.map((l) => [l, `/${l}/shop`])), "x-default": "/ka/shop" },
    },
    openGraph: { title: t.metaTitle, description: t.metaDescription, url: `/${locale}/shop` },
  };
}

/** Marketplace: the catalog from config/products.ts with a cart that checks out through the order form. */
export default async function ShopPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = dict.shop;
  const delivery = getDelivery();

  const images = Object.fromEntries(products.map((p) => [p.id, resolveImage(p.image, locale)]));

  // Product list structured data — only products with a real price get an Offer.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: products.map((p, i) => {
      const price = minPrice(p);
      return {
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "Product",
          name: p.title[locale],
          description: p.description[locale],
          brand: { "@type": "Brand", name: site.name },
          ...(price !== null
            ? { offers: { "@type": "Offer", priceCurrency: "GEL", price, availability: "https://schema.org/InStock" } }
            : {}),
        },
      };
    }),
  };

  const trust = [
    { Icon: IconPin, label: dict.shipping.tbilisi.label, value: formatPrice(delivery.tbilisi) },
    { Icon: IconMap, label: dict.shipping.regions.label, value: formatPrice(delivery.regions) },
    { Icon: IconGlobe, label: dict.shipping.international.label, value: dict.shipping.international.value },
  ];

  return (
    <>
      <SiteHeader locale={locale} page="shop" logo={<Logo />} labels={headerLabels(dict)} />

      <main id="main" className="pt-[calc(4rem+env(safe-area-inset-top))] md:pt-[76px]">
        {/* intro: title and the three ordering steps, kept short so the products show on the first screen */}
        <section className="relative overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute -right-[15%] -top-[30%] -z-10 h-[50vh] w-[50vh] rounded-full bg-blush/45 blur-3xl" />
          <div className="mx-auto max-w-[1240px] px-4 pb-7 pt-4 sm:px-6 sm:pb-9 sm:pt-7 lg:px-10">
            <Breadcrumbs
              label={dict.nav.breadcrumb}
              items={[
                { label: dict.nav.homeLink, href: `/${locale}` },
                { label: dict.nav.shop, href: `/${locale}/shop` },
              ]}
            />
            <Reveal className="mt-3 flex flex-col gap-4 sm:mt-5 sm:gap-5">
              <h1 className="t-display t-h2 text-espresso">
                <Accent text={t.title} />
              </h1>
              <ol className="grid grid-cols-3 gap-3 sm:flex sm:flex-wrap sm:items-center sm:gap-x-0 sm:gap-y-2">
                {t.steps.map((step, i) => (
                  <li key={step} className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-2.5">
                    <span className="nums grid size-6 shrink-0 place-items-center rounded-full bg-espresso text-[11px] font-semibold text-ivory">
                      {i + 1}
                    </span>
                    <span className="text-[13px] font-medium leading-snug text-espresso sm:whitespace-nowrap">{step}</span>
                    {i < t.steps.length - 1 && <span aria-hidden="true" className="mx-4 hidden h-px w-8 bg-cocoa/25 sm:block" />}
                  </li>
                ))}
              </ol>
            </Reveal>
          </div>
        </section>

        {/* catalog */}
        <section aria-label={t.eyebrow} className="pb-16 sm:pb-24">
          <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-10">
            <a href={`/${locale}/custom-3d`} className="group mb-8 flex items-center gap-5 overflow-hidden rounded-3xl bg-[#193737] pr-5 text-white">
              <img src="/bust/couple.webp" alt="" className="size-28 object-cover sm:size-36" />
              <img src="/string-art/sample.webp" alt="" className="hidden size-36 bg-[#fbf9f5] object-cover sm:block" />
              <span className="flex-1">
                <span className="text-xs font-semibold tracking-widest text-[#c9dece]">PERSONALIZED 3D</span>
                <strong className="mt-1 block text-base sm:text-2xl">
                  {{ ka: "ბიუსტი, String Art და ფიგურა შენი ფოტოდან", en: "Busts, String Art and figurines from your photo", ru: "Бюсты, String Art и фигурки по фото" }[locale]}
                </strong>
              </span>
              <span className="text-2xl transition-transform group-hover:translate-x-1">→</span>
            </a>
            <ShopGrid
              locale={locale}
              images={images}
              labels={{
                categories: t.categories,
                filterLabel: t.filterLabel,
                optionLabel: t.optionLabel,
                priceOnRequest: t.priceOnRequest,
                from: t.from,
                addToCart: t.addToCart,
                added: t.added,
                viewCart: dict.cart.view,
                placeholder: dict.placeholder.label,
              }}
            />

            {/* delivery, after the products */}
            <Reveal className="mt-14">
              <ul aria-label={dict.shipping.eyebrow} className="grid divide-y divide-cocoa/10 rounded-[1.75rem] bg-paper/70 ring-1 ring-cocoa/[0.07] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {trust.map(({ Icon, label, value }) => (
                  <li key={label} className="flex items-center gap-3.5 px-6 py-4 sm:py-5">
                    <Icon className="size-6 shrink-0 text-cocoa" />
                    <div className="min-w-0">
                      <p className="text-[12.5px] text-cocoa">{label}</p>
                      <p className="nums text-[15px] font-semibold text-espresso">{value}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Reveal>

            <Reveal className="grain relative mt-5 overflow-hidden rounded-[2rem] bg-gradient-to-br from-shell to-blush/70 px-6 py-8 text-center sm:px-10">
              <Sparkle aria-hidden="true" className="animate-float absolute left-6 top-5 size-5 text-rose-deep/50" />
              <Heart aria-hidden="true" className="mx-auto size-5 text-rose-deep" />
              <p className="mx-auto mt-3 max-w-lg font-display text-xl font-semibold text-espresso [:lang(ka)_&]:text-lg">{t.customNote}</p>
              <p className="mt-2 text-[13px] text-cocoa">{dict.pricing.note}</p>
            </Reveal>
          </div>
        </section>

        <Faq dict={dict} />
      </main>

      <SiteFooter dict={dict} locale={locale} logo={<Logo className="h-7 sm:h-8" />} />
      <CartBar labels={{ view: dict.cart.view, items: dict.cart.items, plusQuote: dict.cart.plusQuote, priceOnRequest: t.priceOnRequest }} />
      <Delight />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </>
  );
}

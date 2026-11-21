import { notFound } from "next/navigation";
import { brandLogos, comparison, galleryItems, giftImage, heroImages, processImages } from "@/config/images";
import { site } from "@/config/site";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale } from "@/i18n/config";
import { fill, formatPrice } from "@/lib/format";
import { findPublicFile, resolveImage } from "@/lib/images";
import { Contact } from "@/components/Contact";
import { MarketPromo } from "@/components/MarketPromo";
import { Delight } from "@/components/Delight";
import { Faq, faqItems } from "@/components/Faq";
import { GallerySection } from "@/components/GallerySection";
import { GiftInterlude } from "@/components/GiftInterlude";
import { Hero } from "@/components/Hero";
import { Logo } from "@/components/Logo";
import { Marquee } from "@/components/Marquee";
import { MobileOrderBar } from "@/components/MobileOrderBar";
import { OrderProvider } from "@/components/OrderContext";
import { OrderSection } from "@/components/OrderSection";
import { Pricing } from "@/components/Pricing";
import { Process } from "@/components/Process";
import { Reviews } from "@/components/Reviews";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

const firstExisting = (candidates: string[]) => candidates.map(findPublicFile).find(Boolean) ?? null;

export default async function Home({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);

  const mascot = firstExisting(brandLogos.mascot);
  const minPrice = formatPrice(Math.min(...site.sizes.map((s) => s.price)));

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqItems(dict).map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };

  return (
    <>
      <SiteHeader locale={locale} page="home" logo={<Logo />} labels={headerLabels(dict)} />

      <main id="main">
        {/* Attention → desire → trust → decision → action */}
        <Hero
          dict={dict}
          images={{ figurine: resolveImage(heroImages.figurine, locale), photo: resolveImage(heroImages.photo, locale) }}
        />
        <Marquee items={[dict.brand.slogan, ...dict.gift.occasions]} />
        <GallerySection
          dict={dict}
          entries={galleryItems.map((item) => ({
            id: item.id,
            image: resolveImage(item, locale),
            title: item.title[locale],
            category: dict.gallery.categories[item.category],
            categoryKey: item.category,
            ratio: item.ratio,
            column: item.column,
          }))}
          comparison={
            comparison.enabled
              ? { photo: resolveImage(comparison.photo, locale), figurine: resolveImage(comparison.figurine, locale) }
              : null
          }
        />
        <GiftInterlude dict={dict} image={resolveImage(giftImage, locale)} />
        <Process dict={dict} images={processImages.map((img) => resolveImage(img, locale))} />
        <OrderProvider>
          <Pricing dict={dict} locale={locale} />
          <OrderSection dict={dict} locale={locale} logo={mascot} />
        </OrderProvider>
        <Reviews dict={dict} locale={locale} />
        <Faq dict={dict} />
        <Contact dict={dict} mascot={mascot} />
        <MarketPromo dict={dict} locale={locale} />
      </main>

      <SiteFooter dict={dict} locale={locale} logo={<Logo className="h-7 sm:h-8" />} />
      <MobileOrderBar label={dict.sticky.cta} price={fill(dict.hero.priceFrom, { price: minPrice })} cartLabels={{ view: dict.cart.view, items: dict.cart.items, plusQuote: dict.cart.plusQuote, priceOnRequest: dict.shop.priceOnRequest }} />
      <Delight />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
    </>
  );
}

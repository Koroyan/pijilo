import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Manrope, Noto_Sans_Georgian, Noto_Serif_Georgian, Oswald } from "next/font/google";
import { notFound } from "next/navigation";
import { activeSocials, site } from "@/config/site";
import { getDictionary } from "@/i18n";
import { isLocale, localeMeta, locales } from "@/i18n/config";
import { CartDrawer } from "@/components/CartDrawer";
import { CartProvider } from "@/components/CartContext";
import { MotionProvider } from "@/components/MotionProvider";
import { productImages } from "@/lib/images";
import "../globals.css";
import { ignoreExtensionErrors } from "@/lib/dev/ignore-extension-errors";

const manrope = Manrope({ subsets: ["latin", "cyrillic"], variable: "--font-manrope", display: "swap" });
const notoSansGeorgian = Noto_Sans_Georgian({ subsets: ["georgian"], variable: "--font-noto-sans-georgian", display: "swap" });
const cormorant = Cormorant_Garamond({
  subsets: ["latin", "cyrillic"],
  weight: ["500", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
  display: "swap",
});
// Condensed poster type for the Vallejo market (not preloaded on the other pages).
const oswald = Oswald({ subsets: ["latin", "cyrillic"], weight: ["500", "600", "700"], variable: "--font-oswald", display: "swap", preload: false });
const notoSerifGeorgian = Noto_Serif_Georgian({
  subsets: ["georgian"],
  weight: ["600"],
  variable: "--font-noto-serif-georgian",
  display: "swap",
});

// No `dynamicParams = false` here: it would apply to every page below and turn all market product pages
// (rendered on first visit) into 404s. Unknown languages still get a 404 from notFound() in the layout.
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

// The pages are prerendered, but prices, stock, photos and business details live in the shop database:
// admin changes refresh them at once (revalidatePath); this also refreshes them at most a minute after
// a restart or deploy (the build may have run without the database) and after any change made elsewhere.
export const revalidate = 60;

export const viewport: Viewport = {
  themeColor: "#fff9f5",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale).meta;

  return {
    metadataBase: new URL(site.url),
    title: t.title,
    description: t.description,
    keywords: t.keywords,
    applicationName: site.name,
    alternates: {
      canonical: `/${locale}`,
      languages: { ...Object.fromEntries(locales.map((l) => [l, `/${l}`])), "x-default": "/ka" },
    },
    openGraph: {
      type: "website",
      siteName: site.name,
      title: t.title,
      description: t.description,
      url: `/${locale}`,
      locale: localeMeta[locale].ogLocale,
      alternateLocale: locales.filter((l) => l !== locale).map((l) => localeMeta[l].ogLocale),
    },
    twitter: { card: "summary_large_image", title: t.title, description: t.description },
    formatDetection: { telephone: false },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);

  // Only verified business facts.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: site.name,
    alternateName: site.nameKa,
    url: `${site.url}/${locale}`,
    slogan: dict.brand.slogan,
    description: dict.meta.description,
    address: { "@type": "PostalAddress", addressCountry: "GE" },
    sameAs: activeSocials.map((s) => s.href),
  };

  return (
    <html
      lang={localeMeta[locale].htmlLang}
      className={`${manrope.variable} ${notoSansGeorgian.variable} ${cormorant.variable} ${notoSerifGeorgian.variable} ${oswald.variable}`}
    >
      {process.env.NODE_ENV === "development" && (
        <head>
          <script dangerouslySetInnerHTML={{ __html: ignoreExtensionErrors }} />
        </head>
      )}
      <body>
        <a
          href="#main"
          className="fixed left-4 top-3 z-[60] -translate-y-24 rounded-full bg-espresso px-5 py-3 text-sm font-semibold text-ivory transition-transform focus:translate-y-0"
        >
          {dict.nav.skip}
        </a>
        <MotionProvider>
          <CartProvider>
            {children}
            <CartDrawer
              locale={locale}
              images={productImages()}
              labels={{ ...dict.cart, priceOnRequest: dict.shop.priceOnRequest }}
            />
          </CartProvider>
        </MotionProvider>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </body>
    </html>
  );
}

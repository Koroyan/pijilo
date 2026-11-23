import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { activeSocials, site } from "@/config/site";
import { legalPages, legalSlugs, type LegalSlug } from "@/content/legal";
import { getDictionary } from "@/i18n";
import { isLocale, locales, type Locale } from "@/i18n/config";
import { headerLabels } from "@/i18n/labels";
import { formatPrice } from "@/lib/format";
import { getBusiness, getDelivery, getPreorder } from "@/lib/server/settings";
import { stockText } from "@/lib/market/stock-text";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { Logo } from "@/components/Logo";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

type Params = { params: Promise<{ locale: string; slug: string }> };

export function generateStaticParams() {
  return locales.flatMap((locale) => legalSlugs.map((slug) => ({ locale, slug })));
}

const isSlug = (s: string): s is LegalSlug => (legalSlugs as string[]).includes(s);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale) || !isSlug(slug)) return {};
  const page = legalPages[slug];
  return {
    title: `${page.title[locale]} | ${site.name}`,
    description: page.description[locale],
    alternates: {
      canonical: `/${locale}/info/${slug}`,
      languages: Object.fromEntries(locales.map((l) => [l, `/${l}/info/${slug}`])),
    },
  };
}

export default async function InfoPage({ params }: Params) {
  const { locale, slug } = await params;
  if (!isLocale(locale) || !isSlug(slug)) notFound();
  const loc = locale as Locale;
  const dict = getDictionary(loc);
  const page = legalPages[slug];
  const fees = getDelivery();
  const st = stockText(loc, getPreorder().leadDays);
  const fillFees = (s: string) =>
    s
      .replace("{tbilisi}", formatPrice(fees.tbilisi))
      .replace("{regions}", formatPrice(fees.regions))
      .replace("{preorderTitle}", st.preorderTitle)
      .replace("{leadPolicy}", st.leadPolicy);
  const l = getBusiness();
  const details = [
    [dict.legal.company, l.companyName],
    [dict.legal.idCode, l.idCode],
    [dict.legal.address, l.address],
    [dict.legal.email, l.email],
    [dict.legal.phone, l.phone],
  ].filter((d): d is [string, string] => Boolean(d[1]));

  return (
    <>
      <SiteHeader locale={loc} page="info" logo={<Logo />} labels={headerLabels(dict)} />
      <main id="main" className="pb-20 pt-[calc(4rem+env(safe-area-inset-top))] md:pt-[76px]">
        <div className="mx-auto max-w-[1100px] px-4 pt-4 sm:px-6 sm:pt-7 lg:px-10">
          <Breadcrumbs
            label={dict.nav.breadcrumb}
            items={[
              { label: dict.nav.homeLink, href: `/${loc}` },
              { label: dict.legal.heading, href: `/${loc}/info/delivery` },
              { label: page.title[loc] },
            ]}
          />
          <div className="mt-6 grid gap-10 lg:grid-cols-[220px_1fr] lg:gap-14">
            <nav aria-label={dict.legal.heading} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:gap-1 lg:px-0">
              {legalSlugs.map((s) => (
                <Link
                  key={s}
                  href={`/${loc}/info/${s}`}
                  aria-current={s === slug ? "page" : undefined}
                  className={`shrink-0 rounded-full px-4 py-2 text-[14px] font-semibold transition-colors lg:rounded-xl ${
                    s === slug ? "bg-espresso text-ivory" : "bg-paper text-cocoa ring-1 ring-cocoa/10 hover:text-espresso lg:bg-transparent lg:ring-0"
                  }`}
                >
                  {legalPages[s].title[loc]}
                </Link>
              ))}
            </nav>

            <article className="max-w-2xl">
              <h1 className="t-display t-h2 text-espresso">{page.title[loc]}</h1>
              <p className="mt-3 text-[16px] leading-relaxed text-cocoa">{page.description[loc]}</p>
              <div className="mt-9 space-y-9">
                {page.sections.map((sec) => (
                  <section key={sec.h.en}>
                    <h2 className="text-[19px] font-semibold text-espresso">{sec.h[loc]}</h2>
                    <div className="mt-3 space-y-3 text-[15.5px] leading-relaxed text-cocoa">
                      {sec.p.map((p) => (
                        <p key={p.en}>{fillFees(p[loc])}</p>
                      ))}
                    </div>
                  </section>
                ))}
              </div>

              <section className="mt-12 rounded-[1.5rem] bg-cream p-5 sm:p-6">
                <h2 className="text-[17px] font-semibold text-espresso">{dict.legal.contactTitle}</h2>
                {details.length > 0 && (
                  <dl className="mt-3 grid gap-1.5 text-[14.5px]">
                    {details.map(([k, v]) => (
                      <div key={k} className="flex flex-wrap gap-x-2">
                        <dt className="text-cocoa/75">{k}:</dt>
                        <dd className="font-medium text-espresso">{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <ul className="mt-3 flex flex-wrap gap-2">
                  {activeSocials.map((s) => (
                    <li key={s.key}>
                      <a href={s.href} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-full bg-paper px-4 text-[14px] font-semibold capitalize text-espresso ring-1 ring-cocoa/10 hover:bg-ivory">
                        {s.key === "tiktok" ? "TikTok" : s.key === "facebook" ? "Facebook" : "Instagram"}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
              <p className="mt-6 text-[12.5px] text-cocoa/60">{dict.legal.review}</p>
            </article>
          </div>
        </div>
      </main>
      <SiteFooter dict={dict} locale={loc} logo={<Logo className="h-7 sm:h-8" />} />
    </>
  );
}

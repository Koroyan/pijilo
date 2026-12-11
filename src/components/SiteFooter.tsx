import { ArrowUp } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { legalPages, legalSlugs } from "@/content/legal";
import { getBusiness } from "@/lib/server/settings";
import { locales, localeMeta, type Locale } from "@/i18n/config";
import { fill } from "@/lib/format";
import { TriHearts } from "./art";
import { FooterLanguageLinks } from "./FooterLanguageLinks";
import { SocialLinks } from "./SocialLinks";

export function SiteFooter({ dict, locale, logo }: { dict: Dictionary; locale: Locale; logo: React.ReactNode }) {
  const year = new Date().getFullYear();
  // Business details (admin → Settings); empty values are not shown.
  const biz = getBusiness();

  return (
    <footer className="border-t border-cocoa/10 bg-cream pb-[calc(2rem+env(safe-area-inset-bottom))] pt-14 sm:pt-16">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col gap-10 md:flex-row md:items-start md:justify-between">
          <div>
            <a href={`/${locale}`} aria-label={dict.brand.home} className="inline-flex min-h-11 items-center">
              {logo}
            </a>
            <p className="mt-3 flex items-center gap-3 font-display text-xl italic text-cocoa [:lang(ka)_&]:not-italic [:lang(ka)_&]:text-base [:lang(ka)_&]:font-semibold">
              {dict.brand.slogan}
              <TriHearts size="size-2" />
            </p>
            <p className="mt-1 text-[13px] text-cocoa/75">{dict.footer.madeIn}</p>
          </div>

          <div className="flex flex-col gap-8 sm:flex-row sm:gap-14">
            <nav aria-label={dict.footer.pages}>
              <p className="mb-3 text-xs font-semibold tracking-[0.14em] text-cocoa/70 [:lang(ka)_&]:tracking-[0.02em]">{dict.footer.pages}</p>
              <ul className="grid grid-cols-2 gap-x-6 sm:grid-cols-1">
                {[
                  { href: `/${locale}`, label: dict.nav.homeLink },
                  { href: `/${locale}/shop`, label: dict.nav.shop },
                  { href: `/${locale}/market`, label: dict.nav.market },
                  { href: `/${locale}/order`, label: dict.nav.order },
                  { href: `/${locale}#gallery`, label: dict.nav.gallery },
                  { href: `/${locale}#prices`, label: dict.nav.prices },
                  { href: `/${locale}#faq`, label: dict.nav.faq },
                ].map((l) => (
                  <li key={l.href}>
                    <a href={l.href} className="inline-flex min-h-10 items-center text-[14px] text-cocoa transition-colors hover:text-espresso">
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <nav aria-label={dict.legal.heading}>
              <p className="mb-3 text-xs font-semibold tracking-[0.14em] text-cocoa/70 [:lang(ka)_&]:tracking-[0.02em]">{dict.legal.heading}</p>
              <ul className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-x-6 sm:grid-cols-1">
                {legalSlugs.map((s) => (
                  <li key={s} className="min-w-0">
                    {/* Long Georgian words ("კონფიდენციალურობის") may wrap on very narrow phones. */}
                    <a
                      href={`/${locale}/info/${s}`}
                      className="inline-flex min-h-10 items-center text-[14px] text-cocoa transition-colors [overflow-wrap:anywhere] hover:text-espresso"
                    >
                      {legalPages[s].title[locale]}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div>
              <p className="mb-3 text-xs font-semibold tracking-[0.14em] text-cocoa/70 [:lang(ka)_&]:tracking-[0.02em]">{dict.contact.follow}</p>
              <SocialLinks dict={dict} variant="icon" />
            </div>
            <div>
              <p className="mb-3 text-xs font-semibold tracking-[0.14em] text-cocoa/70 [:lang(ka)_&]:tracking-[0.02em]">{dict.footer.languages}</p>
              <FooterLanguageLinks
                current={locale}
                items={locales.map((l) => ({ locale: l, label: localeMeta[l].native }))}
              />
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col-reverse gap-4 border-t border-cocoa/10 pt-6 text-[12.5px] text-cocoa/75 sm:flex-row sm:items-center sm:justify-between">
          <p>
            {fill(dict.footer.rights, { year })}
            {biz.companyName && (
              <span className="mt-1 block">
                {[biz.companyName, biz.idCode && `${dict.legal.idCode}: ${biz.idCode}`, biz.address].filter(Boolean).join(" · ")}
              </span>
            )}
          </p>
          <a href="#top" className="inline-flex min-h-11 items-center gap-2 font-semibold text-cocoa transition-colors hover:text-espresso">
            {dict.footer.backToTop}
            <ArrowUp className="size-3.5" strokeWidth={2} />
          </a>
        </div>
      </div>
    </footer>
  );
}

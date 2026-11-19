import { ArrowRight, Check } from "lucide-react";
import { site } from "@/config/site";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { fill, formatPrice } from "@/lib/format";
import { FigurineArt, Heart, Sparkle } from "./art";
import { ChooseSizeButton, PricingPicker, type PricingLabels } from "./PricingControls";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

const maxCm = Math.max(...site.sizes.map((s) => s.cm));

export function Pricing({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const t = dict.pricing;
  const promo = site.promotion;
  const labels: PricingLabels = {
    unit: t.unit,
    featured: t.featured,
    cta: t.cta,
    ctaAria: t.ctaAria,
    pick: t.pick,
    includes: t.includes,
    descriptions: t.sizes,
  };

  return (
    <section id="prices" aria-labelledby="prices-title" className="relative py-20 sm:py-24 lg:py-32">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-10">
        <SectionHeading id="prices-title" eyebrow={t.eyebrow} title={t.title} align="center" />

        {promo.enabled && (
          <Reveal className="mx-auto mt-8 flex w-fit items-center gap-2.5 rounded-full border border-rose/40 bg-blush/50 px-5 py-2.5 text-sm font-semibold text-espresso">
            <Sparkle className="size-3.5 text-rose-deep" />
            {fill(t.promo, { count: promo.minFigurines, percent: promo.percent })}
          </Reveal>
        )}

        {/* phones: one interactive card */}
        <Reveal className="mt-10">
          <PricingPicker labels={labels} />
        </Reveal>

        {/* tablet & desktop: three cards */}
        <ul className="mt-14 hidden gap-5 md:grid md:grid-cols-3 md:items-end lg:gap-7">
          {site.sizes.map((size, i) => {
            const featured = size.featured;
            const scale = size.cm / maxCm;
            return (
              <Reveal
                as="li"
                key={size.id}
                delay={i * 0.1}
                className={`group relative flex flex-col overflow-hidden rounded-[2rem] transition-shadow duration-700 ease-soft ${
                  featured
                    ? "bg-gradient-to-b from-blush to-shell pb-2 shadow-lift ring-1 ring-rose/30"
                    : "bg-paper shadow-soft ring-1 ring-cocoa/[0.07] hover:shadow-lift"
                }`}
              >
                <div className="relative flex h-64 items-end justify-center px-6 pt-10 lg:h-72">
                  <div
                    aria-hidden="true"
                    className={`absolute inset-x-10 bottom-0 top-8 rounded-t-full ${featured ? "bg-paper/55" : "bg-cream"}`}
                  />
                  <div className="relative flex h-full items-end">
                    <FigurineArt
                      className={`relative w-auto transition-transform duration-700 ease-soft group-hover:-translate-y-1.5 group-hover:rotate-[-2deg] ${featured ? "text-rose-deep" : "text-cocoa/70"}`}
                      style={{ height: `${scale * 100}%` }}
                    />
                    <span aria-hidden="true" className="absolute -right-6 bottom-[6%] w-px bg-cocoa/30" style={{ height: `${scale * 92}%` }}>
                      <span className="absolute -left-1 top-0 h-px w-2.5 bg-cocoa/40" />
                      <span className="absolute -left-1 bottom-0 h-px w-2.5 bg-cocoa/40" />
                    </span>
                  </div>
                  {featured && <Sparkle aria-hidden="true" className="animate-float absolute right-[18%] top-[20%] size-4 text-rose-deep/70" />}
                </div>

                <div className="flex flex-col items-center gap-3 px-7 pb-7 pt-6 text-center">
                  {featured && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-paper/80 px-3 py-1 text-[11px] font-semibold tracking-[0.06em] text-rose-deep">
                      <Heart className="size-2.5" />
                      {t.featured}
                    </span>
                  )}
                  <h3 className="nums font-display text-[2.6rem] font-medium leading-none text-espresso">
                    {size.cm}
                    <span className="ml-1 font-sans text-sm font-semibold text-cocoa">{t.unit}</span>
                  </h3>
                  <p className="nums font-display text-[2.1rem] font-semibold leading-none text-espresso">{formatPrice(size.price)}</p>
                  <p className="min-h-[4.5rem] text-[14.5px] leading-relaxed text-cocoa">{t.sizes[size.id]}</p>
                  <ChooseSizeButton size={size} labels={labels} featured={featured} />
                </div>
              </Reveal>
            );
          })}
        </ul>

        <Reveal className="mt-10 hidden flex-wrap items-center justify-center gap-x-7 gap-y-2 md:flex">
          <span className="text-[13px] font-semibold text-espresso">{t.includesTitle}</span>
          {t.includes.map((item) => (
            <span key={item} className="flex items-center gap-2 text-[13.5px] text-cocoa">
              <span className="grid size-5 place-items-center rounded-full bg-blush text-rose-deep">
                <Check className="size-3" strokeWidth={2.6} />
              </span>
              {item}
            </span>
          ))}
        </Reveal>

        <Reveal className="mt-6 flex flex-col items-center gap-2 text-center">
          <p className="text-[13px] text-cocoa/80">{t.note}</p>
          <a href={`/${locale}/shop`} className="link-quiet text-[14.5px] text-espresso">
            {t.allProducts}
            <ArrowRight className="size-4" strokeWidth={1.8} />
          </a>
        </Reveal>
      </div>
    </section>
  );
}

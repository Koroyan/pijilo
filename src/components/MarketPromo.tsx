import { ArrowUpRight } from "lucide-react";
import { lines } from "@/config/market-taxonomy";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { fill } from "@/lib/format";
import { lineMedia, mediaUrl } from "@/lib/market/media";
import { getCatalog } from "@/lib/server/catalog";
import { Accent } from "./Accent";
import { Reveal } from "./Reveal";

const POSTERS = ["model-color", "model-air", "game-color", "true-metallic", "mecha-color", "premium"];

/** Cross-sell band on the home page: the Vallejo market (dark, like the market itself). */
export function MarketPromo({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const t = dict.marketPromo;
  const count = getCatalog().products.length;
  const covers = POSTERS.map((id) => ({ id, cover: lineMedia(id)?.cover, name: lines[id]?.name[locale] })).filter((c) => c.cover);

  return (
    <section aria-labelledby="market-promo-title" className="px-4 pb-16 sm:px-6 sm:pb-24 lg:px-10">
      <Reveal className="mx-auto max-w-[1240px] overflow-hidden rounded-[2rem] bg-[#0e0e0f] text-[#f5f2ed] shadow-lift">
        <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1fr_1.1fr] lg:gap-12 lg:p-14">
          <div>
            <p className="flex items-center gap-2.5 text-xs font-semibold tracking-[0.16em] text-[#ff8a4c] [:lang(ka)_&]:tracking-[0.04em]">
              <span aria-hidden className="h-px w-7 bg-[#ff8a4c]/60" />
              {t.eyebrow}
            </p>
            <h2 id="market-promo-title" className="t-display t-h2 mt-4 text-[#f5f2ed] [&_em]:text-[#ff8a4c]">
              <Accent text={t.title} />
            </h2>
            <p className="nums mt-4 max-w-md text-[15.5px] leading-relaxed text-[#b9b4ad]">{fill(t.text, { count })}</p>
            <a
              href={`/${locale}/market`}
              className="group mt-7 inline-flex min-h-[52px] items-center gap-3 rounded-full bg-[#ff6b2c] pl-6 pr-2 text-[15px] font-semibold text-white transition-colors hover:bg-[#ff7d45]"
            >
              {t.cta}
              <span className="grid size-9 place-items-center rounded-full bg-white text-[#0e0e0f] transition-transform duration-500 ease-soft group-hover:rotate-45">
                <ArrowUpRight className="size-4" strokeWidth={2} />
              </span>
            </a>
          </div>
          <ul className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {covers.map((c, i) => (
              <li key={c.id} className={i % 3 === 1 ? "translate-y-4" : ""}>
                <a href={`/${locale}/market?line=${c.id}`} className="group block overflow-hidden rounded-2xl ring-1 ring-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={mediaUrl(c.cover!)}
                    alt={c.name ?? ""}
                    loading="lazy"
                    decoding="async"
                    className="aspect-[3/4] w-full object-cover transition-transform duration-700 ease-soft group-hover:scale-105"
                  />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    </section>
  );
}

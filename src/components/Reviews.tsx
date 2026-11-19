import { site } from "@/config/site";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { Heart } from "./art";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

/** Real customer words from config/site.ts. Renders nothing until reviews are added. */
export function Reviews({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  if (site.reviews.length === 0) return null;
  return (
    <section aria-labelledby="reviews-title" className="py-16 sm:py-20">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-10">
        <SectionHeading id="reviews-title" eyebrow={dict.reviews.eyebrow} title={dict.reviews.title} align="center" />
        <ul className="no-scrollbar -mx-4 mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
          {site.reviews.map((review, i) => (
            <Reveal as="li" key={review.name + i} delay={i * 0.08} className="w-[82%] shrink-0 snap-start md:w-auto">
              <figure className="grain flex h-full flex-col justify-between rounded-[1.75rem] bg-paper p-6 shadow-soft ring-1 ring-cocoa/[0.06]">
                <blockquote className="font-display text-xl leading-snug text-espresso [:lang(ka)_&]:text-base [:lang(ka)_&]:font-semibold">
                  “{review.text[locale]}”
                </blockquote>
                <figcaption className="mt-5 flex items-center gap-2 text-sm font-semibold text-cocoa">
                  <Heart className="size-3 text-rose" />
                  {review.name}
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

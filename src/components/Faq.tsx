import { Plus } from "lucide-react";
import { getDelivery } from "@/lib/server/settings";
import type { Dictionary } from "@/i18n";
import { fill, formatPrice } from "@/lib/format";
import { HeartLine } from "./art";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

/** FAQ answers with delivery prices filled in from config. Also used for FAQPage structured data. */
export function faqItems(dict: Dictionary) {
  const fees = getDelivery();
  const values = { tbilisi: formatPrice(fees.tbilisi), regions: formatPrice(fees.regions) };
  return dict.faq.items.map((item) => ({ q: item.q, a: fill(item.a, values) }));
}

export function Faq({ dict }: { dict: Dictionary }) {
  const items = faqItems(dict);
  return (
    <section id="faq" aria-labelledby="faq-title" className="relative py-20 sm:py-24 lg:py-28">
      <div className="mx-auto grid max-w-[1240px] gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-16 lg:px-10">
        <div className="lg:col-span-4">
          <SectionHeading id="faq-title" eyebrow={dict.faq.eyebrow} title={dict.faq.title} />
          <HeartLine aria-hidden="true" className="animate-float-slow mt-8 hidden w-12 text-rose lg:block" />
        </div>
        <Reveal className="lg:col-span-8">
          <ul className="divide-y divide-cocoa/10 border-y border-cocoa/10">
            {items.map((item) => (
              <li key={item.q}>
                <details className="group">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left [&::-webkit-details-marker]:hidden">
                    <span className="text-[15.5px] font-semibold text-espresso sm:text-base">{item.q}</span>
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-blush/70 text-espresso transition-transform duration-500 ease-soft group-open:rotate-45">
                      <Plus className="size-4" strokeWidth={2} />
                    </span>
                  </summary>
                  <p className="max-w-2xl pb-5 pr-12 text-[14.5px] leading-relaxed text-cocoa">{item.a}</p>
                </details>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

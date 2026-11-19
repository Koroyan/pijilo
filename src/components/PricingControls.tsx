"use client";

import { AnimatePresence, m } from "motion/react";
import { ArrowDown, Check } from "lucide-react";
import { site, type SizeOption } from "@/config/site";
import { fill, formatPrice } from "@/lib/format";
import { FigurineArt, Heart } from "./art";
import { useCart } from "./CartContext";
import { scrollToBuilder, useOrder } from "./OrderContext";

export type PricingLabels = {
  unit: string;
  featured: string;
  cta: string;
  ctaAria: string;
  pick: string;
  includes: string[];
  descriptions: Record<string, string>;
};

const maxCm = Math.max(...site.sizes.map((s) => s.cm));

/**
 * Card button: picks the size and moves to the order form.
 * If the visitor already has a cart, the figurine is added to it so nothing gets lost.
 */
export function ChooseSizeButton({ size, labels, featured }: { size: SizeOption; labels: PricingLabels; featured: boolean }) {
  const { setSize } = useOrder();
  const { lines, add } = useCart();
  return (
    <button
      type="button"
      onClick={() => {
        setSize(size.id);
        if (lines.length > 0) add("individual", size.id, { increment: false });
        scrollToBuilder();
      }}
      aria-label={fill(labels.ctaAria, { cm: size.cm, price: formatPrice(size.price) })}
      className={`group/btn mt-1 inline-flex min-h-12 w-full items-center justify-between gap-2 rounded-full pl-5 pr-1.5 text-sm font-semibold transition-colors duration-300 ${
        featured
          ? "bg-espresso text-ivory hover:bg-cocoa"
          : "border border-cocoa/20 text-espresso hover:border-espresso hover:bg-espresso hover:text-ivory"
      }`}
    >
      {labels.cta}
      <span
        className={`grid size-9 place-items-center rounded-full transition-transform duration-500 ease-soft group-hover/btn:translate-y-0.5 ${
          featured ? "bg-ivory text-espresso" : "bg-blush text-espresso"
        }`}
      >
        <ArrowDown className="size-4" strokeWidth={2} />
      </span>
    </button>
  );
}

/** Phone layout: one size lineup, a segmented picker and a single detail card. */
export function PricingPicker({ labels }: { labels: PricingLabels }) {
  const { size, setSize } = useOrder();
  const active = site.sizes.find((s) => s.id === size) ?? site.sizes[0];

  return (
    <div className="mx-auto max-w-md md:hidden">
      {/* lineup */}
      <div aria-hidden="true" className="grain relative flex h-48 items-end justify-center gap-5 overflow-hidden rounded-t-[2rem] bg-gradient-to-b from-blush/70 to-shell px-6 pt-6">
        <div className="absolute inset-x-10 bottom-0 top-8 rounded-t-full bg-paper/50" />
        {site.sizes.map((s) => {
          const on = s.id === active.id;
          return (
            <button
              key={s.id}
              type="button"
              tabIndex={-1}
              onClick={() => setSize(s.id)}
              className="relative flex h-full flex-col items-center justify-end pb-3"
            >
              <FigurineArt
                className={`w-auto transition-all duration-500 ease-soft ${on ? "text-rose-deep" : "text-cocoa/35"}`}
                style={{ height: `${(s.cm / maxCm) * 74}%` }}
              />
              <span className={`mt-1.5 text-[11px] font-semibold transition-colors ${on ? "text-espresso" : "text-cocoa/50"}`}>
                {s.cm} {labels.unit}
              </span>
            </button>
          );
        })}
      </div>

      <div className="rounded-b-[2rem] bg-paper p-5 shadow-lift ring-1 ring-cocoa/[0.07]">
        {/* segmented control */}
        <fieldset className="min-w-0">
          <legend className="sr-only">{labels.pick}</legend>
          <div className="grid grid-cols-3 gap-1 rounded-full bg-cream p-1">
            {site.sizes.map((s) => (
              <label key={s.id} className="relative cursor-pointer">
                <input type="radio" name="size-picker" className="peer sr-only" checked={s.id === active.id} onChange={() => setSize(s.id)} />
                <span className="flex min-h-11 items-center justify-center rounded-full text-sm font-semibold text-cocoa transition-all duration-300 peer-checked:bg-espresso peer-checked:text-ivory peer-checked:shadow-soft peer-focus-visible:ring-2 peer-focus-visible:ring-cocoa">
                  {s.cm} {labels.unit}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={active.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="pt-5"
          >
            <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
              <p className="nums whitespace-nowrap font-display text-[2.6rem] font-semibold leading-none text-espresso">{formatPrice(active.price)}</p>
              {active.featured && (
                <span className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-blush px-3 py-1 text-[11px] font-semibold text-rose-deep">
                  <Heart className="size-2.5" />
                  {labels.featured}
                </span>
              )}
            </div>
            <p className="mt-3 text-[14px] leading-relaxed text-cocoa">{labels.descriptions[active.id]}</p>
          </m.div>
        </AnimatePresence>

        <ul className="mt-4 space-y-1.5">
          {labels.includes.map((item) => (
            <li key={item} className="flex items-center gap-2.5 text-[13.5px] text-espresso">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-blush text-rose-deep">
                <Check className="size-3" strokeWidth={2.6} />
              </span>
              {item}
            </li>
          ))}
        </ul>

        <div className="mt-5">
          <ChooseSizeButton size={active} labels={labels} featured />
        </div>
      </div>
    </div>
  );
}

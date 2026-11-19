"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import type { Locale } from "@/i18n/config";
import type { PricedLine } from "@/lib/cart";
import { formatPrice } from "@/lib/format";
import { FigurineArt } from "./art";
import { useCart } from "./CartContext";

export type CartLineLabels = { remove: string; decrease: string; increase: string; priceOnRequest: string };

/** Editable list of cart lines — used in the cart drawer and the order form. */
export function CartLines({
  lines,
  locale,
  labels,
  images,
  compact = false,
}: {
  lines: PricedLine[];
  locale: Locale;
  labels: CartLineLabels;
  images: Record<string, string | null>;
  compact?: boolean;
}) {
  const { setQty, remove } = useCart();
  return (
    <ul className="divide-y divide-cocoa/10">
      <AnimatePresence initial={false}>
        {lines.map(({ item, product, variant, lineTotal }) => {
          const src = images[product.id];
          return (
            <m.li
              key={`${item.productId}-${item.variantId}`}
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className={`flex gap-3 ${compact ? "py-3" : "py-4"}`}>
                <span className={`grid shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-shell to-blush ${compact ? "size-14" : "size-16"}`}>
                  {src ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={src} alt="" className="size-full object-cover" />
                  ) : (
                    <FigurineArt variant={product.art} className={`${product.art === "pair" ? "w-[80%]" : "h-[80%]"} text-cocoa/50`} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-espresso">{product.title[locale]}</p>
                      <p className="text-[12.5px] text-cocoa/80">{variant.label[locale]}</p>
                    </div>
                    <p className="nums max-w-[45%] shrink-0 text-right text-[14px] font-semibold leading-snug text-espresso">
                      {lineTotal === null ? <span className="text-[12px] font-medium text-cocoa">{labels.priceOnRequest}</span> : formatPrice(lineTotal)}
                    </p>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <div className="inline-flex items-center rounded-full border border-cocoa/15 bg-paper">
                      <button
                        type="button"
                        onClick={() => setQty(item.productId, item.variantId, item.qty - 1)}
                        aria-label={labels.decrease}
                        className="grid size-9 place-items-center rounded-full text-cocoa transition-colors hover:bg-blush/60"
                      >
                        <Minus className="size-3.5" strokeWidth={2.2} />
                      </button>
                      <span className="nums w-7 text-center text-[14px] font-semibold text-espresso" aria-live="polite">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQty(item.productId, item.variantId, item.qty + 1)}
                        aria-label={labels.increase}
                        disabled={item.qty >= 10}
                        className="grid size-9 place-items-center rounded-full text-cocoa transition-colors hover:bg-blush/60 disabled:opacity-40"
                      >
                        <Plus className="size-3.5" strokeWidth={2.2} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(item.productId, item.variantId)}
                      aria-label={`${labels.remove}: ${product.title[locale]}`}
                      className="grid size-9 place-items-center rounded-full text-cocoa/60 transition-colors hover:bg-blush/60 hover:text-rose-deep"
                    >
                      <Trash2 className="size-4" strokeWidth={1.8} />
                    </button>
                  </div>
                </div>
              </div>
            </m.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

/** "Total: 498 ₾ + on request" */
export function cartTotalText(total: number, hasQuote: boolean, plusQuote: string, onlyQuote: string) {
  if (total === 0 && hasQuote) return onlyQuote;
  return `${formatPrice(total)}${hasQuote ? ` ${plusQuote}` : ""}`;
}

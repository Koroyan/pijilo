"use client";

import { AnimatePresence, m } from "motion/react";
import { ShoppingBag } from "lucide-react";
import { fill } from "@/lib/format";
import { useCart } from "./CartContext";
import { cartTotalText } from "./CartLines";

/** Phone-only sticky bar on the shop page: appears once something is in the cart. */
export function CartBar({ labels }: { labels: { view: string; items: string; plusQuote: string; priceOnRequest: string } }) {
  const { count, total, hasQuote, ready, openCart } = useCart();
  return (
    <AnimatePresence>
      {ready && count > 0 && (
        <m.div
          initial={{ y: 90, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 90, opacity: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] md:hidden"
        >
          <button
            type="button"
            onClick={openCart}
            aria-label={`${labels.view} — ${fill(labels.items, { count })}`}
            className="mx-auto flex h-14 w-full max-w-md items-center justify-between gap-3 rounded-full bg-espresso/95 pl-5 pr-2 text-[15px] font-semibold text-ivory shadow-[0_16px_40px_-12px_rgb(57_47_44/0.55)] ring-1 ring-ivory/10 backdrop-blur-md active:scale-[0.98]"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <ShoppingBag className="size-5 shrink-0" strokeWidth={1.8} />
              <span className="nums truncate text-[14px] font-semibold">{fill(labels.items, { count })}</span>
            </span>
            <span className="nums shrink-0 rounded-full bg-ivory px-3.5 py-2 text-[13px] font-bold text-espresso">
              {cartTotalText(total, hasQuote, labels.plusQuote, labels.priceOnRequest)}
            </span>
          </button>
        </m.div>
      )}
    </AnimatePresence>
  );
}

"use client";

import { AnimatePresence, m } from "motion/react";
import { ArrowDown, ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";
import { fill } from "@/lib/format";
import { useCart } from "./CartContext";
import { cartTotalText } from "./CartLines";

type CartBarLabels = { view: string; items: string; plusQuote: string; priceOnRequest: string };

/**
 * Subtle sticky action for phones, shown after the hero.
 * Empty cart → "Order a figurine" (scrolls to the order form).
 * With items → "View cart · total" (opens the cart).
 * Steps aside while the order form, contact section or footer is on screen.
 */
export function MobileOrderBar({ label, price, cartLabels }: { label: string; price: string; cartLabels: CartBarLabels }) {
  const [pastHero, setPastHero] = useState(false);
  const [covered, setCovered] = useState(false);
  const { count, total, hasQuote, ready, openCart } = useCart();

  useEffect(() => {
    const onScroll = () => setPastHero(window.scrollY > window.innerHeight * 0.85);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const targets = ["order", "contact"].map((id) => document.getElementById(id));
    targets.push(document.querySelector("footer"));
    const visible = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target)));
        setCovered(visible.size > 0);
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    targets.forEach((t) => t && observer.observe(t));

    return () => {
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, []);

  const show = pastHero && !covered;
  const hasCart = ready && count > 0;
  const barClass =
    "mx-auto flex h-14 w-full max-w-md items-center justify-between gap-3 rounded-full bg-espresso/95 pl-6 pr-2 text-[15px] font-semibold text-ivory shadow-[0_16px_40px_-12px_rgb(57_47_44/0.55)] ring-1 ring-ivory/10 backdrop-blur-md active:scale-[0.98]";

  return (
    <AnimatePresence>
      {show && (
        <m.div
          initial={{ y: 90, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 90, opacity: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] md:hidden"
        >
          {hasCart ? (
            <button
              type="button"
              onClick={openCart}
              aria-label={`${cartLabels.view} — ${fill(cartLabels.items, { count })}`}
              className={barClass}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <ShoppingBag className="size-5 shrink-0" strokeWidth={1.8} />
                <span className="nums truncate text-[14px] font-semibold">{fill(cartLabels.items, { count })}</span>
              </span>
              <span className="nums shrink-0 rounded-full bg-ivory px-3.5 py-2 text-[13px] font-bold text-espresso">
                {cartTotalText(total, hasQuote, cartLabels.plusQuote, cartLabels.priceOnRequest)}
              </span>
            </button>
          ) : (
            <a href="#order" className={barClass}>
              <span className="truncate">{label}</span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="nums rounded-full bg-ivory/12 px-2.5 py-1 text-[12px] font-semibold text-apricot">{price}</span>
                <span className="grid size-10 place-items-center rounded-full bg-ivory text-espresso">
                  <ArrowDown className="size-4" strokeWidth={2} />
                </span>
              </span>
            </a>
          )}
        </m.div>
      )}
    </AnimatePresence>
  );
}

"use client";

import { ArrowRight, ShoppingBag, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Locale } from "@/i18n/config";
import { fill } from "@/lib/format";
import { useCart } from "./CartContext";
import { CartLines, cartTotalText } from "./CartLines";

export type CartLabels = {
  title: string;
  close: string;
  empty: string;
  emptyText: string;
  browse: string;
  checkout: string;
  continue: string;
  remove: string;
  decrease: string;
  increase: string;
  total: string;
  plusQuote: string;
  deliveryNote: string;
  items: string;
  priceOnRequest: string;
};

/** Cart panel: a side drawer on desktop, a bottom sheet on phones (native <dialog>: focus trap + Esc). */
export function CartDrawer({ labels, locale, images }: { labels: CartLabels; locale: Locale; images: Record<string, string | null> }) {
  const { lines, total, hasQuote, count, isOpen, closeCart } = useCart();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
      document.documentElement.style.overflow = "hidden";
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const onClose = () => {
      document.documentElement.style.overflow = "";
      closeCart();
    };
    dialog.addEventListener("close", onClose);
    return () => dialog.removeEventListener("close", onClose);
  }, [closeCart]);

  const close = () => ref.current?.close();

  return (
    <dialog ref={ref} aria-labelledby="cart-title" className="sheet" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet-panel grain flex flex-col bg-ivory text-espresso shadow-lift">
        <div className="flex items-center justify-between border-b border-cocoa/10 px-5 py-4">
          <div>
            <h2 id="cart-title" className="font-display text-2xl font-semibold leading-tight [:lang(ka)_&]:text-xl">
              {labels.title}
            </h2>
            {count > 0 && <p className="nums text-[12.5px] text-cocoa/75">{fill(labels.items, { count })}</p>}
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={labels.close}
            className="grid size-11 place-items-center rounded-full bg-cream text-espresso transition-colors hover:bg-blush"
          >
            <X className="size-5" strokeWidth={1.8} />
          </button>
        </div>

        {lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 py-14 text-center">
            <span className="grid size-16 place-items-center rounded-full bg-blush text-rose-deep">
              <ShoppingBag className="size-7" strokeWidth={1.6} />
            </span>
            <p className="font-display text-xl font-semibold [:lang(ka)_&]:text-lg">{labels.empty}</p>
            <p className="text-[14px] text-cocoa">{labels.emptyText}</p>
            <a href={`/${locale}/shop`} className="btn btn-primary mt-3 pr-2">
              {labels.browse}
              <span className="btn-dot">
                <ArrowRight className="size-4" strokeWidth={2} />
              </span>
            </a>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-5">
              <CartLines lines={lines} locale={locale} images={images} labels={labels} />
            </div>
            <div className="border-t border-cocoa/10 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[14px] font-semibold text-cocoa">{labels.total}</span>
                <span className="nums font-display text-2xl font-semibold">
                  {cartTotalText(total, hasQuote, labels.plusQuote, labels.priceOnRequest)}
                </span>
              </div>
              <p className="mt-1 text-[12px] text-cocoa/75">{labels.deliveryNote}</p>
              <a href={`/${locale}/order#order`} className="btn btn-primary mt-4 w-full justify-between pl-6">
                {labels.checkout}
                <span className="btn-dot">
                  <ArrowRight className="size-4" strokeWidth={2} />
                </span>
              </a>
              <button type="button" onClick={close} className="link-quiet mx-auto mt-1 flex text-[14px]">
                {labels.continue}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}

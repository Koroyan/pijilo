"use client";

import { ArrowRight, Check, Clock, ShoppingBag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Locale } from "@/i18n/config";
import { fill } from "@/lib/format";
import { useMarketCart } from "./MarketCart";
import { Stepper } from "./MarketCartDrawer";

/** Quantity + "Add to cart" + "Buy now" on the product page (with a sticky bar on phones). */
export function BuyBox({
  productId,
  price,
  max,
  onShelf = null,
  partialText = "",
  lead = "",
  locale,
  t,
}: {
  productId: string;
  price: string;
  /** Most units one order can take (0 = sold out). */
  max: number;
  /** Units on the shelf for a product that can also be ordered in (null = not needed). */
  onShelf?: number | null;
  /** "{now} in stock, the other {rest} arrive {lead}." */
  partialText?: string;
  lead?: string;
  locale: Locale;
  t: { addToCart: string; buyNow: string; added: string; qty: string; decrease: string; increase: string; outOfStock: string };
}) {
  const { add } = useMarketCart();
  const router = useRouter();
  const [qty, setQty] = useState(1);
  const [done, setDone] = useState(false);

  const onAdd = () => {
    add(productId, qty);
    setDone(true);
    window.setTimeout(() => setDone(false), 1600);
  };

  const onBuy = () => {
    add(productId, qty);
    router.push(`/${locale}/market/checkout`);
  };

  if (max < 1) {
    return (
      <>
        <p className="inline-flex min-h-[52px] w-full items-center justify-center rounded-full bg-cocoa/10 text-[15px] font-semibold text-cocoa">{t.outOfStock}</p>
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-cocoa/10 bg-ivory/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl md:hidden">
          <div className="mx-auto flex max-w-md items-center gap-3">
            <p className="nums shrink-0 text-[18px] font-bold text-espresso">{price}</p>
            <p className="flex min-h-12 flex-1 items-center justify-center rounded-full bg-cocoa/10 text-[14.5px] font-semibold text-cocoa">{t.outOfStock}</p>
          </div>
        </div>
      </>
    );
  }

  const addButton = (extra = "") => (
    <button
      type="button"
      onClick={onAdd}
      className={`inline-flex min-h-[52px] items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-[14.5px] font-semibold transition-colors sm:px-6 sm:text-[15px] ${
        done ? "bg-rose-deep text-ivory" : "bg-espresso text-ivory hover:bg-cocoa"
      } ${extra}`}
    >
      {done ? <Check className="size-[18px]" strokeWidth={2.4} /> : <ShoppingBag className="size-[18px]" strokeWidth={1.9} />}
      {done ? t.added : t.addToCart}
    </button>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div aria-label={t.qty} className="shrink-0">
          <Stepper qty={qty} onChange={(n) => setQty(Math.min(max, Math.max(1, n)))} t={t} max={max} />
        </div>
        {addButton("flex-1 min-w-0")}
      </div>
      {onShelf !== null && onShelf > 0 && qty > onShelf && (
        <p className="nums mt-2.5 flex items-start gap-2 text-[13px] leading-snug text-cocoa">
          <Clock className="mt-px size-4 shrink-0 text-[#f0b44c]" strokeWidth={2} />
          {fill(partialText, { now: onShelf, rest: qty - onShelf, lead })}
        </p>
      )}
      <button
        type="button"
        onClick={onBuy}
        className="mt-3 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full border border-espresso text-[15px] font-semibold text-espresso transition-colors hover:bg-espresso hover:text-ivory"
      >
        {t.buyNow}
        <ArrowRight className="size-4" strokeWidth={2} />
      </button>

      {/* sticky bar on phones */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-cocoa/10 bg-ivory/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl md:hidden">
        <div className="mx-auto flex max-w-md items-center gap-3">
          <p className="nums shrink-0 text-[18px] font-bold text-espresso">{price}</p>
          {addButton("flex-1 min-h-12")}
        </div>
      </div>
    </>
  );
}

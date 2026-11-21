"use client";

import { AnimatePresence, m } from "motion/react";
import { ArrowRight, Check, Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { market } from "@/config/market";
import type { Locale } from "@/i18n/config";
import { fill, formatPrice } from "@/lib/format";
import { maxOrderQty } from "@/lib/market/catalog";
import { useCatalog } from "./CatalogContext";
import { useMarketCart } from "./MarketCart";
import { ProductVisual } from "./ProductVisual";
import { LineAvailability } from "./StockLine";

export type MarketCartLabels = {
  title: string;
  close: string;
  empty: string;
  browse: string;
  checkout: string;
  continue: string;
  remove: string;
  decrease: string;
  increase: string;
  total: string;
  deliveryNote: string;
  items: string;
  added: string;
  view: string;
};

export function MarketCartDrawer({ locale, t }: { locale: Locale; t: MarketCartLabels }) {
  const { lines, count, subtotal, isOpen, close, setQty, remove, lastAdded, open } = useMarketCart();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) {
      d.showModal();
      document.documentElement.style.overflow = "hidden";
    } else if (!isOpen && d.open) d.close();
  }, [isOpen]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onClose = () => {
      document.documentElement.style.overflow = "";
      close();
    };
    d.addEventListener("close", onClose);
    return () => d.removeEventListener("close", onClose);
  }, [close]);

  return (
    <>
      <AddedToast lastAdded={lastAdded} onOpen={open} t={t} />
      <dialog ref={ref} aria-labelledby="mcart-title" className="sheet" onClick={(e) => e.target === e.currentTarget && ref.current?.close()}>
        <div className="sheet-panel flex flex-col bg-ivory text-espresso shadow-lift">
          <div className="flex items-center justify-between border-b border-cocoa/10 px-5 py-4">
            <div>
              <h2 id="mcart-title" className="text-[19px] font-semibold">
                {t.title}
              </h2>
              {count > 0 && <p className="nums text-[12.5px] text-cocoa/70">{fill(t.items, { count })}</p>}
            </div>
            <button type="button" onClick={() => ref.current?.close()} aria-label={t.close} className="grid size-11 place-items-center rounded-full bg-cream hover:bg-blush">
              <X className="size-5" strokeWidth={1.8} />
            </button>
          </div>

          {lines.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 py-14 text-center">
              <span className="grid size-16 place-items-center rounded-full bg-cream text-cocoa">
                <ShoppingBag className="size-7" strokeWidth={1.5} />
              </span>
              <p className="text-[16px] font-semibold">{t.empty}</p>
              <button type="button" onClick={() => ref.current?.close()} className="link-quiet text-[14px]">
                {t.browse}
              </button>
            </div>
          ) : (
            <>
              <ul className="min-h-0 flex-1 divide-y divide-cocoa/10 overflow-y-auto px-5">
                {lines.map(({ product: p, qty, total }) => (
                  <li key={p.id} className="flex gap-3 py-3.5">
                    <Link href={`/${locale}/market/${p.slug}`} onClick={() => ref.current?.close()} className="size-16 shrink-0 overflow-hidden rounded-xl bg-plate p-1.5">
                      <ProductVisual product={p} size="thumb" />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="line-clamp-2 text-[14px] font-semibold leading-snug">{p.name}</p>
                          <p className="nums text-[12px] text-cocoa/65">
                            {p.ref}
                            {p.vol ? ` · ${p.vol}` : ""}
                          </p>
                          <LineAvailability product={p} qty={qty} locale={locale} />
                        </div>
                        <p className="nums shrink-0 text-[14px] font-bold">{formatPrice(total)}</p>
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <Stepper qty={qty} onChange={(n) => setQty(p.id, n)} t={t} max={maxOrderQty(p)} />
                        <button type="button" onClick={() => remove(p.id)} aria-label={`${t.remove}: ${p.name}`} className="grid size-9 place-items-center rounded-full text-cocoa/60 hover:bg-blush/60 hover:text-rose-deep">
                          <Trash2 className="size-4" strokeWidth={1.8} />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="border-t border-cocoa/10 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-[14px] font-semibold text-cocoa">{t.total}</span>
                  <span className="nums text-[22px] font-bold">{formatPrice(subtotal)}</span>
                </div>
                <p className="mt-0.5 text-[12px] text-cocoa/70">{t.deliveryNote}</p>
                <Link
                  href={`/${locale}/market/checkout`}
                  onClick={() => ref.current?.close()}
                  className="btn btn-primary mt-4 w-full justify-between pl-6"
                >
                  {t.checkout}
                  <span className="btn-dot">
                    <ArrowRight className="size-4" strokeWidth={2} />
                  </span>
                </Link>
                <button type="button" onClick={() => ref.current?.close()} className="link-quiet mx-auto mt-1 flex text-[14px]">
                  {t.continue}
                </button>
              </div>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}

export function Stepper({ qty, onChange, t, max = market.maxQty }: { qty: number; onChange: (n: number) => void; t: { decrease: string; increase: string }; max?: number }) {
  return (
    <div className="inline-flex items-center rounded-full border border-cocoa/15 bg-paper">
      <button type="button" onClick={() => onChange(qty - 1)} aria-label={t.decrease} className="grid size-9 place-items-center rounded-full text-cocoa hover:bg-blush/60">
        <Minus className="size-3.5" strokeWidth={2.2} />
      </button>
      <span className="nums w-8 text-center text-[14px] font-semibold">{qty}</span>
      <button
        type="button"
        onClick={() => onChange(qty + 1)}
        disabled={qty >= max}
        aria-label={t.increase}
        className="grid size-9 place-items-center rounded-full text-cocoa hover:bg-blush/60 disabled:opacity-40"
      >
        <Plus className="size-3.5" strokeWidth={2.2} />
      </button>
    </div>
  );
}

function AddedToast({ lastAdded, onOpen, t }: { lastAdded: { id: string; at: number } | null; onOpen: () => void; t: MarketCartLabels }) {
  const [shown, setShown] = useState<{ id: string; at: number } | null>(null);
  useEffect(() => {
    if (!lastAdded) return;
    setShown(lastAdded);
    const timer = window.setTimeout(() => setShown(null), 2600);
    return () => window.clearTimeout(timer);
  }, [lastAdded]);
  const { byId } = useCatalog();
  const product = shown ? byId.get(shown.id) : null;

  return (
    <AnimatePresence>
      {product && (
        <m.div
          key={shown!.at}
          role="status"
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-sm items-center gap-3 rounded-2xl bg-espresso p-2.5 pr-3 text-ivory shadow-lift sm:left-auto sm:right-6 sm:mx-0"
        >
          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-plate p-1">
            <ProductVisual product={product} size="thumb" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[12px] text-ivory/70">
              <Check className="size-3.5 text-apricot" strokeWidth={2.6} />
              {t.added}
            </p>
            <p className="truncate text-[13.5px] font-semibold">{product.name}</p>
          </div>
          <button type="button" onClick={onOpen} className="shrink-0 rounded-full bg-ivory px-3.5 py-2 text-[12.5px] font-bold text-espresso">
            {t.view}
          </button>
        </m.div>
      )}
    </AnimatePresence>
  );
}

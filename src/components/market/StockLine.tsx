"use client";

import { Clock } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { fill } from "@/lib/format";
import { onHand, stockState, toOrderQty, type MarketProduct } from "@/lib/market/catalog";
import { leadLong, leadShort, stockLabel, stockText } from "@/lib/market/stock-text";
import { useCatalog } from "./CatalogContext";

/** Colors that read well on the dark market theme. */
export const STOCK_GREEN = "#4cc38a";
export const STOCK_AMBER = "#f0b44c";

/** Availability under a product card: "In stock · 5", "Only 2 left", "To order · ~1 month", "Sold out". */
export function StockLine({ product, locale, className = "" }: { product: MarketProduct; locale: Locale; className?: string }) {
  const { preorder } = useCatalog();
  const state = stockState(product);
  const label = stockLabel(state, onHand(product), preorder.leadDays, locale);
  if (state === "preorder") {
    return (
      <p className={`flex items-center gap-1.5 text-[11.5px] font-medium text-cocoa/80 ${className}`}>
        <Clock className="size-3.5 shrink-0" style={{ color: STOCK_AMBER }} strokeWidth={2} />
        <span className="nums truncate">{label}</span>
      </p>
    );
  }
  if (state === "out") return <p className={`text-[11.5px] font-semibold text-cocoa/60 ${className}`}>{label}</p>;
  return (
    <p className={`nums flex items-center gap-1.5 text-[11.5px] font-semibold ${state === "low" ? "text-rose-deep" : ""} ${className}`} style={state === "in" ? { color: STOCK_GREEN } : undefined}>
      <span className="size-1.5 shrink-0 rounded-full bg-current" />
      {label}
    </p>
  );
}

/** Note on a cart / checkout line when some of its units have to be brought in. */
export function LineAvailability({ product, qty, locale }: { product: MarketProduct; qty: number; locale: Locale }) {
  const { preorder } = useCatalog();
  const later = toOrderQty(product, qty);
  if (!later) return null;
  const t = stockText(locale);
  const lead = leadShort(preorder.leadDays, locale);
  return (
    <p className="nums mt-0.5 flex items-center gap-1 text-[11.5px] font-medium text-cocoa/80">
      <Clock className="size-3 shrink-0" style={{ color: STOCK_AMBER }} strokeWidth={2.2} />
      {later === qty ? fill(t.lineAll, { lead }) : fill(t.linePart, { rest: later, lead })}
    </p>
  );
}

/** Checkout: one clear sentence when the order contains items that are brought in to order. */
export function PreorderNotice({ lines, locale }: { lines: { product: MarketProduct; qty: number }[]; locale: Locale }) {
  const { preorder } = useCatalog();
  if (!lines.some((l) => toOrderQty(l.product, l.qty) > 0)) return null;
  return (
    <div className="flex gap-2.5 rounded-xl bg-cream p-3.5 text-[13px] leading-relaxed text-cocoa ring-1 ring-white/5">
      <Clock className="mt-0.5 size-4 shrink-0" style={{ color: STOCK_AMBER }} strokeWidth={2} />
      <p>{fill(stockText(locale).checkoutNote, { lead: leadLong(preorder.leadDays, locale) })}</p>
    </div>
  );
}

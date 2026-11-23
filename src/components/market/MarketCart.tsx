"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { maxOrderQty, type MarketProduct } from "@/lib/market/catalog";
import { track } from "@/lib/market/track";
import { useCatalog } from "./CatalogContext";

const STORAGE_KEY = "pijilo-market-cart";

export type MarketLine = { product: MarketProduct; qty: number; total: number };

type MarketCartState = {
  lines: MarketLine[];
  count: number;
  subtotal: number;
  ready: boolean;
  qtyOf: (id: string) => number;
  add: (id: string, qty?: number) => void;
  setQty: (id: string, qty: number) => void;
  remove: (id: string) => void;
  clear: () => void;
  isOpen: boolean;
  open: () => void;
  close: () => void;
  /** Last added product (drives the small "added" toast). */
  lastAdded: { id: string; at: number } | null;
};

const Ctx = createContext<MarketCartState | null>(null);

export function MarketCartProvider({ children }: { children: ReactNode }) {
  const { byId } = useCatalog();
  const [items, setItems] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [lastAdded, setLastAdded] = useState<MarketCartState["lastAdded"]>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, number>;
      const clean: Record<string, number> = {};
      for (const [id, qty] of Object.entries(saved)) {
        const p = byId.get(id);
        if (p && Number(qty) > 0 && maxOrderQty(p) > 0) clean[id] = Math.min(maxOrderQty(p), Math.floor(Number(qty)));
      }
      setItems(clean);
    } catch {
      /* ignore */
    }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read the saved cart once
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
  }, [items, ready]);

  const setQty = useCallback(
    (id: string, qty: number) => {
      const p = byId.get(id);
      setItems((prev) => {
        const next = { ...prev };
        const max = p ? maxOrderQty(p) : 0;
        if (qty < 1 || max < 1) delete next[id];
        else next[id] = Math.min(max, Math.floor(qty));
        return next;
      });
    },
    [byId],
  );

  const add = useCallback(
    (id: string, qty = 1) => {
      const p = byId.get(id);
      if (!p || maxOrderQty(p) < 1) return;
      setItems((prev) => ({ ...prev, [id]: Math.min(maxOrderQty(p), (prev[id] ?? 0) + qty) }));
      setLastAdded({ id, at: Date.now() });
      track({ e: "cart", id, n: qty });
    },
    [byId],
  );

  const remove = useCallback((id: string) => setQty(id, 0), [setQty]);
  const clear = useCallback(() => setItems({}), []);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  const value = useMemo<MarketCartState>(() => {
    const lines = Object.entries(items)
      .map(([id, qty]) => {
        const product = byId.get(id);
        if (!product || maxOrderQty(product) < 1) return null;
        const q = Math.min(qty, maxOrderQty(product));
        return { product, qty: q, total: product.price * q };
      })
      .filter((l): l is MarketLine => l !== null);
    return {
      lines,
      count: lines.reduce((s, l) => s + l.qty, 0),
      subtotal: lines.reduce((s, l) => s + l.total, 0),
      ready,
      qtyOf: (id) => items[id] ?? 0,
      add,
      setQty,
      remove,
      clear,
      isOpen,
      open,
      close,
      lastAdded,
    };
  }, [items, byId, ready, add, setQty, remove, clear, isOpen, open, close, lastAdded]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMarketCart() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useMarketCart must be used inside <MarketCartProvider>");
  return ctx;
}

/** For shared components (the site header) that may render outside the market. */
export function useMarketCartOptional() {
  return useContext(Ctx);
}

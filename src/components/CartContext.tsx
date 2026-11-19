"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { MAX_LINES, MAX_QTY, parseCart, priceCart, type CartItem } from "@/lib/cart";

const STORAGE_KEY = "pijilo-cart";

type CartState = ReturnType<typeof priceCart> & {
  items: CartItem[];
  ready: boolean;
  /** Adds a product. With `increment: false` it only makes sure the line exists (no double-adding). */
  add: (productId: string, variantId: string, options?: { increment?: boolean; open?: boolean }) => void;
  setQty: (productId: string, variantId: string, qty: number) => void;
  remove: (productId: string, variantId: string) => void;
  clear: () => void;
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
};

const CartCtx = createContext<CartState | null>(null);

const same = (a: CartItem, productId: string, variantId: string) => a.productId === productId && a.variantId === variantId;

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  // Load the saved cart after hydration (localStorage may be unavailable).
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) setItems(priceCart(parseCart(JSON.parse(saved))).lines.map((l) => l.item));
    } catch {
      /* ignore */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
  }, [items, ready]);

  const add = useCallback<CartState["add"]>((productId, variantId, options = {}) => {
    const { increment = true, open = false } = options;
    setItems((prev) => {
      const existing = prev.find((i) => same(i, productId, variantId));
      if (existing) {
        if (!increment) return prev;
        return prev.map((i) => (same(i, productId, variantId) ? { ...i, qty: Math.min(MAX_QTY, i.qty + 1) } : i));
      }
      if (prev.length >= MAX_LINES) return prev;
      return [...prev, { productId, variantId, qty: 1 }];
    });
    if (open) setIsOpen(true);
  }, []);

  const setQty = useCallback<CartState["setQty"]>((productId, variantId, qty) => {
    setItems((prev) =>
      qty < 1
        ? prev.filter((i) => !same(i, productId, variantId))
        : prev.map((i) => (same(i, productId, variantId) ? { ...i, qty: Math.min(MAX_QTY, qty) } : i)),
    );
  }, []);

  const remove = useCallback<CartState["remove"]>((productId, variantId) => {
    setItems((prev) => prev.filter((i) => !same(i, productId, variantId)));
  }, []);

  const clear = useCallback(() => setItems([]), []);
  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);

  const value = useMemo<CartState>(
    () => ({ ...priceCart(items), items, ready, add, setQty, remove, clear, isOpen, openCart, closeCart }),
    [items, ready, add, setQty, remove, clear, isOpen, openCart, closeCart],
  );

  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export function useCart() {
  const ctx = useContext(CartCtx);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}

"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { site } from "@/config/site";

type SizeId = (typeof site.sizes)[number]["id"];

type OrderState = {
  size: SizeId;
  setSize: (size: SizeId) => void;
};

const OrderCtx = createContext<OrderState | null>(null);

/** Shared order choice: the size picked in Pricing is carried into the order form. */
export function OrderProvider({ children }: { children: ReactNode }) {
  const featured = site.sizes.find((s) => s.featured) ?? site.sizes[0];
  const [size, setSize] = useState<SizeId>(featured.id);
  return <OrderCtx.Provider value={{ size, setSize }}>{children}</OrderCtx.Provider>;
}

export function useOrder() {
  const ctx = useContext(OrderCtx);
  if (!ctx) throw new Error("useOrder must be used inside <OrderProvider>");
  return ctx;
}

export function scrollToBuilder() {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("order")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

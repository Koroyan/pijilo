"use client";

import { useEffect } from "react";
import { useMarketCart } from "./MarketCart";

/** Empties the market cart once a payment is confirmed. */
export function ClearMarketCart() {
  const { clear, ready } = useMarketCart();
  useEffect(() => {
    if (ready) clear();
  }, [ready, clear]);
  return null;
}

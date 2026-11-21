"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { buildCatalog, emptyPatch, type Catalog, type CatalogPatch } from "@/lib/market/catalog";

const Ctx = createContext<Catalog | null>(null);

/** The live market catalog in the browser: Vallejo data + the owner's patch sent by the server. */
export function MarketCatalogProvider({ patch, children }: { patch: CatalogPatch; children: ReactNode }) {
  const catalog = useMemo(() => buildCatalog(patch), [patch]);
  return <Ctx.Provider value={catalog}>{children}</Ctx.Provider>;
}

let fallback: Catalog | null = null;

export function useCatalog(): Catalog {
  const c = useContext(Ctx);
  if (c) return c;
  return (fallback ??= buildCatalog(emptyPatch));
}

import "server-only";
import { revalidatePath } from "next/cache";
import { buildCatalog, emptyPatch, type Catalog, type CatalogPatch, type CustomProduct, type ProductOverride } from "@/lib/market/catalog";
import { all } from "./db";
import { bumpCatalogVersion, catalogVersion, getPreorder, getPricing } from "./settings";

export type ProductRow = {
  id: string;
  custom: number;
  name: string | null;
  brand: string | null;
  category: string | null;
  vol: string | null;
  ref: string | null;
  barcode: string | null;
  description: string | null;
  image: string | null;
  cost: number | null;
  price: number | null;
  compare_at: number | null;
  stock: number | null;
  backorder: number | null;
  hidden: number;
  created_at: string;
  updated_at: string;
};

export const productRows = () => all<ProductRow>("SELECT * FROM products");

export function customFromRow(r: ProductRow): CustomProduct {
  return {
    id: r.id,
    slug: r.id,
    name: r.name ?? "",
    brand: r.brand ?? "",
    category: r.category ?? "other",
    vol: r.vol,
    ref: r.ref,
    barcode: r.barcode,
    price: r.price ?? 0,
    compareAt: r.compare_at,
    stock: r.stock,
    backorder: r.backorder === 0 || r.backorder === 1 ? r.backorder : null,
    image: r.image,
    description: r.description,
    hidden: Boolean(r.hidden),
  };
}

let warned = false;

/** The owner's changes on top of the Vallejo catalog. Never throws: without a database the shop runs on the plain catalog. */
export function getPatch(opts: { includeHidden?: boolean } = {}): CatalogPatch {
  try {
    const p = getPricing();
    const over: Record<string, ProductOverride> = {};
    const extra: CustomProduct[] = [];
    for (const r of productRows()) {
      if (r.custom) {
        if (r.hidden && !opts.includeHidden) continue;
        extra.push(customFromRow(r));
        continue;
      }
      const o: ProductOverride = {};
      if (r.price !== null) o.price = r.price;
      if (r.compare_at !== null) o.compareAt = r.compare_at;
      if (r.stock !== null) o.stock = r.stock;
      if (r.hidden) o.hidden = 1;
      if (r.barcode) o.barcode = r.barcode;
      if (r.backorder === 0 || r.backorder === 1) o.backorder = r.backorder;
      if (Object.keys(o).length) over[r.id] = o;
    }
    const pre = getPreorder();
    return {
      pricing: { multiplier: p.multiplier, eurToGel: p.eurToGel, priceBase: p.priceBase },
      preorder: { enabled: pre.enabled, leadDays: pre.leadDays },
      over,
      extra,
    };
  } catch (error) {
    if (!warned) {
      warned = true;
      console.warn("[catalog] database unavailable, using the plain catalog:", (error as Error).message);
    }
    return emptyPatch;
  }
}

const g = globalThis as unknown as { __pjCatalog?: { version: number; build: typeof buildCatalog; catalog: Catalog } };

/** The live storefront catalog (cached until the owner changes something, or the catalog code itself is reloaded). */
export function getCatalog(): Catalog {
  const version = catalogVersion();
  const cached = g.__pjCatalog;
  if (cached && cached.version === version && cached.build === buildCatalog) return cached.catalog;
  const catalog = buildCatalog(getPatch());
  g.__pjCatalog = { version, build: buildCatalog, catalog };
  return catalog;
}

/** Call after every admin change that affects prices, stock or products: refreshes the cached pages. */
export function catalogChanged() {
  bumpCatalogVersion();
  try {
    revalidatePath("/[locale]", "layout");
  } catch {
    // Not allowed while a page renders (e.g. the payment result page); the bumped version still
    // keeps prices and stock fresh for checkout, and the next admin change refreshes the pages.
  }
}

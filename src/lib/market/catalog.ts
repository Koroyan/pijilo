import raw from "@/data/market/client.json";
import { market } from "@/config/market";
import { categories, lineCategory, type DepartmentId } from "@/config/market-taxonomy";

/**
 * The PIJILO Market catalog = the Vallejo price lists (src/data/market/client.json, prices in EUR)
 * + the owner's changes from the admin panel (a small "patch": pricing, per-product overrides, own products).
 * The same function builds it on the server and in the browser, so prices always match.
 */

/** One product as sold in the PIJILO Market. Prices are GEL. */
export type MarketProduct = {
  id: string;
  ref: string;
  slug: string;
  name: string;
  line: string;
  range: string | null;
  vol: string | null;
  unitEur: number;
  srpEur: number | null;
  color: string | null;
  family: string | null;
  photo: string | null;
  /** true = official Vallejo product photo; false = catalog photo of the range / set. */
  realPhoto: boolean;
  /** No photo or color of its own: an example picture (path under /market/) — the range's real bottle, its cover … */
  example: string | null;
  /** Sets: the exact colors inside, as listed in the catalog. */
  palette: string[] | null;
  barcode: string | null;
  price: number;
  /** Old price, shown crossed out during a sale (null = no sale). */
  compareAt: number | null;
  /** Units in stock; null = not tracked (always available to order). */
  stock: number | null;
  /** Added by the owner in the admin panel (not from the Vallejo price list). */
  custom: boolean;
  brand: string;
  /** Own photo uploaded in the admin panel (URL). */
  image: string | null;
  description: string | null;
  dept: DepartmentId;
  category: string;
  /** How to draw the product when there is no photo. */
  shape: "bottle" | "tube" | "jar" | "spray" | "icon";
};

export type Pricing = {
  /** Site price = base € × multiplier × EUR→GEL, rounded up to a whole lari. */
  multiplier: number;
  eurToGel: number;
  priceBase: "unit" | "srp";
};

export type ProductOverride = { price?: number; compareAt?: number; stock?: number; hidden?: 1; barcode?: string };

export type CustomProduct = {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  vol: string | null;
  ref: string | null;
  barcode: string | null;
  price: number;
  compareAt: number | null;
  stock: number | null;
  image: string | null;
  description: string | null;
  hidden?: boolean;
};

export type CatalogPatch = {
  pricing: Pricing;
  over: Record<string, ProductOverride>;
  extra: CustomProduct[];
};

export type Catalog = {
  products: MarketProduct[];
  byId: Map<string, MarketProduct>;
  bySlug: Map<string, MarketProduct>;
  byBarcode: Map<string, MarketProduct>;
};

export const defaultPricing: Pricing = {
  multiplier: market.multiplier,
  eurToGel: market.eurToGel,
  priceBase: market.priceBase,
};

export const emptyPatch: CatalogPatch = { pricing: defaultPricing, over: {}, extra: [] };

/** Site price in GEL for a product's Vallejo prices (EUR). */
export function priceGel(unitEur: number, srpEur: number | null, pricing: Pricing = defaultPricing): number {
  const base = pricing.priceBase === "srp" && srpEur ? srpEur : unitEur;
  // Rounded up to a whole lari; the tiny epsilon keeps float noise (33.0000000001) from adding one.
  return Math.ceil(base * pricing.multiplier * pricing.eurToGel - 1e-9);
}

/** Category for own products that fit no Vallejo category. */
export const OTHER_CATEGORY = "other";

type Row = [string, string, string, string, string, string | null, string | null, number, number | null, string | null, string | null, string | null, string | null, (0 | 1)?, (string | null)?, (string[] | null)?];

function shapeOf(line: string, vol: string | null, color: string | null): MarketProduct["shape"] {
  if (line === "aerosol") return "spray";
  if (!color) return "icon";
  const v = (vol ?? "").toLowerCase();
  if (/(500 ml|750 ml|1 lt|5 lt)/.test(v)) return "jar";
  if (line === "artist-acrylic" || line === "studio-acrylic") return "tube";
  return "bottle";
}

const rows = raw as unknown as Row[];

export function buildCatalog(patch: CatalogPatch, opts: { includeHidden?: boolean } = {}): Catalog {
  const { pricing, over } = patch;
  const products: MarketProduct[] = [];

  for (const [id, ref, slug, name, line, range, vol, unitEur, srpEur, color, family, photo, barcode, real, example, palette] of rows) {
    const o = over[id];
    if (o?.hidden && !opts.includeHidden) continue;
    const cat = lineCategory(line);
    products.push({
      id,
      ref,
      slug,
      name,
      line,
      range,
      vol,
      unitEur,
      srpEur,
      color,
      family,
      photo,
      realPhoto: real === 1,
      example: example ?? null,
      palette: palette ?? null,
      barcode: o?.barcode ?? barcode,
      price: o?.price ?? priceGel(unitEur, srpEur, pricing),
      compareAt: o?.compareAt ?? null,
      stock: o?.stock ?? null,
      custom: false,
      brand: "Vallejo",
      image: null,
      description: null,
      dept: cat?.dept ?? "models",
      category: cat?.id ?? OTHER_CATEGORY,
      shape: shapeOf(line, vol, color),
    });
  }

  for (const c of patch.extra) {
    if (c.hidden && !opts.includeHidden) continue;
    const cat = categories.find((x) => x.id === c.category);
    products.push({
      id: c.id,
      ref: c.ref || c.barcode || "",
      slug: c.slug,
      name: c.name,
      line: "",
      range: null,
      vol: c.vol,
      unitEur: 0,
      srpEur: null,
      color: null,
      family: null,
      photo: null,
      realPhoto: false,
      example: null,
      palette: null,
      barcode: c.barcode,
      price: c.price,
      compareAt: c.compareAt,
      stock: c.stock,
      custom: true,
      brand: c.brand || "PIJILO",
      image: c.image,
      description: c.description,
      dept: cat?.dept ?? "models",
      category: cat?.id ?? OTHER_CATEGORY,
      shape: "icon",
    });
  }

  const byBarcode = new Map<string, MarketProduct>();
  for (const p of products) if (p.barcode) byBarcode.set(p.barcode, p);

  return {
    products,
    byId: new Map(products.map((p) => [p.id, p])),
    bySlug: new Map(products.map((p) => [p.slug, p])),
    byBarcode,
  };
}

/** Raw Vallejo catalog rows (admin uses them to look up a scanned barcode). */
export const catalogSize = rows.length;

/** How many of a product one order may contain (stock-aware). */
export function maxOrderQty(p: MarketProduct) {
  return p.stock === null ? market.maxQty : Math.max(0, Math.min(market.maxQty, p.stock));
}

export const isAvailable = (p: MarketProduct) => p.stock === null || p.stock > 0;

/** Sale percentage for the badge (e.g. 20 for -20%), or 0. */
export function salePercent(p: MarketProduct) {
  if (!p.compareAt || p.compareAt <= p.price) return 0;
  return Math.round((1 - p.price / p.compareAt) * 100);
}

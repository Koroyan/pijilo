import { findProduct, type Product, type Variant } from "@/config/products";

export type CartItem = { productId: string; variantId: string; qty: number };

export const MAX_QTY = 10;
export const MAX_LINES = 10;

export type PricedLine = { item: CartItem; product: Product; variant: Variant; lineTotal: number | null };

/**
 * Resolves cart items against the catalog (unknown products are dropped)
 * and adds up known prices. Used by the cart, the order form and the server.
 */
export function priceCart(items: CartItem[]) {
  const lines: PricedLine[] = [];
  for (const item of items.slice(0, MAX_LINES)) {
    const product = findProduct(item.productId);
    const variant = product?.variants.find((v) => v.id === item.variantId);
    if (!product || !variant) continue;
    const qty = Math.min(MAX_QTY, Math.max(1, Math.floor(item.qty) || 1));
    lines.push({ item: { ...item, qty }, product, variant, lineTotal: variant.price === null ? null : variant.price * qty });
  }
  const total = lines.reduce((sum, l) => sum + (l.lineTotal ?? 0), 0);
  const hasQuote = lines.some((l) => l.lineTotal === null);
  const count = lines.reduce((sum, l) => sum + l.item.qty, 0);
  return { lines, total, hasQuote, count };
}

/** Parses untrusted cart JSON (from localStorage or a request) into clean items. */
export function parseCart(raw: unknown): CartItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is CartItem => !!x && typeof x === "object" && typeof x.productId === "string" && typeof x.variantId === "string")
    .map((x) => ({ productId: x.productId.slice(0, 40), variantId: x.variantId.slice(0, 40), qty: Number(x.qty) || 1 }))
    .slice(0, MAX_LINES);
}

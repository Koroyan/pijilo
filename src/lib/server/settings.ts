import "server-only";
import { market } from "@/config/market";
import { site } from "@/config/site";
import { defaultPreorder, defaultPricing, type PreorderSettings, type Pricing } from "@/lib/market/catalog";
import { one, run } from "./db";

/** Owner-editable settings (admin → Settings). Defaults come from src/config. */
export type StoreSettings = {
  pricing: Pricing & { rateDate: string };
  delivery: { tbilisi: number; regions: number };
  /** A product with this many units or fewer on the shelf counts as "low stock". */
  lowStock: number;
  /** Selling products that are not in stock (brought in from the supplier) + the delivery time shown. */
  preorder: PreorderSettings;
};

const defaults: StoreSettings = {
  pricing: { ...defaultPricing, rateDate: market.rateDate },
  delivery: { tbilisi: site.delivery.tbilisi, regions: site.delivery.regions },
  lowStock: 3,
  preorder: defaultPreorder,
};

function read<K extends keyof StoreSettings>(key: K): StoreSettings[K] {
  try {
    const row = one<{ value: string }>("SELECT value FROM settings WHERE key = ?", key);
    if (!row) return defaults[key];
    const value = JSON.parse(row.value);
    return typeof defaults[key] === "object" ? { ...(defaults[key] as object), ...value } : value;
  } catch {
    return defaults[key];
  }
}

export function getSettings(): StoreSettings {
  return { pricing: read("pricing"), delivery: read("delivery"), lowStock: read("lowStock"), preorder: read("preorder") };
}

export const getPricing = () => read("pricing");
export const getDelivery = () => read("delivery");
export const getPreorder = () => read("preorder");

export function saveSetting<K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) {
  run(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    key,
    JSON.stringify(value),
  );
}

/** Bumped on every change that affects the storefront catalog (used to cache the merged catalog). */
export function catalogVersion(): number {
  try {
    const row = one<{ value: string }>("SELECT value FROM settings WHERE key = 'catalogVersion'");
    return row ? Number(row.value) : 0;
  } catch {
    return 0;
  }
}

export function bumpCatalogVersion() {
  run(
    "INSERT INTO settings (key, value) VALUES ('catalogVersion', '1') ON CONFLICT(key) DO UPDATE SET value = CAST(value AS INTEGER) + 1",
  );
}

import "server-only";
import { market } from "@/config/market";
import { site } from "@/config/site";
import { defaultPreorder, defaultPricing, type PreorderSettings, type Pricing } from "@/lib/market/catalog";
import { one, run } from "./db";

/** Business details shown on the legal pages and in the footer (card payment providers require them). */
export type Business = { companyName: string; idCode: string; address: string; email: string; phone: string };

/** Which events are sent to the owner's Telegram (figurine requests always are). */
export type NotifySettings = {
  /** Market: a new order, before payment. */
  webNew: boolean;
  /** Market: payment received — the full order. */
  webPaid: boolean;
  /** Market: payment declined / expired — a customer to call back. */
  webFailed: boolean;
  /** In-store sale from the scanner. */
  store: boolean;
  /** Bot: the day's summary every evening at 21:00 (live site only). */
  daily: boolean;
  /** Bot: last month's summary on the 1st at 10:00 (live site only). */
  monthly: boolean;
};

/** Owner-editable settings (admin → Settings). Defaults come from src/config. */
export type StoreSettings = {
  pricing: Pricing & { rateDate: string };
  delivery: { tbilisi: number; regions: number };
  /** A product with this many units or fewer on the shelf counts as "low stock". */
  lowStock: number;
  /** Selling products that are not in stock (brought in from the supplier) + the delivery time shown. */
  preorder: PreorderSettings;
  business: Business;
  /** Site photos uploaded in admin: photo slot (its path in /public, see config/images.ts) → file under uploads/. */
  photos: Record<string, string>;
  /** When the owner last downloaded a database backup (ISO time). */
  backupAt: string | null;
  notify: NotifySettings;
};

const defaults: StoreSettings = {
  pricing: { ...defaultPricing, rateDate: market.rateDate },
  delivery: { tbilisi: site.delivery.tbilisi, regions: site.delivery.regions },
  lowStock: 3,
  preorder: defaultPreorder,
  business: {
    companyName: site.legal.companyName ?? "",
    idCode: site.legal.idCode ?? "",
    address: site.legal.address ?? "",
    email: site.legal.email ?? "",
    phone: site.legal.phone ?? "",
  },
  photos: {},
  backupAt: null,
  notify: { webNew: true, webPaid: true, webFailed: true, store: true, daily: true, monthly: true },
};

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function read<K extends keyof StoreSettings>(key: K): StoreSettings[K] {
  try {
    const row = one<{ value: string }>("SELECT value FROM settings WHERE key = ?", key);
    if (!row) return defaults[key];
    const value = JSON.parse(row.value);
    const fallback: unknown = defaults[key];
    if (isPlainObject(fallback)) return (isPlainObject(value) ? { ...fallback, ...value } : fallback) as StoreSettings[K];
    return value as StoreSettings[K];
  } catch {
    return defaults[key];
  }
}

export function getSettings(): StoreSettings {
  return {
    pricing: read("pricing"),
    delivery: read("delivery"),
    lowStock: read("lowStock"),
    preorder: read("preorder"),
    business: read("business"),
    photos: read("photos"),
    backupAt: read("backupAt"),
    notify: read("notify"),
  };
}

export const getPricing = () => read("pricing");
export const getDelivery = () => read("delivery");
export const getPreorder = () => read("preorder");
export const getBusiness = () => read("business");
export const getSitePhotos = () => read("photos");
export const getNotify = () => read("notify");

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

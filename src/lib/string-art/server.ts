import "server-only";
import { join } from "node:path";
import { uploadsDir } from "@/lib/server/db";
import { getDelivery } from "@/lib/server/settings";
import { sizes } from "./engine";

/** Private files of one order: DATA_DIR/uploads/string-art/<reference>/ (never served publicly). */
export const folder = (reference: string) => join(/* turbopackIgnore: true */ uploadsDir, "string-art", reference);
export const isReference = (s: string) => /^SA-[0-9A-F]{12}$/.test(s);

/** Prices from the server's environment (STRING_PRICE_<size in mm>, GEL). Blank means a quote. */
export function stringConfig() {
  const prices: Record<string, number | null> = {};
  for (const s of sizes) {
    const p = Number(process.env[`STRING_PRICE_${s}`]);
    prices[String(s)] = Number.isFinite(p) && p >= 0.01 ? Math.round(p * 100) / 100 : null;
  }
  return { prices, delivery: getDelivery() };
}

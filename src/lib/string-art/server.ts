import "server-only";
import { join } from "node:path";
import { uploadsDir } from "@/lib/server/db";
import { getDelivery } from "@/lib/server/settings";
import { printSizes, sizes } from "./engine";

/** Private files of one order: DATA_DIR/uploads/string-art/<reference>/ (never served publicly). */
export const folder = (reference: string) => join(/* turbopackIgnore: true */ uploadsDir, "string-art", reference);
export const isReference = (s: string) => /^SA-[0-9A-F]{12}$/.test(s);

const price = (name: string) => {
  const p = Number(process.env[name]);
  return Number.isFinite(p) && p >= 0.01 ? Math.round(p * 100) / 100 : null;
};

/**
 * Prices from the server's environment (GEL; blank means a quote): STRING_PRICE_<size in mm> for
 * thread String Art, STRING_PRINT_PRICE_<size> for printed String Art.
 */
export function stringConfig() {
  const prices: Record<string, number | null> = {};
  for (const s of sizes) prices[String(s)] = price(`STRING_PRICE_${s}`);
  const printPrices: Record<string, number | null> = {};
  for (const s of printSizes) printPrices[String(s)] = price(`STRING_PRINT_PRICE_${s}`);
  return { prices, printPrices, delivery: getDelivery() };
}

import "server-only";
import { join } from "node:path";
import { getDelivery } from "@/lib/server/settings";
import { uploadsDir } from "@/lib/server/db";
import { adminConfigured } from "@/lib/admin/auth";
import { styles, heights } from "./engine";

export const folder = (reference: string) => join(/* turbopackIgnore: true */ uploadsDir, "lithophane", reference);
export function settings() {
  const prices: Record<string, number | null> = {};
  for (const style of styles)
    for (const h of heights) {
      const value = Number(process.env["LITHO_PRICE_" + style.toUpperCase() + "_" + h]);
      prices[style + "-" + h] = Number.isFinite(value) && value >= 0.01 && value <= 99999 ? Math.round(value * 100) / 100 : null;
    }
  return { prices, delivery: getDelivery(), open: adminConfigured() };
}

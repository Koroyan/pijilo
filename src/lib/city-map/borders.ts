import type { Locale } from "@/i18n/config";
import type { CitySpec, Point } from "./spec";
import data from "./borders.json";

// The same OSM city boundaries used by relief maps, plus Tbilisi's ten
// administrative districts. Rings simplified at print scale and saved north-up.
export const borders = data.places;
export type Border = typeof borders[number];
export function borderFrame(b: Border, locale: Locale): Pick<CitySpec,"shape"|"lat"|"lon"|"span"|"outline"|"place"> {
  return { shape: "boundary", lat: b.lat, lon: b.lon, span: b.span, outline: b.outline as Point[], place: b[locale] };
}

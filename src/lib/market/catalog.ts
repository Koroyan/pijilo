import raw from "@/data/market/client.json";
import { priceGel } from "@/config/market";
import { lineCategory, type DepartmentId } from "@/config/market-taxonomy";

/** One Vallejo product as sold in the PIJILO Market. Prices are GEL. */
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
  dept: DepartmentId;
  category: string;
  /** How to draw the product when there is no photo. */
  shape: "bottle" | "tube" | "jar" | "spray" | "icon";
};

type Row = [string, string, string, string, string, string | null, string | null, number, number | null, string | null, string | null, string | null, string | null, (0 | 1)?, (string | null)?, (string[] | null)?];

function shapeOf(line: string, vol: string | null, color: string | null): MarketProduct["shape"] {
  if (line === "aerosol") return "spray";
  if (!color) return "icon";
  const v = (vol ?? "").toLowerCase();
  if (/(500 ml|750 ml|1 lt|5 lt)/.test(v)) return "jar";
  if (line === "artist-acrylic" || line === "studio-acrylic") return "tube";
  return "bottle";
}

export const marketProducts: MarketProduct[] = (raw as unknown as Row[]).map(
  ([id, ref, slug, name, line, range, vol, unitEur, srpEur, color, family, photo, barcode, real, example, palette]) => {
    const cat = lineCategory(line);
    return {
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
      barcode,
      price: priceGel(unitEur, srpEur),
      dept: cat?.dept ?? "models",
      category: cat?.id ?? "other",
      shape: shapeOf(line, vol, color),
    };
  },
);

export const productById = new Map(marketProducts.map((p) => [p.id, p]));
export const productBySlug = new Map(marketProducts.map((p) => [p.slug, p]));

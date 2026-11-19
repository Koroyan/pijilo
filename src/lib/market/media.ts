import raw from "@/data/market/lines-media.json";

/** Real Vallejo artwork per range, cut from the official catalogs / color charts (see scripts/vallejo/charts.json). */
export type LineMedia = {
  /** Example bottle of the range (real photo, transparent background). */
  bottle?: string;
  /** Same bottle in black & white — shown next to a product's exact color. */
  bottleMono?: string;
  /** Width / height of the bottle images. */
  ratio?: number;
  /** Paint map of the bottle (alpha = where the paint shows, grey = its light & shadow) — tints the
   *  black & white bottle with any product's exact color. */
  paint?: string;
  /** Share of the bottle that shows paint (dropper bottles ~7–23 %, tubes only a label band). */
  paintArea?: number;
  /** Brochure cover (portrait). */
  cover?: string;
  /** Wide artwork for headers. */
  banner?: string;
};

const media = raw as Record<string, LineMedia>;

export const lineMedia = (line: string): LineMedia | undefined => media[line];
export const mediaUrl = (file: string) => `/market/lines/${file}`;

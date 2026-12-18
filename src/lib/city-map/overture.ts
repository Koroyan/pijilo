/**
 * Buildings with their 3D shape from Overture Maps (OpenStreetMap's Simple 3D Buildings plus footprints and heights
 * from other open sources; ODbL): outlines, building parts, heights, base heights and roof shapes. The server reads
 * Overture's tile archive and passes on only this compact form, a tile at a time (overture-server.ts); the browser turns
 * it into the plan (source.ts). Pure module.
 */
import { polygons, type MvtLayer, type MvtValue } from "./mvt.ts";

/** Roof shapes the solids can draw, by their OpenStreetMap names. Any other shape prints flat. */
const roofCodes: Record<string, RoofCode> = {
  gabled: "g",
  gambrel: "g",
  saltbox: "g",
  double_saltbox: "g",
  hipped: "h",
  half_hipped: "h",
  side_hipped: "h",
  side_half_hipped: "h",
  mansard: "m",
  pyramidal: "p",
  cone: "p",
  dome: "d",
  onion: "o",
  round: "r",
  skillion: "s",
  lean_to: "s",
};
/** g gabled, h hipped, m mansard, p pyramid or cone, d dome, o onion dome, r barrel, s single slope. */
export type RoofCode = "g" | "h" | "m" | "p" | "d" | "o" | "r" | "s";
export const ROOFS: readonly RoofCode[] = ["g", "h", "m", "p", "d", "o", "r", "s"];

/** One polygon of a building or building part, in tile units. */
export type TileBuilding = {
  /** Rings, flat x, y (outline first, then its holes). */
  p: number[][];
  /** Height to the top of the roof (m), floors above ground, and the height where it starts (m). */
  h?: number;
  f?: number;
  b?: number;
  /** Roof shape, roof height (m), the compass bearing a single slope faces, and 1 if the ridge runs across. */
  r?: RoofCode;
  rh?: number;
  rd?: number;
  ro?: 1;
  /** 1: a building part; 2: a building outline whose parts carry the shape. */
  k?: 1 | 2;
};
export type BuildingTile = { v: 1; e: number; f: TileBuilding[] };

const yes = (v: MvtValue | undefined) => v === true || v === "true" || v === 1;
const number = (v: MvtValue | undefined, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 10) / 10 : undefined;

/**
 * Whether an archive's metadata still describes the layers and fields read here. Overture may change its tile schema in
 * any release; then the map keeps the buildings of its base map (without roofs) instead.
 */
export function buildingSchema(metadata: unknown) {
  const layers = (metadata as { vector_layers?: { id?: unknown; fields?: Record<string, unknown> }[] })?.vector_layers;
  if (!Array.isArray(layers)) return false;
  const has = (id: string, fields: string[]) => {
    const l = layers.find((v) => v?.id === id);
    return !!l?.fields && fields.every((k) => k in l.fields!);
  };
  const common = ["height", "num_floors", "min_height", "roof_shape", "roof_height", "roof_direction", "roof_orientation", "is_underground"];
  return has("building", [...common, "has_parts"]) && has("building_part", common);
}

/** The buildings of a decoded Overture tile (layers "building" and "building_part"); null without the outline layer. */
export function compactBuildings(layers: Record<string, MvtLayer>): BuildingTile | null {
  const outline = layers.building;
  if (!outline) return null;
  const out: TileBuilding[] = [];
  for (const layer of [outline, layers.building_part]) {
    if (!layer) continue;
    const part = layer === layers.building_part;
    for (const f of layer.features) {
      const t = f.props;
      if (f.type !== 3 || yes(t.is_underground)) continue;
      const fields: Omit<TileBuilding, "p"> = {};
      const h = number(t.height, 0.5, 1000),
        floors = number(t.num_floors, 1, 300),
        base = number(t.min_height, 0.1, 999),
        rh = number(t.roof_height, 0.1, 300),
        rd = number(t.roof_direction, 0, 360),
        roof = roofCodes[String(t.roof_shape ?? "")];
      if (h) fields.h = h;
      if (floors) fields.f = Math.round(floors);
      if (base && (!h || base < h)) fields.b = base;
      if (roof) {
        fields.r = roof;
        if (rh) fields.rh = rh;
        if (rd !== undefined && roof === "s") fields.rd = rd;
        if (t.roof_orientation === "across") fields.ro = 1;
      }
      if (part) fields.k = 1;
      else if (yes(t.has_parts)) fields.k = 2;
      for (const poly of polygons(f.geometry)) out.push({ p: poly.map((ring) => ring.flat()), ...fields });
    }
  }
  return { v: 1, e: outline.extent, f: out };
}

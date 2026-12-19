import type { NextRequest } from "next/server";
import { isLocale } from "@/i18n/config";
import { borderOptions, borderShape } from "@/lib/city-map/border-server";
import { allow, ipFrom } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
const fail = (status: number) => Response.json({ error: "border" }, { status, headers: { "Cache-Control": "no-store" } });
const ok = (body: unknown) => Response.json(body, { headers: { "Cache-Control": "public, max-age=86400" } });

/**
 * A place's border from OpenStreetMap: `lat`, `lon` and `name` give the areas there (best first)
 * with the first one's shape; `osm` (W… or R…) gives one area's shape.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  if (!allow("city-border:" + ipFrom(req.headers), 60, 10 * 60_000)) return fail(429);
  const locale = q.get("locale") ?? "";
  const lang = isLocale(locale) ? locale : "en", name = (q.get("name") ?? "").slice(0, 120), osm = q.get("osm") ?? "";
  try {
    if (osm) return /^([WR]\d{1,12}|T\d{1,7}x\d{1,7})$/.test(osm) ? ok({ border: await borderShape(osm, name), options: null }) : fail(400);
    const lat = Number(q.get("lat")), lon = Number(q.get("lon"));
    if (!(Math.abs(lat) <= 80 && Math.abs(lon) <= 180)) return fail(400);
    const { options, partial } = await borderOptions(lat, lon, name, lang);
    const answer = (body: object) => (partial ? Response.json({ ...body, partial }, { headers: { "Cache-Control": "no-store" } }) : ok(body));
    // The first area that makes a printable outline (a rare tangled border is skipped).
    for (const o of options.slice(0, 3)) {
      const border = await borderShape(o.osm, o.name);
      if (border) return answer({ border, options });
    }
    return answer({ border: null, options });
  } catch (e) {
    console.error("city-map border:", (e as Error).message);
    return fail(502);
  }
}

import { gunzipSync } from "node:zlib";
import type { NextRequest } from "next/server";
import { BUILDING_ZOOM, buildingTile } from "@/lib/city-map/overture-server";
import { allow, ipFrom } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

/**
 * The 3D buildings of one z14 tile for the city map studio (compact JSON, kept gzipped on disk; the server compresses
 * the response itself and drops a Content-Encoding set here). The studio falls back to its base map's buildings
 * whenever this fails, so errors carry no detail.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const x = Number(q.get("x")),
    y = Number(q.get("y")),
    n = 2 ** BUILDING_ZOOM;
  const fail = (status: number) => Response.json({ error: "buildings" }, { status, headers: { "Cache-Control": "no-store" } });
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= n || y >= n) return fail(400);
  // A 2 km map needs up to nine tiles; panning around a city a few dozen more.
  if (!allow("city-buildings:" + ipFrom(req.headers), 400, 10 * 60_000)) return fail(429);
  try {
    const { release, gz } = await buildingTile(x, y);
    return new Response(new Uint8Array(gunzipSync(gz)), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
        "X-Overture-Release": release,
      },
    });
  } catch {
    return fail(502);
  }
}

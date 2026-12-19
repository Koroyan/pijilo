import type { NextRequest } from "next/server";
import { allow, ipFrom } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

const apiKey = () => process.env.GIPHY_API_KEY?.trim() ?? "";
/** GIPHY's media hosts: the only places a GIF is fetched from. */
const media = /^(media\d?|i)\.giphy\.com$/;
type Rendition = { url?: string; webp?: string; width?: string; height?: string };
type Gif = { id?: string; title?: string; images?: Record<string, Rendition | undefined> };

/**
 * GIF search for the living photo studio (GIPHY, rated G; trending without a query), and the
 * chosen GIF's bytes from GIPHY's media servers so the browser can take its frames apart. Off
 * without GIPHY_API_KEY.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const fail = (status: number, error = "gifs") => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
  const key = apiKey();
  if (!key) return fail(404, "off");
  const ip = ipFrom(req.headers);
  const file = q.get("file");
  if (file !== null) {
    let url: URL;
    try {
      url = new URL(file);
    } catch {
      return fail(400);
    }
    if (url.protocol !== "https:" || !media.test(url.hostname) || !/\.gif$/i.test(url.pathname)) return fail(400);
    if (!allow("gif-file:" + ip, 60, 10 * 60_000)) return fail(429);
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!r.ok || !media.test(new URL(r.url).hostname) || !(r.headers.get("content-type") ?? "").startsWith("image/gif") || Number(r.headers.get("content-length") || 0) > 20e6) return fail(502);
      const data = new Uint8Array(await r.arrayBuffer());
      if (data.length > 20e6) return fail(502);
      return new Response(data, { headers: { "Content-Type": "image/gif", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
    } catch {
      return fail(502);
    }
  }
  const text = (q.get("q") ?? "").trim().slice(0, 60), offset = Math.max(0, Math.min(480, Math.floor(Number(q.get("offset")) || 0)));
  const lang = q.get("lang");
  if (!allow("gif-search:" + ip, 150, 10 * 60_000)) return fail(429);
  const api = new URL("https://api.giphy.com/v1/gifs/" + (text ? "search" : "trending"));
  api.search = new URLSearchParams({
    api_key: key, limit: "24", offset: String(offset), rating: "g", bundle: "messaging_non_clips",
    ...(text ? { q: text, ...(lang === "en" || lang === "ru" ? { lang } : {}) } : {}),
  }).toString();
  try {
    const r = await fetch(api, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return fail(502);
    const body = (await r.json()) as { data?: Gif[]; pagination?: { total_count?: number; count?: number; offset?: number } };
    const items = (body.data ?? []).flatMap((g) => {
      const thumb = g.images?.fixed_width_downsampled ?? g.images?.fixed_width, gif = g.images?.downsized_medium ?? g.images?.downsized ?? g.images?.original;
      if (!g.id || !thumb?.url || !gif?.url) return [];
      return [{ id: g.id, title: (g.title ?? "").slice(0, 100), thumb: thumb.webp || thumb.url, src: gif.url, w: Number(thumb.width) || 200, h: Number(thumb.height) || 200 }];
    });
    const p = body.pagination ?? {}, next = (p.offset ?? offset) + (p.count ?? items.length);
    return Response.json({ items, next: next < Math.min(500, p.total_count ?? 0) ? next : null }, { headers: { "Cache-Control": "public, max-age=600" } });
  } catch {
    return fail(502);
  }
}

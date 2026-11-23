import "server-only";

/**
 * Small in-memory limits for the public forms (one Node server, so memory is enough):
 * protects Telegram, the database and the disk from floods and scripted spam.
 */

/**
 * The visitor's address. A proxy in front of the site (hosting platform, Cloudflare) appends the address it
 * saw to X-Forwarded-For, so the last entry is the trustworthy one; the first can be typed by anyone.
 */
export function ipFrom(headers: Headers) {
  const direct = headers.get("cf-connecting-ip") ?? headers.get("x-real-ip");
  if (direct) return direct.trim();
  const chain = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return chain.at(-1) ?? "local";
}

type Bucket = { hits: number[] };
const g = globalThis as unknown as { __pjLimits?: Map<string, Bucket> };
const buckets: Map<string, Bucket> = (g.__pjLimits ??= new Map<string, Bucket>());

/** true = allowed (and counted); false = over the limit for this window. */
export function allow(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const b = buckets.get(key) ?? { hits: [] };
  b.hits = b.hits.filter((t) => now - t < windowMs);
  if (b.hits.length >= max) {
    buckets.set(key, b);
    return false;
  }
  b.hits.push(now);
  buckets.set(key, b);
  // Keep the map small: drop buckets nobody has used for a while.
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (!v.hits.some((t) => now - t < windowMs)) buckets.delete(k);
  }
  return true;
}

import { cookies } from "next/headers";
import { ADMIN_COOKIE, verifySession } from "@/lib/admin/session";
import { getCatalog } from "@/lib/server/catalog";
import { countProduct, countSearch, countStep, looksPersonal, normalizeTerm } from "@/lib/server/insights";
import { allow, ipFrom } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

/**
 * Anonymous demand counters from the market (see lib/server/insights.ts): product opened, added to the cart,
 * searched, market / checkout page opened. Always answers 204 — tracking never affects the visitor.
 */
const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|lighthouse|pagespeed|curl|wget|python|node-fetch|axios|go-http/i;
const SEEN_MS = 30 * 60_000;

// The same visitor opening the same product (or searching the same words) again within 30 minutes counts once.
const g = globalThis as unknown as { __pjSeen?: Map<string, number> };
const seen: Map<string, number> = (g.__pjSeen ??= new Map<string, number>());
function firstTime(key: string) {
  const now = Date.now();
  const last = seen.get(key);
  if (last && now - last < SEEN_MS) return false;
  seen.set(key, now);
  if (seen.size > 20_000) for (const [k, t] of seen) if (now - t > SEEN_MS) seen.delete(k);
  return true;
}

const done = () => new Response(null, { status: 204 });

export async function POST(request: Request) {
  const ua = request.headers.get("user-agent") ?? "";
  if (!ua || BOTS.test(ua)) return done();
  // The owner browsing the own shop is not demand.
  if (await verifySession((await cookies()).get(ADMIN_COOKIE)?.value)) return done();
  const ip = ipFrom(request.headers);
  if (!allow(`t:${ip}`, 240, 10 * 60_000)) return done();

  let ev: Record<string, unknown>;
  try {
    ev = JSON.parse(await request.text());
  } catch {
    return done();
  }
  if (!ev || typeof ev !== "object") return done();

  const id = typeof ev.id === "string" ? ev.id.slice(0, 64) : "";
  const known = id ? getCatalog().byId.has(id) : false;

  switch (ev.e) {
    case "view":
      if (known && firstTime(`v|${ip}|${id}`)) {
        countProduct(id, "views");
        countStep("product");
      }
      break;
    case "cart": {
      const n = Math.floor(Number(ev.n ?? 1));
      if (known && n >= 1 && n <= 20) {
        countProduct(id, "carts", n);
        countStep("cart");
      }
      break;
    }
    case "search": {
      const term = normalizeTerm(String(ev.q ?? ""));
      const n = Math.floor(Number(ev.n));
      if (term.length >= 2 && !looksPersonal(term) && Number.isFinite(n) && n >= 0 && firstTime(`s|${ip}|${term}`)) countSearch(term, Math.min(n, 100_000));
      break;
    }
    case "page":
      if ((ev.p === "market" || ev.p === "checkout") && firstTime(`p|${ip}|${ev.p}`)) countStep(ev.p);
      break;
  }
  return done();
}

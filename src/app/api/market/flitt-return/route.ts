import { NextResponse } from "next/server";
import { isLocale } from "@/i18n/config";
import { requestOrigin } from "@/lib/market/orders";

export const runtime = "nodejs";

/** Flitt sends the customer back here (POST or GET) — forward them to the result page. */
async function handle(request: Request) {
  const url = new URL(request.url);
  let orderId = url.searchParams.get("order") ?? "";
  if (request.method === "POST") {
    try {
      const type = request.headers.get("content-type") ?? "";
      const data = type.includes("application/json")
        ? ((await request.json()) as Record<string, unknown>)
        : Object.fromEntries((await request.formData()).entries());
      if (typeof data.order_id === "string" && data.order_id) orderId = data.order_id;
    } catch {
      /* keep the order id from the query */
    }
  }
  const lang = url.searchParams.get("locale") ?? "";
  const locale = isLocale(lang) ? lang : "ka";
  // Public origin (keeps the port on LAN and the host behind ngrok / Vercel).
  const target = new URL(`/${locale}/market/checkout/result`, requestOrigin(request));
  target.searchParams.set("order", orderId.slice(0, 80));
  return NextResponse.redirect(target, 303);
}

export const GET = handle;
export const POST = handle;

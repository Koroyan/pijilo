import { after, NextResponse } from "next/server";
import { isLocale } from "@/i18n/config";
import { createFlittCheckout, flittConfig } from "@/lib/flitt";
import { newOrderId, orderMessage, priceOrder, requestOrigin, stockShortage, type CheckoutInput } from "@/lib/market/orders";
import { countStep } from "@/lib/server/insights";
import { adminLink, notifyOwner } from "@/lib/server/notify";
import { allow, ipFrom } from "@/lib/server/rate-limit";
import { recordOnlineOrder } from "@/lib/server/sales";

export const runtime = "nodejs";

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/** Creates a Flitt payment for the market cart and returns the hosted checkout URL. */
export async function POST(request: Request) {
  const flitt = flittConfig();
  if (!flitt.ready) return NextResponse.json({ ok: false, error: "payments_not_configured" }, { status: 503 });

  // Each attempt creates an order and a Telegram message: 15 per 10 minutes per visitor is plenty for retries.
  if (!allow(`checkout:${ipFrom(request.headers)}`, 15, 10 * 60_000)) {
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }

  const c = (body.customer ?? {}) as Record<string, unknown>;
  const locale = isLocale(str(body.locale, 2)) ? str(body.locale, 2) : "ka";
  const input: CheckoutInput = {
    items: Array.isArray(body.items) ? (body.items as { id: string; qty: number }[]) : [],
    customer: {
      name: str(c.name, 80),
      phone: str(c.phone, 30),
      email: str(c.email, 120) || undefined,
      delivery: c.delivery === "regions" ? "regions" : "tbilisi",
      city: str(c.city, 60) || undefined,
      address: str(c.address, 200),
      note: str(c.note, 400) || undefined,
    },
    locale,
  };

  const errors: string[] = [];
  if (input.customer.name.length < 2) errors.push("name");
  if (input.customer.phone.replace(/\D/g, "").length < 9) errors.push("phone");
  if (input.customer.address.length < 4) errors.push("address");
  if (input.customer.delivery === "regions" && !input.customer.city) errors.push("city");
  if (input.customer.email && !/^\S+@\S+\.\S+$/.test(input.customer.email)) errors.push("email");
  const order = priceOrder(input);
  if (!order) errors.push("items");
  if (errors.length || !order) return NextResponse.json({ ok: false, error: "invalid", fields: errors }, { status: 400 });

  const short = stockShortage(order);
  if (short) return NextResponse.json({ ok: false, error: "stock", available: short }, { status: 409 });

  const orderId = newOrderId();
  const origin = requestOrigin(request);

  try {
    const url = await createFlittCheckout({
      orderId,
      amountTetri: Math.round(order.total * 100),
      description: `PIJILO Market ${orderId}`,
      responseUrl: `${origin}/api/market/flitt-return?locale=${locale}&order=${encodeURIComponent(orderId)}`,
      callbackUrl: `${origin}/api/market/flitt-callback`,
      lang: locale,
      email: input.customer.email,
      merchantData: JSON.stringify({ locale }),
    });

    recordOnlineOrder({
      id: orderId,
      lines: order.lines,
      shipping: order.shipping,
      customer: input.customer,
      locale,
      test: flitt.test,
    });
    countStep("pay");

    // Owner's Telegram: the order as it was placed (the full "paid" message follows after payment).
    // Sent after the answer, so the customer goes to the payment page without waiting for Telegram.
    const message = orderMessage(orderId, order, input, flitt.test);
    after(() => notifyOwner("webNew", [message, adminLink(`/admin/orders/${encodeURIComponent(orderId)}`)]));

    return NextResponse.json({ ok: true, url, orderId });
  } catch (error) {
    console.error("[market] checkout failed:", (error as Error).message);
    return NextResponse.json({ ok: false, error: "payment_unavailable" }, { status: 502 });
  }
}

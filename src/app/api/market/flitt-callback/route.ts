import { NextResponse } from "next/server";
import { flittConfig, verifyFlittSignature } from "@/lib/flitt";
import { notifyPaidOnce } from "@/lib/market/orders";
import { markOrderUnpaid } from "@/lib/server/sales";

export const runtime = "nodejs";

/** Server-to-server notification from Flitt after a payment. Verified by signature. */
export async function POST(request: Request) {
  let data: Record<string, string>;
  try {
    const type = request.headers.get("content-type") ?? "";
    const raw = type.includes("application/json")
      ? ((await request.json()) as Record<string, unknown>)
      : Object.fromEntries((await request.formData()).entries());
    data = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v === null || v === undefined ? "" : String(v)]));
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const flitt = flittConfig();
  if (!verifyFlittSignature(data) || String(data.merchant_id) !== String(flitt.merchantId)) {
    console.warn("[market] callback with invalid signature for order", data.order_id);
    return NextResponse.json({ ok: false, error: "invalid_signature" }, { status: 400 });
  }

  if (data.order_status === "approved") {
    await notifyPaidOnce({
      orderId: data.order_id,
      amount: Number(data.amount) / 100,
      maskedCard: data.masked_card,
      paymentId: data.payment_id,
      test: flitt.test,
    });
  } else if (data.order_status === "declined" || data.order_status === "expired") {
    markOrderUnpaid(data.order_id);
  }

  return NextResponse.json({ ok: true });
}

import "server-only";
import { createHash } from "node:crypto";
import { market } from "@/config/market";

/**
 * Flitt payment gateway (https://docs.flitt.com).
 * Test mode uses Flitt's public test merchant — no real money moves.
 * Live: set FLITT_MERCHANT_ID, FLITT_SECRET_KEY and FLITT_TEST_MODE=false.
 */
const API = "https://pay.flitt.com/api";
const TEST_MERCHANT = { merchantId: "1549901", secret: "test" };

export function flittConfig() {
  const test = market.payment.testMode;
  const merchantId = process.env.FLITT_MERCHANT_ID || (test ? TEST_MERCHANT.merchantId : "");
  const secret = process.env.FLITT_SECRET_KEY || (test ? TEST_MERCHANT.secret : "");
  return { merchantId, secret, test, ready: Boolean(merchantId && secret) };
}

type Params = Record<string, string | number | null | undefined>;

/** SHA1 of the secret + all non-empty parameters sorted by key, joined with "|". */
export function flittSignature(params: Params, secret = flittConfig().secret) {
  const values = Object.keys(params)
    .filter((k) => k !== "signature" && k !== "response_signature_string")
    .filter((k) => params[k] !== "" && params[k] !== null && params[k] !== undefined)
    .sort()
    .map((k) => String(params[k]));
  return createHash("sha1").update([secret, ...values].join("|"), "utf8").digest("hex");
}

export function verifyFlittSignature(payload: Params) {
  const { signature } = payload;
  return typeof signature === "string" && signature.length === 40 && flittSignature(payload) === signature;
}

async function post(path: string, request: Params) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ request }),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => null)) as { response?: Record<string, unknown> } | null;
  return data?.response ?? {};
}

export async function createFlittCheckout(input: {
  orderId: string;
  amountTetri: number;
  description: string;
  responseUrl: string;
  callbackUrl: string;
  lang: string;
  email?: string;
  merchantData?: string;
}) {
  const { merchantId } = flittConfig();
  const request: Params = {
    version: "1.0.1",
    order_id: input.orderId,
    merchant_id: Number(merchantId),
    order_desc: input.description,
    amount: input.amountTetri,
    currency: "GEL",
    response_url: input.responseUrl,
    server_callback_url: input.callbackUrl,
    lang: input.lang,
    sender_email: input.email || undefined,
    merchant_data: input.merchantData,
    lifetime: 3600,
  };
  request.signature = flittSignature(request);
  const response = await post("/checkout/url", request);
  if (response.response_status !== "success" || typeof response.checkout_url !== "string") {
    throw new Error(`Flitt: ${String(response.error_message ?? "unknown error")} (${String(response.error_code ?? "-")})`);
  }
  return response.checkout_url;
}

export type FlittStatus = "created" | "processing" | "declined" | "approved" | "expired" | "reversed" | "unknown";

export async function flittOrderStatus(orderId: string) {
  const { merchantId } = flittConfig();
  const request: Params = { order_id: orderId, merchant_id: merchantId, version: "1.0.1" };
  request.signature = flittSignature(request);
  const r = await post("/status/order_id", request);
  return {
    status: (typeof r.order_status === "string" ? r.order_status : "unknown") as FlittStatus,
    amount: Number(r.amount ?? 0) / 100,
    maskedCard: typeof r.masked_card === "string" ? r.masked_card : "",
  };
}

import "server-only";
import { all, run } from "./db";

const sunburst = "gpt-image-2.6-sunburst";
export type ImageProduct = "pijilo" | "pop" | "bust";

function modelFor(product: ImageProduct) {
  const configured = {
    pijilo: process.env.PIJILO_IMAGE_MODEL,
    pop: process.env.POP_IMAGE_MODEL,
    bust: process.env.BUST_IMAGE_MODEL,
  }[product]?.trim();
  // Existing installations often have an exact copy of the previous .env.example.
  return !configured || configured === "gpt-image-2" || configured === "gpt-image-2-2026-04-21" ? sunburst : configured;
}

export function imageEdit(product: ImageProduct, prompt: string, side: number) {
  const body = new FormData();
  const model = modelFor(product);
  body.set("model", model);
  body.set("prompt", prompt);
  body.set("quality", "high");
  if (model === sunburst) body.set("complexity", "high");
  body.set("size", side + "x" + side);
  body.set("n", "1");
  body.set("output_format", "png");
  return body;
}

type Usage = {
  input_tokens_details?: { text_tokens?: number; image_tokens?: number };
  output_tokens?: number;
  output_tokens_details?: { text_tokens?: number; image_tokens?: number };
};
const day = () => new Date(Date.now() + 4 * 3600000).toISOString().slice(0, 10);
const valid = (n?: number): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

// Uncached standard rates, USD per million tokens, stored in integer microdollars.
// https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst
function estimate(model: FormDataEntryValue | null, usage?: Usage) {
  const text = usage?.input_tokens_details?.text_tokens;
  const images = usage?.input_tokens_details?.image_tokens;
  const output = usage?.output_tokens_details?.image_tokens ?? usage?.output_tokens;
  if (model !== sunburst || !valid(text) || !valid(images) || !valid(output) || !output || usage?.output_tokens_details?.text_tokens)
    return null;
  return text * 5 + images * 8 + output * 30;
}

export function recordImageUsage(product: ImageProduct, body: FormData, usage?: Usage) {
  try {
    const cost = estimate(body.get("model"), usage);
    run(
      `INSERT INTO image_usage(day,product,edits,measured,micros) VALUES(?,?,1,?,?)
       ON CONFLICT(day,product) DO UPDATE SET edits=edits+1,measured=measured+excluded.measured,micros=micros+excluded.micros`,
      day(),
      product,
      Number(cost !== null),
      cost ?? 0,
    );
  } catch {
    // An accounting error must not lose an image or cause another paid call.
    console.warn("[image] usage summary unavailable");
  }
}

export function imageUsageToday() {
  return all<{ product: ImageProduct; edits: number; measured: number; micros: number }>(
    "SELECT product,edits,measured,micros FROM image_usage WHERE day=? ORDER BY product",
    day(),
  );
}

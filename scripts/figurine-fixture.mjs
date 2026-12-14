// Test-only preload. Never loaded in the storefront or production workers.
import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import sharp from "sharp";
assert.equal(process.env.PIJILO_TEST_FIGURINE, "yes");
assert.equal(process.env.OPENAI_API_KEY, "fixture-key");
const png = await sharp("public/pijilo/four-views.webp").png().toBuffer();
let simulate = true;
const network = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (["127.0.0.1", "localhost"].includes(url.hostname)) return network(input, init);
  assert.equal(url.href, "https://api.openai.com/v1/images/edits");
  const req = new Request(input, init);
  assert.equal(req.method, "POST");
  assert.equal(req.headers.get("authorization"), "Bearer fixture-key");
  const f = await req.formData();
  for (const [k, v] of Object.entries({
    model: "gpt-image-2.6-sunburst",
    quality: "high",
    complexity: "high",
    size: "2048x2048",
    n: "1",
    output_format: "png",
  }))
    assert.equal(f.get(k), v);
  const prompt = f.get("prompt");
  for (const snippet of [
    "24%",
    "76%",
    "10%",
    "0.4 mm",
    "TOP LEFT",
    "TOP RIGHT",
    "BOTTOM LEFT",
    "BOTTOM RIGHT",
    "NOT Funko Pop",
    "2 by 2",
    "Facial likeness",
  ])
    assert.ok(prompt.includes(snippet), snippet);
  const cm = Number(prompt.match(/Target physical height: (15|20|25) cm/)[1]);
  const photos = f.getAll("image[]");
  assert.equal(photos[0].name, "front.jpg");
  for (const photo of photos) {
    const meta = await sharp(Buffer.from(await photo.arrayBuffer())).metadata();
    assert.equal(meta.format, photo.name.endsWith("png") ? "png" : "jpeg");
    assert.equal(meta.exif, undefined);
  }
  appendFileSync(join(process.env.DATA_DIR, "calls.log"), JSON.stringify({ cm, photos: photos.map((p) => p.name), prompt }) + "\n");
  await wait(320);
  if (simulate && cm === 15 && prompt.includes("FAIL_ONE")) {
    simulate = false;
    return Response.json({ error: "test" }, { status: 500 });
  }
  return Response.json({
    data: [{ b64_json: png.toString("base64") }],
    usage: cm === 20 ? undefined : { input_tokens_details: { text_tokens: 100, image_tokens: 2000 }, output_tokens: 4000 },
  });
};

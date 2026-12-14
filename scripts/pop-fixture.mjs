// Loaded only by the isolated integration test. Production never imports this module.
import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";
assert.equal(process.env.PIJILO_TEST_POP, "yes");
assert.equal(process.env.OPENAI_API_KEY, "test-openai");
const png = await sharp("public/pop/couple.webp").png().toBuffer();
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (["localhost", "127.0.0.1"].includes(url.hostname)) return original(input, init);
  assert.equal(url.href, "https://api.openai.com/v1/images/edits");
  const req = new Request(input, init);
  assert.equal(req.method, "POST");
  assert.equal(req.headers.get("authorization"), "Bearer test-openai");
  const f = await req.formData();
  for (const [key, value] of Object.entries({
    model: "gpt-image-2.6-sunburst",
    n: "1",
    output_format: "png",
    size: "1024x1024",
    quality: "high",
    complexity: "high",
  }))
    assert.equal(f.get(key), value);
  const prompt = f.get("prompt");
  assert.match(prompt, /Physical height: (100|150|200|250) mm/);
  assert.match(prompt, /0.4 mm FDM/);
  const photos = f.getAll("image[]");
  assert.ok(photos.length >= 1 && photos.length <= 3);
  for (const photo of photos) {
    assert.equal(photo.type, "image/jpeg");
    const meta = await sharp(Buffer.from(await photo.arrayBuffer())).metadata();
    assert.equal(meta.format, "jpeg");
    assert.equal(meta.exif, undefined);
  }
  appendFileSync(join(process.env.DATA_DIR, "calls.log"), JSON.stringify({ prompt, images: photos.length }) + "\n");
  await delay(500);
  if (prompt.includes("TEST_ERROR")) return Response.json({ error: "simulated failure" }, { status: 429 });
  return Response.json({ data: [{ b64_json: png.toString("base64") }] });
};

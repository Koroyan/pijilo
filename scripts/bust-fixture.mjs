// Test-only preload used by test-bust.mjs. The production server never imports it.
import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { Mesh, MeshBasicMaterial, Scene, SphereGeometry } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
assert.equal(process.env.PIJILO_TEST_BUST, "yes");
assert.equal(process.env.OPENAI_API_KEY, "test-openai");
assert.equal(process.env.TRIPO_API_KEY, "test-tripo");

const file = join(process.env.DATA_DIR, "calls.log");
const png = await sharp("public/bust/couple.webp").resize(512, 512).png().toBuffer();
const scene = new Scene();
scene.add(new Mesh(new SphereGeometry(0.4, 32, 32), new MeshBasicMaterial()));
globalThis.FileReader = class {
  async readAsArrayBuffer(b) {
    this.result = await b.arrayBuffer();
    this.onloadend();
  }
};
const glb = await new GLTFExporter().parseAsync(scene, { binary: true });
delete globalThis.FileReader;
const original = globalThis.fetch;
let model = 0;
const directions = ["front", "left", "back", "right"];
const tripo = (data) => Response.json({ code: 0, data });
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return original(input, init);
  const req = new Request(input, init);
  appendFileSync(file, url.pathname + "\n");
  if (url.href === "https://api.openai.com/v1/images/edits") {
    assert.equal(req.headers.get("authorization"), "Bearer test-openai");
    const f = await req.formData();
    const prompt = f.get("prompt");
    assert.equal(f.get("model"), "gpt-image-2");
    assert.equal(f.get("n"), "1");
    assert.equal(f.get("output_format"), "png");
    assert.equal(prompt.includes("ანა & გიო"), false);
    assert.match(prompt, /ONE connected double portrait/);
    const photos = f.getAll("image[]");
    const person = photos.at(-1).name.split("-")[0];
    assert.ok(photos.every((p) => p.name.startsWith(person + "-")));
    assert.equal(photos.at(-1).type, "image/jpeg");
    if (!prompt.includes("Exact FRONT")) assert.equal(photos[0].name, person + "-front.png");
    return Response.json({ data: [{ b64_json: png.toString("base64") }] });
  }
  if (url.href === "https://cdn.tripo3d.ai/portrait.glb") {
    assert.equal(req.headers.has("authorization"), false);
    return new Response(glb);
  }
  assert.equal(url.origin, "https://openapi.tripo3d.ai");
  assert.equal(req.headers.get("authorization"), "Bearer test-tripo");
  if (url.pathname === "/v3/files") {
    const image = (await req.formData()).get("file");
    assert.equal(image.type, "image/png");
    return tripo({ file_token: image.name });
  }
  if (url.pathname === "/v3/generation/multiview-to-model") {
    const data = await req.json();
    assert.equal(data.texture, false);
    assert.equal(data.export_orientation, "+x");
    assert.equal(data.pbr, false);
    assert.equal(data.model, "v3.5-20261108");
    assert.deepEqual(
      data.inputs,
      directions.map((k) => ({ [k]: k + ".png" })),
    );
    return tripo({ task_id: "task-" + ++model });
  }
  if (url.pathname === "/v3/tasks/task-" + model)
    return tripo({ status: "success", output: { model_url: "https://cdn.tripo3d.ai/portrait.glb" } });
  throw new Error("Unexpected test request");
};

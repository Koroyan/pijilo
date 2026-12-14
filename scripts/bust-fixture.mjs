// Test-only preload used by test-bust.mjs. The production server never imports it.
import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { CylinderGeometry, Mesh, MeshBasicMaterial, Scene, SphereGeometry } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
assert.equal(process.env.PIJILO_TEST_BUST, "yes");
assert.equal(process.env.OPENAI_API_KEY, "test-openai");
assert.equal(process.env.TRIPO_API_KEY, "test-tripo");

const file = join(process.env.DATA_DIR, "calls.log");
const png = await sharp("public/bust/couple.webp").resize(512, 512).png().toBuffer();
const scene = new Scene();
// A synthetic "bust on its own pedestal" (Y up, like Tripo): a sphere on a cylinder foot.
const head = new Mesh(new SphereGeometry(0.4, 32, 32), new MeshBasicMaterial());
head.position.y = 0.3;
const pedestal = new Mesh(new CylinderGeometry(0.16, 0.2, 0.5, 32), new MeshBasicMaterial());
pedestal.position.y = -0.15;
scene.add(head, pedestal);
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
const polls = {};
let limited = false;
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
    assert.equal(f.get("model"), "gpt-image-2.6-sunburst");
    assert.equal(f.get("n"), "1");
    assert.equal(f.get("quality"), "high");
    assert.equal(f.get("complexity"), "high");
    assert.equal(f.get("output_format"), "png");
    assert.equal(prompt.includes("ანა & გიო"), false);
    assert.match(prompt, /ONE connected double portrait/);
    const photos = f.getAll("image[]");
    const person = photos.at(-1).name.split("-")[0];
    assert.ok(photos.every((p) => p.name.startsWith(person + "-")));
    assert.equal(photos.at(-1).type, "image/jpeg");
    assert.match(prompt, /Reference images\. Image 1: /);
    // The test uploads front, left and back photos (0-ref-0/1/2). Every view after the front gets all
    // renders made so far (front, left, back…), then the customer's photo from that same angle.
    if (prompt.includes("Exact FRONT")) {
      assert.equal(photos.length, 3);
      assert.equal(photos[0].name, person + "-ref-0.jpg");
    } else {
      const view = /image LEFT/.test(prompt) ? "left" : /Exact REAR/.test(prompt) ? "back" : "right";
      const renders = { left: ["front"], back: ["front", "left"], right: ["front", "left", "back"] }[view];
      assert.deepEqual(
        photos.slice(0, renders.length).map((p) => p.name),
        renders.map((v) => `${person}-${v}.png`),
      );
      assert.equal(photos.length, renders.length + 3);
      const lead = { left: "-ref-1.jpg", back: "-ref-2.jpg", right: "-ref-0.jpg" }[view];
      assert.equal(photos[renders.length].name, person + lead);
      assert.equal(prompt.includes("ground truth for this view"), view !== "right");
      assert.equal(prompt.includes("Keep the hair identical between views"), renders.length > 1);
      if (view === "left") assert.match(prompt, /Image 2: customer photo taken from the LEFT side/);
    }
    // The first rear view hits a per-minute rate limit: the worker must wait and retry, not fail.
    if (/Exact REAR/.test(prompt) && !limited) {
      limited = true;
      return Response.json({ error: { code: "rate_limit_exceeded", message: "Rate limit" } }, { status: 429 });
    }
    // The pedestal is drawn by the image model; the lettering never is.
    assert.match(prompt, /pedestal is part of the same single solid sculpture/);
    assert.match(prompt, /NO label, letters, numbers/);
    return Response.json({ data: [{ b64_json: png.toString("base64") }] });
  }
  if (url.href === "https://openapi-dl.data.tripo3d.com/tcli_test/portrait.glb?sig=1") {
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
    assert.equal(data.geometry_quality, "detailed");
    assert.equal(data.upscale, true);
    assert.equal(data.export_uv, false);
    assert.equal(data.face_limit, 700000);
    assert.deepEqual(
      data.inputs,
      directions.map((k) => ({ [k]: k + ".png" })),
    );
    return tripo({ task_id: "task-" + ++model });
  }
  // Tripo reports progress first, then the finished model on its real download host.
  if (url.pathname === "/v3/tasks/task-" + model) {
    polls[model] = (polls[model] ?? 0) + 1;
    if (polls[model] === 1) return tripo({ status: "running", progress: 42 });
    return tripo({
      status: "success",
      progress: 100,
      output: { model_url: "https://openapi-dl.data.tripo3d.com/tcli_test/portrait.glb?sig=1" },
    });
  }
  throw new Error("Unexpected test request");
};

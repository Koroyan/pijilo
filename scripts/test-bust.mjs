// Run after npm run build. Isolated SQLite DB, synthetic meshes, no paid requests.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, copyFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:net";
import { setTimeout as wait } from "node:timers/promises";

const probe = createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const { port } = probe.address();
await new Promise((resolve) => probe.close(resolve));
const dir = mkdtempSync(join(tmpdir(), "pijilo-bust-"));
const url = "http://127.0.0.1:" + port + "/api/bust";
const env = {
  ...process.env,
  DATA_DIR: dir,
  TELEGRAM_BOT_TOKEN: "",
  TELEGRAM_CHAT_ID: "",
  ADMIN_PASSWORD: randomUUID(),
  ADMIN_SESSION_SECRET: "",
  PIJILO_TEST_BUST: "yes",
  OPENAI_API_KEY: "test-openai",
  TRIPO_API_KEY: "test-tripo",
  BUST_AI_ENABLED: "true",
  BUST_DAILY_PORTRAITS: "2",
  BUST_PRICE_2_120: "210",
  BUST_PRICE_1_120: "",
  BUST_IMAGE_MODEL: "gpt-image-2",
  BUST_TRIPO_MODEL: "v3.5-20261108",
};
const server = spawn(
  process.execPath,
  ["--import", "./scripts/bust-fixture.mjs", "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
  { env, stdio: "inherit" },
);
const closed = once(server, "exit");
const photo = new Blob([readFileSync("public/bust/couple.webp")], { type: "image/webp" });
const spec = {
  height: "120",
  locale: "ka",
  base: "heart",
  color: "bronze",
  inscription: "ანა & გიო",
  instructions: "jacket",
  count: "2",
  consent: "yes",
  manual: "no",
  photos0: photo,
};
const contact = {
  name: "PIJILO QA",
  phone: "+995 555 00 00 00",
  area: "tbilisi",
  color: "silver",
  address: "Test",
  confirm: "yes",
  price: "1",
};
let cookie = "";
const get = async () => (await (await fetch(url, { headers: { cookie } })).json()).job;
async function post(action, fields, status = 200) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  const res = await fetch(url + "?action=" + action, { method: "POST", headers: { cookie, "x-pijilo": "bust" }, body });
  const data = await res.json();
  assert.equal(res.status, status, action + " " + JSON.stringify(data));
  const token = res.headers.get("set-cookie");
  if (token) cookie = token.split(";")[0];
  return data.job;
}
async function phase(expected) {
  let job;
  for (let i = 0; i < 100; i++) {
    job = await get();
    if (job?.stage === expected) return job;
    if (job?.stage === "failed") break;
    await wait(1000);
  }
  assert.fail("Expected " + expected + ", got " + JSON.stringify(job));
}
const calls = (path) =>
  readFileSync(join(dir, "calls.log"), "utf8")
    .split("\n")
    .filter((l) => l === path).length;
try {
  for (let i = 0; i < 80 && server.exitCode === null; i++) {
    await wait(500);
    try {
      if ((await get()) === null) break;
    } catch {}
  }
  assert.equal(server.exitCode, null);
  assert.equal(await get(), null);
  await post("start", { ...spec, photos1: photo }, 400);
  await post("start", { ...spec, count: "1", photos0: new Blob(["bad image"], { type: "image/jpeg" }) }, 400);
  const { id } = await post("start", spec);
  assert.match(cookie, /^pj_bust=\w+$/);
  assert.equal((await (await fetch(url)).json()).job, null);
  await post("order", { ...contact, id }, 409);
  const file = (name, auth = cookie) => fetch(url + "?id=" + id + "&file=" + name, { headers: { cookie: auth } });
  const proof = await phase("proof");
  assert.equal(proof.completed, 4);
  assert.equal(calls("/v1/images/edits"), 4);
  assert.equal(calls("/v3/files"), 0);
  assert.equal((await file("0-front.png", "")).status, 404);
  assert.equal((await file("0-front.png")).status, 200);
  assert.equal((await file("0-right.png")).status, 200);
  assert.equal((await file("0-ref-0.jpg")).status, 404);
  console.log("Four joint views saved and waiting for approval");
  await post("approve", { id });
  await post("approve", { id }, 409);
  const ready = await phase("ready");
  assert.equal(ready.models, 1);
  assert.equal(ready.mm[2], 120);
  assert.equal(calls("/v3/files"), 4);
  assert.equal(calls("/v3/generation/multiview-to-model"), 1);
  assert.equal((await file("print.stl")).status, 404);
  assert.equal((await file("0.glb")).status, 404);
  assert.equal((await file("preview.stl", "")).status, 404);
  const preview = await file("preview.stl");
  assert.equal(preview.status, 200);
  const path = join(dir, "uploads", "busts", id);
  const stl = readFileSync(join(path, "print.stl"));
  assert.equal(stl.length, 84 + 50 * stl.readUInt32LE(80));
  assert.ok(stl.length > (await preview.arrayBuffer()).byteLength);
  await post("rotate", { id, index: "1" }, 400);
  const rotated = await post("rotate", { id, index: "0" });
  assert.deepEqual(rotated.spec.turns, [0]);
  await phase("ready");
  assert.equal(calls("/v3/generation/multiview-to-model"), 1);
  const { reference } = await post("order", { ...contact, id });
  await post("rotate", { id, index: "0" }, 409);
  assert.match(reference, /^3D-/);
  assert.equal((await post("order", { ...contact, id })).reference, reference);
  const db = new DatabaseSync(join(dir, "pijilo.db"), { readOnly: true });
  const rows = db.prepare("SELECT * FROM requests").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, reference);
  assert.equal(rows[0].total, 210 + JSON.parse(rows[0].items)[1].lineTotal);
  assert.match(rows[0].items, /silver/);
  assert.match(rows[0].notes, /ანა & გიო/);
  assert.equal(JSON.parse(rows[0].photos).length, 1);
  db.close();
  await post("reset", { id });
  assert.ok(existsSync(join(path, "print.stl")));
  await post("start", { ...spec, count: "1" }, 429);
  const manual = await post("start", { ...spec, count: "1", manual: "yes" });
  assert.equal(manual.stage, "manual");
  assert.equal(manual.price, null);
  await post("reset", { id: manual.id });
  assert.equal(existsSync(join(dir, "uploads", "busts", manual.id)), false);
  console.log("Order, ownership, quota, dimensions, pricing and deletion checks passed");
  copyFileSync(join(path, "0.glb"), join(dir, "0.glb"));
  for (const [base, inscription, height] of [
    ["classic", "Grigor", 100],
    ["block", "Анна", 150],
    ["heart", "", 120],
  ]) {
    const output = execFileSync(process.execPath, [
      "scripts/bust-mesh.mjs",
      dir,
      JSON.stringify({ count: 1, base, inscription, height }),
    ]);
    assert.equal(JSON.parse(output).mm[2], height);
  }
  copyFileSync(join(path, "0.glb"), join(dir, "1.glb"));
  const tall = JSON.parse(
    execFileSync(process.execPath, [
      "scripts/bust-mesh.mjs",
      dir,
      JSON.stringify({ count: 2, base: "classic", inscription: "PIJILO", height: 150 }),
    ]),
  );
  assert.equal(tall.mm[2], 150);
  assert.ok(tall.mm[0] <= 245);
  console.log("Single bases, couple heart base and three alphabets passed");
} finally {
  server.kill();
  await closed;
  rmSync(dir, { recursive: true, force: true });
}

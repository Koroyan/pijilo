// Run after npm run build. Isolated SQLite DB, synthetic meshes, no paid requests.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, copyFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createServer as createHttp } from "node:http";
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

// A stand-in for the Telegram Bot API: records what the owner would receive. Never the real Telegram.
const sent = [];
const tg = createHttp((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const method = req.url.split("/").pop();
    const body = Buffer.concat(chunks);
    if (method !== "getUpdates") sent.push({ method, body: body.toString("latin1"), text: body.toString("utf8"), size: body.length });
    const reply = () => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ok: true, result: method === "getUpdates" ? [] : true }));
    };
    if (method === "getUpdates") setTimeout(reply, 1500);
    else reply();
  });
});
tg.listen(0, "127.0.0.1");
await once(tg, "listening");
const env = {
  ...process.env,
  DATA_DIR: dir,
  TELEGRAM_BOT_TOKEN: "123:test",
  TELEGRAM_CHAT_ID: "42",
  TELEGRAM_API_URL: "http://127.0.0.1:" + tg.address().port,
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
  // One photo per angle; the right profile and the top view are left out on purpose.
  "photo-front": photo,
  "photo-left": photo,
  "photo-back": photo,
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
  for (const [key, value] of Object.entries(fields))
    if (value === undefined) continue;
    else if (Array.isArray(value)) value.forEach((v) => body.append(key, v));
    else body.set(key, value);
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
  // The front photo is required and every file must be a real image. (Starts are rate-limited to
  // five per hour per address, so this test spends them carefully.)
  await post("start", { ...spec, "photo-front": undefined }, 400);
  await post("start", { ...spec, count: "1", "photo-front": new Blob(["bad image"], { type: "image/jpeg" }) }, 400);
  const { id, spec: saved } = await post("start", spec);
  assert.deepEqual(saved.slots, ["front", "left", "back"]);
  assert.deepEqual(saved.photos, [3]);
  assert.match(cookie, /^pj_bust=\w+$/);
  assert.equal((await (await fetch(url)).json()).job, null);
  await post("order", { ...contact, id }, 409);
  const file = (name, auth = cookie) => fetch(url + "?id=" + id + "&file=" + name, { headers: { cookie: auth } });
  const proof = await phase("proof");
  assert.equal(proof.completed, 4);
  // Four views plus one retry: the first rear view was rate-limited (429) and redone, not failed.
  assert.equal(calls("/v1/images/edits"), 5);
  assert.equal(calls("/v3/files"), 0);
  assert.equal((await file("0-front.png", "")).status, 404);
  assert.equal((await file("0-front.png")).status, 200);
  assert.equal((await file("0-right.png")).status, 200);
  assert.equal((await file("0-ref-0.jpg")).status, 404);
  console.log("Four joint views saved and waiting for approval");
  await post("approve", { id });
  await post("approve", { id }, 409);
  // Tripo's own progress reaches the customer while the model is being built.
  let seen = null;
  for (let i = 0; i < 60 && seen === null; i++) {
    const job = await get();
    if (job.stage === "model" && job.remote === 42) seen = job;
    else if (job.stage !== "model") break;
    else await wait(500);
  }
  assert.ok(seen, "Tripo progress should be visible while the model is built");
  assert.ok(seen.elapsed >= 0);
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
  assert.equal(JSON.parse(rows[0].photos).length, 3);
  db.close();
  // The owner's Telegram: all details, one album (4 views + 3 photos), and the print-ready STL.
  for (let i = 0; i < 40 && !sent.some((m) => m.method === "sendDocument"); i++) await wait(500);
  const details = sent.find((m) => m.method === "sendMessage" && m.text.includes(reference));
  assert.ok(details, "order details message");
  // HTML parse mode: "&" is sent escaped and Telegram shows it as "&".
  for (const part of ["Custom 3D", "PIJILO QA", "+995 555 00 00 00", "ანა &amp; გიო", "jacket", "გული", "ვერცხლისფერი", "120 მმ"])
    assert.ok(details.text.includes(part), "details should mention " + part);
  const album = sent.find((m) => m.method === "sendMediaGroup");
  assert.ok(album, "photo album");
  assert.equal((album.text.match(/attach:\/\/p\d/g) || []).length, 7);
  assert.match(album.text, /მარცხენა პროფილი/);
  const document = sent.find((m) => m.method === "sendDocument");
  assert.ok(document, "STL document");
  assert.match(document.body, new RegExp(`filename="PIJILO-${reference}-120mm-heart\\.stl"`));
  assert.ok(document.size > readFileSync(join(path, "print.stl")).length, "the whole STL is attached");
  assert.equal(sent.filter((m) => m.method === "sendDocument").length, 1);
  console.log("Telegram: details, album and STL delivered");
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
  // Every template, both with a geometric socle (older jobs) and with the image model's own pedestal.
  for (const [base, inscription, height, sculpted] of [
    ["museum", "ანა & გიო", 150, false],
    ["museum", "Grigor", 100, true],
    ["classic", "Grigor", 100, false],
    ["classic", "ანა", 120, true],
    ["block", "Анна", 150, false],
    ["block", "", 100, true],
    ["heart", "", 120, false],
    ["heart", "ანა & გიო", 150, true],
  ]) {
    const output = execFileSync(process.execPath, [
      "scripts/bust-mesh.mjs",
      dir,
      JSON.stringify({ count: 1, base, inscription, height, sculpted }),
    ]);
    assert.equal(JSON.parse(output).mm[2], height, `${base} ${height} sculpted=${sculpted}`);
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
  // A long name widens the plinth so the letters stay printable, instead of shrinking them.
  const short = JSON.parse(execFileSync(process.execPath, ["scripts/bust-mesh.mjs", dir, JSON.stringify({ count: 1, base: "classic", inscription: "ანა", height: 100 })]));
  const long = JSON.parse(
    execFileSync(process.execPath, ["scripts/bust-mesh.mjs", dir, JSON.stringify({ count: 1, base: "classic", inscription: "გიორგი & ანასტასია", height: 100 })]),
  );
  assert.ok(long.mm[0] > short.mm[0]);
  // The template previews on the site are built by the same code (stand + faceless mannequin).
  const stand = JSON.parse(
    execFileSync(process.execPath, ["scripts/bust-mesh.mjs", dir, JSON.stringify({ stand: true, count: 1, base: "heart", inscription: "ანა & გიო", height: 120 })]),
  );
  assert.equal(stand.mm[2], 120);
  assert.ok(existsSync(join(dir, "stand.stl")));
  console.log("Single bases, couple heart base, three alphabets, long names and stand previews passed");
} finally {
  server.kill();
  await closed;
  tg.close();
  rmSync(dir, { recursive: true, force: true });
}

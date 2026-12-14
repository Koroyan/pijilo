// npm run build && npm run test:figurine. All data, uploads, OpenAI and Telegram are isolated.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
const data = mkdtempSync(join(tmpdir(), "pj-figures-"));
const sent = [];
const tg = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const method = req.url.split("/").at(-1);
  if (method.startsWith("send")) sent.push({ method, body: Buffer.concat(chunks).toString("utf8") });
  if (method === "getUpdates") await delay(750);
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ ok: true, result: method === "getUpdates" ? [] : true }));
});
async function listen(s) {
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  return s.address().port;
}
const tgPort = await listen(tg);
const probe = createServer(),
  port = await listen(probe);
await new Promise((resolve) => probe.close(resolve));
const origin = "http://127.0.0.1:" + port,
  url = origin + "/api/pijilo";
const env = {
  ...process.env,
  DATA_DIR: data,
  ADMIN_PASSWORD: randomUUID(),
  ADMIN_SESSION_SECRET: "",
  NEXT_PUBLIC_SITE_URL: origin,
  PIJILO_TEST_FIGURINE: "yes",
  OPENAI_API_KEY: "fixture-key",
  PIJILO_IMAGE_MODEL: "",
  PIJILO_IMAGE_SIZE: "2048",
  PIJILO_DAILY_SHEETS: "5",
  PIJILO_AI_ENABLED: "true",
  POP_AI_ENABLED: "false",
  BUST_AI_ENABLED: "false",
  TRIPO_API_KEY: "",
  TELEGRAM_BOT_TOKEN: "123:test",
  TELEGRAM_CHAT_ID: "42",
  TELEGRAM_API_URL: "http://127.0.0.1:" + tgPort,
};
const server = spawn(
  process.execPath,
  ["--import", "./scripts/figurine-fixture.mjs", "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
  { env, stdio: "inherit" },
);
const closed = once(server, "exit");
let db,
  cookie = "";
async function until(fn) {
  const end = Date.now() + 55000;
  do {
    const r = await fn();
    if (r) return r;
    await delay(220);
  } while (Date.now() < end);
  throw Error("timeout " + fn);
}
async function get() {
  const res = await fetch(url, { headers: { cookie } });
  if (!cookie) cookie = res.headers.get("set-cookie").split(";")[0];
  return (await res.json()).job;
}
async function post(action, values, code = 200, ip = "1") {
  const body = new FormData();
  for (const [k, v] of Object.entries(values)) if (v !== undefined) for (const item of [v].flat()) body.append(k, item);
  const res = await fetch(url + "?action=" + action, {
    method: "POST",
    headers: { cookie, "x-pijilo": "figurine", "x-real-ip": "127.0.0." + ip },
    body,
  });
  const result = await res.json();
  assert.equal(res.status, code, JSON.stringify(result));
  return result.error ?? result.job;
}
const photo = new Blob([readFileSync("public/samples/photo.webp")], { type: "image/webp" });
const opts = { cm: 15, front: photo, locale: "ka", count: 1, consent: "yes", comment: "ლურჯი პერანგი <blue>" };
const contact = {
  cm: 25,
  name: "QA",
  phone: "555000000",
  address: "Test",
  area: "regions",
  delivery: 10,
  notes: "ring",
  price: 1,
  confirm: "yes",
};
const calls = () =>
  readFileSync(join(data, "calls.log"), "utf8")
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x));
const done = () =>
  until(async () => {
    const j = await get();
    return j?.sheets.length > 0 && j.sheets.every((s) => ["ready", "failed"].includes(s.state)) && j;
  });
try {
  await until(() =>
    fetch(url)
      .then((r) => r.ok)
      .catch(() => false),
  );
  assert.equal(await get(), null);
  db = new DatabaseSync(join(data, "pijilo.db"));
  const row = (id) => db.prepare("SELECT * FROM requests WHERE id=?").get(id);
  assert.equal(await post("start", { ...opts, front: undefined, back: photo }, 400), "front");
  assert.equal(await post("start", { ...opts, front: [photo, photo] }, 400), "photo");
  assert.equal(await post("start", { ...opts, front: new Blob(["not photo"]) }, 400), "photo");
  assert.equal(await post("start", { ...opts, consent: "no" }, 400), "fields");
  assert.equal(await post("start", { ...opts, comment: "x".repeat(501) }, 400), "fields");
  for (const cm of [undefined, 13, 20.5]) assert.equal(await post("start", { ...opts, cm }, 400, "9"), "fields");
  assert.ok(!existsSync(join(data, "calls.log")));
  console.log("PASS required front, duplicate/invalid slot, consent and comment limit");
  const spec = { ...opts, back: photo, left: photo, right: photo };
  const [a, b] = await Promise.all([post("start", spec), post("start", spec)]);
  assert.equal(a.id, b.id);
  assert.equal(a.sheets.length, 1);
  const id = a.id;
  await post("order", { id, ...contact }, 409);
  const first = await done();
  assert.equal(first.spec.initialCm, 15);
  assert.deepEqual(
    first.sheets.map((s) => s.cm),
    [15],
  );
  assert.equal((await get()).sheets.length, 1);
  await post("order", { id, ...contact }, 409);
  await post("order", { id, ...contact, manual: "yes" }, 409);
  await post("generate", { id, cm: 25 }, 400, "4");
  await post("generate", { id, cm: 16, consent: "yes" }, 400, "4");
  assert.equal(calls().length, 1);
  const add = (cm) => post("generate", { id, cm, consent: "yes" }, 200, "4");
  await Promise.all([add(25), add(25)]);
  assert.equal((await done()).sheets.length, 2);
  await add(15);
  await add(25);
  assert.equal(calls().length, 2);
  await add(20);
  const job = await done();
  assert.equal(db.prepare("SELECT sum(n) n FROM figurine_usage").get().n, 3);
  const cost = db.prepare("SELECT * FROM image_usage WHERE product='pijilo'").get();
  assert.equal(cost.edits, 3);
  assert.equal(cost.measured, 2);
  assert.equal(cost.micros, 2 * (5 * 100 + 8 * 2000 + 30 * 4000));
  console.log("PASS one initial edit, explicit size requests, no duplicate edits, accounting with missing usage");
  assert.ok(job.sheets.every((s) => s.state === "ready"));
  assert.deepEqual(
    job.sheets.map((s) => s.cm),
    [15, 20, 25],
  );
  assert.deepEqual(
    calls().map((c) => c.cm),
    [15, 25, 20],
  );
  const slots = ["front.jpg", "back.jpg", "left.jpg", "right.jpg"];
  for (const c of calls()) {
    assert.deepEqual(c.photos, c.cm === 15 ? slots : [...slots, "PIJILO-15cm.png"]);
    if (c.cm !== 15) assert.match(c.prompt, /completed 15 cm sheet/);
    assert.ok(c.prompt.includes(opts.comment));
    assert.match(c.prompt, /ONE person/);
    const path = url + "?id=" + id + "&file=PIJILO-" + c.cm + "cm.png";
    assert.equal((await fetch(path)).status, 404);
    const png = await fetch(path + "&download=1", { headers: { cookie } });
    assert.equal(png.status, 200);
    assert.equal(png.headers.get("content-type"), "image/png");
    assert.match(png.headers.get("content-disposition"), /attachment/);
  }
  assert.equal((await fetch(origin + "/media/pijilo/" + id + "/front.jpg")).status, 404);
  assert.equal((await fetch(origin + "/admin/media/pijilo/" + id + "/front.jpg")).status, 401);
  await post("order", { id, ...contact, cm: 10 }, 400);
  await post("order", { id, ...contact, confirm: "no" }, 400);
  await post("order", { id, ...contact, manual: "yes" }, 409);
  await post("order", { id, ...contact, delivery: 0 }, 409);
  const placed = await Promise.all([post("order", { id, ...contact }), post("order", { id, ...contact })]);
  const ref = placed[0].reference;
  assert.equal(ref, placed[1].reference);
  assert.match(ref, /^PJ-/);
  const record = row(ref);
  assert.equal(record.total, 409);
  assert.equal(db.prepare("SELECT count(*) n FROM requests").get().n, 1);
  assert.ok(record.notes.includes(opts.comment));
  assert.deepEqual(
    JSON.parse(record.photos),
    ["PIJILO-25cm.png", ...slots].map((f) => "pijilo/" + id + "/" + f),
  );
  await until(() => sent.length === 2);
  assert.match(sent[0].body, /PIJILO ფიგურა/);
  assert.ok(sent[0].body.includes("ლურჯი პერანგი &lt;blue&gt;"));
  assert.ok(sent[1].body.includes("PIJILO-25cm.png") && !sent[1].body.includes("PIJILO-20cm.png"));
  console.log("PASS three single-image edits, anchor, photo privacy, selected size, duplicate submission, Telegram");
  await post("reset", { id });
  cookie = "";
  await get();
  assert.ok(existsSync(join(data, "uploads", "pijilo", id, "PIJILO-25cm.png")));
  const other = await post("start", { ...opts, count: 2, comment: "FAIL_ONE" }, 200, "2");
  const partial = await done();
  assert.equal(partial.sheets[0].state, "failed");
  assert.equal(partial.sheets.length, 1);
  await post("order", { ...contact, id: other.id, cm: 20, manual: "yes" }, 409);
  await post("generate", { id: other.id, cm: 15, consent: "yes" }, 200, "2");
  assert.equal(calls().length, 4);
  assert.match(calls()[3].prompt, /TWO distinct people TOGETHER/);
  assert.deepEqual(calls()[3].photos, ["front.jpg"]);
  await post("order", { ...contact, id: other.id, cm: 15 }, 409);
  await post("retry", { id: other.id, cm: 20, consent: "yes" }, 409, "2");
  await post("retry", { id: other.id, cm: 15, consent: "yes" }, 200, "2");
  assert.ok((await done()).sheets.every((s) => s.state === "ready"));
  assert.deepEqual(
    calls()
      .slice(3)
      .map((c) => c.cm),
    [15, 15],
  );
  assert.equal(await post("generate", { id: other.id, cm: 20, consent: "yes" }, 429, "2"), "budget");
  const pair = await post("order", { ...contact, id: other.id, cm: 15 });
  assert.equal(row(pair.reference).has_quote, 1);
  assert.equal(row(pair.reference).total, null);
  await post("reset", { id: other.id });
  cookie = "";
  await get();
  assert.equal(await post("start", opts, 429, "3"), "budget");
  const manual = await post("start", { ...opts, manual: "yes" }, 200, "3");
  assert.equal(manual.sheets.length, 0);
  await post("generate", { id: manual.id, cm: 15, consent: "yes" }, 409, "3");
  await post("reset", { id: manual.id });
  assert.equal(existsSync(join(data, "uploads", "pijilo", manual.id)), false);
  assert.equal(calls().length, 5);
  console.log("PASS front-only, couple on one base, partial failure, selective retry, budget and deletion");
} finally {
  db?.close();
  server.kill();
  await closed;
  tg.close();
  rmSync(data, { recursive: true, force: true });
}

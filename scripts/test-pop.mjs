// Run after npm run build. No paid calls, real Telegram messages or live store data.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as wait } from "node:timers/promises";

const data = mkdtempSync(join(tmpdir(), "pj-pop-"));
const sent = [];
let fail = "album";
const tg = createServer(async (req, res) => {
  const parts = [];
  for await (const chunk of req) parts.push(chunk);
  const method = req.url.split("/").pop();
  const body = Buffer.concat(parts).toString("utf8");
  if (method.startsWith("send")) sent.push({ method, body });
  if (method === "getUpdates") await wait(600);
  res.setHeader("content-type", "application/json");
  if (method === "sendMediaGroup" && fail === "album") {
    fail = "";
    res.statusCode = 429;
    return res.end(JSON.stringify({ ok: false, error_code: 429, parameters: { retry_after: 1 } }));
  }
  if (method === "sendMessage" && fail === "permanent") {
    res.statusCode = 403;
    return res.end(JSON.stringify({ ok: false, error_code: 403 }));
  }
  res.end(JSON.stringify({ ok: true, result: method === "getUpdates" ? [] : true }));
});
async function listen(s) {
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  return s.address().port;
}
const tgPort = await listen(tg),
  probe = createServer(),
  port = await listen(probe);
await new Promise((resolve) => probe.close(resolve));
const base = "http://127.0.0.1:" + port,
  url = base + "/api/pop";
const env = {
  ...process.env,
  DATA_DIR: data,
  NEXT_PUBLIC_SITE_URL: base,
  OPENAI_API_KEY: "test-openai",
  POP_AI_ENABLED: "true",
  POP_PRICE_2_150: "199",
  POP_DAILY_PREVIEWS: "2",
  POP_IMAGE_SIZE: "1024",
  POP_IMAGE_MODEL: "gpt-image-2-2026-04-21",
  PIJILO_TEST_POP: "yes",
  TRIPO_API_KEY: "",
  BUST_AI_ENABLED: "false",
  ADMIN_PASSWORD: randomUUID(),
  ADMIN_SESSION_SECRET: "",
  TELEGRAM_CHAT_ID: " 42 ",
  TELEGRAM_BOT_TOKEN: " 123:test ",
  TELEGRAM_API_URL: "http://127.0.0.1:" + tgPort,
};
let server,
  closed,
  db,
  cookie = "";
async function eventually(fn, ms = 25000) {
  const end = Date.now() + ms;
  do {
    const value = await fn();
    if (value) return value;
    await wait(150);
  } while (Date.now() < end);
  throw Error("Timed out: " + fn);
}
async function start() {
  server = spawn(
    process.execPath,
    ["--import", "./scripts/pop-fixture.mjs", "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
    { env, stdio: "inherit" },
  );
  closed = once(server, "exit");
  await eventually(() =>
    fetch(url)
      .then((r) => r.ok)
      .catch(() => false),
  );
}
async function stop() {
  server.kill();
  await closed;
}
async function get() {
  const res = await fetch(url, { headers: { cookie } });
  assert.equal(res.status, 200);
  if (!cookie) cookie = res.headers.get("set-cookie").split(";")[0];
  return (await res.json()).job;
}
async function post(action, fields, status = 200, session = cookie) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) for (const item of [value].flat()) body.append(key, item);
  const res = await fetch(url + "?action=" + action, { method: "POST", headers: { cookie: session, "x-pijilo": "pop" }, body });
  const payload = await res.json();
  assert.equal(res.status, status, JSON.stringify(payload));
  return payload.job ?? payload.error;
}
const photo = new Blob([readFileSync("public/bust/couple.webp")], { type: "image/webp" });
const spec = {
  count: "2",
  height: "150",
  locale: "ka",
  consent: "yes",
  photos: [photo, photo],
  instructions: "blue dress",
  inscription: "ანა & გიო",
};
const order = {
  name: "Test & <Pop>",
  phone: "+995 555 00 00 00",
  address: "Test address",
  notes: "<details>",
  area: "regions",
  delivery: "10",
  confirm: "yes",
  price: "1",
};
const calls = () =>
  readFileSync(join(data, "calls.log"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
try {
  await start();
  assert.equal(await get(), null);
  db = new DatabaseSync(join(data, "pijilo.db"));
  const status = (ref) => db.prepare("SELECT * FROM request_telegram WHERE reference=?").get(ref);
  const record = (ref) => db.prepare("SELECT * FROM requests WHERE id=?").get(ref);
  assert.equal(await post("start", { ...spec, consent: "" }, 400), "fields");
  assert.equal(await post("start", { ...spec, photos: new Blob(["not an image"], { type: "image/jpeg" }) }, 400), "photo");
  const [a, b] = await Promise.all([post("start", spec), post("start", spec)]);
  assert.equal(a.id, b.id);
  const id = a.id;
  await post("order", { id, ...order }, 409);
  const ready = await eventually(async () => {
    const j = await get();
    return j?.stage === "ready" && j;
  });
  assert.equal(ready.price, 199);
  assert.equal(calls().length, 1);
  assert.equal(calls()[0].images, 2);
  assert.match(calls()[0].prompt, /ONE shared/);
  assert.match(calls()[0].prompt, /ანა & გიო/);
  assert.match(calls()[0].prompt, /blue dress/);
  const preview = url + "?id=" + id + "&file=preview.png";
  assert.equal((await fetch(preview)).status, 404);
  assert.equal((await fetch(preview, { headers: { cookie } })).headers.get("content-type"), "image/png");
  const download = await fetch(preview + "&download=1", { headers: { cookie } });
  assert.match(download.headers.get("content-disposition"), /attachment.*PIJILO-Pop.png/);
  assert.equal(db.prepare("SELECT measured FROM image_usage WHERE product='pop'").get().measured, 0);
  assert.equal((await fetch(base + "/media/pop/" + id + "/preview.png")).status, 404);
  assert.equal((await fetch(base + "/admin/media/pop/" + id + "/preview.png")).status, 401);
  await post("order", { id, ...order, confirm: "" }, 400);
  await post("order", { id, ...order, delivery: "1" }, 409);
  await post("order", { id, ...order, manual: "yes" }, 409);
  await post("order", { id, ...order }, 404, "pj_pop=" + "1".repeat(64));
  const jobs = await Promise.all([post("order", { id, ...order }), post("order", { id, ...order })]);
  const ref = jobs[0].reference;
  assert.match(ref, /^POP-/);
  assert.equal(jobs[1].reference, ref);
  const r = record(ref);
  assert.equal(r.total, 209);
  assert.equal(JSON.parse(r.photos).length, 3);
  assert.equal(JSON.parse(r.photos)[0], "pop/" + id + "/preview.png");
  assert.match(r.notes, /ანა & გიო/);
  assert.equal(db.prepare("SELECT count(*) as n FROM requests").get().n, 1);
  await eventually(() => status(ref)?.state === "pending" && status(ref).attempts === 1);
  console.log("PASS consent, image validation, concurrent generation & order, access controls, couple, server pricing");
  await stop();
  await start();
  await eventually(() => status(ref)?.state === "sent");
  assert.equal(sent.filter((m) => m.method === "sendMessage" && m.body.includes(ref)).length, 1);
  assert.match(sent.find((m) => m.body.includes(ref)).body, /&lt;Pop&gt;/);
  assert.equal(sent.filter((m) => m.method === "sendMediaGroup" && m.body.includes("preview.png") && m.body.includes("photo-2.jpg")).length, 2);
  console.log("PASS Telegram 429, restart, only failed album retried");
  await post("reset", { id });
  cookie = "";
  await get();
  assert.ok(existsSync(join(data, "uploads", "pop", id, "preview.png")));
  const failed = await post("start", { ...spec, count: "1", instructions: "TEST_ERROR", photos: photo });
  await eventually(async () => (await get())?.stage === "failed");
  assert.equal(calls().length, 2);
  assert.match(calls()[1].prompt, /ONE person/);
  assert.equal(await post("order", { id: failed.id, ...order }, 409), "stage");
  fail = "permanent";
  const manual = await post("order", { id: failed.id, ...order, manual: "yes" });
  assert.equal(record(manual.reference).total, null);
  await eventually(() => status(manual.reference)?.state === "failed");
  assert.equal(status(manual.reference).attempts, 1);
  assert.deepEqual(JSON.parse(status(manual.reference).done), ["photos"]);
  assert.equal(await post("start", spec, 429), "budget");
  assert.equal(calls().length, 2);
  console.log("PASS single, AI failure, manual quote, Telegram 403, daily budget");
  await stop();
  env.POP_AI_ENABLED = "false";
  env.TELEGRAM_BOT_TOKEN = "";
  env.TELEGRAM_CHAT_ID = "";
  await start();
  cookie = "";
  await get();
  assert.equal(await post("start", spec, 503), "disabled");
  const draft = await post("start", { ...spec, manual: "yes" });
  assert.equal(draft.stage, "manual");
  await post("reset", { id: draft.id });
  assert.equal(existsSync(join(data, "uploads", "pop", draft.id)), false);
  assert.equal(calls().length, 2);
  console.log("PASS disabled integrations and private draft removal");
} finally {
  if (server?.exitCode === null && !server.killed) await stop();
  db?.close();
  tg.close();
  rmSync(data, { recursive: true, force: true });
}

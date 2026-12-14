// npm run build && npm run test:lithophane. Isolated database and loopback Telegram stub.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as wait } from "node:timers/promises";
import sharp from "sharp";
import * as E from "../src/lib/lithophane/engine.ts";
import { stl, stlInfo } from "../src/lib/lithophane/stl.ts";
import { ADMIN_COOKIE, signSession } from "../src/lib/admin/session.ts";

function mesh(g, map) {
  const field = E.relief(g, map);
  return stl(g, (x, y, t) => E.point(g, x, y, t ?? field[E.indexAt(g, x, y)]));
}

// Assemble a small test solid from actual serialized triangles. Every shared edge must occur twice,
// with opposite directions. This also checks the seam around the full cylinder.
for (const style of E.styles) {
  const g = { ...E.layout({ ...E.initial, style }), nx: 40, ny: 40, cols: 11, rows: 11 };
  const bytes = Buffer.concat([
    ...mesh(
      g,
      Uint8Array.from({ length: 121 }, (_, i) => (i * 81) % 256),
    ),
  ]);
  assert.equal(bytes.length, stlInfo(g).bytes);
  assert.equal(bytes.readUInt32LE(80), stlInfo(g).count);
  const edges = new Map();
  let volume = 0;
  for (let i = 84; i < bytes.length; i += 50) {
    const v = (j) => Array.from({ length: 3 }, (_, k) => bytes.readFloatLE(i + j * 12 + 4 * k));
    const [normal, a, b, c] = [v(0), v(1), v(2), v(3)];
    assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-5);
    volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const f = p.toString() < q.toString();
      const key = f ? p + "|" + q : q + "|" + p;
      const item = edges.get(key) ?? [0, 0];
      item[0]++;
      item[1] += f ? 1 : -1;
      edges.set(key, item);
    }
  }
  assert.ok(volume > 0);
  for (const [key, [n, dir]] of edges) assert.ok(n === 2 && dir === 0, "Open or reversed edge " + key);
}
for (const style of E.styles)
  for (const height of E.heights)
    for (const aspect of Object.keys(E.aspects))
      for (const range of Object.keys(E.ranges))
        for (const frame of [3, 5]) {
          const spec = { height, style, aspect, frame, range };
          const g = E.layout(spec);
          assert.deepEqual(E.readSpec(spec), spec);
          assert.ok(g.span < 200 && g.depth < 200 && g.height <= 150);
          assert.ok(g.width / g.nx <= 0.2 && g.height / g.ny <= 0.2);
          assert.ok(stlInfo(g).bytes < 220000000);
        }
console.log("PASS 162 settings combinations, positive volumes, normals and watertight edges for all 3 forms");
const dir = mkdtempSync(join(tmpdir(), "lt-order-"));
const sent = [];
const tg = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const name = req.url.split("/").at(-1);
  if (name.startsWith("send")) sent.push(Buffer.concat(chunks).toString());
  if (name === "getUpdates") await wait(250);
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ ok: true, result: name === "getUpdates" ? [] : true }));
});
async function open(s) {
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  return s.address().port;
}
const tPort = await open(tg);
const probe = createServer(),
  port = await open(probe);
await new Promise((resolve) => probe.close(resolve));
const origin = "http://127.0.0.1:" + port,
  url = origin + "/api/lithophane";
process.env.ADMIN_PASSWORD = randomUUID();
process.env.ADMIN_SESSION_SECRET = "";
const admin = { cookie: ADMIN_COOKIE + "=" + (await signSession()) };
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
  stdio: "inherit",
  env: {
    ...process.env,
    DATA_DIR: dir,
    NEXT_PUBLIC_SITE_URL: origin,
    OPENAI_API_KEY: "",
    TRIPO_API_KEY: "",
    TELEGRAM_BOT_TOKEN: "123:test",
    TELEGRAM_CHAT_ID: "42",
    TELEGRAM_API_URL: "http://127.0.0.1:" + tPort,
    LITHO_PRICE_ARC_100: "69.5",
    LITHO_PRICE_LANTERN_100: "",
  },
});
const closed = once(server, "exit");
const sample = readFileSync("public/samples/photo.webp");
const spec = { ...E.initial, height: 100 };
const g = E.layout(spec);
const raw = await sharp(sample).resize(g.cols, g.rows).ensureAlpha().raw().toBuffer();
const map = E.prepare(new Uint8ClampedArray(raw), g, E.defaults);
const field = E.relief(g, map);
for (let i = 0; i < field.length; i++) {
  assert.ok(field[i] > g.min - 0.001 && field[i] < g.rim + 0.001);
  if (i > g.nx) assert.ok(field[i - g.nx - 1] - field[i] < 0.351);
}
assert.ok(E.brightness(g.min) > E.brightness(g.max));
const defaults = {
  spec: JSON.stringify(spec),
  price: "69.5",
  delivery: "5",
  area: "tbilisi",
  name: "Litho test",
  address: "Shop",
  phone: "555444333",
  notes: "<custom>",
  locale: "ka",
  consent: "yes",
  photo: new Blob([sample], { type: "image/webp" }),
  tones: new Blob([map]),
};
let db;
async function submit(p = {}, expected = 200, token = "lithophane") {
  const body = new FormData();
  for (const [k, v] of Object.entries({ ...defaults, ...p })) body.append(k, v);
  const res = await fetch(url, { method: "POST", headers: { "x-pijilo": token }, body });
  const json = await res.json();
  assert.equal(res.status, expected, JSON.stringify(json));
  return json.reference ?? json.error;
}
try {
  for (let i = 0; i < 80; i++) {
    if (
      await fetch(url)
        .then((r) => r.status === 404)
        .catch(() => false)
    )
      break;
    await wait(150);
  }
  assert.equal(await submit({}, 403, "other"), "origin");
  await submit({ spec: JSON.stringify({ ...spec, height: 175 }) }, 400);
  await submit({ spec: JSON.stringify({ ...spec, style: "arbitrary" }) }, 400);
  await submit({ price: "1" }, 409);
  await submit({ consent: "no" }, 400);
  await submit({ tones: new Blob(["no"]) }, 400);
  await submit({ tones: new Blob([new Uint8Array(map.length)]) }, 400);
  await submit({ photo: new Blob(["invalid"]) }, 400);
  const [id, duplicate] = await Promise.all([submit(), submit()]);
  assert.equal(id, duplicate);
  assert.match(id, /^LT-[0-9A-F]{12}$/);
  db = new DatabaseSync(join(dir, "pijilo.db"));
  const record = db.prepare("SELECT * FROM requests WHERE id=?").get(id);
  assert.equal(db.prepare("SELECT count(*) n FROM requests").get().n, 1);
  assert.equal(record.total, 74.5);
  const photos = JSON.parse(record.photos);
  assert.deepEqual(photos, ["lithophane/" + id + "/preview.png", "lithophane/" + id + "/photo.jpg"]);
  assert.equal((await fetch(origin + "/media/" + photos[0])).status, 404);
  assert.equal((await fetch(origin + "/admin/media/" + photos[0])).status, 401);
  const download = url + "?ref=" + id;
  assert.equal((await fetch(download)).status, 404);
  const resp = await fetch(download, { headers: admin });
  assert.equal(resp.status, 200);
  assert.equal(resp.headers.get("content-type"), "model/stl");
  // Next can gzip a streamed response. Compare the decoded bytes below in either case.
  if (resp.headers.has("content-length") && !resp.headers.has("content-encoding"))
    assert.equal(Number(resp.headers.get("content-length")), stlInfo(g).bytes);
  const actual = createHash("sha256"),
    expected = createHash("sha256");
  let size = 0;
  for await (const bytes of resp.body) {
    actual.update(bytes);
    size += bytes.length;
  }
  for (const bytes of mesh(g, map)) expected.update(bytes);
  assert.equal(actual.digest("hex"), expected.digest("hex"));
  assert.equal(size, stlInfo(g).bytes);
  const second = await submit({ spec: JSON.stringify({ ...spec, style: "lantern" }), price: "quote" });
  assert.equal(db.prepare("SELECT has_quote FROM requests WHERE id=?").get(second).has_quote, 1);
  for (let i = 0; i < 100 && sent.length < 4; i++) await wait(150);
  assert.equal(sent.length, 4);
  assert.ok(sent.some((text) => text.includes("&lt;custom&gt;") && text.includes(id)));
  assert.ok(sent.some((text) => text.includes("preview.png") && text.includes("photo.jpg")));
  writeFileSync(join(dir, "uploads", "lithophane", id, "tones.bin"), "invalid");
  assert.equal((await fetch(download, { headers: admin })).status, 409);
  console.log("PASS validated prices and consent, duplicate order, private files, Telegram, exact STL stream and corrupt map handling");
} finally {
  db?.close();
  server.kill();
  setTimeout(() => server.kill("SIGKILL"), 3500).unref();
  await closed;
  tg.close();
  rmSync(dir, { recursive: true, force: true });
}

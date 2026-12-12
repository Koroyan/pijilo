// Run after npm run build. Never issue test requests to a live server.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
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
await new Promise(resolve => probe.close(resolve));
const dir = mkdtempSync(join(tmpdir(), "pijilo-"));
const url = "http://127.0.0.1:" + port;
const env = { ...process.env, DATA_DIR: dir, TELEGRAM_BOT_TOKEN: "", TELEGRAM_CHAT_ID: "", ADMIN_PASSWORD: "", ADMIN_SESSION_SECRET: "" };
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], { env, stdio: "inherit" });
const closed = once(server, "exit");
const photo = new Blob([readFileSync("public/samples/photo.webp")], { type: "image/webp" });
async function order(status, files, phone = "555000000", productId = "individual") {
  const body = new FormData();
  body.set("items", JSON.stringify([{ productId, variantId: "s15", qty: 1 }]));
  body.set("phone", phone);
  body.set("name", "QA");
  body.set("channel", "whatsapp");
  for (const file of files) body.append("photos", file);
  const response = await fetch(url + "/api/order", { method: "POST", body });
  assert.equal(response.status, status);
  return response.json();
}
try {
  let ready = false;
  for (let i = 0; i < 120 && server.exitCode === null; i++) {
    await wait(500);
    try {
      if ((await fetch(url + "/brand/wordmark.svg")).ok) { ready = true; break; }
    } catch { /* wait for the isolated server */ }
  }
  assert.ok(ready && server.exitCode === null);
  assert.match((await fetch(url + "/admin/requests")).url, /admin\/login$/);
  await order(400, []);
  await order(400, [photo, new Blob(["invalid"], { type: "image/jpeg" })]);
  await order(400, Array(7).fill(photo));
  await order(400, [photo], "123");
  await order(400, [photo], "555000000", "missing");
  const result = await order(200, [photo], "+995 555 00 00 00");
  assert.match(result.reference, /^RQ-/);
  const db = new DatabaseSync(join(dir, "pijilo.db"), { readOnly: true });
  const rows = db.prepare("SELECT id, photos FROM requests").all();
  db.close();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, result.reference);
  const files = JSON.parse(rows[0].photos);
  assert.equal(files.length, 1);
  assert.ok(readFileSync(join(dir, "uploads", files[0])).length);
  assert.ok(!(await fetch(url + "/admin/media/" + files[0], { redirect: "manual" })).ok);
  console.log("Order and photo checks passed");
} finally {
  server.kill();
  await closed;
  rmSync(dir, { recursive: true, force: true });
}

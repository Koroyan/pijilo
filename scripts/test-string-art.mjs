// String Art checks. Run after `npm run build`. Isolated data folder, a stand-in Telegram, no network.
//   1. the engine: deterministic, sensible, pin 0 at the top;
//   2. the files: every shape, one-piece and four-part frames that fit the bed, instructions;
//   3. the order route: validation, files made after the response, Telegram parts, private downloads.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { createServer as createHttp } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { setTimeout as wait } from "node:timers/promises";
import sharp from "sharp";
import { ADMIN_COOKIE, signSession } from "../src/lib/admin/session.ts";

const E = await import(pathToFileURL(join(process.cwd(), "src/lib/string-art/engine.ts")).href);
/** Reads a ZIP (stored or deflated entries) into name → bytes. */
function unzip(buf) {
  const files = new Map();
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const method = buf.readUInt16LE(at + 8),
      size = buf.readUInt32LE(at + 18),
      nameLen = buf.readUInt16LE(at + 26),
      extra = buf.readUInt16LE(at + 28);
    const name = buf.toString("utf8", at + 30, at + 30 + nameLen);
    const data = buf.subarray(at + 30 + nameLen + extra, at + 30 + nameLen + extra + size);
    files.set(name, method === 8 ? inflateRawSync(data) : data);
    at += 30 + nameLen + extra + size;
  }
  return files;
}
const R = E.RES;
// A synthetic portrait-like target: a dark disc with a lighter "face" and two dark "eyes".
const target = new Uint8Array(R * R);
for (let y = 0; y < R; y++)
  for (let x = 0; x < R; x++) {
    const dx = (x - R / 2) / R,
      dy = (y - R / 2) / R;
    const face = Math.hypot(dx, dy * 0.8) < 0.22;
    const eye = Math.hypot(Math.abs(dx) - 0.08, dy + 0.05) < 0.03;
    target[y * R + x] = eye ? 250 : face ? 60 : Math.round(200 * Math.max(0, 1 - Math.hypot(dx, dy) * 1.4));
  }

// 1. Engine.
const problem = E.problem({ shape: "circle", pins: 240, size: 400, density: 3, target });
assert.ok(problem.weight <= E.weightFor(400) && problem.weight >= E.weightFor(400) * 0.25, "planned weight stays near the real thread");
const a = E.solveAll(problem),
  b = E.solveAll(problem);
assert.deepEqual(a.sequence, b.sequence, "the same photo must give the same thread path (browser = server)");
const budget = E.linesFor(3, 400);
assert.ok(
  a.sequence.length > budget * 0.6 && a.sequence.length <= Math.round(budget * 1.3) + 1,
  `about the planned ${budget} lines (got ${a.sequence.length - 1})`,
);
assert.equal(E.linesFor(3, 200), budget / 2, "a frame half the size gets half the lines");
// A plain backdrop is found and left without thread; a busy one is left alone.
const lum = new Float32Array(R * R).fill(0.97);
for (let y = 0; y < R; y++)
  for (let x = 0; x < R; x++)
    if (Math.hypot(x - R / 2, y - R * 0.45) < R * 0.3 || (y > R * 0.7 && Math.abs(x - R / 2) < R * 0.35))
      lum[y * R + x] = 0.45 + 0.1 * Math.sin(x / 7);
const subj = E.subject(lum);
assert.ok(subj && subj[R * 5 + 5] === 0 && subj[(R / 2) * R + R / 2] === 1, "plain background detected");
const prepared = E.prepare(lum, E.defaultAdjust, subj);
assert.equal(prepared[R * 5 + 5], 0, "no thread on the background");
assert.ok(prepared[(R / 2) * R + R / 2] > 0, "thread on the subject");
const busy = Float32Array.from({ length: R * R }, (_, i) => ((i * 2654435761) % 1000) / 1000);
assert.equal(E.subject(busy), null, "a busy background is not removed");
assert.equal(a.sequence[0], 0);
const used = new Set();
for (let k = 1; k < a.sequence.length; k++) {
  const p = a.sequence[k - 1],
    q = a.sequence[k];
  const d = Math.abs(p - q);
  assert.ok(Math.min(d, 240 - d) >= E.minSkip(240), "no chord between near neighbours");
  const key = Math.min(p, q) * 1000 + Math.max(p, q);
  assert.ok(!used.has(key), "no chord twice");
  used.add(key);
}
for (const shape of E.shapes) {
  const pins = E.pins(shape, 200);
  assert.equal(pins.length, 200);
  assert.ok(Math.abs(pins[0][0]) < 1e-6, `${shape}: pin 0 is on the centre line`);
  assert.ok(pins[50][0] > 0, `${shape}: pins run clockwise`);
}
assert.ok(E.threadMetres("circle", 240, a.sequence, 400) > 100);
console.log("Engine: deterministic, constrained, pin 0 at the top, clockwise");

// 2. Files for every shape, one piece and four parts.
const work = mkdtempSync(join(tmpdir(), "pijilo-sa-"));
const targetPng = await sharp(Buffer.from(target), { raw: { width: R, height: R, channels: 1 } })
  .png()
  .toBuffer();
const stlBox = (file) => {
  const buf = readFileSync(file);
  const n = buf.readUInt32LE(80);
  assert.equal(buf.length, 84 + 50 * n, "a complete binary STL");
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < n; t++)
    for (let v = 0; v < 3; v++)
      for (let c = 0; c < 3; c++) {
        const x = buf.readFloatLE(84 + t * 50 + 12 + v * 12 + c * 4);
        min[c] = Math.min(min[c], x);
        max[c] = Math.max(max[c], x);
      }
  return max.map((x, c) => x - min[c]);
};
try {
  // Pins that do not fit are refused; dense rows use metal nails, roomy ones printed pins.
  assert.equal(E.pinStyle("circle", 200, 240), null);
  assert.equal(E.pinStyle("circle", 300, 160), "printed");
  assert.equal(E.pinStyle("circle", 450, 400), "nail");
  for (const [shape, size, pins] of [
    ["circle", 200, 160],
    ["circle", 300, 160],
    ["square", 300, 240],
    ["heart", 450, 288],
  ]) {
    const dir = join(work, `${shape}-${size}`);
    execFileSync(process.execPath, ["-e", `require("fs").mkdirSync(${JSON.stringify(dir)})`]);
    await sharp(targetPng).toFile(join(dir, "target.png"));
    const out = JSON.parse(
      execFileSync(
        process.execPath,
        [
          "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
          "scripts/string-art-mesh.mjs",
          dir,
          JSON.stringify({ shape, size, pins, density: 2, reference: "SA-TEST" }),
        ],
        {
          encoding: "utf8",
        },
      ),
    );
    assert.equal(out.parts, size > 250 ? 4 : 1, `${shape} ${size}: parts`);
    assert.equal(out.style, E.pinStyle(shape, size, pins));
    for (const f of out.files) {
      const [w, h, z] = stlBox(join(dir, f));
      assert.ok(w <= 255 && h <= 255, `${shape} ${size} ${f}: fits a 256 mm bed (${w.toFixed(1)} × ${h.toFixed(1)})`);
      // Printed pins stand 12 mm above a 5 mm band; nail frames are a 7 mm band with holes.
      if (out.style === "printed") assert.ok(z > 15 && z < 20, `${shape} ${size} ${f}: band plus pins`);
      else assert.ok(z > 7 && z < 9, `${shape} ${size} ${f}: nail band`);
    }
    if (out.style === "nail") assert.match(readFileSync(join(dir, "instructions.txt"), "utf8"), /metal nails 1\.2 × 20 mm/);
    assert.ok(Math.abs(out.mm[0] - size) < 1.5 || Math.abs(out.mm[1] - size) < 1.5, `${shape} ${size}: outer size`);
    const text = readFileSync(join(dir, "instructions.txt"), "utf8");
    assert.match(text, /Pin 0 is at the top/);
    assert.match(text, new RegExp(`${out.lines} ხაზი / lines`));
    assert.ok(existsSync(join(dir, "preview.png")));
  }
  console.log("Files: circle (one piece), square and heart (four keyed parts), all fit the bed");

  // 2b. Printed String Art: a ready Bambu Lab P2S .gcode.3mf.
  assert.equal(E.printFits("square", 250, 800), false, "a 25 cm square would reach the P2S's excluded corner");
  assert.equal(E.printFits("circle", 150, 800), true);
  assert.ok(E.physicalPins("circle", 150, 800) < 800, "the printed path is limited by the physical pins");
  for (const shape of E.shapes)
    for (const size of E.printSizes)
      for (const preset of E.printPins) {
        if (!E.printFits(shape, size, preset)) continue;
        const { centres, launches } = E.printLayout(shape, size, preset);
        const half = E.spanOf("print", size) / 2;
        for (let i = 0; i < centres.length; i++) {
          const [x, y] = centres[i];
          assert.ok(Math.abs(Math.hypot(launches[i][0] - x, launches[i][1] - y) * half - 0.53) < 1e-6);
          for (let j = 0; j < i; j++) {
            const [u, v] = centres[j];
            assert.ok(Math.hypot(x - u, y - v) * half >= 1.22, "physical pins never overlap, even near the heart cleft");
          }
        }
      }
  for (const [shape, size, pins] of [
    ["circle", 250, 800],
    ["heart", 150, 300],
    ["heart", 250, 800],
    ["square", 200, 300],
  ]) {
    const dir = join(work, `print-${shape}-${size}`);
    execFileSync(process.execPath, ["-e", `require("fs").mkdirSync(${JSON.stringify(dir)})`]);
    await sharp(targetPng).toFile(join(dir, "target.png"));
    const out = JSON.parse(
      execFileSync(
        process.execPath,
        [
          "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
          "scripts/string-art-print.mjs",
          dir,
          JSON.stringify({ shape, size, pins, density: 2, reference: "SA-TEST" }),
        ],
        { encoding: "utf8" },
      ),
    );
    assert.deepEqual(out.files, ["string-art.gcode.3mf"]);
    const walk = JSON.parse(readFileSync(join(dir, "sequence.json"), "utf8"));
    const p = E.problem({ kind: "print", shape, size, pins, density: 2, target });
    assert.equal(walk.pins, p.pins);
    assert.deepEqual(walk.sequence, E.solveAll(p).sequence, "the production path matches the browser");
    assert.equal(out.lines, E.budget("print", 2, size));
    const edges = new Set();
    for (let k = 1; k < walk.sequence.length; k++) {
      const a = walk.sequence[k - 1],
        b = walk.sequence[k];
      assert.ok(a >= 0 && b >= 0 && a < p.pins && b < p.pins && a !== b);
      const edge = Math.min(a, b) * p.pins + Math.max(a, b);
      assert.ok(!edges.has(edge), "no physical segment twice");
      edges.add(edge);
      if (shape === "heart") {
        const [x, y] = p.points[a],
          [u, v] = p.points[b];
        for (let j = 1; j < 50; j++) {
          const col = Math.floor(((x + ((u - x) * j) / 50 + 1) * (R - 1)) / 2);
          const row = Math.floor(((y + ((v - y) * j) / 50 + 1) * (R - 1)) / 2);
          assert.equal(p.inside[row * R + col], 1, "strand stays inside the heart");
        }
      }
    }
    const pixels = await sharp(join(dir, "preview.png")).ensureAlpha().raw().toBuffer();
    assert.ok(pixels.equals(Buffer.from(E.printPreview(shape, size, pins, walk.sequence))), "shared pixel-exact printed preview");
    const entries = unzip(readFileSync(join(dir, "string-art.gcode.3mf")));
    for (const name of [
      "[Content_Types].xml",
      "_rels/.rels",
      "3D/3dmodel.model",
      "Metadata/plate_1.gcode",
      "Metadata/plate_1.gcode.md5",
      "Metadata/slice_info.config",
      "Metadata/project_settings.config",
      "Metadata/plate_1.png",
    ])
      assert.ok(entries.has(name), `${shape} ${size}: ${name} in the 3MF`);
    const gcode = entries.get("Metadata/plate_1.gcode").toString("utf8");
    assert.equal(entries.get("Metadata/plate_1.gcode.md5").toString(), createHash("md5").update(gcode).digest("hex").toUpperCase(), "checksum");
    assert.ok(!/\{\{\w+\}\}/.test(gcode), "no template placeholder left");
    assert.match(gcode, /^; BambuStudio /m);
    assert.match(gcode, /G29 A1 X[\d.]+ Y[\d.]+ I[\d.]+ J[\d.]+/, "bed levelling over the print");
    assert.match(gcode, /; MACHINE_START_GCODE_END[\s\S]*; MACHINE_END_GCODE_START/);
    const spans = gcode.split("\n").filter((l) => / F3726$/.test(l)).length;
    assert.equal(spans, out.lines * 2, `${shape} ${size}: every line is one strand (rise + span)`);
    const travel = Array.from(gcode.matchAll(/^G1 X([\d.]+) Y([\d.]+).* F3726$/gm), (m) => [Number(m[1]), Number(m[2])]);
    const radius = E.spanOf("print", size) / 2;
    assert.equal(walk.printRotation, 180);
    assert.equal(walk.seam, "portrait-bottom");
    const bed = p.points.map(([x, y]) => [128 - x * radius, 128 + y * radius]);
    const cover = gcode.split("; PIJILO cover:")[1].split("; PIJILO rim wipe")[0];
    const paths = cover.split(/; PIJILO lock [123] path [0-7]\n/).slice(1);
    assert.equal(paths.length, 24);
    assert.match(cover, /; Z_HEIGHT: 3.2\n/);
    assert.equal(gcode.split("; PIJILO cover support").length - 1, 3);
    for (const path of paths) {
      const moves = Array.from(path.matchAll(/^G1 X([\d.]+) Y([\d.]+).* E[\d.]+ F(\d+)$/gm));
      assert.ok(moves.length >= 4);
      assert.ok(moves.every((m) => Number(m[3]) <= 2400));
      const last = moves.at(-1);
      assert.equal(Number(last[1]), 128);
      assert.ok(Number(last[2]) > 128 + radius * 0.8, "cover closes at portrait bottom");
    }
    assert.match(gcode, /; PIJILO rim wipe\nG1 E-0.8[\s\S]*?G0 X[\d.]+ Y[\d.]+ Z6 F1800/);
    for (let k = 1; k < walk.sequence.length; k++) {
      const a = bed[walk.sequence[k - 1]],
        b = bed[walk.sequence[k]];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let axis = 0; axis < 2; axis++) {
        const inset = (0.8 * (b[axis] - a[axis])) / d;
        assert.ok(Math.abs(travel[2 * k - 2][axis] - a[axis] - inset) < 0.00051, "launch matches preview");
        assert.ok(Math.abs(travel[2 * k - 1][axis] - b[axis] + inset) < 0.00051, "landing matches preview");
      }
    }
    // Nothing outside the 256 mm bed or into the excluded front-left corner; strands stay low.
    for (const l of gcode.slice(gcode.indexOf("; MACHINE_START_GCODE_END"), gcode.indexOf("; MACHINE_END_GCODE_START")).split("\n")) {
      const m = l.match(/^G[01] X([\d.]+) Y([\d.]+)/);
      if (!m) continue;
      const [x, y] = [+m[1], +m[2]];
      assert.ok(x >= 0 && y >= 0 && x <= 256 && y <= 256 && !(x < 18 && y < 28), `${shape} ${size}: ${l}`);
    }
    assert.ok(out.mm[2] < 7, "strands below 7 mm");
    assert.ok(Math.abs(Math.max(out.mm[0], out.mm[1]) - size) < 1, `${shape} ${size}: outer size`);
  }
  console.log("Printed: P2S .gcode.3mf with checksum, levelling, one strand per line, inside the bed");

  // 3. The order route, with a stand-in Telegram.
  const sent = [];
  const tg = createHttp((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const method = req.url.split("/").pop();
      const body = Buffer.concat(chunks);
      if (method !== "getUpdates") sent.push({ method, latin: body.toString("latin1"), text: body.toString("utf8") });
      const reply = () => res.end(JSON.stringify({ ok: true, result: method === "getUpdates" ? [] : true }));
      if (method === "getUpdates") setTimeout(reply, 1500);
      else reply();
    });
  }).listen(0, "127.0.0.1");
  await once(tg, "listening");
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((r) => probe.close(r));
  const data = join(work, "data");
  process.env.ADMIN_PASSWORD = randomUUID();
  process.env.ADMIN_SESSION_SECRET = "";
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
    env: {
      ...process.env,
      DATA_DIR: data,
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
      ADMIN_SESSION_SECRET: "",
      TELEGRAM_BOT_TOKEN: "123:test",
      TELEGRAM_CHAT_ID: "42",
      TELEGRAM_API_URL: "http://127.0.0.1:" + tg.address().port,
      BUST_AI_ENABLED: "false",
      OPENAI_API_KEY: "",
      TRIPO_API_KEY: "",
      STRING_ORDER_LIMIT: "50",
      STRING_PRICE_300: "180",
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: "inherit",
  });
  const closed = once(server, "exit");
  const url = `http://127.0.0.1:${port}/api/string-art`;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        if ((await fetch(url + "?ref=SA-000000000000&file=preview.png")).status === 404) break;
      } catch {}
      await wait(500);
    }
    const order = (fields, files = {}) => {
      const f = new FormData();
      for (const [k, v] of Object.entries(fields)) f.set(k, v);
      for (const [k, [bytes, type, name]] of Object.entries(files)) f.set(k, new Blob([bytes], { type }), name);
      return fetch(url, { method: "POST", headers: { "x-pijilo": "string-art" }, body: f });
    };
    const params = { shape: "square", size: 300, pins: 240, density: 2, threadColor: "black", frameColor: "wood" };
    const contact = {
      name: "PIJILO QA",
      phone: "+995 555 00 00 00",
      area: "tbilisi",
      address: "Test 1",
      notes: "გთხოვთ შეფუთვა",
      confirm: "yes",
      consent: "yes",
      locale: "ka",
    };
    const photo = [readFileSync("public/samples/photo.webp"), "image/webp", "photo.webp"];
    const smallTarget = [await sharp(targetPng).resize(100, 100).png().toBuffer(), "image/png", "target.png"];
    assert.equal(
      (await order({ ...contact, params: JSON.stringify({ ...params, pins: 999 }) }, { target: [targetPng, "image/png", "t.png"], photo }))
        .status,
      400,
    );
    assert.equal((await order({ ...contact, params: JSON.stringify(params) }, { target: smallTarget, photo })).status, 400);
    const input = { target: [targetPng, "image/png", "t.png"], photo };
    const fields = { ...contact, requestKey: randomUUID().replaceAll("-", ""), params: JSON.stringify(params) };
    assert.equal((await order({ ...fields, params: "null" }, input)).status, 400);
    assert.equal((await order({ ...fields, consent: "" }, input)).status, 400);
    const [res, again] = await Promise.all([order(fields, input), order(fields, input)]);
    assert.equal(res.status, 200);
    const { reference } = await res.json();
    assert.equal((await again.json()).reference, reference, "simultaneous retries return one order");
    assert.match(reference, /^SA-[0-9A-F]{12}$/);
    // The owner's files are private.
    assert.equal((await fetch(`${url}?ref=${reference}&file=instructions.txt`)).status, 404);
    for (let i = 0; i < 120 && !sent.some((m) => m.method === "sendMediaGroup" && m.latin.includes(".stl")); i++) await wait(500);
    const details = sent.find((m) => m.method === "sendMessage" && m.text.includes(reference));
    assert.ok(details, "details message");
    for (const part of ["String Art", "PIJILO QA", "+995 555 00 00 00", "კვადრატი", "30 სმ", "240 ლურსმანი", "ხისფერი", "4 ნაწილად", "180"])
      assert.ok(details.text.includes(part), "details should mention " + part);
    const pictures = sent.find((m) => m.method === "sendMediaGroup" && m.latin.includes("preview.png"));
    assert.ok(pictures, "preview and photo album");
    const filesAlbum = sent.find((m) => m.method === "sendMediaGroup" && m.latin.includes(".stl"));
    assert.ok(filesAlbum, "files album");
    for (const f of ["frame-1.stl", "frame-2.stl", "frame-3.stl", "frame-4.stl", "instructions.txt"])
      assert.ok(filesAlbum.latin.includes(`PIJILO-${reference}-${f}`), "file " + f);
    const folder = join(data, "uploads", "string-art", reference);
    assert.ok(existsSync(join(folder, "summary.json")) && existsSync(join(folder, "photo.jpg")));
    console.log("Order: validated, files made after the response, Telegram got details, pictures and files");

    // A printed String Art order: the print file and its instructions reach Telegram.
    const printParams = { kind: "print", shape: "circle", size: 150, pins: 500, density: 1, threadColor: "black" };
    assert.equal(
      (
        await order(
          { ...contact, params: JSON.stringify({ ...printParams, shape: "square", size: 250 }) },
          { target: [targetPng, "image/png", "t.png"], photo },
        )
      ).status,
      400,
    );
    const approved = E.solveAll(E.problem({ ...printParams, target })).sequence;
    const printFields = { ...contact, params: JSON.stringify(printParams) };
    const forged = approved.slice();
    forged[5] = 999;
    assert.equal((await order({ ...printFields, sequence: JSON.stringify(forged) }, input)).status, 400);
    const printed = await order({ ...printFields, sequence: JSON.stringify(approved) }, input);
    assert.equal(printed.status, 200);
    const printRef = (await printed.json()).reference;
    for (let i = 0; i < 120 && !sent.some((m) => m.latin.includes(`PIJILO-${printRef}-string-art.gcode.3mf`)); i++) await wait(500);
    const printDetails = sent.find((m) => m.method === "sendMessage" && m.text.includes(printRef));
    assert.ok(
      printDetails &&
        printDetails.text.includes("ბეჭდვადი String Art") &&
        printDetails.text.includes(`${E.physicalPins("circle", 150, 500)} ქინძისთავი`),
      "printed order details",
    );
    const approvedDir = join(data, "uploads", "string-art", printRef);
    assert.deepEqual(JSON.parse(readFileSync(join(approvedDir, "approved.json"), "utf8")), approved);
    assert.deepEqual(JSON.parse(readFileSync(join(approvedDir, "sequence.json"), "utf8")).sequence, approved);
    const printFiles = sent.find((m) => m.latin.includes(`PIJILO-${printRef}-string-art.gcode.3mf`));
    assert.ok(printFiles && printFiles.latin.includes(`PIJILO-${printRef}-print.txt`), "print file and instructions to Telegram");
    assert.equal(
      sent.filter((m) => m.method === "sendMessage" && m.text.includes(reference)).length,
      1,
      "only one notification for a repeated submission",
    );
    const revisedUrl = url + "?ref=" + printRef + "&file=string-art.gcode.3mf&finish=bottom";
    assert.equal((await fetch(revisedUrl)).status, 404);
    const before = readFileSync(join(approvedDir, "string-art.gcode.3mf"));
    const revised = await fetch(revisedUrl, { headers: { cookie: ADMIN_COOKIE + "=" + (await signSession()) } });
    assert.equal(revised.status, 200);
    assert.match(revised.headers.get("content-disposition"), /bottom-string-art/);
    const reprintArchive = unzip(Buffer.from(await revised.arrayBuffer()));
    assert.ok(reprintArchive.get("Metadata/plate_1.gcode").equals(unzip(before).get("Metadata/plate_1.gcode")));
    assert.ok(before.equals(readFileSync(join(approvedDir, "string-art.gcode.3mf"))));
    assert.equal(sent.filter((m) => m.method === "sendMessage" && m.text.includes(printRef)).length, 1);
    console.log("PASS authorized reprint of saved walk, original file unchanged, no notification replay");
    console.log("Printed order: validated (no 25 cm square), .gcode.3mf and instructions to Telegram");
  } finally {
    server.kill();
    await closed;
    tg.close();
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

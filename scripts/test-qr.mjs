// QR encoder round trip: src/lib/maker/qr.ts → PNG (sharp, 6 px modules, quiet zone 4) → zxing reader. Part of test:maker.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { qrMatrix } from "../src/lib/maker/qr.ts";

prepareZXingModule({ overrides: { wasmBinary: readFileSync("node_modules/zxing-wasm/dist/reader/zxing_reader.wasm").buffer } });

async function decode(m) {
  const n = m.length,
    px = 6,
    q = 4,
    side = (n + 2 * q) * px;
  const raw = Buffer.alloc(side * side, 255);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (m[y][x]) for (let dy = 0; dy < px; dy++) raw.fill(0, ((y + q) * px + dy) * side + (x + q) * px, ((y + q) * px + dy) * side + (x + q + 1) * px);
  const png = await sharp(raw, { raw: { width: side, height: side, channels: 1 } }).png().toBuffer();
  const found = await readBarcodes(new Uint8Array(png), { formats: ["QRCode"], tryHarder: false });
  return found[0]?.text;
}

const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
const token = (k) => Array.from({ length: k }, (_, i) => alphabet[(i * 7 + k * 13 + Math.floor(Math.random() * 32)) % 32]).join("");
const samples = [
  "https://pijilo.ge/m/" + token(10),
  "http://127.0.0.1:3100/m/" + token(10),
  "A",
  "ნინო და გიორგი · 2027",
  ...Array.from({ length: 120 }, (_, i) => "https://pijilo.ge/m/" + token(1 + (i % 60))),
  "x".repeat(106),
];
const versions = new Set();
for (const text of samples) {
  const m = qrMatrix(text);
  versions.add((m.length - 17) / 4);
  assert.equal(await decode(m), text, "QR round trip: " + text);
}
assert.throws(() => qrMatrix("x".repeat(107)));
console.log("qr: ok ·", samples.length, "codes · versions", [...versions].sort().join(","));

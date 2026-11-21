// Copies the barcode reader's WebAssembly file into /public so the admin scanner works without a CDN.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const from = [
  path.join(root, "node_modules", "zxing-wasm", "dist", "reader", "zxing_reader.wasm"),
  path.join(root, "node_modules", "barcode-detector", "node_modules", "zxing-wasm", "dist", "reader", "zxing_reader.wasm"),
].find(existsSync);
if (from) {
  const to = path.join(root, "public", "vendor", "zxing_reader.wasm");
  mkdirSync(path.dirname(to), { recursive: true });
  copyFileSync(from, to);
}

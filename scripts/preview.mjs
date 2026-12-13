// Local preview only. Never load production credentials into the preview server.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { resolve } from "node:path";

if (Number(process.versions.node.split(".")[0]) < 24) throw new Error("Install Node.js 24 or newer");
const dir = resolve("data/preview");
const file = resolve(dir, "local-password.txt");
mkdirSync(dir, { recursive: true, mode: 0o700 });
if (!existsSync(file)) writeFileSync(file, randomBytes(15).toString("base64url"), { mode: 0o600, flag: "wx" });
const password = readFileSync(file, "utf8").trim();
if (password.length < 12) throw new Error("Use at least 12 characters for the local password");
const port = 3010;
const url = "http://127.0.0.1:" + port;
const env = {
  ...process.env,
  ADMIN_PASSWORD: password,
  ADMIN_SESSION_SECRET: "",
  TELEGRAM_BOT_TOKEN: "",
  BUST_AI_ENABLED: "false",
  OPENAI_API_KEY: "",
  TRIPO_API_KEY: "",
  TELEGRAM_CHAT_ID: "",
  FLITT_MERCHANT_ID: "",
  FLITT_TEST_MODE: "true",
  FLITT_SECRET_KEY: "",
  DATA_DIR: dir,
  NEXT_PUBLIC_SITE_URL: url,
  NEXT_TELEMETRY_DISABLED: "1",
};
console.log("PIJILO preview", url + "/ka", "\nCustom 3D", url + "/ka/custom-3d", "\nAdmin", url + "/admin", "\nLocal password saved in", file);
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", String(port)], { env, stdio: "inherit" });
server.on("exit", code => { process.exitCode = code ?? 1; });
if (process.platform === "win32") {
  for (let i = 0; i < 90 && server.exitCode === null; i++) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    try {
      if ((await fetch(url + "/brand/wordmark.svg")).ok && server.exitCode === null) {
        spawn("explorer.exe", [url + "/ka"], { stdio: "ignore" }).unref();
        break;
      }
    } catch { /* Wait for Next to start. */ }
  }
}

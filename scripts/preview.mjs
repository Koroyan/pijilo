// Preview stays isolated. The explicit --studio launcher uses local API credentials.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { networkInterfaces } from "node:os";

if (Number(process.versions.node.split(".")[0]) < 24) throw new Error("Install Node.js 24 or newer");
const studio = process.argv.includes("--studio");
if (studio && existsSync(".env.local")) process.loadEnvFile(".env.local");
const dir = resolve(studio ? process.env.DATA_DIR?.trim() || "data" : "data/preview");
const file = resolve(dir, "local-password.txt");
mkdirSync(dir, { recursive: true, mode: 0o700 });
if (!existsSync(file)) writeFileSync(file, randomBytes(15).toString("base64url"), { mode: 0o600, flag: "wx" });
const password = readFileSync(file, "utf8").trim();
if (password.length < 12) throw new Error("Use at least 12 characters for the local password");
const port = studio ? 3100 : 3010;
const url = "http://127.0.0.1:" + port;
// --lan: phones on the same Wi-Fi can open the site too (home network only: the admin login is reachable as well).
const lan = process.argv.includes("--lan");
const lanUrls = lan
  ? Object.values(networkInterfaces())
      .flat()
      .filter((a) => a && a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))
      .map((a) => "http://" + a.address + ":" + port)
  : [];
const env = {
  ...process.env,
  ...(studio
    ? { ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || password }
    : {
        ADMIN_PASSWORD: password,
        ADMIN_SESSION_SECRET: "",
        TELEGRAM_BOT_TOKEN: "",
        BUST_AI_ENABLED: "false",
        OPENAI_API_KEY: "",
        TRIPO_API_KEY: "",
        TELEGRAM_CHAT_ID: "",
        POP_AI_ENABLED: "false",
        PIJILO_AI_ENABLED: "false",
      }),
  FLITT_MERCHANT_ID: "",
  FLITT_TEST_MODE: "true",
  FLITT_SECRET_KEY: "",
  DATA_DIR: dir,
  NEXT_PUBLIC_SITE_URL: url,
  NEXT_TELEMETRY_DISABLED: "1",
};
console.log(
  studio ? "PIJILO Studio" : "PIJILO local demo (Telegram and OpenAI disabled). Use START-STUDIO.cmd for real integrations.",
  url + "/ka/custom-3d",
  "\nAdmin",
  url + "/admin",
);
if (!studio || !process.env.ADMIN_PASSWORD) console.log("Admin password saved in", file);
if (studio) {
  console.log("PIJILO", url + "/ka/custom-3d/pijilo");
  console.log("Pet figurine", url + "/ka/custom-3d/pet");
  console.log("PIJILO Pop", url + "/ka/custom-3d/pop");
  console.log("Lithophane", url + "/ka/custom-3d/lithophane");
  console.log("Dual Portrait", url + "/ka/custom-3d/dual-portrait");
  console.log("Filament Painting", url + "/ka/custom-3d/filament-painting");
  console.log("Mini photo album", url + "/ka/custom-3d/photo-album");
  console.log("Relief map", url + "/ka/custom-3d/relief-map");
  console.log("3D city map", url + "/ka/custom-3d/city-map");
  console.log("Maker (ornament, topper, keychain, puzzle, two names, voice)", url + "/ka/custom-3d/ornament");
  console.log(
    "OpenAI key",
    env.OPENAI_API_KEY?.trim() ? "present" : "missing",
    "| Telegram credentials",
    env.TELEGRAM_BOT_TOKEN?.trim() && env.TELEGRAM_CHAT_ID?.trim() ? "present" : "missing",
  );
}
for (const u of lanUrls) console.log("Phone (same Wi-Fi)", u + "/ka/custom-3d", " | admin", u + "/admin");
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", lan ? "0.0.0.0" : "127.0.0.1", "-p", String(port)], {
  env,
  stdio: "inherit",
});
server.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
if (process.platform === "win32") {
  for (let i = 0; i < 90 && server.exitCode === null; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    try {
      if ((await fetch(url + "/brand/wordmark.svg")).ok && server.exitCode === null) {
        spawn("explorer.exe", [url + (studio ? "/ka/custom-3d" : "/ka")], { stdio: "ignore" }).unref();
        break;
      }
    } catch {
      /* Wait for Next to start. */
    }
  }
}

import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ipFrom } from "@/lib/server/rate-limit";
import { ADMIN_COOKIE, SESSION_DAYS, signSession, verifySession } from "./session";

/** The admin panel is off until ADMIN_PASSWORD (8+ characters) is set in the environment. */
export const adminConfigured = () => (process.env.ADMIN_PASSWORD ?? "").length >= 8;

export function passwordMatches(input: string) {
  const pw = process.env.ADMIN_PASSWORD ?? "";
  if (pw.length < 8) return false;
  const a = createHash("sha256").update(input, "utf8").digest();
  const b = createHash("sha256").update(pw, "utf8").digest();
  return timingSafeEqual(a, b);
}

export async function isAdmin() {
  return verifySession((await cookies()).get(ADMIN_COOKIE)?.value);
}

/** Use at the top of every admin page, server action and route handler. */
export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin/login");
}

async function secureCookie() {
  const h = await headers();
  const proto = h.get("x-forwarded-proto")?.split(",")[0];
  const origin = h.get("origin") ?? "";
  return proto === "https" || origin.startsWith("https://");
}

export async function startSession() {
  const token = await signSession();
  if (!token) return false;
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: await secureCookie(),
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  return true;
}

export async function endSession() {
  (await cookies()).delete(ADMIN_COOKIE);
}

// ── brute-force protection ──
// 5 wrong passwords → that address is locked for 10 minutes. Because an address can be faked or rotated,
// there is also a limit for everyone together: 40 wrong passwords within 15 minutes → sign-in pauses 15 minutes.
const g = globalThis as unknown as { __pjLogin?: Map<string, { fails: number; until: number }>; __pjLoginAll?: { fails: number[]; until: number } };
const attempts = (g.__pjLogin ??= new Map());
const everyone = (g.__pjLoginAll ??= { fails: [], until: 0 });

export async function clientIp() {
  return ipFrom(await headers());
}

export function loginLocked(ip: string) {
  const a = attempts.get(ip);
  return Boolean((a && a.until > Date.now()) || everyone.until > Date.now());
}

export function loginFailed(ip: string) {
  const now = Date.now();
  const a = attempts.get(ip) ?? { fails: 0, until: 0 };
  a.fails += 1;
  if (a.fails >= 5) {
    a.until = now + 10 * 60_000;
    a.fails = 0;
  }
  attempts.set(ip, a);
  everyone.fails = [...everyone.fails.filter((t) => now - t < 15 * 60_000), now];
  if (everyone.fails.length >= 40) {
    everyone.until = now + 15 * 60_000;
    everyone.fails = [];
  }
}

export const loginSucceeded = (ip: string) => attempts.delete(ip);

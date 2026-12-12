/**
 * Admin session token: "<payload>.<HMAC-SHA256>" in an httpOnly cookie.
 * Web Crypto only, so the same code runs in the proxy and on the server.
 * The signing key is ADMIN_SESSION_SECRET, or derived from ADMIN_PASSWORD
 * (changing the password signs everyone out).
 */
export const ADMIN_COOKIE = "pj_admin";
export const SESSION_DAYS = 14;

const enc = new TextEncoder();

function b64url(bytes: Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function sessionSecret(): string | null {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || pw.length < 8) return null;
  const explicit = process.env.ADMIN_SESSION_SECRET;
  if (explicit && explicit.length >= 16) return JSON.stringify(["pijilo-admin-v2", explicit, pw]);
  return `pijilo-admin-v1:${pw}`;
}

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export async function signSession(): Promise<string | null> {
  const secret = sessionSecret();
  if (!secret) return null;
  const payload = b64url(enc.encode(JSON.stringify({ exp: Date.now() + SESSION_DAYS * 86400_000 })));
  return `${payload}.${b64url(await hmac(secret, payload))}`;
}

export async function verifySession(token: string | undefined | null): Promise<boolean> {
  const secret = sessionSecret();
  if (!secret || !token) return false;
  const [payload, sig, extra] = token.split(".");
  if (extra !== undefined) return false;
  if (!payload || !sig) return false;
  const expected = await hmac(secret, payload);
  let given: Uint8Array;
  try {
    given = fromB64url(sig);
  } catch {
    return false;
  }
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ given[i];
  if (diff !== 0) return false;
  try {
    const { exp } = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as { exp: number };
    return typeof exp === "number" && exp > Date.now();
  } catch {
    return false;
  }
}

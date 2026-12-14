import "server-only";
import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export function portraitSession(cookie: string, path: string, ttl: number) {
  const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" };
  const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });
  const error = (e: string, status = 400) => json({ error: e }, status);

  function session(req: NextRequest) {
    const value = req.cookies.get(cookie)?.value ?? "";
    const token = /^[0-9a-f]{64}$/.test(value) ? value : "";
    const owner = createHash("sha256").update(token).digest("hex");
    return { token, owner };
  }
  function setSession(req: NextRequest, res: NextResponse, token: string) {
    res.cookies.set(cookie, token, {
      httpOnly: true,
      secure: req.nextUrl.protocol === "https:",
      sameSite: "lax",
      maxAge: ttl / 1000,
      path,
    });
    return res;
  }
  return { headers, json, error, session, setSession };
}

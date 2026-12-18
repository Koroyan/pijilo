import { NextRequest } from "next/server";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { findMemory } from "@/lib/maker/memory";
import { folder } from "@/lib/maker/server";

export const runtime = "nodejs";

/** The recording behind a voice plaque's QR. Byte ranges are served too: Safari on iPhone plays audio only with them. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const memory = findMemory((await ctx.params).token);
  const wav = memory && (await readFile(join(folder(memory.reference), "voice.wav")).catch(() => null));
  if (!wav) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  const base = {
    "Content-Type": "audio/wav",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const size = wav.length;
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end || start >= size)
      return new Response(null, { status: 416, headers: { ...base, "Content-Range": "bytes */" + size } });
    return new Response(new Uint8Array(wav.subarray(start, end + 1)), {
      status: 206,
      headers: { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(new Uint8Array(wav), { headers: { ...base, "Content-Length": String(wav.length) } });
}

import { readUpload } from "@/lib/server/uploads";

export const runtime = "nodejs";

/** Public product photos uploaded in the admin panel (only the products folder is public). */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const rel = path.map(decodeURIComponent).join("/");
  if (!rel.startsWith("products/")) return new Response("Not found", { status: 404 });
  const file = await readUpload(rel);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: { "content-type": file.type, "cache-control": "public, max-age=31536000, immutable" },
  });
}

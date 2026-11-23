import { isAdmin } from "@/lib/admin/auth";
import { readUpload } from "@/lib/server/uploads";

export const runtime = "nodejs";

/** Private files for the admin panel (customers' photos from figurine requests). */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  const { path } = await params;
  const file = await readUpload(path.map(decodeURIComponent).join("/"));
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: { "content-type": file.type, "cache-control": "private, max-age=3600", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" },
  });
}

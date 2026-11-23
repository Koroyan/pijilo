import { readUpload } from "@/lib/server/uploads";

export const runtime = "nodejs";

/**
 * Public photos uploaded in the admin panel: product photos and the site's own photos.
 * Customers' request photos (uploads/requests) are never public — see /admin/media.
 * File names are unique per upload, so they can be cached for good.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const rel = path.map(decodeURIComponent).join("/");
  if (!rel.startsWith("products/") && !rel.startsWith("site/")) return new Response("Not found", { status: 404 });
  const file = await readUpload(rel);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: { "content-type": file.type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}

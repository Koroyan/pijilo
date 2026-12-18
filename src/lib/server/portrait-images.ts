import "server-only";
import { readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { imageEdit, recordImageUsage, type ImageProduct } from "./image-model";

export const maxPhoto = 12 * 1024 * 1024;
export async function normalizePhoto(file: FormDataEntryValue) {
  if (!(file instanceof File) || !file.size || file.size > maxPhoto) return;
  try {
    const src = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 48_000_000 });
    const meta = await src.metadata();
    if (!["jpeg", "png", "webp"].includes(meta.format ?? "") || Math.min(meta.width, meta.height) < 300 || (meta.pages ?? 1) > 1) return;
    return await src
      .rotate()
      .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "white" })
      .jpeg({ quality: 94 })
      .toBuffer();
  } catch {
    return;
  }
}

export class ImageFailure extends Error {
  constructor(readonly code: "disabled" | "busy" | "rejected" | "image" | "auth" | "quota") {
    super(code);
  }
}

// One explicit edit per output. No automatic replay after a timeout or an uncertain response.
export async function editPortrait(dir: string, inputs: string[], target: string, prompt: string, product: ImageProduct, side: number) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new ImageFailure("disabled");
  const body = imageEdit(product, prompt, side);
  for (const file of inputs) {
    const bytes = await readFile(join(dir, file));
    body.append("image[]", new Blob([new Uint8Array(bytes)], { type: file.endsWith(".png") ? "image/png" : "image/jpeg" }), file);
  }
  const res = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { Authorization: "Bearer " + key },
    body,
    signal: AbortSignal.timeout(240000),
    redirect: "error",
    cache: "no-store",
  });
  if (!res.ok) {
    // An empty OpenAI balance also answers 429: tell it apart from a real rate limit so the owner knows to top up.
    const code = await res
      .json()
      .then((j) => String(j?.error?.code ?? j?.error?.type ?? ""))
      .catch(() => "");
    if (/quota|credit|billing/i.test(code)) {
      console.error("[images] OpenAI has no credit left: add credit at platform.openai.com → Billing");
      throw new ImageFailure("quota");
    }
    throw new ImageFailure(res.status === 429 ? "busy" : res.status === 400 ? "rejected" : [401, 403].includes(res.status) ? "auth" : "image");
  }
  const response = await res.json();
  recordImageUsage(product, body, response.usage);
  const b64 = response.data?.[0]?.b64_json;
  if (typeof b64 !== "string" || b64.length > 32_000_000) throw new ImageFailure("image");
  const output = sharp(Buffer.from(b64, "base64"), { limitInputPixels: 8_000_000 });
  const info = await output.metadata();
  if (info.width !== info.height || info.width < 512) throw new ImageFailure("image");
  const bytes = await output.png().toBuffer();
  const path = join(dir, target);
  await writeFile(path + ".part", bytes, { mode: 0o600 });
  await rename(path + ".part", path);
}

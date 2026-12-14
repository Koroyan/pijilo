import { layout, prepare, relief, type Spec, type Tone } from "@/lib/lithophane/engine";

export const centre = { angle: 0, zoom: 100, x: 0, y: 0 };
export type Photo = { image: HTMLImageElement; file?: File };
export function loadPhoto(file?: File): Promise<Photo> {
  if (file && (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > 12 * 1024 * 1024))
    return Promise.reject(Error("photo"));
  const image = new Image();
  const url = file ? URL.createObjectURL(file) : "/samples/photo.webp";
  image.src = url;
  return image
    .decode()
    .then(() => {
      if (Math.min(image.naturalWidth, image.naturalHeight) < 300 || image.naturalWidth * image.naturalHeight > 48000000) throw Error("photo");
      return { image, file };
    })
    .finally(() => {
      if (file) URL.revokeObjectURL(url);
    });
}
export function processPhoto({ image }: Photo, spec: Spec, pose: typeof centre, tone: Tone) {
  const g = layout(spec);
  const crop = document.createElement("canvas");
  const w = (crop.width = g.cols),
    h = (crop.height = g.rows);
  const ctx = crop.getContext("2d", { willReadFrequently: true })!;
  const side = pose.angle % 180 !== 0;
  const iw = side ? image.naturalHeight : image.naturalWidth,
    ih = side ? image.naturalWidth : image.naturalHeight;
  const scale = (Math.max(w / iw, h / ih) * pose.zoom) / 100;
  const dx = Math.max(0, iw * scale - w),
    dy = Math.max(0, ih * scale - h);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.translate((w + (dx * pose.x) / 100) / 2, (h + (dy * pose.y) / 100) / 2);
  ctx.rotate((pose.angle * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
  const map = prepare(ctx.getImageData(0, 0, w, h).data, g, tone);
  return { g, crop, map, field: relief(g, map), dx, dy, lowResolution: scale > 1.25, flat: !map.some((v) => Math.abs(map[0] - v) > 3) };
}

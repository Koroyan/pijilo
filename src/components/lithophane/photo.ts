import { layout, prepare, relief, type Spec, type Tone } from "@/lib/lithophane/engine";

export const centre = { angle: 0, zoom: 100, x: 0, y: 0 };
export type Photo = { image: HTMLImageElement | HTMLCanvasElement; file?: File; thumbnail: string };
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
      const mini = document.createElement("canvas");
      mini.width = mini.height = 96;
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      mini.getContext("2d")!.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, 96, 96);
      const thumbnail = mini.toDataURL("image/jpeg", 0.84);
      // Six decoded phone photos can otherwise retain over a gigabyte. Keep the original
      // File for the order and bound only the working raster used for crop and relief.
      const scale = Math.min(
        1,
        Math.sqrt(6000000 / (image.naturalWidth * image.naturalHeight)),
        8192 / Math.max(image.naturalWidth, image.naturalHeight),
      );
      if (scale === 1) return { image, file, thumbnail };
      const working = document.createElement("canvas");
      working.width = Math.max(1, Math.round(image.naturalWidth * scale));
      working.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = working.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, working.width, working.height);
      return { image: working, file, thumbnail };
    })
    .finally(() => {
      if (file) URL.revokeObjectURL(url);
    });
}
const cache = new WeakMap<Photo, { key: string; result: ReturnType<typeof rasterize> }>();
export function processPhoto(photo: Photo, spec: Spec, pose: typeof centre, tone: Tone) {
  const key = JSON.stringify([spec, pose, tone]);
  const previous = cache.get(photo);
  if (previous?.key === key) return previous.result;
  const result = rasterize(photo, spec, pose, tone);
  cache.set(photo, { key, result });
  return result;
}
function rasterize({ image }: Photo, spec: Spec, pose: typeof centre, tone: Tone) {
  const g = layout(spec);
  const crop = document.createElement("canvas");
  const w = (crop.width = g.cols),
    h = (crop.height = g.rows);
  const ctx = crop.getContext("2d", { willReadFrequently: true })!;
  const side = pose.angle % 180 !== 0;
  const iw = side ? image.height : image.width,
    ih = side ? image.width : image.height;
  const scale = (Math.max(w / iw, h / ih) * pose.zoom) / 100;
  const dx = Math.max(0, iw * scale - w),
    dy = Math.max(0, ih * scale - h);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.translate((w + (dx * pose.x) / 100) / 2, (h + (dy * pose.y) / 100) / 2);
  ctx.rotate((pose.angle * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, -image.width / 2, -image.height / 2);
  const map = prepare(ctx.getImageData(0, 0, w, h).data, g, tone);
  return {
    g,
    crop,
    map,
    field: relief({ ...g, images: 1 }, map),
    dx,
    dy,
    lowResolution: scale > 1.25,
    flat: !map.some((v) => Math.abs(map[0] - v) > 3),
  };
}

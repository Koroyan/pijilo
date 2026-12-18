import { layout, prepare, relief, type Layout, type Spec, type Tone } from "@/lib/lithophane/engine";

export const centre = { angle: 0, zoom: 100, x: 0, y: 0 };
export type Photo = { image: HTMLImageElement | HTMLCanvasElement; file?: File; thumbnail: string };
export function loadPhoto(file?: File, minSide = 300): Promise<Photo> {
  if (file && (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > 12 * 1024 * 1024))
    return Promise.reject(Error("photo"));
  const image = new Image();
  const url = file ? URL.createObjectURL(file) : "/samples/photo.webp";
  image.src = url;
  return image
    .decode()
    .then(() => {
      if (Math.min(image.naturalWidth, image.naturalHeight) < minSide || image.naturalWidth * image.naturalHeight > 48000000) throw Error("photo");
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
/** A caption (name, date) cut into the photo. One of three faces, low in the outline or near the top. */
export type Caption = { text: string; font: CaptionFont; place: "bottom" | "top" };
export const captionFonts = ["sans", "serif", "script"] as const;
export type CaptionFont = (typeof captionFonts)[number];
const ranges = { ka: "U+10A0-10FF, U+1C90-1CBF, U+2D00-2D2F", latin: "U+0000-024F, U+2000-206F, U+20AC", cyrillic: "U+0400-04FF" };
// The same files as the Maker lettering (src/lib/maker/text.ts); the script face has no Georgian, so it uses the serif.
const faces: Record<CaptionFont, [string, keyof typeof ranges][]> = {
  sans: [["sans-georgian-700", "ka"], ["sans-latin-800", "latin"], ["sans-cyrillic-800", "cyrillic"]],
  serif: [["serif-georgian-700", "ka"], ["serif-latin-700", "latin"], ["sans-cyrillic-800", "cyrillic"]],
  script: [["serif-georgian-700", "ka"], ["script-latin-700", "latin"], ["script-cyrillic-700", "cyrillic"]],
};
export const captionFamily = (font: CaptionFont) => "pj-caption-" + font;
const fallback = '"Noto Sans Georgian Variable", "Manrope Variable", "Noto Sans Georgian", sans-serif';
let registered = false;
/** Registers the caption faces once and resolves when the ones the text needs are ready for the canvas. */
export function loadCaptionFont(font: CaptionFont, text: string) {
  if (!registered) {
    registered = true;
    for (const key of captionFonts)
      for (const [file, range] of faces[key])
        document.fonts.add(new FontFace(captionFamily(key), "url(/fonts/maker/" + file + ".woff)", { weight: "700", unicodeRange: ranges[range] }));
  }
  return document.fonts.load('700 40px "' + captionFamily(font) + '"', text || "Aaა");
}
/** Where the caption sits in each outline: the baseline for "bottom", the top of the letters for "top", and the width it may use. */
function captionBox(g: Layout, place: Caption["place"]) {
  const { shape, style } = g;
  if (style === "globe") return place === "top" ? { at: 0.17, room: 0.56 } : { at: 0.79, room: 0.62 };
  // The heart, the diamond and a hanging hole leave no room at the top.
  const top = place === "top" && shape !== "heart" && shape !== "diamond";
  if (top) {
    const hole = g.hole ? (g.holeY + g.eyelet) / g.height + 0.03 : 0;
    const at = Math.max(hole, ({ circle: 0.13, oval: 0.12, hexagon: 0.08, arch: 0.2 } as Record<string, number>)[shape] ?? 0.07);
    return { at, room: shape === "circle" || shape === "oval" || shape === "arch" ? 0.56 : 0.8, top };
  }
  const at = ({ heart: 0.64, circle: 0.85, oval: 0.86, diamond: 0.72, hexagon: 0.85, arch: 0.9 } as Record<string, number>)[shape] ?? 0.9;
  return { at, room: shape === "heart" || shape === "diamond" ? 0.5 : shape === "circle" || shape === "oval" ? 0.62 : 0.8 };
}
/** The positions a shape offers: the heart and the diamond only take a caption at the bottom. */
export const captionPlaces = (g: Layout): Caption["place"][] =>
  g.style === "flat" && (g.shape === "heart" || g.shape === "diamond") ? ["bottom"] : ["bottom", "top"];
const cache = new WeakMap<Photo, { key: string; result: ReturnType<typeof rasterize> }>();
export function processPhoto(photo: Photo, spec: Spec, pose: typeof centre, tone: Tone, caption?: Caption, fonts = 0) {
  const key = JSON.stringify([spec, pose, tone, caption, fonts]);
  const previous = cache.get(photo);
  if (previous?.key === key) return previous.result;
  const result = rasterize(photo, spec, pose, tone, caption);
  cache.set(photo, { key, result });
  return result;
}
/**
 * Dark letters with a light halo, so the caption prints thick against any part of the photo. Drawn on its own layer and
 * laid over the finished tone map, so auto levels and sharpening leave the letters clean.
 */
function captionLayer(caption: Caption, g: Layout, w: number, h: number) {
  const layer = document.createElement("canvas");
  layer.width = w;
  layer.height = h;
  const ctx = layer.getContext("2d", { willReadFrequently: true })!;
  const { at, room, top } = captionBox(g, caption.place);
  const scale = caption.font === "script" ? 1.25 : 1;
  let size = Math.round(h * 0.085 * scale);
  const font = (px: number) => "700 " + px + 'px "' + captionFamily(caption.font) + '", ' + fallback;
  ctx.font = font(size);
  const width = ctx.measureText(caption.text).width;
  if (width > w * room) size = Math.max(8, Math.floor((size * w * room) / width));
  ctx.font = font(size);
  ctx.textAlign = "center";
  ctx.textBaseline = top ? "top" : "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(2, size * 0.3);
  ctx.strokeStyle = "#fff";
  ctx.strokeText(caption.text, w / 2, h * at);
  ctx.fillStyle = "#000";
  ctx.fillText(caption.text, w / 2, h * at);
  return ctx.getImageData(0, 0, w, h).data;
}
/** The crop shown in the editor, with the caption on top of the photo. */
function withCaption(image: ImageData, layer: Uint8ClampedArray) {
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = layer[i + 3] / 255;
    if (a) for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * (1 - a) + layer[i + c] * a;
  }
  return image;
}
function rasterize({ image }: Photo, spec: Spec, pose: typeof centre, tone: Tone, caption?: Caption) {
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
  if (caption?.text) {
    const layer = captionLayer(caption, g, w, h);
    for (let i = 0; i < map.length; i++) {
      const a = layer[i * 4 + 3] / 255;
      if (a) map[i] = Math.round(map[i] * (1 - a) + layer[i * 4] * a);
    }
    ctx.putImageData(withCaption(ctx.getImageData(0, 0, w, h), layer), 0, 0);
  }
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

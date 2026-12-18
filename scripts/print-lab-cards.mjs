// node scripts/print-lab-cards.mjs. Renders the two Personalized 3D hub cards from public/print-lab/sample.webp
// with the same model code the studios use.
import sharp from "sharp";
import * as M from "../src/lib/print-lab/model.ts";

const SAMPLE = "public/print-lab/sample.webp";
const SIZE = 800;
const background = (w, h) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="g" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#2f6157"/><stop offset=".58" stop-color="#173b35"/><stop offset="1" stop-color="#0e2622"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`,
  );
const luminance = (data, i, c) => 0.2126 * data[i * c] + 0.7152 * data[i * c + 1] + 0.0722 * data[i * c + 2];
// sharp composites last, so the rectangle is flattened into a PNG before it is blurred.
const shadow = async (w, h, blur = 18) =>
  sharp(
    await sharp({ create: { width: w + blur * 4, height: h + blur * 4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: { create: { width: w, height: h, channels: 4, background: { r: 3, g: 14, b: 12, alpha: 0.65 } } }, left: blur * 2, top: blur * 2 }])
      .png()
      .toBuffer(),
  )
    .blur(blur)
    .png()
    .toBuffer();

async function dual() {
  const meta = await sharp(SAMPLE).metadata();
  const spec = M.dualDefaults;
  const g = M.dualLayout(spec);
  const poses = [
    { x: 0.316, y: 0.248, zoom: 226 },
    { x: 0.673, y: 0.364, zoom: 252 },
  ];
  const tones = [];
  for (const pose of poses) {
    const view = Math.min(meta.width, meta.height) / (pose.zoom / 100);
    const cx = Math.min(Math.max(pose.x * meta.width, view / 2), meta.width - view / 2),
      cy = Math.min(Math.max(pose.y * meta.height, view / 2), meta.height - view / 2);
    const side = Math.round(view);
    const { data, info } = await sharp(SAMPLE)
      .extract({ left: Math.round(cx - view / 2), top: Math.round(cy - view / 2), width: side, height: side })
      .resize(g.n, g.m + 1, { fit: "fill", kernel: "lanczos3" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const grey = new Float32Array(g.n * (g.m + 1));
    for (let i = 0; i < grey.length; i++) grey[i] = luminance(data, i, info.channels);
    tones.push(M.dualTones(grey, g, spec.contrast).tones);
  }
  const mesh = { ...g, left: tones[0], right: tones[1] };
  const edge = 330;
  const tiles = await Promise.all(
    [0, 1].map((side) => {
      const v = M.dualView(mesh, side, Math.ceil(edge / g.n));
      return sharp(Buffer.from(v.rgba.buffer), { raw: { width: v.width, height: v.height, channels: 4 } })
        .resize(edge, edge, { fit: "fill", kernel: "cubic" })
        .png()
        .toBuffer();
    }),
  );
  const top = 200,
    lefts = [45, SIZE - 45 - edge];
  const halo = await shadow(edge, edge);
  const text = (x, s) =>
    `<text x="${x}" y="${top + edge + 58}" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="700" fill="#fff7e9" text-anchor="middle">${s}</text>`;
  const labels = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">` +
      text(lefts[0] + edge / 2, "A · −45°") +
      text(lefts[1] + edge / 2, "B · +45°") +
      `<path d="M${SIZE / 2 - 26} ${top + edge / 2} h52 m-14 -12 l14 12 l-14 12 M${SIZE / 2 - 12} ${top + edge / 2 - 12} l-14 12 l14 12" stroke="#bed3c4" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
      "</svg>",
  );
  await sharp(background(SIZE, SIZE))
    .composite([
      ...lefts.map((left) => ({ input: halo, left: left - 36, top: top - 24 })),
      ...tiles.map((input, i) => ({ input, left: lefts[i], top })),
      { input: labels, left: 0, top: 0 },
    ])
    .webp({ quality: 86 })
    .toFile("public/print-lab/dual.webp");
}

async function paint() {
  const spec = M.readPaint({ ...M.paintDefaults });
  const g = M.paintLayout(spec);
  const r = M.recipe(spec);
  const W = g.nx + 1,
    H = g.ny + 1;
  const d = Math.round((g.nx * spec.edge) / g.w);
  const inner = W - 2 * d;
  const { data, info } = await sharp(SAMPLE).resize(inner, inner, { fit: "cover", kernel: "lanczos3" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const gray = new Float32Array(W * H);
  for (let j = 0; j < inner; j++) for (let i = 0; i < inner; i++) gray[(j + d) * W + i + d] = luminance(data, j * inner + i, info.channels);
  const { ids } = M.paintIds(gray, g, d, d, M.toneDefaults, r.map);
  const model = M.paintModel(spec, ids);
  const tex = M.paintTexture(model, r.top, true);
  const edge = 560;
  const art = await sharp(Buffer.from(tex.rgba.buffer), { raw: { width: tex.width, height: tex.height, channels: 4 } })
    .resize(edge, edge, { kernel: "lanczos3" })
    .removeAlpha()
    .png()
    .toBuffer();
  const strip = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">` +
      spec.colors.map((c, i) => `<circle cx="${SIZE / 2 - 96 + i * 64}" cy="${SIZE - 62}" r="20" fill="${c}" stroke="#ffffff55" stroke-width="2"/>`).join("") +
      "</svg>",
  );
  const left = (SIZE - edge) / 2,
    top = 60;
  await sharp(background(SIZE, SIZE))
    .composite([
      { input: await shadow(edge, edge, 22), left: left - 30, top: top - 14 },
      { input: art, left, top },
      { input: strip, left: 0, top: 0 },
    ])
    .webp({ quality: 86 })
    .toFile("public/print-lab/paint.webp");
}

await dual();
await paint();
console.log("print-lab cards: public/print-lab/dual.webp, public/print-lab/paint.webp");

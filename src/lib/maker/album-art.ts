import { albumPalettes, albumPixels, type AlbumSpec } from "./spec.ts";

// Keep large prints below 160 cells on the long side to bound mesh size.
export function artGrid(s: Pick<AlbumSpec, "width" | "height">) {
  const step = Math.max(0.52, Math.max(s.width, s.height) / 160);
  return { nx: Math.floor(s.width / step), ny: Math.floor(s.height / step) };
}
export const artHeights = [0.6, 0.8, 1, 1.2];
export const artColors = (s: Pick<AlbumSpec,"palette">) => albumPalettes[s.palette].map(hex =>
  hex.match(/[0-9a-f]{2}/gi)!.map(c => parseInt(c, 16)));

// Average the original RGB over each cell. Stretch local contrast before fitting
// to the four PLA colours. The order stores these exact indices, not a second JPEG conversion.
export function artMap(s: Pick<AlbumSpec,"palette"|"width"|"height">, rgba: Uint8ClampedArray) {
  const { nx, ny } = artGrid(s);
  const width = albumPixels(s.width), height = albumPixels(s.height);
  const colors = artColors(s);
  const ids = new Uint8Array(nx * ny);
  const means = new Float32Array(ids.length * 3);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = (j * nx + i) * 3;
    let n = 0;
    for (let y = Math.floor(j * height / ny); y < Math.floor((j + 1) * height / ny); y++)
      for (let x = Math.floor(i * width / nx); x < Math.floor((i + 1) * width / nx); x++) {
        const q = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) means[k+c] += rgba[q+c];
        n++;
      }
    for (let c = 0; c < 3; c++) means[k+c] /= n;
  }
  for (let k = 0; k < ids.length; k++) {
    const rgb = [0,1,2].map(c => {
      const v = means[k*3+c];
      let sum = 0;
      for (const q of [k % nx ? k-1 : k, (k+1) % nx ? k+1 : k, k-nx, k+nx])
        sum += means[q*3+c] ?? v;
      return v + 0.75 * (v - sum / 4);
    });
    let best = Infinity;
    colors.forEach((color, rank) => {
      const delta = rgb.map((v,c) => v-color[c]);
      const dist = 0.30*delta[0]**2 + 0.52*delta[1]**2 + 0.18*delta[2]**2;
      if (dist < best) { best = dist; ids[k] = rank; }
    });
  }
  return ids;
}

// Dimensions in output pixels. Leave room for the top and bottom paper lips,
// cutting error and a complete row of printed cells at the edges of PLA tiles.
export type PhotoFit = { mode: "fit" | "fill"; x: number; y: number; zoom: number; turn: number };
export function photoFit(f: PhotoFit, sw: number, sh: number, w: number, h: number, pxPerMM: number, ams: boolean) {
  if (f.turn % 2) [sw,sh] = [sh,sw];
  const full = f.mode === "fit";
  const padX = full ? Math.ceil(pxPerMM * (ams ? 1.15 : 0.7)) : 0;
  const padY = full ? Math.ceil(pxPerMM * (ams ? 1.15 : 1.6)) : 0;
  const innerW = w - 2*padX, innerH = h - 2*padY;
  const scale = (full ? Math.min(innerW/sw, innerH/sh) : Math.max(w/sw,h/sh)) * f.zoom/100;
  const cx = w/2 + (innerW - sw*scale)*(f.x/100 - 0.5);
  const cy = h/2 + (innerH - sh*scale)*(f.y/100 - 0.5);
  return { scale, cx, cy, width: sw*scale, height: sh*scale, freeX: innerW-sw*scale, freeY: innerH-sh*scale };
}

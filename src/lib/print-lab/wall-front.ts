import { artGrid, artColors } from "../maker/album-art.ts";
import { albumPalettes } from "../maker/spec.ts";
import type { ShadowSpec } from "./shadow.ts";

export type Front = { palette: keyof typeof albumPalettes; source: "same" | "upload" | "draw" };
export const frontPalettes = albumPalettes;
export const frontDefault: Front = { palette:"sunset", source:"same" };
export function readFront(value: unknown): Front | null {
  if (!value || typeof value !== "object") return null;
  const {palette,source}=value as Front;
  if (typeof palette!=="string" || !Object.hasOwn(frontPalettes,palette) ||
    !["same","upload","draw"].includes(source)) return null;
  return {palette,source};
}

// mm. A full picture seats on a ledge in front of the LED and the collar.
// Three 0.2 mm coloured relief levels on a solid 1.6 mm backing.
export const frontHeights = [1.6,1.8,2,2.2] as const;
export const ledSpace = 12, frameDepth = ledSpace+2.4, bezel = 4.4;
export function frontGrid(s: ShadowSpec) {
  const width = +(s.size-2*(bezel+.3)).toFixed(1);
  const dims={width,height:width};
  const {nx}=artGrid(dims);
  return {...dims,n:nx,count:nx*nx};
}
export const frontBytes=(s:ShadowSpec)=>s.front ? frontGrid(s).count : 0;
export function frontImage(s:ShadowSpec, ids:Uint8Array) {
  const {n}=frontGrid(s);
  const colors=artColors(s.front!);
  const rgba=new Uint8ClampedArray(n*n*4);
  for(let i=0;i<ids.length;i++){
    const color=colors[ids[i]];
    rgba[4*i]=color[0];
    rgba[4*i+1]=color[1];
    rgba[4*i+2]=color[2];
    rgba[4*i+3]=255;
  }
  return {n,rgba};
}

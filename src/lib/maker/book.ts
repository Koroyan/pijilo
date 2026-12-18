import type { AlbumSpec } from "./spec.ts";

// One rigid leaf is two face-up prints bonded back to back. Neighbouring leaves
// turn on knuckle hinges just outside the spine edge: interleaved barrels on a
// 1.75 mm filament axle, so no printed part has to bend. Each axis lies in the
// middle of the gap between two closed leaves.
export const foldGap = 0.8;
export const board = 3;
export const barrel = 2;
export const hingeOffset = barrel + 0.6;
export const bore = 1;

export function bookLayout(s: Pick<AlbumSpec, "count" | "pages">) {
  const spreads = Math.ceil(s.count / 2);
  const half = s.pages === "ams" ? 2.4 : 2;
  const depth = +(2 * board + spreads * (2 * half + foldGap)).toFixed(2);
  return { spreads, half, depth };
}

// Work up from the stationary back. Turning one leaf moves all the already
// turned leaves to the left and down as they follow its other hinge.
export function bookPose(spreads: number, half: number, turn: number) {
  const leaves = [];
  let x = 0, z = 0;
  for (let i = spreads; i >= 0; --i) {
    const angle = -Math.PI * Math.min(1, Math.max(0, turn - i));
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const outer = i === 0 ? board : half;
    const inner = i === spreads ? board : half;
    const toMiddle = inner + (i === spreads ? 0 : foldGap / 2);
    x += sin * toMiddle;
    z += cos * toMiddle;
    leaves[i] = { angle, x, z, inner, outer };
    x += sin * (outer + foldGap / 2);
    z += cos * (outer + foldGap / 2);
  }
  return leaves;
}

// The open book mirrors the turned leaves about the hinge at the gutter, so
// hinge j of the left stack lands where hinge 2k - j of the right stack is.
// Hinges of the same parity therefore get separate stretches of the spine.
// Within its stretch a hinge alternates knuckles of the leaf below (even
// positions) and the leaf above. Lengths in mm along the spine, centred on 0.
export function hingeKnuckles(spreads: number, length: number) {
  const span = length - 4, bandGap = 1, axial = 0.4;
  return Array.from({ length: spreads }, (_, h) => {
    const odd = h % 2, bands = odd ? Math.floor(spreads / 2) : Math.ceil(spreads / 2), q = (h - odd) / 2;
    const band = (span - (bands - 1) * bandGap) / bands;
    // Even hinges fill the spine from the top, odd hinges from the bottom.
    const top = odd ? -span / 2 + (q + 1) * (band + bandGap) - bandGap : span / 2 - q * (band + bandGap);
    let count = Math.max(2, Math.floor((band + axial) / (7 + axial)));
    if (count > 2 && count % 2 === 0) count--;
    const piece = (band - (count - 1) * axial) / count;
    if (piece < 2.5) throw Error("count");
    const knuckles = Array.from({ length: count }, (_, k) => {
      const y1 = top - k * (piece + axial);
      return { y0: +(y1 - piece).toFixed(3), y1: +y1.toFixed(3), below: k % 2 === 0 };
    });
    return { y0: knuckles.at(-1)!.y0, y1: knuckles[0].y1, knuckles };
  });
}

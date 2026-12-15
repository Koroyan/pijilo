import type { Layout } from "./engine.ts";
import { joint } from "./solids.ts";

// A dimensioned drawing for the woodworker. All dynamic values are validated lengths.
export function baseGuide(g: Layout) {
  if (!g.base) throw Error("Missing stand");
  const j = joint(g);
  const { stand, rise, opening } = g.base;
  const page = Math.max(132, stand + 16);
  const height = stand + 70;
  const centre = stand / 2 + 19;
  const mm = (n: number) => Number(n.toFixed(2));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${page}mm" height="${height}mm" viewBox="0 0 ${page} ${height}">
  <title>PIJILO · LED · Ø ${stand} mm</title>
  <rect width="100%" height="100%" fill="white"/>
  <g fill="#183e38" font-family="DejaVu Sans, sans-serif" font-size="3.35">
    <text x="8" y="10" font-size="4.4" font-weight="700">PIJILO  /  LED     ·     1:1     ·     mm</text>
    <g transform="translate(${page / 2} ${centre})" fill="none" stroke-width=".22">
      <circle r="${j.baseRadius}" stroke="#183e38"/>
      <path d="M -${j.baseRadius + 3} 0 H ${j.baseRadius + 3} M 0 -${j.baseRadius + 3} V ${j.baseRadius + 3}" stroke-dasharray="4 1 .5 1" stroke="#909997" stroke-width=".12"/>
      <circle r="${j.light}" stroke="#2162a8"/>
      <circle r="${mm((j.grooveIn + j.grooveOut) / 2)}" stroke="#f3d5ac" stroke-width="${mm(j.grooveOut - j.grooveIn)}"/>
      <circle r="${mm(j.grooveIn)}" stroke="#a55618"/>
      <circle r="${mm(j.grooveOut)}" stroke="#a55618"/>
    </g>
    <g transform="translate(8 ${stand + 30})">
      <text y="0">სადგამი / Base    Ø ${stand} × ${rise} mm</text>
      <text y="7" fill="#2162a8">გამჭოლი ღიობი / Through hole    Ø ${opening} mm</text>
      <text y="14" fill="#a55618">ღარი / Groove    Ø ${mm(2 * j.grooveIn)} – ${mm(2 * j.grooveOut)} mm    ·    ↓ ${j.seating} mm</text>
      <text y="21">ყელი / Collar    Ø ${mm(2 * j.inner)} – ${mm(2 * j.outer)} mm</text>
      <path d="M0 27v4 M0 29h50 M50 27v4" fill="none" stroke="#183e38" stroke-width=".25"/>
      <text x="54" y="30.2">50 mm    ·    100%</text>
    </g>
  </g>
</svg>`;
}

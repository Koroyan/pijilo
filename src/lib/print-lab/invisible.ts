/**
 * Invisible photo: a clear printed card that looks empty. Laid on a phone's white screen and seen
 * through a polarizing filter (or polarized sunglasses), a hidden picture glows on black.
 *
 * Printed in clear PLA, every layer's lines run one way (aligned rectilinear, 100 %): drawn out by
 * the nozzle, the plastic turns birefringent along its lines (Roper et al., Adv. Mater. Technol.
 * 2022). Between crossed filters, lines along the screen's polarization stay dark and lines at 45°
 * shine brightest, as sin² 2θ: the picture's tones are line angles between. Bambu Studio sets the
 * angle per region through modifiers; the bottom and top layers run 0° everywhere, so the faces
 * look alike and add nothing to the picture.
 *
 * Card coordinates in mm: origin at the centre, x right, y up as the picture is seen. Shared by
 * the studio and the print files; no DOM or Node APIs.
 */
export const invisibleShapes = ["card", "square"] as const;
export type InvisibleShape = (typeof invisibleShapes)[number];
export const invisibleOrients = ["portrait", "landscape"] as const;
export type InvisibleOrient = (typeof invisibleOrients)[number];
/** A bank-card-sized card (either way up, fits a wallet) or a 6 cm square, both small enough for a phone screen. */
export type InvisibleSpec = { product: "invisible"; shape: InvisibleShape; orient: InvisibleOrient };
export const invisibleDefaults: InvisibleSpec = { product: "invisible", shape: "card", orient: "portrait" };

/** Line angle of each tone (degrees from the card's x axis): brightness sin² 2θ = 0, ¼, ½, ¾, 1. */
export const invisibleAngles = [0, 15, 22.5, 30, 45] as const;
/** One cell of the picture (mm): about one and a half lines, so every region gets whole lines. */
export const invisibleCell = .6;
/** Layers (mm): two plain ones below and above the picture's twelve. */
export const invisibleLayers = { height: .08, init: .16, bottom: 2, image: 12, top: 2 };
/**
 * Retardation (nm) the picture's layers are expected to give, about 25 nm a layer for clear PLA
 * at 270 mm/s: first-order white. It sets the preview's hue only; the test strip measures it.
 */
export const invisibleRetardation = 300;

export function readInvisible(raw: unknown): InvisibleSpec | null {
  const s = raw as Partial<InvisibleSpec> | null;
  if (!s || typeof s !== "object" || s.product !== "invisible") return null;
  if (!invisibleShapes.includes(s.shape as never) || !invisibleOrients.includes(s.orient as never)) return null;
  return { product: "invisible", shape: s.shape!, orient: s.orient! };
}

export function invisibleLayout(s: Pick<InvisibleSpec, "shape" | "orient">) {
  const [W, H] = s.shape === "square" ? [60, 60] : s.orient === "portrait" ? [54, 86] : [86, 54];
  const L = invisibleLayers, count = L.bottom + L.image + L.top;
  // z0…z1: the picture's layers (a layer belongs to the region its middle lies in).
  const z0 = L.init + (L.bottom - 1) * L.height;
  return {
    W, H, cols: Math.round(W / invisibleCell), rows: Math.round(H / invisibleCell), radius: s.shape === "square" ? 4 : 3.2,
    layers: count, thickness: +(L.init + (count - 1) * L.height).toFixed(3), z0: +z0.toFixed(3), z1: +(z0 + L.image * L.height).toFixed(3),
  };
}
export type InvisibleLayout = ReturnType<typeof invisibleLayout>;
/** `cells`: one tone (0 dark … 4 brightest) per cell, rows from the top of the picture. */
export type InvisibleModel = InvisibleLayout & { spec: InvisibleSpec; cells: Uint8Array };

export const invisibleBytes = (s: InvisibleSpec) => {
  const g = invisibleLayout(s);
  return g.cols * g.rows;
};
export function invisibleModel(s: InvisibleSpec, cells: Uint8Array): InvisibleModel | null {
  const g = invisibleLayout(s);
  if (cells.length !== g.cols * g.rows) return null;
  for (let i = 0; i < cells.length; i++) if (cells[i] >= invisibleAngles.length) return null;
  return { ...g, spec: s, cells };
}
export const isInvisible = (m: object): m is InvisibleModel => "spec" in m && (m as { spec?: { product?: string } }).spec?.product === "invisible";

/* ─────────────── What the eye sees (for previews) ─────────────── */

// CIE 1931 colour matching, the multi-lobe fit of Wyman, Sloan & Shirley (2013), 400…700 nm.
const lobe = (l: number, mu: number, a: number, b: number) => Math.exp(-.5 * ((l - mu) / (l < mu ? a : b)) ** 2);
const waves = Array.from({ length: 31 }, (_, i) => 400 + 10 * i);
const cmf = waves.map((l) => [
  1.056 * lobe(l, 599.8, 37.9, 31) + .362 * lobe(l, 442, 16, 26.7) - .065 * lobe(l, 501.1, 20.4, 26.2),
  .821 * lobe(l, 568.8, 46.9, 40.5) + .286 * lobe(l, 530.9, 16.3, 31.1),
  1.217 * lobe(l, 437, 11.8, 36) + .681 * lobe(l, 459, 26, 13.8),
]);
const white = cmf.reduce((s, c) => [s[0] + c[0], s[1] + c[1], s[2] + c[2]], [0, 0, 0]);

/**
 * Linear sRGB (0…1) of white light through: a polarizer at 0°, a layer stack with lines at
 * `theta` and retardation `gamma` (nm), then a filter at `beta` (degrees; 90 = crossed).
 */
export function invisibleLight(theta: number, beta: number, gamma = invisibleRetardation): [number, number, number] {
  const t = theta * Math.PI / 180, b = beta * Math.PI / 180;
  const base = Math.cos(b) ** 2, mix = Math.sin(2 * t) * Math.sin(2 * (t - b));
  let X = 0, Y = 0, Z = 0;
  waves.forEach((l, i) => {
    const T = base - mix * Math.sin(Math.PI * gamma / l) ** 2;
    X += T * cmf[i][0]; Y += T * cmf[i][1]; Z += T * cmf[i][2];
  });
  // White balance to D65, then XYZ → linear sRGB.
  X = X / white[0] * .9505; Y /= white[1]; Z = Z / white[2] * 1.089;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  return [clamp(3.2406 * X - 1.5372 * Y - .4986 * Z), clamp(-.9689 * X + 1.8758 * Y + .0415 * Z), clamp(.0557 * X - .204 * Y + 1.057 * Z)];
}
/** 8-bit sRGB of a linear value. */
export const srgb8 = (v: number) => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055));
/** Each tone's colour (8-bit sRGB) through the filter at `beta`, with the card turned by `turn` degrees. */
export const invisibleTones = (beta = 90, turn = 0) => invisibleAngles.map((a) => invisibleLight(a + turn, beta).map(srgb8) as [number, number, number]);

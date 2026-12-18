import type { ShadowSpec } from "./shadow.ts";
import { albumPalettes } from "../maker/spec.ts";

export const heroPalettes = albumPalettes;
export type HeroPalette = keyof typeof albumPalettes;
export const heroBlack = "#18181C", heroWhite = "#F4F2EC";
/** AMS slots: 1 the black body. Number: 2 white. Picture: 2–4 the palette's other colours. */
export const heroColors = (s: ShadowSpec) => (s.inside ?? "number") === "number"
  ? [heroBlack, heroWhite]
  : [heroBlack, ...albumPalettes[s.palette ?? "sunset"].slice(1)];
export const hexRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/**
 * Silhouette lamp: an open portrait box hung on the wall, one light on a centre post.
 * The top edges of the four side panels follow the outline of a person, so the shadow
 * of the box grows into a silhouette on the wall. Openings cut into the panels (a name)
 * light up inside that shadow. A two-colour number lies on the floor of the box.
 *
 * Wall coordinates, millimetres: x to the right and y up as seen from the room,
 * z from the wall plane towards the room. The light sits on the axis at z = L.
 * A battery tray (2 × AA, KCD11 switch) sits between the wall and the floor of the box.
 */
export const heroSpread = 6;
/** The lit/dark wall picture the browser draws: white is light, black is shadow. */
export const heroImage = { cols: 640, rows: 800 } as const;
export const heroPanels = ["01-Right", "02-Top", "03-Left", "04-Bottom"] as const;
export const heroNameMax = 14;
const normals = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

export function heroGrid(s: ShadowSpec) {
  // The floor (slab) lies on the battery tray: its top is `plate` from the wall.
  const W = s.size, H = s.size * 1.25, t = 2, tray = 18, slab = 3, plate = tray + slab, foot = 2;
  // The light leaves the reflector cap at the top of the post.
  const L = plate + Math.round(s.size * .6);
  const z0 = plate + foot;
  const zTop = L * (1 - 1 / (heroSpread + .6));
  const step = s.detail === "fine" ? .9 : 1.3;
  const nv = Math.floor((zTop - z0) / step), dv = (zTop - z0) / nv;
  const Dx = W / 2 - t, Dy = H / 2 - t;
  let offset = 0;
  const panels = normals.map(([nx, ny], f) => {
    const len = f % 2 ? W - 2 * t : H;
    const nu = Math.floor(len / step);
    const p = { f, nx, ny, len, nu, du: len / nu, mid: (f % 2 ? H : W) / 2 - t / 2, offset };
    offset += nu * nv;
    return p;
  });
  const post = (s.led + 3) / 2, bore = 2.1;
  // The cap clears the post by 0.5 mm all round: the light leaves through that ring.
  const capIn = s.led / 2 + 2, capOut = capIn + 1.6, ledHeight = s.led * 1.1 + 3;
  const capH = +(ledHeight + 3 + 1.2).toFixed(1);
  const cell = .5;
  const top = -(capOut + 5), bottom = -(Dy - 3);
  const nx = Math.floor(2 * (Dx - 3) / cell), ny = Math.floor((top - bottom) / cell);
  // A colour picture covers the floor inside the ridge, around the post.
  const pc = .6, px = Math.floor(2 * (Dx - 2.5) / pc), py = Math.floor(2 * (Dy - 2.5) / pc);
  return {
    W, H, t, tray, slab, plate, foot, L, z0, zTop, step, nv, dv, Dx, Dy, panels, wallBytes: offset,
    post, bore, capIn, capOut, capH,
    // Row 0 of both floor grids is the top row, as in a canvas.
    digits: { cell, nx, ny, x0: -nx * cell / 2, y0: bottom, bytes: nx * ny },
    photo: { cell: pc, nx: px, ny: py, x0: -px * pc / 2, y0: -py * pc / 2, bytes: px * py, hole: post + .6 },
    X: W / 2 * heroSpread, Y: H / 2 * heroSpread,
  };
}
export type HeroGrid = ReturnType<typeof heroGrid>;
/** The floor grid in use: the number, or the colour picture. */
export const floorGrid = (s: ShadowSpec, g = heroGrid(s)) => (s.inside ?? "number") === "number" ? g.digits : g.photo;
export const heroBytes = (s: ShadowSpec) => {
  const g = heroGrid(s);
  return g.wallBytes + floorGrid(s, g).bytes;
};
/** Two keyholes in the upper corners of the tray's back: entry centres, the slots run 10 mm up. */
export const keyholes = (g: HeroGrid) => [-1, 1].map((k) => [k * (g.W / 2 - 14), g.H / 2 - 26] as const);
/** The battery hatch in the tray's back (centre, size) and the KCD11 switch in its bottom wall. */
export const trayParts = (g: HeroGrid) => {
  const wall = 2, hatch = { w: 60, h: 36, lip: 2, rebate: 1.2 };
  return {
    wall, hatch: { ...hatch, x: 0, y: -g.H / 2 + wall + 6 + hatch.h / 2 },
    // KCD11 mini rocker: 15 × 10 mm bezel, snaps into a 13.4 × 8.8 mm cut-out in a 2 mm wall.
    switch: { x: g.W / 2 - wall - 10, z: (wall + g.tray) / 2, w: 13.4, h: 8.8 },
  };
};
/** Floor picture cells over the post. They must stay empty. */
export function inPost(g: HeroGrid, i: number, j: number) {
  const p = g.photo, x = p.x0 + (i + .5) * p.cell, y = p.y0 + (p.ny - j - .5) * p.cell;
  return Math.hypot(x, y) < p.hole + p.cell;
}

export function heroLayout(s: ShadowSpec) {
  const g = heroGrid(s);
  return {
    w: g.W, h: g.H, cols: heroImage.cols, rows: heroImage.rows, pitch: g.step, width: g.W, height: g.H,
    depth: g.L, base: g.plate, thickness: g.t, lightY: g.L, magnification: heroSpread,
    caseW: g.W, caseH: g.H, caseD: +Math.max(g.zTop, g.L - 3 + g.capH).toFixed(1),
  };
}

/** Bilinear sample of the wall picture at a wall point. Everything outside it is lit. */
function sample(img: Uint8Array | Uint8ClampedArray, g: HeroGrid, x: number, y: number) {
  const { cols, rows } = heroImage;
  const u = (x / (2 * g.X) + .5) * cols - .5, v = (.5 - y / (2 * g.Y)) * rows - .5;
  if (u < 0 || v < 0 || u > cols - 1 || v > rows - 1) return 255;
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const k = j * cols + i, di = i + 1 < cols ? 1 : 0, dj = j + 1 < rows ? cols : 0;
  return (img[k] * (1 - a) + img[k + di] * a) * (1 - b) + (img[k + dj] * (1 - a) + img[k + dj + di] * a) * b;
}

/** 4-connected components of cells equal to `value`. Calls back with each component. */
function components(mask: Uint8Array, w: number, h: number, value: number, visit: (cells: Int32Array, n: number, border: boolean, foot: boolean) => void) {
  const seen = new Uint8Array(mask.length), q = new Int32Array(mask.length);
  for (let s = 0; s < mask.length; s++) {
    if (mask[s] !== value || seen[s]) continue;
    let n = 1, border = false, foot = false;
    q[0] = s;
    seen[s] = 1;
    for (let k = 0; k < n; k++) {
      const c = q[k], x = c % w, y = (c - x) / w;
      if (x === 0 || x === w - 1 || y === 0 || y === h - 1) border = true;
      if (y === 0) foot = true;
      const add = (d: number) => {
        if (mask[d] === value && !seen[d]) { seen[d] = 1; q[n++] = d; }
      };
      if (x > 0) add(c - 1);
      if (x + 1 < w) add(c + 1);
      if (y > 0) add(c - w);
      if (y + 1 < h) add(c + w);
    }
    visit(q, n, border, foot);
  }
}

/** Fill pinholes of light and drop crumbs of material that would only need a bridge. */
function tidy(mask: Uint8Array, w: number, h: number) {
  components(mask, w, h, 0, (cells, n, _border, foot) => {
    if (!foot && n <= 6) for (let k = 0; k < n; k++) mask[cells[k]] = 255;
  });
  components(mask, w, h, 255, (cells, n, border) => {
    if (!border && n <= 4) for (let k = 0; k < n; k++) mask[cells[k]] = 0;
  });
}

/**
 * Every piece of material must hang from the solid foot strip below row 0. A wave grows
 * from the foot; when it reaches a loose piece, the cells it came through become a thin
 * bridge back to the foot or to material already reached. Only adds material.
 */
export function joinFoot(mask: Uint8Array, w: number, h: number) {
  const n = w * h;
  const parent = new Int32Array(n).fill(-2);
  const wave = new Int32Array(n), flood = new Int32Array(n);
  let tail = 0, count = 0;
  function visit(i: number, from: number) {
    if (parent[i] !== -2) return;
    parent[i] = from;
    wave[tail++] = i;
    if (mask[i]) return;
    for (let j = from; j >= 0 && mask[j]; j = parent[j]) mask[j] = 0;
    flood[count++] = i;
  }
  function neighbors(i: number, solidOnly: boolean) {
    const x = i % w;
    if (x && (!solidOnly || !mask[i - 1])) visit(i - 1, i);
    if (x + 1 < w && (!solidOnly || !mask[i + 1])) visit(i + 1, i);
    if (i >= w && (!solidOnly || !mask[i - w])) visit(i - w, i);
    if (i + w < n && (!solidOnly || !mask[i + w])) visit(i + w, i);
  }
  for (let x = 0; x < w; x++) visit(x, -1);
  for (let k = 0; k < tail; k++) {
    while (count) neighbors(flood[--count], true);
    neighbors(wave[k], false);
  }
  // Cells touching only at a corner make non-manifold edges. Add material until none do.
  let changed;
  do {
    changed = false;
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const i = y * w + x;
      if (mask[i] === mask[i + w + 1] && mask[i + 1] === mask[i + w] && mask[i] !== mask[i + 1]) {
        mask[i + (mask[i] ? 0 : 1)] = 0;
        changed = true;
      }
    }
  } while (changed);
}

/** Removes corner-only contacts from a number grid by adding cells. */
export function solidCorners(mask: Uint8Array, w: number, h: number) {
  let changed;
  do {
    changed = false;
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const i = y * w + x;
      if (mask[i] === mask[i + w + 1] && mask[i + 1] === mask[i + w] && mask[i] !== mask[i + 1]) {
        mask[i + (mask[i] ? 1 : 0)] = 255;
        changed = true;
      }
    }
  } while (changed);
}

/**
 * A colour that meets itself only at a corner makes a non-manifold edge in its part.
 * Give one of the two other cells that colour, never inside the post, until none is left.
 */
export function cleanPicture(g: HeroGrid, art: Uint8Array) {
  const { nx, ny } = g.photo;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (inPost(g, i, j)) art[j * nx + i] = 0;
  for (let pass = 0, changed = true; changed && pass < 8; pass++) {
    changed = false;
    for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
      const a = y * nx + x, b = a + 1, c = a + nx, d = c + 1;
      for (const [p, q, r, s] of [[a, d, b, c], [b, c, a, d]]) {
        if (art[p] && art[p] === art[q] && art[r] !== art[p] && art[s] !== art[p]) {
          const k = inPost(g, r % nx, Math.floor(r / nx)) ? s : r;
          if (!inPost(g, k % nx, Math.floor(k / nx))) { art[k] = art[p]; changed = true; }
        }
      }
    }
  }
  return art;
}

/** Panel cell → wall point. The ray from the light through the mid-plane of the panel. */
function wallPoint(g: HeroGrid, f: number, i: number, j: number) {
  const p = g.panels[f];
  const z = g.z0 + (j + .5) * g.dv, k = g.L / (g.L - z);
  const u = -p.len / 2 + (i + .5) * p.du;
  return [(p.nx * p.mid - p.ny * u) * k, (p.ny * p.mid + p.nx * u) * k, u] as const;
}

/**
 * Cut the four panels from the wall picture (cols × rows, 255 = light). Each byte of the
 * result is one cell: 255 open, 0 material. Rows start at the foot of each panel.
 */
export function heroMasks(s: ShadowSpec, img: Uint8Array | Uint8ClampedArray) {
  const g = heroGrid(s);
  const out = new Uint8Array(g.wallBytes);
  // The short panels first: the ends of the long panels sit behind their ends and copy them.
  for (const f of [1, 3, 0, 2]) {
    const p = g.panels[f];
    const mask = out.subarray(p.offset, p.offset + p.nu * g.nv);
    for (let j = 0; j < g.nv; j++) for (let i = 0; i < p.nu; i++) {
      const [x, y, u] = wallPoint(g, f, i, j);
      let open = sample(img, g, x, y) >= 128;
      if (f % 2 === 0 && Math.abs(u) > g.Dy) {
        const q = g.panels[y > 0 ? 1 : 3];
        const px = Math.sign(p.nx * p.mid) * g.Dx;
        const uq = -q.ny * px;
        const iq = Math.min(q.nu - 1, Math.max(0, Math.floor((uq + q.len / 2) / q.du)));
        open = out[q.offset + j * q.nu + iq] !== 0;
      }
      if (open) mask[j * p.nu + i] = 255;
    }
    tidy(mask, p.nu, g.nv);
    joinFoot(mask, p.nu, g.nv);
  }
  return out;
}

/** Checks an order field: four joined panel masks, then the number or the picture. */
export function heroField(s: ShadowSpec, bytes: Uint8Array) {
  const g = heroGrid(s), floor = floorGrid(s, g);
  if (bytes.length !== g.wallBytes + floor.bytes) return null;
  const holes = bytes.subarray(0, g.wallBytes), art = bytes.subarray(g.wallBytes);
  for (let i = 0; i < holes.length; i++) if (holes[i] !== 0 && holes[i] !== 255) return null;
  for (const p of g.panels) {
    const copy = holes.slice(p.offset, p.offset + p.nu * g.nv);
    joinFoot(copy, p.nu, g.nv);
    for (let i = 0; i < copy.length; i++) if (copy[i] !== holes[p.offset + i]) return null;
  }
  let lit = 0, dark = 0;
  for (let i = 0; i < holes.length; i++) if (holes[i]) lit++; else dark++;
  if (lit < 60 || dark < 60) return null;
  if (floor === g.digits) {
    if (art.some((v) => v !== 0 && v !== 255) || art.some((v) => v !== 0) !== !!s.number) return null;
  } else {
    const p = g.photo;
    let used = 0;
    for (let j = 0; j < p.ny; j++) for (let i = 0; i < p.nx; i++) {
      const v = art[j * p.nx + i];
      if (v > 3 || (v && inPost(g, i, j))) return null;
      used |= 1 << v;
    }
    if (!(used & (used - 1))) return null;
  }
  return { holes, art };
}

/** Which panel cell a ray towards wall point (x, y) passes, or where it goes instead. */
export function heroRay(g: HeroGrid, x: number, y: number) {
  const ax = Math.abs(x), ay = Math.abs(y);
  const mx = g.W / 2 - g.t / 2, my = g.H / 2 - g.t / 2;
  const lx = ax > 0 ? mx / ax : Infinity, ly = ay > 0 ? my / ay : Infinity;
  const lambda = Math.min(lx, ly);
  if (lambda >= 1) return { kind: "box" as const, scale: 1 };
  const z = g.L * (1 - lambda), scale = 1 / lambda;
  if (z <= g.z0) return { kind: "dark" as const, scale };
  if (z >= g.zTop) return { kind: "open" as const, scale };
  const f = lx <= ly ? (x > 0 ? 0 : 2) : (y > 0 ? 1 : 3);
  const p = g.panels[f];
  const u = -p.ny * x * lambda + p.nx * y * lambda;
  const col = Math.min(p.nu - 1, Math.max(0, Math.floor((u + p.len / 2) / p.du)));
  const row = Math.min(g.nv - 1, Math.floor((z - g.z0) / g.dv));
  return { kind: "cell" as const, scale, index: p.offset + row * p.nu + col };
}

function boxBlur(src: Float32Array, dst: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(src.length);
  const pass = (a: Float32Array, b: Float32Array, n: number, lines: number, stride: number, step: number) => {
    for (let l = 0; l < lines; l++) {
      const start = l * step;
      let sum = 0;
      for (let i = -r; i < n; i++) {
        if (i + r < n) sum += a[start + (i + r) * stride];
        if (i >= 0) b[start + i * stride] = sum / (2 * r + 1);
        if (i >= r) sum -= a[start + (i - r) * stride];
      }
    }
  };
  pass(src, tmp, w, h, 1, w);
  pass(tmp, dst, h, w, w, 1);
  pass(dst, tmp, w, h, 1, w);
  pass(tmp, dst, h, w, w, 1);
}

export const heroLights = { warm: [255, 183, 92], neutral: [252, 243, 222], ice: [118, 180, 255] } as const;

/**
 * The wall as seen from the room, `width` pixels across. The cap is a ring-shaped source
 * about led + 5 mm wide, so edges far from the box soften, as they do on a real wall.
 */
export function heroProjection(m: { lamp: ShadowSpec; holes: Uint8Array; art?: Uint8Array }, width: number, on = true) {
  const s = m.lamp, g = heroGrid(s);
  const w = width, h = Math.round(width * 1.25), mm = 2 * g.X / w;
  const light = new Float32Array(w * h), scale = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, x = (i + .5) * mm - g.X, y = g.Y - (j + .5) * mm;
    const r = heroRay(g, x, y);
    scale[k] = r.scale;
    if (!on || r.kind === "box" || r.kind === "dark") continue;
    light[k] = r.kind === "open" || m.holes[r.index] ? 1 : 0;
  }
  const source = s.led + 3.5;
  const radii = [0, 1, 3, 7, 15].map((v) => Math.max(0, Math.round(v * w / 720)));
  const levels = radii.map((r) => {
    if (!r) return light;
    const out = new Float32Array(light.length);
    boxBlur(light, out, w, h, r);
    return out;
  });
  const rgb = heroLights[s.color];
  const rgba = new Uint8ClampedArray(w * h * 4);
  const floor = floorGrid(s, g), palette = floor === g.photo ? heroColors(s).map(hexRgb) : null;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, x = (i + .5) * mm - g.X, y = g.Y - (j + .5) * mm;
    const R = Math.hypot(x, y);
    const grain = (((i * 131 + j * 71 + i * j * 37) % 61) / 61 - .5) * 4;
    let c0 = 0, c1 = 0, c2 = 0;
    if (Math.abs(x) <= g.W / 2 && Math.abs(y) <= g.H / 2) {
      // The box itself: panel edges, the floor, the number and the cap on the post.
      const near = 1 / (1 + (R / g.L) ** 2);
      let base = 23, lit = on ? .16 * near : 0;
      if (Math.abs(x) > g.Dx || Math.abs(y) > g.Dy) { base = 36; lit = on ? .05 : 0; }
      else if (Math.abs(x) > g.Dx - 2.25 || Math.abs(y) > g.Dy - 2.25) { base = 29; lit *= .8; }
      const di = Math.floor((x - floor.x0) / floor.cell), dj = Math.floor((floor.y0 + floor.ny * floor.cell - y) / floor.cell);
      const v = m.art && di >= 0 && dj >= 0 && di < floor.nx && dj < floor.ny ? m.art[dj * floor.nx + di] : 0;
      let paint: readonly number[] | null = null;
      if (v && !palette) { base = on ? 70 : 150; lit = on ? .92 * near ** .5 : 0; }
      else if (v && palette) paint = palette[v];
      if (R <= g.capOut) { base = on ? 150 : 175; lit = on ? .2 : 0; paint = null; }
      else if (on && R <= g.capOut + 5) lit += .55 * (1 - (R - g.capOut) / 5);
      if (paint) {
        // Coloured PLA lit by the lamp: its own colour, tinted by the light.
        const e = on ? .35 + .9 * near : .62;
        c0 = paint[0] * e * (on ? .55 + .45 * rgb[0] / 255 : 1) + grain;
        c1 = paint[1] * e * (on ? .55 + .45 * rgb[1] / 255 : 1) + grain;
        c2 = paint[2] * e * (on ? .55 + .45 * rgb[2] / 255 : 1) + grain;
      } else { c0 = base + rgb[0] * lit + grain; c1 = base + rgb[1] * lit + grain; c2 = base + rgb[2] * lit + grain; }
    } else {
      const sc = scale[k];
      const want = Math.min(radii[4], source * (sc - 1) / mm / 3.2);
      let a = 0;
      while (a < radii.length - 2 && radii[a + 1] < want) a++;
      const span = radii[a + 1] - radii[a], f = span ? Math.min(1, Math.max(0, (want - radii[a]) / span)) : 0;
      const v = levels[a][k] * (1 - f) + levels[a + 1][k] * f;
      const fall = 1 / (1 + (R / (1.9 * g.L)) ** 2) ** 1.1;
      const glow = on ? v * (.18 + 1.05 * fall) : 0;
      const base = on ? 9 : 46;
      c0 = base + rgb[0] * glow + grain; c1 = base + rgb[1] * glow + grain; c2 = base + 2 + rgb[2] * glow + grain;
    }
    rgba[k * 4] = c0; rgba[k * 4 + 1] = c1; rgba[k * 4 + 2] = c2; rgba[k * 4 + 3] = 255;
  }
  return { w, h, rgba };
}

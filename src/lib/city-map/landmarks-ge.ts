/**
 * Landmarks of Georgia, in the style of the Eiffel Tower in landmarks.ts: our own procedural models, never a copied
 * one, in model millimetres (`s` mm per metre across, `v` up). Sizes and outlines follow OpenStreetMap; heights follow
 * published figures. Everything prints without supports: walls are vertical, roofs and corbels 45° or steeper, and
 * every overhang a cantilever would make is closed by a 45° bracket underneath.
 */
import type { CrossSection, Manifold, ManifoldToplevel } from "manifold-3d";
import { narikala, sighnaghi, svanTowers, type Fortress } from "./landmark-data.ts";
import type { Landmark, Lift } from "./landmarks.ts";

type Vec3 = [number, number, number];
type W = ManifoldToplevel;
type Built = { solid: Manifold; footprint: CrossSection };

/** The thinnest post a 0.4 mm nozzle builds well, and the smallest radius of a round part (mm). */
const POST = 0.9;
const PIN = 0.35;

const rect = (x0: number, y0: number, x1: number, y1: number, z: number): Vec3[] => [
  [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z],
];
const ring = (r: number, n: number, z: number): Vec3[] =>
  Array.from({ length: n }, (_, k): Vec3 => [r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n), z]);
const box = (w: W, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) =>
  w.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);

/**
 * Diamond windows through a girder, seen along x (`axis` 0) or along y (1), stacked from z0 to z1 (mm). `span(z)` is the
 * girder's extent across the view at height z, `through` its extent along the view. Each diamond is sized where the
 * girder is narrowest, leaving posts of at least POST; the roofs are 58° steep, so the lattice prints without supports.
 */
function diamonds(w: W, axis: 0 | 1, span: (z: number) => [number, number], through: [number, number], z0: number, z1: number) {
  const holes: Manifold[] = [];
  const width = (z: number) => span(z)[1] - span(z)[0];
  const mid = (z: number) => (span(z)[0] + span(z)[1]) / 2;
  let z = z0;
  for (let guard = 0; guard < 80; guard++) {
    let dw = (width(z) - 2 * Math.max(POST, 0.2 * width(z))) / 2;
    for (let k = 0; k < 3; k++) {
      const top = z + 2 * 1.6 * dw;
      dw = Math.min(dw, (width(top) - 2 * Math.max(POST, 0.2 * width(top))) / 2);
    }
    const dh = 1.6 * dw;
    if (dw < 0.5 || z + 2 * dh > z1) break;
    const zc = z + dh;
    const pts: Vec3[] = [];
    for (const t of through) {
      const P = (u: number, h: number): Vec3 => (axis === 0 ? [t, u, h] : [u, t, h]);
      pts.push(P(mid(zc) - dw, zc), P(mid(zc) + dw, zc), P(mid(zc + dh), zc + dh), P(mid(zc - dh), zc - dh));
    }
    holes.push(w.Manifold.hull(pts));
    z += 2 * dh + Math.max(POST, 0.5 * dw);
  }
  return holes;
}

// ── Georgian cross-domed churches ──

type Church = {
  /** Plan along the axis (east is +x) and across it, as mapped (m). */
  L: number;
  W: number;
  /** Width of the cross arms, the corners' eaves and the arms' ridge (m). */
  arm: number;
  eave: number;
  ridge: number;
  /** Drum radius, the top of the drum, the tip of its cone and the top of the cross (m). */
  drum: number;
  drumTop: number;
  tip: number;
  top: number;
  /** Radius of the east apse (m); 0 for a flat east wall. With `conch`, all four arms end in apses (Jvari). */
  apse?: number;
  conch?: boolean;
  /** How far east of the centre the crossing stands (m): Svetitskhoveli's long nave runs west. */
  crossAt?: number;
  /** A lower storey under the whole plan (m), the church above it set in to `inset` of the plan (Sameba). */
  plinth?: number;
  inset?: number;
  /** Facets of the drum and its cone. */
  sides?: number;
};

function church(c: Church) {
  return (w: W, s: number, v: number, below: number): Built => {
    const { Manifold: M, CrossSection: CS } = w;
    const X = (m: number) => m * s,
      Z = (m: number) => m * v;
    const n = c.sides ?? 12;
    const parts: Manifold[] = [];
    let L = c.L,
      Wd = c.W,
      base = -below;
    if (c.plinth) {
      parts.push(box(w, -X(L / 2), -X(Wd / 2), X(L / 2), X(Wd / 2), -below, Z(c.plinth)));
      L *= c.inset ?? 0.8;
      Wd *= c.inset ?? 0.8;
      base = Z(c.plinth) - 0.01;
    }
    // Apses stand out of the plan's ends; the body shrinks to keep the mapped outline.
    const ra = Math.min(c.arm / 2, c.apse ?? 0);
    const east = ra > 0 ? ra : 0;
    const bodyL = L - east * (c.conch ? 2 : 1),
      bodyW = Wd - (c.conch ? 2 * east : 0);
    const shift = c.conch ? 0 : -X(east / 2);
    const hl = X(bodyL / 2),
      hw = X(bodyW / 2);
    const a = Math.min(Math.max(X(c.arm / 2), 0.45), hw, hl);
    const cx = shift + X(c.crossAt ?? 0);
    // Corners up to the eaves, then the two gabled arms of the cross (roofs about 30°).
    const ridge = Math.max(Z(c.ridge), Z(c.eave) + 0.3);
    const rise = Math.min(ridge - Z(c.eave), Z((c.arm / 2) * 0.58));
    const wallTop = ridge - rise;
    parts.push(box(w, shift - hl, -hw, shift + hl, hw, base, Z(c.eave)));
    parts.push(M.hull([...rect(shift - hl, -a, shift + hl, a, base), ...rect(shift - hl, -a, shift + hl, a, wallTop),
      [shift - hl, 0, ridge], [shift + hl, 0, ridge]]));
    parts.push(M.hull([...rect(cx - a, -hw, cx + a, hw, base), ...rect(cx - a, -hw, cx + a, hw, wallTop),
      [cx, -hw, ridge], [cx, hw, ridge]]));
    // Apses: half drums with half-cone roofs against the arms' end walls.
    const r = Math.min(X(ra), a * 0.9);
    if (r >= 0.4) {
      const half: Vec3[] = [];
      for (let k = 0; k <= 10; k++) {
        const t = -Math.PI / 2 + (Math.PI * k) / 10;
        half.push([Math.cos(t) * r, Math.sin(t) * r, base], [Math.cos(t) * r, Math.sin(t) * r, wallTop - rise * 0.4]);
      }
      const apse = M.hull([...half, [0, 0, wallTop + rise * 0.3]]);
      parts.push(apse.translate([shift + hl, 0, 0]));
      if (c.conch) {
        parts.push(apse.rotate([0, 0, 180]).translate([shift - hl, 0, 0]));
        parts.push(apse.rotate([0, 0, 90]).translate([cx, hw, 0]), apse.rotate([0, 0, -90]).translate([cx, -hw, 0]));
      }
    }
    // The drum on the crossing, its pointed cone and the cross.
    const rd = Math.min(Math.max(X(c.drum), 0.45), a);
    const top = Math.max(Z(c.drumTop), ridge + 0.4);
    parts.push(M.cylinder(top - wallTop, rd, rd, n).translate([cx, 0, wallTop]));
    const tip = Math.max(Z(c.tip), top + rd * 0.8);
    parts.push(M.cylinder(tip - top + 0.01, rd, 0, n).translate([cx, 0, top - 0.01]));
    const pin = Math.max(X(0.35), PIN / 2);
    if (Z(c.top) > tip + 0.3) parts.push(M.cylinder(Z(c.top) - tip + rd * 0.3, pin, pin, 8).translate([cx, 0, tip - rd * 0.3]));
    const footprint = CS.square([X(c.L), X(c.W)], true);
    return { solid: M.union(parts), footprint };
  };
}

// ── Svan towers ──

/** A Svan defensive tower: a square shaft narrowing upwards, its top storey corbelled out at 45°, a low gabled roof. */
function svanTower(side: number, height: number) {
  return (w: W, s: number, v: number, below: number): Built => {
    const M = w.Manifold;
    const a = Math.max((side * s) / 2, 0.5);
    const H = Math.max(height * v, 2.5);
    const t = Math.max(a * 0.82, 0.42);
    const z1 = H * 0.78;
    const p = t + Math.max(0.04 * side * s, 0.12);
    const z2 = z1 + (p - t);
    const z3 = Math.max(H * 0.9, z2 + 0.2);
    const solid = M.union([
      M.hull([...rect(-a, -a, a, a, -below), ...rect(-t, -t, t, t, z1)]),
      M.hull([...rect(-t, -t, t, t, z1 - 0.01), ...rect(-p, -p, p, p, z2), ...rect(-p, -p, p, p, z3)]),
      M.hull([...rect(-p, -p, p, p, z3 - 0.01), [-p, 0, Math.max(H, z3 + 0.3)], [p, 0, Math.max(H, z3 + 0.3)]]),
    ]);
    return { solid, footprint: w.CrossSection.square([2 * a, 2 * a], true) };
  };
}

// ── Fortress walls ──

/**
 * Walls along their mapped lines, following the relief, with towers where they are mapped and at the walls' ends
 * (where the mapped lines usually break for a tower). `round` towers for Sighnaghi, square ones for Narikala.
 */
function fortress(f: Fortress, wallH: number, thick: number, towerH: number, towerSide: number, round: boolean) {
  return (w: W, s: number, v: number, below: number, lift: Lift): Built => {
    const { Manifold: M, CrossSection: CS } = w;
    const T = Math.max(thick * s, 0.7) / 2;
    const parts: Manifold[] = [];
    const foot: CrossSection[] = [];
    const towers = f.towers.map(([x, y, side]) => [x, y, side]);
    const near = (x: number, y: number, d: number) => towers.some((t) => Math.hypot(t[0] - x, t[1] - y) < d);
    for (const line of f.walls) {
      const n = line.length / 2;
      for (const k of [0, n - 1]) if (!near(line[2 * k], line[2 * k + 1], 14)) towers.push([line[2 * k], line[2 * k + 1], towerSide]);
      for (let i = 0; i + 1 < n; i++) {
        const ax = line[2 * i] * s, ay = line[2 * i + 1] * s, bx = line[2 * i + 2] * s, by = line[2 * i + 3] * s;
        const len = Math.hypot(bx - ax, by - ay);
        if (len < 1e-6) continue;
        const nx = (-(by - ay) / len) * T,
          ny = ((bx - ax) / len) * T;
        const pieces = Math.max(1, Math.ceil(len / 3));
        for (let k = 0; k < pieces; k++) {
          const x0 = ax + ((bx - ax) * k) / pieces, y0 = ay + ((by - ay) * k) / pieces;
          const x1 = ax + ((bx - ax) * (k + 1)) / pieces, y1 = ay + ((by - ay) * (k + 1)) / pieces;
          const g0 = lift(x0, y0), g1 = lift(x1, y1), lo = Math.min(g0, g1) - below;
          parts.push(M.hull([
            [x0 + nx, y0 + ny, lo], [x0 - nx, y0 - ny, lo], [x1 + nx, y1 + ny, lo], [x1 - nx, y1 - ny, lo],
            [x0 + nx, y0 + ny, g0 + wallH * v], [x0 - nx, y0 - ny, g0 + wallH * v],
            [x1 + nx, y1 + ny, g1 + wallH * v], [x1 - nx, y1 - ny, g1 + wallH * v],
          ]));
        }
        foot.push(CS.hull([[[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]]));
        // A post at each bend closes the wedge between two pieces of wall.
        if (i > 0) {
          const g = lift(ax, ay);
          parts.push(M.cylinder(wallH * v + below, T, T, 8).translate([ax, ay, g - below]));
        }
      }
    }
    for (const [x, y, side] of towers) {
      const r = Math.max((side * s) / 2, 0.8);
      const cx = x * s, cy = y * s;
      const g = Math.min(lift(cx - r, cy - r), lift(cx + r, cy - r), lift(cx + r, cy + r), lift(cx - r, cy + r), lift(cx, cy));
      const h = lift(cx, cy) + towerH * v - (g - below);
      parts.push(round ? M.cylinder(h, r, r, 12).translate([cx, cy, g - below]) : box(w, cx - r, cy - r, cx + r, cy + r, g - below, g - below + h));
      foot.push(round ? CS.circle(r, 12).translate([cx, cy]) : CS.square([2 * r, 2 * r], true).translate([cx, cy]));
    }
    return { solid: M.union(parts), footprint: CS.union(foot) };
  };
}

// ── Tbilisi TV Tower ──

/**
 * The TV tower on Mtatsminda (274.5 m): a vertical mast on the east, the inclined lattice of its trunk leaning against
 * it from the west, two struts splayed to the south-west and north-west, the platform at 137–155 m and the antenna.
 * Outlines and heights follow the mapped parts of the tower (local metres: x east, y north, turned 8° to its axis).
 */
function tvTower(w: W, s: number, v: number, below: number): Built {
  const { Manifold: M, CrossSection: CS } = w;
  const X = (m: number) => m * s,
    Z = (m: number) => m * v;
  // The trunk's west face (m) and half width at height z (m); its east face is the mast's.
  const west = (z: number) =>
    z <= 35 ? -19.5 : z <= 70 ? -19.5 + ((z - 35) * 8.7) / 35 : Math.min(6.3, -11.15 + ((Math.max(z, 72) - 72) * 22.3) / 83);
  const halfY = (z: number) => (z <= 70 ? 18 - (4 * z) / 70 : 14 - ((Math.min(z, 155) - 70) * 9.3) / 85);
  const east = 15.7;
  const levels = [0, 17.5, 35, 52.5, 70, 72, 92, 112, 132, 145, 155];
  const slices: Manifold[] = [];
  const at = (z: number, zz: number) => rect(X(west(z)), -X(halfY(z)), X(east), X(halfY(z)), zz);
  slices.push(M.hull([...at(0, -below), ...at(0, 0)]));
  for (let i = 0; i + 1 < levels.length; i++) slices.push(M.hull([...at(levels[i], Z(levels[i])), ...at(levels[i + 1], Z(levels[i + 1]))]));
  let trunk = M.union(slices);
  const zm = (mm: number) => mm / v;
  const holes = [
    ...diamonds(w, 0, (z) => [-X(halfY(zm(z))), X(halfY(zm(z)))], [X(-20.5), X(east + 1)], Z(4), Z(150)),
    ...diamonds(w, 1, (z) => [X(west(zm(z))), X(east)], [-X(19), X(19)], Z(4), Z(150)),
  ];
  if (holes.length) trunk = trunk.subtract(M.union(holes));
  const parts = [trunk];
  // The struts: wedges rising from the ground to the trunk at 35 m.
  const strut = (fx: number, fy: number, nx: number, ny: number, width: number) => {
    const dx = nx - fx, dy = ny - fy, l = Math.hypot(dx, dy);
    const ox = (-dy / l) * (width / 2), oy = (dx / l) * (width / 2);
    return M.hull([
      [X(fx + ox), X(fy + oy), -below], [X(fx - ox), X(fy - oy), -below], [X(nx + ox), X(ny + oy), -below], [X(nx - ox), X(ny - oy), -below],
      [X(nx + ox), X(ny + oy), Z(35)], [X(nx - ox), X(ny - oy), Z(35)],
    ]);
  };
  parts.push(strut(-36.2, -30.6, -15, -2.4, 9), strut(-41.6, 34.2, -15.2, 4.8, 9));
  // The platform round the mast, on a 45° bracket, and the antenna with its tip.
  const pm = Math.max(X(4.7), POST);
  const px = X(11);
  const pw = X(9.5);
  parts.push(M.hull([...rect(px - pm, -pm, px + pm, pm, Z(137) - (pw - pm)), ...rect(px - pw, -pw, px + pw, pw, Z(137)),
    ...rect(px - pw, -pw, px + pw, pw, Z(155))]));
  const m0 = Math.max(X(2.15), 0.5),
    m1 = Math.max(X(1.3), 0.35);
  parts.push(M.hull([...rect(px - m0, -m0, px + m0, m0, Z(155) - 0.01), ...rect(px - m1, -m1, px + m1, m1, Z(259.5))]));
  parts.push(M.hull([...rect(px - m1, -m1, px + m1, m1, Z(259.5) - 0.01), [px, 0, Z(274.5)]]));
  const footprint = CS.union([
    CS.hull([[[X(west(0)), -X(halfY(0))], [X(east), -X(halfY(0))], [X(east), X(halfY(0))], [X(west(0)), X(halfY(0))]]]),
    CS.hull([[[X(-36.2), X(-30.6)], [X(-15), X(-2.4)], [X(-15), X(-8)]]]),
    CS.hull([[[X(-41.6), X(34.2)], [X(-15.2), X(4.8)], [X(-15.2), X(10)]]]),
  ]);
  return { solid: M.union(parts), footprint };
}

// ── Bank of Georgia headquarters ──

/**
 * George Chakhava's building of crossed blocks (1975): three cores of 17 storeys and a thin wall, carrying two-storey
 * blocks in two directions. Rectangles follow the mapped parts (centre x, y, size along x and y in m, top storey),
 * in a frame turned 14° to the building. The ends of the blocks past the cores rest on 45° brackets.
 */
const bogCores: number[][] = [[5.3, -18.8, 14.3, 12.3, 17], [5, 20.7, 14.3, 12.9, 17], [-37.6, 20.4, 13, 13.2, 17], [-51.1, 20.3, 4.1, 13.3, 13]];
const bogBlocks: number[][] = [[5, 2.3, 13.9, 75.5, 16], [5.1, 7.5, 14.3, 65, 10], [3.3, -18.7, 37.7, 12.6, 13], [4.6, 20.7, 38.1, 13.3, 7], [-12.7, 20.6, 72.9, 13.2, 13]];

function bankOfGeorgia(w: W, s: number, v: number, below: number): Built {
  const { Manifold: M, CrossSection: CS } = w;
  const X = (m: number) => m * s,
    Z = (m: number) => m * v;
  const storey = 3.3;
  const r = (c: number[]) => [X(c[0] - c[2] / 2), X(c[1] - c[3] / 2), X(c[0] + c[2] / 2), X(c[1] + c[3] / 2)];
  const parts: Manifold[] = [];
  for (const c of bogCores) {
    const [x0, y0, x1, y1] = r(c);
    parts.push(box(w, x0, y0, x1, y1, -below, Z(c[4] * storey)));
  }
  for (const b of bogBlocks) {
    const [x0, y0, x1, y1] = r(b);
    const z0 = Z((b[4] - 2) * storey),
      z1 = Z(b[4] * storey);
    parts.push(box(w, x0, y0, x1, y1, z0, z1));
    // Supports under the block along its length; a 45° bracket under each end that reaches past them.
    const alongX = b[2] > b[3];
    let lo = Infinity, hi = -Infinity;
    for (const c of bogCores) {
      const [cx0, cy0, cx1, cy1] = r(c);
      if (cx1 <= x0 || cx0 >= x1 || cy1 <= y0 || cy0 >= y1 || Z(c[4] * storey) < z0) continue;
      lo = Math.min(lo, alongX ? cx0 : cy0);
      hi = Math.max(hi, alongX ? cx1 : cy1);
    }
    if (!(hi > lo)) continue;
    const [a0, a1] = alongX ? [x0, x1] : [y0, y1];
    const [b0, b1] = alongX ? [y0, y1] : [x0, x1];
    const P = (u: number, t: number, z: number): Vec3 => (alongX ? [u, t, z] : [t, u, z]);
    for (const [edge, end, sign] of [[hi, a1, 1], [lo, a0, -1]]) {
      const d = sign * (end - edge);
      if (d < 0.6) continue;
      const zb = Math.max(z0 - d, -below);
      parts.push(M.hull([P(edge, b0, z0), P(edge, b1, z0), P(end, b0, z0), P(end, b1, z0), P(edge, b0, zb), P(edge, b1, zb)]));
    }
  }
  const footprint = CS.union(bogCores.map((c) => {
    const [x0, y0, x1, y1] = r(c);
    return CS.square([x1 - x0, y1 - y0]).translate([x0, y0]);
  }));
  return { solid: M.union(parts), footprint };
}

// ── Freedom Monument, Tbilisi ──

/** The 35 m column on Freedom Square: steps, pedestal, the column, its capital and St George on horseback. */
function freedom(w: W, s: number, v: number, below: number): Built {
  const { Manifold: M, CrossSection: CS } = w;
  const X = (m: number) => m * s,
    Z = (m: number) => m * v;
  const c0 = Math.max(X(1.9), 0.55), c1 = Math.max(X(1.6), 0.45);
  const cap = Math.max(X(2.2), c1 + 0.25);
  const horse = Math.max(X(0.75), 0.3);
  // The capital spreads at 45° or steeper to its square abacus; the statue stands on it.
  const zCap = Math.max(Z(31), Z(29) + cap * Math.SQRT2 - c1),
    zHorse = Math.max(Z(33.2), zCap + 0.4),
    zTop = Math.max(Z(35.6), zHorse + 0.4);
  const solid = M.union([
    box(w, -X(8), -X(8), X(8), X(8), -below, Z(2.5)),
    box(w, -X(4.2), -X(4.2), X(4.2), X(4.2), Z(2.5) - 0.01, Z(9)),
    M.cylinder(Z(29) - Z(9), c0, c1, 16).translate([0, 0, Z(9) - 0.01]),
    M.hull([...ring(c1, 16, Z(29) - 0.01), ...rect(-cap, -cap, cap, cap, zCap)]),
    box(w, -Math.min(Math.max(X(2.4), cap * 0.9), cap), -horse, Math.min(Math.max(X(2.4), cap * 0.9), cap), horse, zCap - 0.01, zHorse),
    M.hull([...rect(-horse, -horse, horse, horse, zHorse - 0.01), ...rect(-horse * 0.6, -horse * 0.6, horse * 0.6, horse * 0.6, zTop)]),
  ]);
  return { solid, footprint: CS.square([X(16), X(16)], true) };
}

// ── Chronicle of Georgia ──

/** Zurab Tsereteli's Chronicle (1985–): sixteen pillars of 30–35 m standing in a square on a raised platform. */
function chronicle(w: W, s: number, v: number, below: number): Built {
  const { Manifold: M, CrossSection: CS } = w;
  const X = (m: number) => m * s,
    Z = (m: number) => m * v;
  const parts = [box(w, -X(25), -X(25), X(25), X(25), -below, Z(2))];
  const half = 18;
  const pw = Math.max(X(2.3), 0.45),
    pt = Math.max(X(1.1), 0.4);
  let k = 0;
  for (let side = 0; side < 4; side++)
    for (let j = 0; j < 4; j++, k++) {
      const h = k % 2 ? 30 : 35;
      const pillar = M.hull([...rect(-pw, -pt, pw, pt, Z(2) - 0.01), ...rect(-pw * 0.9, -pt, pw * 0.9, pt, Z(h - 4)), ...rect(-pw * 0.35, -pt * 0.8, pw * 0.35, pt * 0.8, Z(h))]);
      // Pillars along the four sides of the square, their broad faces outwards.
      const u = -half + (2 * half * j) / 4;
      parts.push(pillar.translate([u, -half, 0].map((m, i) => (i < 2 ? X(m) : 0)) as Vec3).rotate([0, 0, 90 * side]));
    }
  return { solid: M.union(parts), footprint: CS.square([X(50), X(50)], true) };
}

// ── Bridge of Peace ──

/** The bridge over the Mtkvari (2010): its deck between the banks, and the canopy's waves (mapped 8–20 m) over it. */
function peaceBridge(w: W, s: number, v: number, below: number): Built {
  const { Manifold: M, CrossSection: CS } = w;
  const X = (m: number) => m * s,
    Z = (m: number) => m * v;
  const deckW = Math.max(X(4), 0.5);
  const deckTop = Z(6);
  const parts = [box(w, X(-91.6), -deckW, X(57.6), deckW, -below, deckTop)];
  const sections: Vec3[][] = [];
  for (let i = 0; i <= 36; i++) {
    const t = -1 + i / 18,
      x = X(57.6 * t);
    const hw = Math.max(X(9.8 * (0.35 + 0.65 * (1 - t * t))), 0.45);
    const top = Math.max(Z(8 + 12 * (0.55 + 0.45 * Math.cos(3 * Math.PI * t)) * (1 - 0.35 * t * t)), deckTop + 0.4);
    // Closed down to the water: the canopy is wider than the deck and would hang in the air beside it.
    sections.push([[x, -hw, -below], [x, hw, -below], [x, -hw, top], [x, hw, top]]);
  }
  for (let i = 0; i + 1 < sections.length; i++) parts.push(M.hull([...sections[i], ...sections[i + 1]]));
  const footprint = CS.union([
    CS.square([X(149.2), 2 * deckW]).translate([X(-91.6), -deckW]),
    CS.hull([sections.map((p) => [p[0][0], p[0][1]] as [number, number]).concat(sections.map((p) => [p[1][0], p[1][1]] as [number, number]))]),
  ]);
  return { solid: M.union(parts), footprint };
}

// ── Batumi ──

/** The Alphabetic Tower (130 m): two helices of letters round the lift shaft, the 31 m sphere on top. */
function alphabet(w: W, s: number, v: number, below: number): Built {
  const { Manifold: M, CrossSection: CS } = w;
  const X = (m: number) => m * s,
    Z = (m: number) => m * v;
  const rc = Math.max(X(4.5), 0.6),
    ro = Math.max(X(9), rc);
  const top = Z(98);
  const parts = [M.cylinder(top + below, rc, rc, 20).translate([0, 0, -below])];
  if (ro - rc >= 0.3) {
    const dOut = Math.max(Z(1.2), 0.3) / 2,
      dIn = dOut + (ro - rc);
    for (const phase of [0, Math.PI]) {
      let prev: Vec3[] | null = null;
      for (let k = 0; k <= 100; k++) {
        const t = k / 100,
          a = phase + t * 2.5 * 2 * Math.PI,
          z = Z(3) + dIn + t * (top - Z(3) - 2 * dIn);
        const c = Math.cos(a),
          n = Math.sin(a);
        const sec: Vec3[] = [[rc * 0.8 * c, rc * 0.8 * n, z - dIn], [rc * 0.8 * c, rc * 0.8 * n, z + dIn], [ro * c, ro * n, z - dOut], [ro * c, ro * n, z + dOut]];
        if (prev) parts.push(M.hull([...prev, ...sec]));
        prev = sec;
      }
    }
  }
  // The sphere, on a 45° cone where it overhangs the shaft.
  const a = Math.max(X(15.5), rc * 1.6),
    c = Z(15.5),
    zc = Z(113);
  parts.push(M.hull([M.sphere(1, 40).scale([a, a, c]).translate([0, 0, zc]), [0, 0, zc - Math.hypot(a, c)]]));
  if (Z(130) > zc + c + 0.2) parts.push(M.cylinder(Z(130) - zc - c + 0.3, Math.max(X(1.2), 0.3), 0.1, 8).translate([0, 0, zc + c - 0.3]));
  return { solid: M.union(parts), footprint: CS.circle(ro, 24) };
}

/** Batumi Tower (200 m): a slim tower with a single-slope crown and spire, and the Ferris wheel set into its face. */
function batumiTower(w: W, s: number, v: number, below: number): Built {
  const { Manifold: M, CrossSection: CS } = w;
  const X = (m: number) => m * s,
    Z = (m: number) => m * v;
  const a = X(13.65),
    b = X(12);
  const k = 0.94;
  const parts = [
    M.hull([...rect(-a, -b, a, b, -below), ...rect(-a * k, -b * k, a * k, b * k, Z(185))]),
    M.hull([...rect(-a * k, -b * k, a * k, b * k, Z(185) - 0.01), [-a * k, -b * k, Z(200)], [-a * k, b * k, Z(200)]]),
    M.cylinder(Z(205) - Z(185), Math.max(X(2.2), 0.5), Math.max(X(0.3), 0.2), 8).translate([0, 0, Z(185)]),
  ];
  // The wheel (about 22 m) in the south face near its east corner, 100 m up, standing out of the face.
  const face = 1 - (1 - k) * (100 / 185);
  const R = Math.min(Math.max(X(11), 1.2), a * face * 0.9);
  const d = Math.min(Math.max(X(2), 0.5), 0.9);
  const bar = Math.max(X(0.8), 0.4);
  let wheel = CS.circle(R, 40).subtract(CS.circle(R - Math.max(X(1.5), 0.45), 40)).add(CS.circle(Math.max(R * 0.2, 0.4), 16));
  for (const turn of [0, 45, 90, 135]) wheel = wheel.add(CS.square([2 * R - 0.1, bar], true).rotate(turn));
  parts.push(wheel.extrude(d + 0.5).rotate([90, 0, 0]).translate([a * face - R * 1.04, -b * face + 0.5, Z(100)]));
  return { solid: M.union(parts), footprint: CS.square([2 * a, 2 * b], true) };
}

// ── The list ──

const svan: Landmark[] = [];
for (let i = 0; i + 4 < svanTowers.length; i += 5) {
  const [lat, lon, side, turn, h] = svanTowers.slice(i, i + 5);
  const height = h >= 14 && h <= 32 ? h : 22;
  svan.push({ name: "Svan tower", lat, lon, turn, site: side / 2 + 1.5, height, build: svanTower(side, height) });
}

export const georgia: Landmark[] = [
  // Tbilisi
  {
    name: "Holy Trinity Cathedral (Sameba)", lat: 41.697527, lon: 44.81653, turn: 19.4, site: 38, height: 87,
    build: church({ L: 70, W: 63, plinth: 14, inset: 0.8, arm: 22, eave: 30, ridge: 44, drum: 8.5, drumTop: 64, tip: 78, top: 87, apse: 6 }),
  },
  { name: "Tbilisi TV Tower", lat: 41.695747, lon: 44.785124, turn: -8, site: 40, height: 274.5, build: tvTower },
  { name: "Bank of Georgia headquarters", lat: 41.735714, lon: 44.770968, turn: 14, site: 42, height: 57, build: bankOfGeorgia },
  { name: "Bridge of Peace", lat: 41.692983, lon: 44.80826, turn: 3, site: 92, keep: true, height: 20, build: peaceBridge },
  { name: "Freedom Monument", lat: 41.693393, lon: 44.801497, turn: -2.2, site: 13, height: 35.6, build: freedom },
  { name: "Chronicle of Georgia", lat: 41.77057, lon: 44.810367, turn: 10.2, site: 34, height: 35, build: chronicle },
  { name: "Narikala", lat: narikala.lat, lon: narikala.lon, turn: 0, site: 650, keep: true, height: 14, build: fortress(narikala, 8, 2.6, 13, 9, false) },
  // Mtskheta, Kutaisi, Kazbegi
  {
    name: "Svetitskhoveli Cathedral", lat: 41.842273, lon: 44.720986, turn: -1.3, site: 33, height: 50,
    build: church({ L: 63, W: 27.2, arm: 13, eave: 16, ridge: 27, drum: 5.2, drumTop: 40, tip: 47, top: 50, crossAt: 7 }),
  },
  {
    name: "Jvari Monastery", lat: 41.838413, lon: 44.733405, turn: -12, site: 14, height: 26,
    build: church({ L: 23.2, W: 17.9, arm: 9, eave: 9, ridge: 14, drum: 4, drumTop: 20, tip: 25, top: 26, apse: 3.6, conch: true, sides: 8 }),
  },
  {
    name: "Bagrati Cathedral", lat: 42.277295, lon: 42.704255, turn: 1.4, site: 27, height: 44,
    build: church({ L: 49.1, W: 45.3, arm: 17, eave: 14, ridge: 25, drum: 6.5, drumTop: 35, tip: 42, top: 44, apse: 6 }),
  },
  {
    name: "Gergeti Trinity Church", lat: 42.662385, lon: 44.620472, turn: -16, site: 11, height: 24,
    build: church({ L: 18.2, W: 17.1, arm: 7, eave: 8, ridge: 12, drum: 3, drumTop: 19, tip: 23, top: 24, sides: 8 }),
  },
  // Kakheti
  { name: "Sighnaghi walls", lat: sighnaghi.lat, lon: sighnaghi.lon, turn: 0, site: 420, keep: true, height: 12, build: fortress(sighnaghi, 6, 2.2, 11, 8, true) },
  // Batumi
  { name: "Alphabetic Tower", lat: 41.655963, lon: 41.639352, turn: 0, site: 16, height: 130, build: alphabet },
  { name: "Batumi Tower", lat: 41.654116, lon: 41.636604, turn: 27, site: 17, height: 205, build: batumiTower },
  // Upper Svaneti: every mapped defensive tower
  ...svan,
];

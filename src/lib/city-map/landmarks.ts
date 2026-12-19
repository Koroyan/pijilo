/**
 * Landmarks the map data cannot draw: OpenStreetMap carries the Eiffel Tower as a stack of building outlines, which
 * extrude into a skyscraper. A landmark replaces every building on its site with a model of its own, generated here
 * in model millimetres (base centred on 0, 0 at z = 0, `below` mm sunk into the ground), so it prints with the map.
 * Pure module: the browser preview and the print build make the same solid.
 */
import type { CrossSection, Manifold, ManifoldToplevel } from "manifold-3d";
import { georgia } from "./landmarks-ge.ts";

type Vec3 = [number, number, number];

/** The ground under a point of the model (model mm, before its turn), relative to the ground under its centre (mm). */
export type Lift = (x: number, y: number) => number;

export type Landmark = {
  name: string;
  lat: number;
  lon: number;
  /** Rotation of the model about its axis, degrees counter-clockwise from east. */
  turn: number;
  /** Half the side of the square site whose buildings the model replaces (metres). */
  site: number;
  /** Add the model without clearing its site: walls through a town, a bridge between its banks. `site` then only says
   * how far the model reaches. */
  keep?: boolean;
  /** Real height (metres), for the height cap. */
  height: number;
  /** The model: `s` mm per metre across, `v` mm per metre up. */
  build: (w: ManifoldToplevel, s: number, v: number, below: number, lift: Lift) => { solid: Manifold; footprint: CrossSection };
};

/** Gaps narrower than this close up, thinner members grow to it: what a 0.4 mm nozzle prints cleanly (mm). */
const GAP = 0.6;
const WALL = 1.0;

/** Corner posts and the nodes between windows: no thinner than this (mm). */
const POST = 0.9;

/**
 * The Eiffel Tower: four curved legs on a 125 m square, the decorative arches between them, the ring of the first
 * floor (57 m), the second floor (116 m) where the legs meet, the upper shaft, the top floor (276 m), the lantern and
 * the antenna (330 m). The lattice is far below the nozzle at map scale; diamond windows through the legs and the shaft
 * stand for it where the members are wide enough, leaving the four corner posts of each girder as on the real tower.
 * Diamonds have 45° roofs or steeper, so the windows print without supports.
 */
function eiffel(w: ManifoldToplevel, s: number, v: number, below: number) {
  const { Manifold: M, CrossSection: CS } = w;
  const X = (m: number) => m * s,
    Z = (m: number) => m * v;
  // Outer half-width of the tower at height z (metres): the exponential curve of the legs, then straight above.
  const half = (z: number) => (z <= 116 ? 62.5 * Math.exp(-z / 98) : 19.13 - (13.6 * (Math.min(z, 276) - 116)) / 160);
  const legWidth = (z: number) => 26 - (6.87 * Math.min(z, 116)) / 116;
  // Half the opening between two legs; it closes where the nozzle could no longer draw it.
  const gap = (z: number) => {
    const g = Math.max(0, half(z) - legWidth(z));
    return 2 * X(g) < GAP ? 0 : g;
  };
  const square = (x0: number, y0: number, x1: number, y1: number, z: number): Vec3[] => [
    [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z],
  ];
  const parts: Manifold[] = [];

  // Legs: hulls between levels of a square from (gap, gap) to (half, half), turned to the four corners.
  const levels = Array.from({ length: 21 }, (_, i) => (116 * i) / 20);
  const leg: Manifold[] = [];
  const at = (z: number) => square(X(gap(z)), X(gap(z)), X(half(z)), X(half(z)), Z(z));
  leg.push(M.hull([...square(X(gap(0)), X(gap(0)), X(half(0)), X(half(0)), -below), ...at(0)]));
  for (let i = 0; i + 1 < levels.length; i++) leg.push(M.hull([...at(levels[i]), ...at(levels[i + 1])]));
  // Windows: diamonds through a girder along x and along y, centred on its axis `mid` (mm, at height z in mm), stacked
  // from z0 to z1 (metres). The girder is `width(z)` mm across; `from`, `to` bound the hole along its length (mm).
  const zm = (z: number) => z / v; // mm → metres
  const windows = (mid: (z: number) => number, width: (z: number) => number, z0: number, z1: number, from: number, to: number) => {
    const holes: Manifold[] = [];
    let z = Z(z0);
    for (let guard = 0; guard < 40; guard++) {
      // Size each diamond on the girder at its top, where the girder is narrowest.
      let dw = (width(z) - 2 * Math.max(POST, 0.2 * width(z))) / 2;
      for (let k = 0; k < 3; k++) {
        const top = z + 2 * 1.6 * dw;
        dw = Math.min(dw, (width(top) - 2 * Math.max(POST, 0.2 * width(top))) / 2);
      }
      const dh = 1.6 * dw;
      if (dw < 0.5 || z + 2 * dh > Z(z1)) break;
      const zc = z + dh;
      for (const axis of [0, 1]) {
        const pts: Vec3[] = [];
        for (const t of [from, to]) {
          const P = (u: number, h: number): Vec3 => (axis === 0 ? [t, u, h] : [u, t, h]);
          pts.push(P(mid(zc) - dw, zc), P(mid(zc) + dw, zc), P(mid(zc + dh), zc + dh), P(mid(zc - dh), zc - dh));
        }
        holes.push(M.hull(pts));
      }
      z += 2 * dh + Math.max(POST, 0.5 * dw);
    }
    return holes;
  };
  const legMid = (zmm: number) => X((gap(zm(zmm)) + half(zm(zmm))) / 2);
  const legSide = (zmm: number) => X(half(zm(zmm)) - gap(zm(zmm)));
  const legHoles = [
    ...windows(legMid, legSide, 7, 53, X(gap(53)) - 0.5, X(half(0)) + 0.5),
    ...windows(legMid, legSide, 66, 110, X(gap(110)) - 0.5, X(half(64)) + 0.5),
  ];
  let oneLeg = M.union(leg);
  if (legHoles.length) oneLeg = oneLeg.subtract(M.union(legHoles));
  for (let k = 0; k < 4; k++) parts.push(oneLeg.rotate([0, 0, 90 * k]));

  // The upper shaft, its windows tapering with it.
  const upper = [116, 140, 165, 190, 215, 240, 260, 276];
  const shaft: Manifold[] = [];
  for (let i = 0; i + 1 < upper.length; i++) {
    const a = X(half(upper[i])), b = X(half(upper[i + 1]));
    shaft.push(M.hull([...square(-a, -a, a, a, Z(upper[i])), ...square(-b, -b, b, b, Z(upper[i + 1]))]));
  }
  let top = M.union(shaft);
  const shaftHoles = windows(() => 0, (zmm) => 2 * X(half(zm(zmm))), 124, 272, -X(half(116)) - 0.5, X(half(116)) + 0.5);
  if (shaftHoles.length) top = top.subtract(M.union(shaftHoles));
  parts.push(top);

  // Decorative arches on the four faces, standing in the plane of the legs' outer faces.
  const a = X(gap(0)), b = Z(40), tx = Math.max(X(5), WALL), tz = Math.max(Z(5), WALL);
  if (a > 2) {
    const ellipse = (rx: number, rz: number) => CS.circle(1, 96).scale([rx, rz]);
    const ring = ellipse(a + tx, b + tz).subtract(ellipse(a, b)).intersect(CS.square([2 * (a + tx), b + tz]).translate([-(a + tx), 0]));
    const depth = Math.max(X(3.5), WALL);
    const plane = X(half(45)) - depth / 2 - 0.05;
    const arch = ring.extrude(depth).rotate([90, 0, 0]).translate([0, plane + depth / 2, 0]);
    for (let k = 0; k < 4; k++) parts.push(arch.rotate([0, 0, 90 * k]));
  }

  // Floors: the first is a ring round the open centre, the others are solid.
  const slab = (outer: number, hole: number, z: number, thick: number) => {
    const o = X(outer), t = Math.max(Z(thick), 0.8);
    let m = M.cube([2 * o, 2 * o, t], true).translate([0, 0, Z(z) + t / 2]);
    const h = X(hole);
    if (2 * h >= GAP) m = m.subtract(M.cube([2 * h, 2 * h, t + 2], true).translate([0, 0, Z(z) + t / 2]));
    return m;
  };
  parts.push(slab(half(57) + 1.5, gap(57), 57, 7));
  parts.push(slab(half(116) + 1.5, 0, 115.7, 5.5));
  parts.push(slab(9.5, 0, 276, 5));

  // Lantern and antenna, never thinner than the nozzle can build.
  const lantern = Z(276) + Math.max(Z(5), 0.8);
  const l0 = Math.max(X(5), WALL / 2), l1 = Math.max(X(3.5), WALL / 2);
  parts.push(M.hull([...square(-l0, -l0, l0, l0, lantern - 0.01), ...square(-l1, -l1, l1, l1, Z(298))]));
  const r0 = Math.max(X(1.4), 0.5), r1 = Math.max(X(0.6), 0.35);
  parts.push(M.cylinder(Z(330) - Z(298), r0, r1, 24).translate([0, 0, Z(298) - 0.01]));

  const footprint = CS.union([0, 1, 2, 3].map((k) =>
    CS.square([X(legWidth(0)), X(legWidth(0))]).translate([X(gap(0)), X(gap(0))]).rotate(90 * k)));
  return { solid: M.union(parts), footprint };
}

export const landmarks: Landmark[] = [
  // The square of the site follows the Champ de Mars: legs to the north, east, south and west.
  { name: "Eiffel Tower", lat: 48.85827, lon: 2.29449, turn: 45, site: 68, height: 330, build: eiffel },
  ...georgia,
];

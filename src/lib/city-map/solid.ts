/**
 * City map plan → printable solids, one per map layer (millimetres, Z up, standing on Z = 0 as printed).
 *
 * The print is designed for the AMS and for as few filament swaps as possible:
 *   0 … 2.0 mm   the frame (plinth), one colour: no swaps;
 *   2.0 … G−0.6  the ground body in the terrain colour, following the relief: no swaps;
 *   G−1.0 … G+0.4 thin skins: water (sunk 0.4 mm), sand, parks (+0.2) and roads (+0.4), 3 layers each;
 *   above        only the buildings (and the markers).
 * G is the ground surface: 3.6 mm plus the exaggerated relief. Swaps happen only in the few skin layers (and, with
 * relief, along the slopes), never in the base. Every solid is a closed manifold; neighbouring layers touch but do
 * not overlap, so the slicer gets one clean part per filament.
 *
 * Runs in the browser preview (worker) and in scripts/city-build.mjs with the same manifold-3d build.
 */
import type { CrossSection, Manifold, ManifoldToplevel } from "manifold-3d";
import { lineGlyphs, referenceText, type FontSet, type Vec2 } from "../maker/text.ts";
import { landmarks } from "./landmarks.ts";
import type { CityPlan, PlanBuilding, PlanLine } from "./source.ts";
import { amsSlots, frameSize, partLayer, project, shapeOutline, type CityLayer, type CitySpec, type MarkerIcon } from "./spec.ts";

export type Vec3 = [number, number, number];
export type MeshData = { positions: Float32Array; triangles: Uint32Array };
export type CityPart = { name: string; layer: CityLayer; mesh: MeshData; min: Vec3; max: Vec3 };
export type SwapProfile = {
  layers: number;
  parts: { name: string; layer: CityLayer; active: Uint8Array }[];
};
export type CityModel = {
  profile: SwapProfile;
  parts: CityPart[];
  size: Vec3;
  /** Filament swaps the print needs (estimated layer by layer) and the layers in all. */
  swaps: number;
  layers: number;
  /** Relief height in mm after exaggeration and the cap. */
  relief: number;
  buildings: number;
  warnings: string[];
};

export const LAYER = 0.2;
export const PLINTH = 2.0;
const GROUND = 3.6;
const SKIN = 0.6;
const SINK = 0.4;
const RELIEF_MAX = 24;
const LIP = 1.6;

/** The relief's sample spacing (mm): coarser in the preview, finer in print. */
export type SolidOptions = { refine: number };
export const previewOptions: SolidOptions = { refine: 3 };
export const printOptions: SolidOptions = { refine: 2 };

/** The 2D icon of a marker, centred on the origin, `size` mm tall. */
function iconRings(icon: MarkerIcon, size: number): Vec2[][] {
  if (icon === "star") {
    const r = size / 2;
    return [Array.from({ length: 10 }, (_, k): Vec2 => {
      const a = Math.PI / 2 + (k * Math.PI) / 5,
        rr = k % 2 ? r * 0.46 : r;
      return [Math.cos(a) * rr, Math.sin(a) * rr - r * 0.08];
    })];
  }
  if (icon === "pin") {
    // A map pin: a round head tapering to a point, with a hole.
    const R = size * 0.32,
      cy = size / 2 - R;
    const outer: Vec2[] = [];
    const a0 = Math.asin(R / (size - R));
    for (let k = 0; k <= 40; k++) {
      const a = -Math.PI / 2 + a0 + ((Math.PI * 2 - 2 * a0) * k) / 40;
      outer.push([Math.cos(a) * R, cy + Math.sin(a) * R]);
    }
    outer.push([0, -size / 2]);
    const hole: Vec2[] = Array.from({ length: 24 }, (_, k): Vec2 => [Math.cos((-k * Math.PI) / 12) * R * 0.42, cy + Math.sin((-k * Math.PI) / 12) * R * 0.42]);
    return [outer, hole];
  }
  const pts: Vec2[] = Array.from({ length: 120 }, (_, k): Vec2 => {
    const a = (k * Math.PI) / 60;
    return [16 * Math.sin(a) ** 3, 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)];
  });
  const k = size / 31;
  return [pts.map(([x, y]): Vec2 => [x * k * 1.02, (y + 2.5) * k]).reverse()];
}

export function citySolids(w: ManifoldToplevel, fonts: FontSet | null, spec: CitySpec, plan: CityPlan, opt: SolidOptions): CityModel {
  const { CrossSection: CS, Manifold: M } = w;
  const warnings: string[] = [];
  const { w: W, h: H } = frameSize(spec);
  const L = spec.size;
  const rings = (list: ArrayLike<number>[]) =>
    list.map((r) => {
      const out: Vec2[] = [];
      for (let i = 0; i + 1 < r.length; i += 2) out.push([r[i], r[i + 1]]);
      return out;
    });
  const shape = CS.evenOdd([shapeOutline(spec)]);

  // ── Relief: ground height G(x, y) from the plan's elevation grid ──
  const { nx, ny, z: dem } = plan.dem;
  let zmin = Infinity,
    zmax = -Infinity;
  for (const v of dem) {
    zmin = Math.min(zmin, v);
    zmax = Math.max(zmax, v);
  }
  // Decimetres → mm: the chosen relief height, but never steeper than twice the true scale.
  const k = zmax > zmin ? Math.min(2 / 10 / plan.scale, Math.min(RELIEF_MAX, spec.relief) / (zmax - zmin)) : 0;
  const flat = !(k > 0) || (zmax - zmin) * k < 0.2;
  const ground = (x: number, y: number) => {
    if (flat) return GROUND;
    const gx = Math.max(0, Math.min(nx - 1e-6, ((x + W / 2) / W) * nx)),
      gy = Math.max(0, Math.min(ny - 1e-6, ((H / 2 - y) / H) * ny));
    const i = Math.floor(gx),
      j = Math.floor(gy),
      a = gx - i,
      b = gy - j;
    const at = (ii: number, jj: number) => dem[jj * (nx + 1) + ii];
    const v = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    return GROUND + (v - zmin) * k;
  };
  type Height = number | ((x: number, y: number) => number);
  const at = (offset: number): Height => (flat ? GROUND + offset : (x, y) => ground(x, y) + offset);
  /** The cross-section as a solid from `bottom` to `top` (numbers or functions of x, y), following the relief. */
  function drape(cs: CrossSection, bottom: Height, top: Height | { rise: number }): Manifold | null {
    if (cs.isEmpty() || !(cs.area() > 1e-4)) return null;
    let m = cs.extrude(1);
    const roof = (base: number, rise: number) => Math.round((base + rise) / LAYER) * LAYER;
    if (flat && typeof top === "object") top = roof(GROUND, top.rise);
    if (typeof bottom === "number" && typeof top === "number") return m.scale([1, 1, top - bottom]).translate([0, 0, bottom]);
    m = m.refineToLength(opt.refine);
    return m.warpBatch((v, n) => {
      // Find the highest terrain under the *clipped* block, including its
      // interior. A hill between footprint corners must not pierce the roof.
      let ceiling = top;
      if (typeof ceiling === "object") {
        let highest = GROUND;
        for (let i = 0; i < n; i++) highest = Math.max(highest, ground(v[3 * i], v[3 * i + 1]));
        ceiling = roof(highest, ceiling.rise);
      }
      for (let i = 0; i < n; i++) {
        const x = v[3 * i],
          y = v[3 * i + 1],
          t = v[3 * i + 2];
        const zb = typeof bottom === "number" ? bottom : bottom(x, y),
          zt = typeof ceiling === "number" ? ceiling : ceiling(x, y);
        v[3 * i + 2] = zb + (zt - zb) * t;
      }
    });
  }

  // ── Markers: raised icons; buildings around them make room ──
  const iconSize = Math.max(6, Math.min(12, L * 0.065));
  const markerFrame = shape.offset(-0.8, "Round");
  const markers = spec.markers.map((m) => {
    const [x, y] = project(spec, m.lat, m.lon);
    const icon = CS.evenOdd(rings(iconRings(m.icon, iconSize).map((r) => r.flat()))).translate([x, y]);
    const visible = icon.intersect(markerFrame);
    if (visible.area() + 0.01 < icon.area()) warnings.push("marker");
    return visible;
  }).filter((m) => !m.isEmpty());
  const markerCS = markers.length ? CS.union(markers) : null;
  const clearance = markerCS ? markerCS.offset(1.4, "Round", 2, 24) : null;

  // ── Ground classes as exact outlines: roads over water over parks over sand, never overlapping ──
  const none = CS.square(0);
  const areas = (list: number[][][]) => (list.length ? CS.union(list.map((p) => CS.evenOdd(rings(p)))) : none);
  /** Polylines drawn `w` mm wide with round ends and joins. */
  const strokes = (lines: PlanLine[]) => {
    const polys: Vec2[][] = [];
    for (const { p, w: width } of lines) {
      const r = width / 2,
        m = p.length / 2;
      // Round joins faceted no further than 0.01 mm from the true circle.
      const n = Math.max(8, Math.min(48, Math.ceil(Math.PI / Math.acos(1 - Math.min(0.01, r / 2) / r))));
      for (let i = 0; i < m; i++) {
        const x = p[2 * i],
          y = p[2 * i + 1];
        polys.push(Array.from({ length: n }, (_, k): Vec2 => [x + r * Math.cos((2 * Math.PI * k) / n), y + r * Math.sin((2 * Math.PI * k) / n)]));
        if (i + 1 === m) continue;
        const dx = p[2 * i + 2] - x,
          dy = p[2 * i + 3] - y,
          len = Math.hypot(dx, dy);
        if (!(len > 1e-9)) continue;
        const sx = (-dy / len) * r,
          sy = (dx / len) * r;
        polys.push([[x - sx, y - sy], [x + dx - sx, y + dy - sy], [x + dx + sx, y + dy + sy], [x + sx, y + sy]]);
      }
    }
    // Counter-clockwise pieces: the constructor's positive fill rule unites them.
    return polys.length ? new CS(polys) : none;
  };
  // A 0.4 mm nozzle cannot draw slivers: narrow bits of water, parks and sand fall back to the terrain colour.
  const open = (cs: CrossSection) => (cs.isEmpty() ? cs : cs.offset(-0.2, "Miter", 2).offset(0.2, "Miter", 2).intersect(cs));
  const roadArea = strokes(plan.roads).simplify(0.005).intersect(shape);
  const wet = areas(plan.water).add(strokes(plan.waterLines)).simplify(0.005);
  const park = areas(plan.green);
  const waterArea = open(wet.subtract(roadArea).intersect(shape));
  const parkArea = open(park.subtract(wet).subtract(roadArea).intersect(shape));
  const sandArea = open(areas(plan.sand).subtract(park).subtract(wet).subtract(roadArea).intersect(shape));

  // ── Buildings and their roofs ──
  /** The smallest rectangle around a footprint: centre, the direction of its long side (degrees), half-lengths. */
  const frameOf = (cs: CrossSection) => {
    const pts = cs.toPolygons().flat();
    // Monotone chain hull, then the hull edge that gives the smallest rectangle.
    const sorted = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const cross = (o: Vec2, a: Vec2, c: Vec2) => (a[0] - o[0]) * (c[1] - o[1]) - (a[1] - o[1]) * (c[0] - o[0]);
    const hull: Vec2[] = [];
    for (const pass of [sorted, [...sorted].reverse()]) {
      const start = hull.length;
      for (const p of pass) {
        while (hull.length >= start + 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
        hull.push(p);
      }
      hull.pop();
    }
    let best = { area: Infinity, cx: 0, cy: 0, angle: 0, a: 0, c: 0 };
    for (let i = 0; i < hull.length; i++) {
      const [px, py] = hull[i],
        [qx, qy] = hull[(i + 1) % hull.length];
      const len = Math.hypot(qx - px, qy - py);
      if (len < 1e-9) continue;
      const ux = (qx - px) / len,
        uy = (qy - py) / len;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [x, y] of hull) {
        const u = x * ux + y * uy,
          v = y * ux - x * uy;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      }
      const area = (u1 - u0) * (v1 - v0);
      if (area >= best.area) continue;
      const mu = (u0 + u1) / 2,
        mv = (v0 + v1) / 2;
      const long = u1 - u0 >= v1 - v0;
      const angle = (Math.atan2(uy, ux) * 180) / Math.PI + (long ? 0 : 90);
      best = { area, cx: mu * ux - mv * uy, cy: mu * uy + mv * ux, angle, a: Math.max(u1 - u0, v1 - v0) / 2, c: Math.min(u1 - u0, v1 - v0) / 2 };
    }
    return best;
  };
  /**
   * A building's block: walls to its height (the same scale and soft cap as always), with its mapped roof cut out of
   * the top. Every roof narrows upwards inside the walls, so the buildings still print without supports.
   */
  function building(cs: CrossSection, h: number, b: PlanBuilding): Manifold | null {
    // A hard clamp turned close-up towers into one flat skyline. Preserve
    // scale through 25 mm, then smoothly approach the 45 mm print limit.
    const rise = Math.max(0.8, h * scaleH);
    const top = rise <= 25 ? rise : 45 - 400 / (rise - 5);
    const walls = drape(cs, at(-SKIN), { rise: top });
    if (!walls || !b.r) return walls;
    const fr = frameOf(cs);
    // Roofs need room to show: a footprint about a nozzle line wide, mostly filling its rectangle (not an L or a ring).
    if (fr.c < 0.6 || cs.area() < 0.55 * fr.area) return walls;
    // The roof's frame: u along the ridge, v across it. A single slope runs down towards +v: to the bearing it faces
    // (clockwise from north), or across the building.
    const turn = b.r === "s" ? (b.rd !== undefined ? -b.rd : fr.angle) : fr.angle + (b.ro === 1 ? 90 : 0);
    const { cx, cy, a, c } = frameAlong(cs, turn);
    // Mapped roof height, or a typical one for the shape (about 40° pitched roofs, round domes).
    const typical = { g: 0.8, h: 0.8, m: 0.7, p: 1.2, d: 1, o: 1.6, r: 1, s: 0.5 }[b.r] * Math.min(a, c) * (top / rise) * spec.heights;
    const box = walls.boundingBox();
    const zTop = box.max[2],
      zLow = box.min[2] - 1;
    const roof = Math.min(b.rh ? (b.rh * scaleH * top) / rise : typical, zTop - zLow - 1.6);
    if (roof < 3 * LAYER) return walls;
    const z0 = zTop - roof,
      m = 0.5;
    const rect = (u: number, v: number, z: number): Vec3[] => [[-u, -v, z], [u, -v, z], [u, v, z], [-u, v, z]];
    let env: Manifold;
    if (b.r === "d" || b.r === "o" || b.r === "r") {
      const below = M.cube([2 * (a + m), 2 * (c + m), z0 - zLow], true).translate([0, 0, (z0 + zLow) / 2]);
      const segments = Math.max(16, Math.min(48, Math.round((2 * Math.PI * Math.max(a, c)) / 0.35)));
      let cap: Manifold;
      if (b.r === "r") cap = M.cylinder(2 * (a + m), 1, 1, segments, true).rotate([0, 90, 0]).scale([1, c, roof]);
      else if (b.r === "d") cap = M.sphere(1, segments).scale([a, c, roof]);
      // Onion: a bulb no wider than the drum (no overhang beyond the walls) under a pointed tip.
      else cap = M.sphere(1, segments).scale([a, c, roof * 0.62]).add(M.cylinder(roof * 0.6, Math.min(a, c) * 0.5, 0.05, segments).translate([0, 0, roof * 0.4]));
      env = below.add(cap.translate([0, 0, z0]));
    } else {
      const base = rect(a + m, c + m, zLow);
      const eaves = rect(a, c, z0);
      const top3: Vec3[] =
        b.r === "g" ? [[-(a + m), 0, zTop], [a + m, 0, zTop]]
        : b.r === "h" ? [[-Math.max(0.01, a - c), 0, zTop], [Math.max(0.01, a - c), 0, zTop]]
        : b.r === "m" ? rect(Math.max(0.01, a - 0.45 * c), 0.55 * c, zTop)
        : b.r === "p" ? [[0, 0, zTop]]
        : [[-(a + m), -c, zTop], [a + m, -c, zTop]];
      env = M.hull(b.r === "s" ? [...base, [-(a + m), c, z0], [a + m, c, z0], ...top3] : [...base, ...eaves, ...top3]);
    }
    const cut = walls.intersect(env.rotate([0, 0, turn]).translate([cx, cy, 0]));
    return cut.isEmpty() ? walls : cut;
  }
  /** The footprint's extent in a frame turned by `turn` degrees: centre and half-lengths along and across. */
  const frameAlong = (cs: CrossSection, turn: number) => {
    const ux = Math.cos((turn * Math.PI) / 180),
      uy = Math.sin((turn * Math.PI) / 180);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const poly of cs.toPolygons())
      for (const [x, y] of poly) {
        const u = x * ux + y * uy,
          v = y * ux - x * uy;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      }
    const mu = (u0 + u1) / 2,
      mv = (v0 + v1) / 2;
    return { cx: mu * ux - mv * uy, cy: mu * uy + mv * ux, a: (u1 - u0) / 2, c: (v1 - v0) / 2 };
  };

  // ── Buildings ──
  // Conservative box test for the convex frames. Only edge footprints
  // and the concave heart need a polygon intersection in the WASM kernel.
  const insideBox = (x: number, y: number) => {
    if (spec.shape === "heart" || spec.outline) return false;
    if (spec.shape === "circle") return Math.hypot(x, y) <= W / 2 - 0.4;
    if (spec.shape === "hexagon") return y <= H / 2 - 0.4 && x + y / Math.sqrt(3) <= W / 2 - 0.4;
    return x <= W / 2 - 0.3 && y <= H / 2 - 0.3;
  };
  const clearBox = clearance?.bounds();
  const inset = shape.offset(-0.3, "Round");
  const footprints: CrossSection[] = [];
  const blocks: Manifold[] = [];
  const scaleH = spec.heights / plan.scale;
  // Landmarks on the map replace the buildings of their square site.
  const sites = landmarks.flatMap((lm) => {
    const [x, y] = project(spec, lm.lat, lm.lon);
    const r = lm.site / plan.scale;
    if (Math.abs(x) > W / 2 + r || Math.abs(y) > H / 2 + r) return [];
    const a = (lm.turn * Math.PI) / 180;
    return [{ lm, x, y, r, cos: Math.cos(a), sin: Math.sin(a) }];
  });
  const onSite = (px: number, py: number) =>
    sites.some((t) => {
      const dx = px - t.x, dy = py - t.y;
      return !t.lm.keep && Math.abs(dx * t.cos + dy * t.sin) <= t.r && Math.abs(dy * t.cos - dx * t.sin) <= t.r;
    });
  // Footprints first: a part standing on others and an outline around parts both look at their neighbours.
  type Footprint = { b: PlanBuilding; cs: CrossSection; box: [number, number, number, number] };
  const prepared: Footprint[] = [];
  for (const b of plan.buildings) {
    const pts = b.p[0];
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      x0 = Math.min(x0, pts[i]);
      x1 = Math.max(x1, pts[i]);
      y0 = Math.min(y0, pts[i + 1]);
      y1 = Math.max(y1, pts[i + 1]);
    }
    if (x1 - x0 < 0.4 || y1 - y0 < 0.4) continue;
    if (sites.length && onSite((x0 + x1) / 2, (y0 + y1) / 2)) continue;
    let cs = CS.evenOdd(rings(b.p));
    if (!insideBox(Math.max(-x0, x1), Math.max(-y0, y1))) cs = cs.intersect(inset);
    if (clearance && clearBox && x1 > clearBox.min[0] && x0 < clearBox.max[0] && y1 > clearBox.min[1] && y0 < clearBox.max[1])
      cs = cs.subtract(clearance);
    // Keep buildings a nozzle can draw: at least 0.4 mm wide and 0.3 mm² in area.
    cs = cs.offset(-0.2, "Miter", 2).offset(0.2, "Miter", 2);
    if (cs.isEmpty() || cs.area() < 0.3) continue;
    prepared.push({ b, cs, box: [x0, y0, x1, y1] });
  }
  const overlaps = (a: Footprint["box"], c: Footprint["box"]) => a[0] < c[2] && c[0] < a[2] && a[1] < c[3] && c[1] < a[3];
  const pieces = prepared.filter((f) => f.b.k === 1);
  const partArea = pieces.length && prepared.some((f) => f.b.k === 2) ? CS.union(pieces.map((f) => f.cs)) : null;
  for (const f of prepared) {
    const { b } = f;
    let cs = f.cs,
      h = b.h;
    if (b.k === 2) {
      // An outline whose parts carry the shape prints only where no part stands, as high as the lowest part beside it.
      if (partArea) {
        cs = cs.subtract(partArea).offset(-0.35, "Miter", 2).offset(0.35, "Miter", 2);
        if (cs.isEmpty() || cs.area() < 0.3) continue;
        for (const o of pieces) if (overlaps(o.box, f.box)) h = Math.min(h, o.b.h);
      }
    } else if ((b.b ?? 0) > 2) {
      // Raised (a bridge, a canopy, an upper storey): printed down to the ground where something stands under at
      // least half of it, otherwise left out (it would print as a wall across the street).
      const under = prepared.filter((o) => o !== f && o.b.h >= b.b! - 1 && overlaps(o.box, f.box)).map((o) => o.cs);
      if (!under.length || cs.intersect(CS.union(under)).area() < 0.5 * cs.area()) continue;
    }
    const block = building(cs, h, b);
    if (!block) continue;
    footprints.push(cs);
    blocks.push(block);
  }
  for (const t of sites) {
    // True footprint; the height follows the building exaggeration down to true scale, then the whole model
    // shrinks, so that a landmark never towers more than about half the frame above the map.
    const cap = Math.min(110, 0.55 * L);
    let s = 1 / plan.scale,
      v = s * spec.heights;
    if (t.lm.height * v > cap) v = Math.max(s, cap / t.lm.height);
    if (t.lm.height * v > cap) s = v = cap / t.lm.height;
    // The ground under the model relative to its centre: walls follow it; a compact model reaches down to its lowest
    // point, so that it never floats on a slope.
    const z0 = flat ? GROUND : ground(t.x, t.y);
    const lift = (x: number, y: number) => (flat ? 0 : ground(t.x + x * t.cos - y * t.sin, t.y + x * t.sin + y * t.cos) - z0);
    let low = 0;
    if (!flat && !t.lm.keep) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) low = Math.min(low, lift((i * t.r) / 3, (j * t.r) / 3));
    const { solid: model, footprint } = t.lm.build(w, s, v, SKIN - low, lift);
    let placed = model.rotate([0, 0, t.lm.turn]).translate([t.x, t.y, z0]);
    let base = footprint.rotate(t.lm.turn).translate([t.x, t.y]);
    if (!insideBox(Math.abs(t.x) + t.r * Math.SQRT2, Math.abs(t.y) + t.r * Math.SQRT2)) {
      placed = placed.intersect(inset.extrude(400).translate([0, 0, -1]));
      base = base.intersect(inset);
    }
    if (placed.isEmpty()) continue;
    footprints.push(base);
    blocks.push(placed);
  }
  const built = footprints.length ? CS.union(footprints) : CS.square(0);
  const solid = markerCS ? built.add(markerCS) : built;

  const water = waterArea.subtract(solid);
  const sand = sandArea.subtract(solid);
  const green = parkArea.subtract(solid);
  const roads = roadArea.subtract(solid);
  const covered = CS.union([water, sand, green, roads, solid]);
  const bare = shape.subtract(covered);

  // ── Frame, and the text on a ledge along the map's edge ──
  let plinth = shape.offset(LIP, "Round", 2, 48);
  let text: CrossSection | null = null;
  const lines = [spec.title, spec.subtitle].filter(Boolean);
  if (lines.length && fonts) {
    const edge = edgeText(w, fonts, spec, shape, lines);
    if (edge) {
      if (edge.small) warnings.push("text");
      text = edge.text;
      // The ledge grows out of the frame's lip with soft inside corners.
      plinth = plinth.add(edge.ledge).offset(1.2, "Round", 2, 24).offset(-1.2, "Round", 2, 24);
    }
  }

  // ── Solids ──
  const parts: CityPart[] = [];
  const add = (name: string, layer: CityLayer, m: Manifold | null) => {
    if (!m || m.isEmpty() || !(m.volume() > 1e-3)) return;
    if (m.status() !== "NoError") throw Error("geometry");
    const mesh = m.getMesh();
    const n = mesh.vertProperties.length / mesh.numProp;
    const positions = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) positions[i * 3 + a] = mesh.vertProperties[i * mesh.numProp + a];
    const b = m.boundingBox();
    parts.push({ name, layer, mesh: { positions, triangles: new Uint32Array(mesh.triVerts) }, min: b.min as Vec3, max: b.max as Vec3 });
  };
  add("Frame", "frame", plinth.extrude(PLINTH));
  add("Ground", "terrain", drape(shape.subtract(water), PLINTH, at(-SKIN)));
  add("Ground under water", "terrain", drape(water, PLINTH, at(-SKIN - SINK)));
  add("Terrain", "terrain", drape(bare, at(-SKIN), at(0)));
  add("Water", "water", drape(water, at(-SKIN - SINK), at(-SINK)));
  add("Sand", "sand", drape(sand, at(-SKIN), at(0)));
  add("Green areas", "green", drape(green, at(-SKIN), at(0.2)));
  add("Roads", "roads", drape(roads, at(-SKIN), at(0.4)));
  if (blocks.length) add("Buildings", "buildings", M.union(blocks));
  if (markerCS) {
    const tops = markers.map((m) => {
      const b = m.bounds();
      let top = GROUND;
      if (!flat)
        for (let i = 0; i <= 4; i++)
          for (let j = 0; j <= 4; j++) top = Math.max(top, ground(b.min[0] + ((b.max[0] - b.min[0]) * i) / 4, b.min[1] + ((b.max[1] - b.min[1]) * j) / 4));
      return drape(m, at(-SKIN), Math.ceil((top + 1.6) / LAYER) * LAYER);
    });
    add("Markers", "markers", M.union(tops.filter((m): m is Manifold => !!m)));
  }
  if (text) add("Text", "markers", text.extrude(0.8).translate([0, 0, PLINTH]));

  // ── Totals ──
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (const p of parts)
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], p.min[a]);
      max[a] = Math.max(max[a], p.max[a]);
    }
  const size = [0, 1, 2].map((a) => Math.round((max[a] - min[a]) * 10) / 10) as Vec3;
  const profile = swapProfile(parts);
  const { swaps, layers } = profileSwaps(profile, spec.colors);
  if (Math.max(size[0], size[1]) > 250) throw Error("large");
  return {
    parts,
    profile,
    size,
    swaps,
    layers,
    relief: flat ? 0 : Math.round((zmax - zmin) * k * 10) / 10,
    buildings: blocks.length,
    warnings,
  };
}

type PrintablePart = Pick<CityPart, "name" | "layer" | "mesh">;

/** Record occupied layers once per closed part before pruning faces for display. */
export function swapProfile(parts: PrintablePart[]): SwapProfile {
  let top = 0;
  for (const p of parts) for (let i = 2; i < p.mesh.positions.length; i += 3) top = Math.max(top, p.mesh.positions[i]);
  const layers = Math.ceil(top / LAYER - 1e-6);
  // Count intervals rather than visiting every layer spanned by every
  // triangle. A tall wall costs the same as a single-layer triangle.
  const delta = new Int32Array(layers + 1);
  const occupancy = parts.map((p) => {
    delta.fill(0);
    const v = p.mesh.positions,
      t = p.mesh.triangles;
    for (let i = 0; i < t.length; i += 3) {
      const a = v[t[i] * 3 + 2],
        b = v[t[i + 1] * 3 + 2],
        c = v[t[i + 2] * 3 + 2];
      const lo = Math.floor(Math.min(a, b, c) / LAYER + 1e-6),
        hi = Math.ceil(Math.max(a, b, c) / LAYER - 1e-6);
      if (hi > lo) {
        delta[lo]++;
        delta[hi]--;
      }
    }
    const active = new Uint8Array(layers);
    let count = 0;
    for (let l = 0; l < layers; l++) {
      count += delta[l];
      if (count > 0) active[l] = 1;
    }
    return { name: p.name, layer: p.layer, active };
  });
  return { layers, parts: occupancy };
}

/** Recolouring needs only the compact occupancy profile, never the meshes. */
export function profileSwaps({ layers, parts }: SwapProfile, colors: CitySpec["colors"]) {
  const slots = amsSlots(colors);
  const present = slots.map(() => new Uint8Array(layers));
  for (const p of parts) {
    const mark = present[slots.indexOf(colors[partLayer(p, colors)])];
    for (let l = 0; l < layers; l++) mark[l] |= p.active[l];
  }
  // Start a layer with the filament already loaded when possible.
  let swaps = 0,
    last = -1;
  for (let l = 0; l < layers; l++) {
    const here = present.map((m, i) => (m[l] ? i : -1)).filter((i) => i >= 0);
    if (!here.length) continue;
    swaps += here.length - (here.includes(last) || last < 0 ? 1 : 0);
    last = here.length === 1 ? here[0] : (here.find((i) => i !== last) ?? here[0]);
  }
  return { swaps, layers };
}

export function swapCount(parts: PrintablePart[], colors: CitySpec["colors"]) {
  return profileSwaps(swapProfile(parts), colors);
}

// ── Text along the edge ──
// The lines follow the map's outline just outside it, letters upright towards the map, read from the front (south):
// a straight row under a square, rectangle or hexagon, an arc under a circle, and a V under a heart (the first line
// down its left side to the tip, the second up its right side). They stand on a narrow ledge of the frame.
const GAP = 0.9; // from the map's edge to the top of the first line
const LINE_GAP = 1.1;
const MARGIN = 1.6; // ledge beyond the last line

type Path = { at: (s: number) => [number, number, number, number] }; // x, y, inward normal
/** A closed counter-clockwise ring as a path by arc length, with smoothly turning normals, and its bottom-centre. */
function ringPath(ring: Vec2[]) {
  const n = ring.length;
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const a = ring[i],
      b = ring[(i + 1) % n];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const total = cum[n];
  const seg = (i: number) => {
    const a = ring[i % n],
      b = ring[(i + 1) % n];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  const vn = ring.map((_, i) => {
    const p = seg(i + n - 1),
      q = seg(i);
    const l = Math.hypot(p[0] + q[0], p[1] + q[1]) || 1;
    return [(p[0] + q[0]) / l, (p[1] + q[1]) / l];
  });
  const at = (s: number): [number, number, number, number] => {
    s = ((s % total) + total) % total;
    let lo = 0,
      hi = n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid;
      else hi = mid;
    }
    const f = (s - cum[lo]) / Math.max(1e-9, cum[lo + 1] - cum[lo]);
    const a = ring[lo],
      b = ring[(lo + 1) % n],
      na = vn[lo],
      nb = vn[(lo + 1) % n];
    const nx = na[0] * (1 - f) + nb[0] * f,
      ny = na[1] * (1 - f) + nb[1] * f,
      l = Math.hypot(nx, ny) || 1;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, nx / l, ny / l];
  };
  // Where the ring crosses x = 0 lowest: the middle of the bottom (a heart's tip).
  let s0 = 0,
    best = Infinity;
  for (let i = 0; i < n; i++) {
    const a = ring[i],
      b = ring[(i + 1) % n];
    if ((a[0] <= 0 && b[0] > 0) || (a[0] > 0 && b[0] <= 0)) {
      const f = a[0] === b[0] ? 0 : -a[0] / (b[0] - a[0]);
      const y = a[1] + (b[1] - a[1]) * f;
      if (y < best) {
        best = y;
        s0 = cum[i] + f * (cum[i + 1] - cum[i]);
      }
    }
  }
  return { at, total, s0 };
}

type Run = { glyphs: Vec2[][][]; width: number; top: number; bottom: number };
/** One line of text, baseline at y = 0 from x = 0; `height` spans the script's tallest and deepest letters. */
function textRun(fonts: FontSet, font: CitySpec["font"], str: string, height: number): Run | null {
  const fam = fonts[font === "script" && /[Ⴀ-ჿᲐ-Ჿ]/.test(str) ? "serif" : font];
  let lo = Infinity,
    hi = -Infinity;
  for (const g of lineGlyphs(fam, referenceText(str), 100).glyphs)
    for (const c of g.contours)
      for (const [, y] of c) {
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
  if (!(hi > lo)) return null;
  const em = (100 * height) / (hi - lo);
  const { glyphs, width } = lineGlyphs(fam, str, em, em * 0.03);
  const list = glyphs.filter((g) => g.contours.length).map((g) => g.contours);
  return list.length ? { glyphs: list, width, top: (hi * em) / 100, bottom: (lo * em) / 100 } : null;
}
const scaleRun = (r: Run, k: number): Run => ({
  glyphs: r.glyphs.map((g) => g.map((c) => c.map(([x, y]): Vec2 => [x * k, y * k]))),
  width: r.width * k,
  top: r.top * k,
  bottom: r.bottom * k,
});

function edgeText(w: ManifoldToplevel, fonts: FontSet, spec: CitySpec, shape: CrossSection, lines: string[]) {
  const { CrossSection: CS } = w;
  const { w: W, h: H } = frameSize(spec);
  const L = spec.size;
  const heart = spec.shape === "heart";
  // A heart with one line splits it at the space nearest its middle, one half for each side of the V.
  let rows = lines;
  if (heart && lines.length === 1) {
    const t = lines[0],
      spaces = [...t].map((c, i) => (c === " " ? i : -1)).filter((i) => i > 0);
    if (spaces.length) {
      const cut = spaces.reduce((a, b) => (Math.abs(b - t.length / 2) < Math.abs(a - t.length / 2) ? b : a));
      rows = [t.slice(0, cut).trim(), t.slice(cut + 1).trim()];
    }
  }
  const h1 = Math.max(3.4, Math.min(6.2, L * 0.034));
  const sizes = rows.map((_, i) => (i && !(heart && lines.length === 1) ? Math.max(2.8, h1 * 0.68) : h1));
  const mins = sizes.map((h, i) => (i ? Math.min(h, 2.6) : Math.min(h, 3.0)));
  let runs = rows.map((r, i) => textRun(fonts, spec.font, r, sizes[i]));
  if (runs.some((r) => !r)) runs = runs.filter(Boolean);
  if (!runs.length) return null;

  const ring = (d: number) => {
    const polys = shape.offset(d, "Round", 2, 96).toPolygons();
    let ringPts = polys[0];
    let area = 0;
    for (const p of polys) {
      let a = 0;
      for (let i = 0; i < p.length; i++) {
        const [x0, y0] = p[i],
          [x1, y1] = p[(i + 1) % p.length];
        a += x0 * y1 - x1 * y0;
      }
      if (Math.abs(a) > Math.abs(area)) {
        area = a;
        ringPts = p;
      }
    }
    const pts = ringPts.map((v): Vec2 => [v[0], v[1]]);
    return area < 0 ? pts.reverse() : pts;
  };

  // The baseline path of the first line: the outline moved out so the letters' tops keep GAP from the map.
  let path: Path,
    s0 = 0;
  const fit: number[] = [];
  const top0 = Math.max(...runs.map((r) => r!.top));
  const dP = GAP + (heart ? top0 : runs[0]!.top);
  if (spec.shape === "circle" || heart) {
    const rp = ringPath(ring(dP));
    path = rp;
    s0 = rp.s0;
    if (heart) {
      // Each side of the V runs from the tip until the outline turns 65° away from it.
      const g = dP * 1.25 + 1.2;
      const tangent = (s: number) => {
        const [, , nx, ny] = rp.at(s);
        return Math.atan2(-nx, ny);
      };
      const a0 = tangent(s0 + g + 1);
      let run = 0;
      for (let s = s0 + g; s < s0 + rp.total / 2; s += 0.5) {
        let d = tangent(s) - a0;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        if (Math.abs(d) > (65 * Math.PI) / 180) break;
        run = s - (s0 + g);
      }
      fit.push(run - 1, run - 1);
    } else fit.push(rp.total * 0.42, rp.total * 0.42);
  } else {
    const y0 = -H / 2 - dP;
    path = { at: (s) => [s, y0, 0, 1] };
    if (spec.outline) {
      // Keep the label attached even when the southern tip sits far from the centre.
      const south = shapeOutline(spec).reduce((a,b) => b[1] < a[1] ? b : a);
      s0 = south[0];
    }
    const edge = spec.shape === "hexagon" ? W / 2 : W;
    fit.push(edge - 6, edge - 6);
  }
  // Too long for its side: smaller letters, down to a readable minimum (beyond that the row runs on).
  let small = false;
  runs = runs.map((r, i) => {
    const k = Math.max(mins[i] / sizes[i], Math.min(1, fit[i] / r!.width));
    if (sizes[i] * k < 2.6) small = true;
    return k < 1 ? scaleRun(r!, k) : r;
  });

  type Placed = { run: Run; s: number; y: number };
  const placed: Placed[] = [];
  if (heart) {
    const g = dP * 1.25 + 1.2;
    const [a, b] = runs as Run[];
    placed.push({ run: a, s: s0 - g - a.width, y: dP - GAP - a.top });
    if (b) placed.push({ run: b, s: s0 + g, y: dP - GAP - b.top });
  } else {
    let y = 0;
    for (const [i, r] of (runs as Run[]).entries()) {
      y = i ? y + (runs[i - 1] as Run).bottom - LINE_GAP - r.top : dP - GAP - r.top;
      placed.push({ run: r, s: s0 - r.width / 2, y });
    }
  }
  const refine = (c: Vec2[]) => {
    const out: Vec2[] = [];
    for (let i = 0; i < c.length; i++) {
      const a = c[i],
        b = c[(i + 1) % c.length];
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
      for (let k = 0; k < steps; k++) out.push([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
    }
    return out;
  };
  const glyphs: CrossSection[] = [];
  for (const { run, s, y } of placed)
    for (const g of run.glyphs)
      glyphs.push(
        CS.evenOdd(
          g.map((c) =>
            refine(c).map(([gx, gy]): Vec2 => {
              const [px, py, nx, ny] = path.at(s + gx);
              return [px + nx * (gy + y), py + ny * (gy + y)];
            }),
          ),
        ),
      );
  const text = CS.union(glyphs).offset(0.08, "Round", 2, 12).subtract(shape.offset(0.4, "Round", 2, 48));

  // The ledge: a band from the frame's lip to just beyond the last line, over the rows' length, with round ends.
  const pad = 2.4;
  const sa = Math.min(...placed.map((p) => p.s)) - pad,
    sb = Math.max(...placed.map((p) => p.s + p.run.width)) + pad;
  const yIn = dP + (spec.outline ? 1.2 : -0.4),
    yOut = Math.min(...placed.map((p) => p.y + p.run.bottom)) - MARGIN;
  const outer: Vec2[] = [],
    inner: Vec2[] = [];
  const n = Math.max(2, Math.ceil((sb - sa) / 0.6));
  for (let i = 0; i <= n; i++) {
    const [px, py, nx, ny] = path.at(sa + ((sb - sa) * i) / n);
    outer.push([px + nx * yOut, py + ny * yOut]);
    inner.push([px + nx * yIn, py + ny * yIn]);
  }
  const ledge = new CS([[...outer, ...inner.reverse()]]).offset(-1.4, "Round", 2, 24).offset(1.4, "Round", 2, 24);
  return { text, ledge, small };
}

/** Binary STL of a part (millimetres). */
export function cityStl(p: Pick<CityPart, "name" | "mesh">) {
  const { positions: v, triangles: t } = p.mesh;
  const count = t.length / 3;
  const out = new Uint8Array(84 + count * 50);
  const d = new DataView(out.buffer);
  out.set(new TextEncoder().encode(("PIJILO City Map / " + p.name).slice(0, 80)));
  d.setUint32(80, count, true);
  let o = 84;
  for (let i = 0; i < count; i++) {
    const a = t[3 * i] * 3,
      b = t[3 * i + 1] * 3,
      c = t[3 * i + 2] * 3;
    const ux = v[b] - v[a],
      uy = v[b + 1] - v[a + 1],
      uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a],
      wy = v[c + 1] - v[a + 1],
      wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy,
      ny = uz * wx - ux * wz,
      nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1;
    for (const x of [nx / l, ny / l, nz / l, v[a], v[a + 1], v[a + 2], v[b], v[b + 1], v[b + 2], v[c], v[c + 1], v[c + 2]]) {
      d.setFloat32(o, x, true);
      o += 4;
    }
    o += 2;
  }
  return out;
}

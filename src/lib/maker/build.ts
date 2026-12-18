/**
 * PIJILO Maker geometry: spec → printable solids, in millimetres, Z up, everything standing on Z = 0.
 *
 * Runs in the browser (preview) and in scripts/maker-build.mjs (print files) with the same manifold-3d build and the
 * same fonts, so the order is exactly what the customer saw. Manifold guarantees closed, manifold solids.
 * Two-colour pieces change filament at a layer height (base colour below, raised colour above); the P2S's AMS does
 * the swap, as in the Filament Painting projects. Heights are multiples of the 0.2 mm layer.
 *
 * The WebAssembly instance is short-lived on purpose (a fresh one per build in the browser, a process per job on
 * the server), so intermediate objects are not freed one by one.
 */
import type { CrossSection, Manifold, ManifoldToplevel } from "manifold-3d";
import { lineGlyphs, referenceText, toMtavruli, type FontKey, type FontSet, type Vec2 } from "./text.ts";
import { filaments, type MakerSpec, type OrnamentSpec, type KeychainSpec, type TopperSpec, type PuzzleSpec, type DuoSpec, type VoiceSpec } from "./spec.ts";
import { albumBody, leaf, pitch, photoX, photoZ, tileZ } from "./album.ts";
import { caseBoard, pivot } from "./case-book.ts";
import { barrel, hingeOffset } from "./book.ts";
import type { AlbumSpec } from "./spec.ts";
import { qrMatrix } from "./qr.ts";

export type Vec3 = [number, number, number];
export type MeshData = { positions: Float32Array; triangles: Uint32Array };
/**
 * One printed object, lying on Z = 0 as it is printed. `group` = one print plate / 3MF; `filament` is 1-based into
 * `colors`; `at` moves it for the assembled preview (a puzzle letter in its pocket, the stand beside the plaque).
 */
export type MakerPart = { name: string; group: string; filament: number; mesh: MeshData; min: Vec3; max: Vec3; at?: Vec3 };
export type MakerModel = {
  parts: MakerPart[];
  /** Filament changes by height: from `z` up, print with `filament`. */
  changes: { z: number; filament: number }[];
  colors: string[];
  size: Vec3;
  warnings: string[];
  facts: Record<string, number | string>;
  supports: boolean;
};

export const LAYER = 0.2;
const BASE = 2.4;
const RAISE = 1.2;

export function buildMaker(w: ManifoldToplevel, fonts: FontSet, spec: MakerSpec, opt: { qr?: string } = {}): MakerModel {
  const { CrossSection: CS, Manifold: M } = w;
  const warnings: string[] = [];

  // ── 2D helpers ──
  const circle = (r: number) => CS.circle(r, Math.max(24, Math.min(120, Math.round(r * 7))));
  const rrect = (wd: number, ht: number, r: number) =>
    r <= 0.01 ? CS.square([wd, ht], true) : CS.square([Math.max(0.02, wd - 2 * r), Math.max(0.02, ht - 2 * r)], true).offset(r, "Round", 2, 48);
  const stadium = (wd: number, ht: number) => {
    const r = wd / 2;
    if (ht <= wd + 0.01) return circle(r);
    return CS.hull([circle(r).translate([0, ht / 2 - r]), circle(r).translate([0, -(ht / 2 - r)])]);
  };
  const polygon = (pts: Vec2[]) => CS.evenOdd([pts]);
  const box = (s: CrossSection) => {
    const b = s.bounds();
    return { x0: b.min[0], y0: b.min[1], x1: b.max[0], y1: b.max[1], w: b.max[0] - b.min[0], h: b.max[1] - b.min[1], cx: (b.min[0] + b.max[0]) / 2, cy: (b.min[1] + b.max[1]) / 2 };
  };
  const round = (s: CrossSection, r: number) => s.offset(-r, "Round", 2, 32).offset(r, "Round", 2, 32);
  const fam = (k: FontKey) => fonts[k];

  /** One line of text, baseline y = 0. Height is measured on the script's reference letters. */
  function textLine(str: string, key: FontKey, height: number, capitals = false) {
    const value = capitals ? toMtavruli(str) : str;
    // Georgian in the script style is set in the serif family: its Georgian face has no digits, and the italic Latin
    // face's old-style "3" beside Georgian letters reads as "ვ".
    const list = fam(key === "script" && /[\u10A0-\u10FF\u1C90-\u1CBF]/.test(value) ? "serif" : key);
    const ref = lineGlyphs(list, referenceText(value), 100);
    const refShape = CS.union(ref.glyphs.map((g) => CS.evenOdd(g.contours)));
    const rb = box(refShape);
    const em = (100 * height) / Math.max(1, rb.h);
    const { glyphs, width } = lineGlyphs(list, value, em, em * 0.02);
    const shapes = glyphs.filter((g) => g.contours.length).map((g) => CS.evenOdd(g.contours));
    if (!shapes.length) throw Error("text");
    return { shape: CS.union(shapes), width, top: (rb.y1 * em) / 100, bottom: (rb.y0 * em) / 100, glyphs, em };
  }
  /** Lines centred on x = 0 and stacked downwards; the block is centred on the origin. */
  function textBlock(lines: { text: string; height: number }[], key: FontKey, gap: number, capitals = false) {
    const placed: CrossSection[] = [];
    let y = 0;
    for (const [i, l] of lines.filter((l) => l.text).entries()) {
      const t = textLine(l.text, key, l.height, capitals);
      if (i) y -= gap + t.top;
      const b = box(t.shape);
      placed.push(t.shape.translate([-b.cx, y]));
      y += t.bottom;
    }
    const all = CS.union(placed);
    const b = box(all);
    return all.translate([-b.cx, -b.cy]);
  }
  /** Joins every island of a shape to the largest one with short round bridges. */
  function connect(shape: CrossSection, bridge: number) {
    for (let k = 0; k < 30; k++) {
      const parts = shape.decompose();
      if (parts.length <= 1) return shape;
      parts.sort((a, b) => b.area() - a.area());
      const main = parts[0].toPolygons().flat();
      let best = { d: Infinity, p: [0, 0] as Vec2, q: [0, 0] as Vec2 };
      for (const other of parts.slice(1))
        for (const q of other.toPolygons().flat())
          for (const p of main) {
            const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
            if (d < best.d) best = { d, p, q };
          }
      shape = shape.add(CS.hull([circle(bridge / 2).translate(best.p), circle(bridge / 2).translate(best.q)]));
    }
    return shape;
  }
  /** Largest uniform scale (about the origin) that keeps `content` + margin inside `area`. */
  function fitScale(content: CrossSection, area: CrossSection, margin: number, max: number) {
    let lo = 0.02,
      hi = max;
    const fits = (s: number) => content.scale(s).offset(margin, "Round", 2, 24).subtract(area).area() < 0.2;
    if (fits(hi)) return hi;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  }
  const heart = (wd: number, ht: number) => {
    const pts: Vec2[] = Array.from({ length: 200 }, (_, k) => {
      const a = (k * Math.PI) / 100;
      return [Math.sin(a) ** 3, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16];
    });
    const s = polygon(pts);
    const b = box(s);
    return s.translate([-b.cx, -b.cy]).scale([wd / b.w, ht / b.h]);
  };
  const star = (r: number, inner = 0.47, points = 5) =>
    polygon(Array.from({ length: points * 2 }, (_, k) => {
      const a = Math.PI / 2 + (k * Math.PI) / points;
      const rr = k % 2 ? r * inner : r;
      return [Math.cos(a) * rr, Math.sin(a) * rr] as Vec2;
    }));
  const ring = (r: number, t: number) => circle(r).subtract(circle(r - t));

  // ── 3D helpers ──
  const slab = (s: CrossSection, h: number, z = 0) => s.extrude(h).translate([0, 0, z]);
  const raised = (s: CrossSection, base = BASE, h = RAISE) => s.extrude(h + 0.2).translate([0, 0, base - 0.2]);
  function mesh(m: Manifold): MeshData {
    const g = m.getMesh();
    const n = g.vertProperties.length / g.numProp;
    const positions = new Float32Array(n * 3);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) positions[i * 3 + k] = g.vertProperties[i * g.numProp + k];
    return { positions, triangles: new Uint32Array(g.triVerts) };
  }
  function part(name: string, solid: Manifold, filament: number, group = "main", at?: Vec3): MakerPart {
    if (solid.status() !== "NoError" || solid.isEmpty() || !(solid.volume() > 0)) throw Error("geometry");
    const b = solid.boundingBox();
    return { name, group, filament, mesh: mesh(solid), min: b.min as Vec3, max: b.max as Vec3, ...(at ? { at } : {}) };
  }
  function finish(parts: MakerPart[], changes: MakerModel["changes"], colors: string[], facts: MakerModel["facts"], supports = false): MakerModel {
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (const p of parts.filter((p) => p.group === parts[0].group))
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], p.min[k]);
        max[k] = Math.max(max[k], p.max[k]);
      }
    const size = [0, 1, 2].map((k) => Math.round((max[k] - min[k]) * 10) / 10) as Vec3;
    if (Math.max(size[0], size[1]) > 245) throw Error("large");
    return { parts, changes, colors: colors.map((c) => c.toUpperCase()), size, warnings, facts, supports };
  }
  const hex = (k: keyof typeof filaments) => filaments[k].hex;

  // ── Products ──
  function ornament(s: OrnamentSpec) {
    const S = s.size;
    let body: CrossSection;
    if (s.shape === "ball") {
      const r = S / 2;
      body = circle(r).add(rrect(S * 0.28, S * 0.12, 1.4).translate([0, r + S * 0.02]));
    } else if (s.shape === "star") body = round(star(S / 2, 0.5), 1.6);
    else if (s.shape === "tree") {
      const tier = (wd: number, y0: number, y1: number) => polygon([[-wd / 2, y0], [wd / 2, y0], [0, y1]]);
      body = round(
        CS.union([
          tier(0.86 * S, 0.14 * S, 0.6 * S),
          tier(0.68 * S, 0.42 * S, 0.82 * S),
          tier(0.48 * S, 0.66 * S, S),
          rrect(0.18 * S, 0.16 * S, 1).translate([0, 0.09 * S]),
        ]),
        1.4,
      );
    } else body = heart(S * 1.06, S);
    const b = box(body);
    body = body.translate([-b.cx, -b.cy]);
    // A loop for the thread on the outline's top edge at the centre (the notch of a heart); its hole stays clear.
    const crest = box(body.intersect(CS.square([1, 4 * S], true))).y1;
    const loop: Vec2 = [0, crest + 1.8];
    const base = body.add(circle(4.4).translate(loop)).subtract(circle(2.1).translate(loop));
    const border = s.shape === "ball" || s.shape === "heart";
    const inner = body.offset(border ? -4.6 : -2.4, "Round", 2, 32);
    const words = textBlock(
      [
        { text: s.name, height: 10 },
        { text: s.line2, height: 6.4 },
      ],
      s.font,
      2.6,
    );
    const centre: Vec2 = [0, s.shape === "tree" ? -0.2 * S : s.shape === "star" ? -0.02 * S : s.shape === "heart" ? 0.04 * S : 0];
    const fitted = words.scale(fitScale(words.translate([0, 0]), inner.translate([-centre[0], -centre[1]]), 0.8, (0.34 * S) / 10)).translate(centre);
    if (box(fitted).h < 4.2) warnings.push("small");
    let top = fitted;
    if (border) top = top.add(body.offset(-1.9, "Round", 2, 48).subtract(body.offset(-3.1, "Round", 2, 48)));
    const solid = slab(base, BASE).add(raised(top));
    return finish([part("Ornament", solid, 1)], [{ z: BASE, filament: 2 }], s.colors.map(hex), { letters: Math.round(box(fitted).h * 10) / 10 });
  }

  function keychain(s: KeychainSpec) {
    let t = textBlock([{ text: s.text, height: s.size }], s.font, 0);
    const limit = s.style === "bubble" ? 104 : 112;
    if (box(t).w > limit) {
      const k = limit / box(t).w;
      if (s.size * k < 6.5) throw Error("long");
      t = t.scale(k);
      warnings.push("scaled");
    }
    const tb = box(t);
    let base: CrossSection,
      top = t;
    if (s.style === "bubble") {
      base = connect(t.offset(2.6, "Round", 2, 40), 2.6);
      const bb = box(base);
      const at: Vec2 = [bb.x0 - 1.6, bb.cy];
      base = connect(base.add(circle(5.1).translate(at)), 3).subtract(circle(2.4).translate(at));
    } else {
      const pad = 4.6;
      const plate = rrect(tb.w + 2 * pad + 9, tb.h + 2 * pad, 4).translate([tb.cx - 4.5, tb.cy]);
      const pb = box(plate);
      base = plate.subtract(circle(2.6).translate([pb.x0 + 5.4, pb.cy]));
      top = top.add(plate.offset(-1.4, "Round", 2, 40).subtract(plate.offset(-2.5, "Round", 2, 40)).subtract(circle(5.2).translate([pb.x0 + 5.4, pb.cy])));
    }
    const solid = slab(base, BASE).add(raised(top));
    return finish([part("Keychain", solid, 1)], [{ z: BASE, filament: 2 }], s.colors.map(hex), { letters: Math.round(box(t).h * 10) / 10 });
  }

  function topper(s: TopperSpec) {
    // Two colours: letters raised on a backing that follows their outline. One colour: the letters themselves are the
    // topper, standing on an underline bar per line (a backing of the same colour would swallow the letters).
    const two = s.colors.length === 2;
    const rows = [
      { text: s.line1, height: 20 },
      { text: s.line2, height: 12.5 },
    ].filter((r) => r.text);
    const placed: CrossSection[] = [];
    const bars: CrossSection[] = [];
    let y = 0;
    for (const [i, r] of rows.entries()) {
      const t = textLine(r.text, s.font, r.height);
      if (i) y -= 4 + t.top + (two ? 0 : 3.2);
      const b = box(t.shape);
      placed.push(t.shape.translate([-b.cx, y]));
      if (!two) bars.push(rrect(b.w + 2, 2.6, 1.3).translate([0, y + Math.max(t.bottom, b.y0) - 0.6]));
      y += t.bottom;
    }
    let content = CS.union(placed);
    const wb = box(content);
    if (s.deco !== "none") {
      const h = 16;
      const deco =
        s.deco === "heart"
          ? heart(h * 1.1, h)
          : s.deco === "stars"
            ? CS.union([round(star(h * 0.42), 0.6).translate([-h * 0.95, -h * 0.12]), round(star(h * 0.58), 0.6), round(star(h * 0.42), 0.6).translate([h * 0.95, -h * 0.12])])
            : s.deco === "rings"
              ? CS.union([ring(h * 0.42, 2.4).translate([-h * 0.27, 0]), ring(h * 0.42, 2.4).translate([h * 0.27, 0]), round(star(h * 0.14, 0.45, 4), 0.2).translate([-h * 0.27, h * 0.44])])
              : round(polygon([[-h * 0.75, -h * 0.45], [h * 0.75, -h * 0.45], [h * 0.9, h * 0.45], [h * 0.42, 0], [0, h * 0.55], [-h * 0.42, 0], [-h * 0.9, h * 0.45]]), 0.8);
      content = content.add(deco.translate([0, wb.y1 + 4 + h / 2]));
    }
    const all = bars.length ? content.add(CS.union(bars)) : content;
    const cb = box(all);
    const scale = (s.width - (two ? 2 * 2.6 : 0)) / cb.w;
    const fit = (x: CrossSection) => x.translate([-cb.cx, -cb.cy]).scale(scale);
    content = fit(content);
    let base = two ? connect(content.offset(2.6, "Round", 2, 40), 3.2) : connect(fit(all).offset(0.3, "Round", 2, 24), 2.4);
    const bb = box(base);
    // Two pointed stakes, 58 mm into the cake, starting inside the backing or on the lowest underline.
    const stakeTop = two ? bb.y0 + bb.h * 0.35 : box(fit(bars[bars.length - 1])).cy,
      stakeEnd = bb.y0 - 58;
    for (const x of [-1, 1].map((k) => k * Math.min(s.width * 0.27, bb.w * 0.32)))
      base = base.add(polygon([[x - 2.6, stakeTop], [x + 2.6, stakeTop], [x + 2.6, stakeEnd + 10], [x, stakeEnd], [x - 2.6, stakeEnd + 10]]));
    base = connect(base, 3.2);
    const solid = two ? slab(base, BASE).add(raised(content)) : slab(base, 3);
    return finish([part("Topper", solid, 1)], two ? [{ z: BASE, filament: 2 }] : [], s.colors.map(hex), { height: Math.round(box(base).h) });
  }

  function puzzle(s: PuzzleSpec) {
    let H: number = s.size;
    const chars = Array.from(s.capitals ? toMtavruli(s.name) : s.name);
    for (let attempt = 0; attempt < 8; attempt++) {
      const line = textLine(chars.join(""), "sans", H);
      const pieces = line.glyphs.map((g) => connect(CS.evenOdd(g.contours).offset(0.7, "Round", 2, 32), 3));
      const gap = Math.max(4, H * 0.1);
      let x = 0;
      const placed = pieces.map((p) => {
        const b = box(p);
        const out = p.translate([x - b.x0, 0]);
        x += b.w + gap;
        return out;
      });
      const all = CS.union(placed);
      const ab = box(all);
      const pad = Math.max(8, H * 0.18);
      if (ab.w + 2 * pad > 236) {
        H = Math.floor(H * (226 / (ab.w + 2 * pad)));
        if (H < 26) throw Error("long");
        warnings.push("scaled");
        continue;
      }
      const shift: Vec2 = [-ab.cx, -ab.cy];
      const board = rrect(ab.w + 2 * pad, ab.h + 2 * pad, Math.min(10, pad));
      const pockets = CS.union(placed.map((p) => p.translate(shift).offset(0.4, "Round", 2, 32)));
      const BOARD = 10,
        FLOOR = 3,
        PIECE = 8;
      const boardSolid = slab(board, BOARD).subtract(slab(pockets, BOARD, FLOOR));
      const parts = [part("Board", boardSolid, 1, "board")];
      placed.forEach((p, i) => {
        const colour = i % 4;
        parts.push(part("Letter " + (i + 1) + " " + chars[i], slab(p.translate(shift), PIECE), 2 + colour, "letters-" + (colour + 1), [0, 0, FLOOR]));
      });
      return finish(parts, [], s.colors.map(hex), { letters: Math.round(H), board: Math.round(ab.w + 2 * pad) + " × " + Math.round(ab.h + 2 * pad) });
    }
    throw Error("long");
  }

  function duo(s: DuoSpec) {
    const c = s.cell;
    const A = Array.from(s.a),
      B = Array.from(s.b);
    const n = Math.max(A.length, B.length),
      W = n * c,
      H = Math.round(c * 1.3);
    const PLINTH = 3;
    // A word laid across the full width W, each letter scaled to the full height, standing on v = 0.
    const word = (chars: string[]) =>
      CS.union(
        chars.map((ch, i) => {
          const slot = W / chars.length;
          const g = textLine(ch, "sans", 40, s.capitals).shape;
          const b = box(g);
          const k = Math.min(H / b.h, (slot * 0.92) / b.w);
          const sb = box(g.scale(k));
          return g
            .scale(k)
            .translate([i * slot + slot / 2 - sb.cx, -sb.y0])
            .offset(0.35, "Round", 2, 24);
        }),
      );
    const a = word(A),
      b = word(B);
    // (u, v, e) → (u, e, v) for A, read from the front (−Y); (u, v, e) → (e, u, v) for B, read from the right (+X).
    const a3 = a
      .extrude(W + 2)
      .rotate([90, 0, 0])
      .translate([0, W + 1, 0]);
    const b3 = b
      .extrude(W + 2)
      .rotate([90, 0, 0])
      .rotate([0, 0, 90])
      .translate([-1, 0, 0]);
    const cells = M.union(Array.from({ length: n }, (_, k) => M.cube([c, c, H + 2]).translate([k * c, k * c, -1])));
    const letters = a3.intersect(b3).intersect(cells);
    const footprint = CS.union(Array.from({ length: n }, (_, k) => CS.square([c, c]).translate([k * c, k * c]))).offset(2.6, "Round", 2, 32);
    let solid = slab(footprint, PLINTH).add(letters.translate([0, 0, PLINTH - 0.01]));
    const pieces = solid.decompose();
    if (pieces.length > 1) {
      pieces.sort((x, y) => y.volume() - x.volume());
      const lost = pieces.slice(1).reduce((v, p) => v + p.volume(), 0) / Math.max(1, letters.volume());
      solid = pieces[0];
      if (lost > 0.01) warnings.push("islands");
    }
    // How much of each word survives in its view.
    const seen = (m: Manifold, view: "a" | "b") => (view === "a" ? m.rotate([-90, 0, 0]) : m.rotate([0, 0, -90]).rotate([-90, 0, 0])).project().area();
    const kept = solid.trimByPlane([0, 0, 1], PLINTH + 0.05);
    const ra = Math.min(1, seen(kept, "a") / a.area()),
      rb = Math.min(1, seen(kept, "b") / b.area());
    if (Math.min(ra, rb) < 0.9) warnings.push("legibility");
    const b0 = solid.boundingBox();
    solid = solid.translate([-(b0.min[0] + b0.max[0]) / 2, -(b0.min[1] + b0.max[1]) / 2, 0]);
    return finish([part("Two names", solid, 1)], [], s.colors.map(hex), { a: Math.round(ra * 100), b: Math.round(rb * 100), height: H + PLINTH }, true);
  }

  function voice(s: VoiceSpec) {
    const url = opt.qr ?? "https://pijilo.ge/m/aaaaaaaaaa";
    const matrix = s.qr ? qrMatrix(url) : null;
    const qrShape = (side: number) => {
      const m = matrix!,
        N = m.length,
        u = side / N;
      const strips: CrossSection[] = [];
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; ) {
          if (!m[y][x]) {
            x++;
            continue;
          }
          let e = x;
          while (e < N && m[y][e]) e++;
          strips.push(CS.square([(e - x) * u, u + 0.02]).translate([x * u - side / 2, side / 2 - (y + 1) * u - 0.01]));
          x = e;
        }
      return CS.union(strips);
    };
    // Resample the 128-value envelope into n bars (peak of each slice).
    const resample = (n: number) =>
      Array.from({ length: n }, (_, i) => {
        const a = Math.floor((i * s.bars.length) / n),
          z = Math.max(a + 1, Math.floor(((i + 1) * s.bars.length) / n));
        return Math.max(...s.bars.slice(a, z)) / 100;
      });
    let plate: CrossSection, top: CrossSection;
    const facts: MakerModel["facts"] = {};
    if (s.style === "bars") {
      const W = s.size,
        H = Math.round(W * 0.42),
        m = 7;
      plate = rrect(W, H, 6);
      const pieces: CrossSection[] = [plate.offset(-1.8, "Round", 2, 40).subtract(plate.offset(-3, "Round", 2, 40))];
      let right = W / 2 - m - 2;
      if (matrix) {
        const Q = H - 18;
        pieces.push(qrShape(Q).translate([W / 2 - 9 - Q / 2, 0]));
        right = W / 2 - 9 - Q - 7;
        facts.module = Math.round((Q / matrix.length) * 100) / 100;
      }
      const left = -W / 2 + m + 3;
      const words = s.title || s.subtitle ? textBlock([{ text: s.title, height: H * 0.15 }, { text: s.subtitle, height: H * 0.095 }], s.font, H * 0.05) : null;
      let low = -H / 2 + m + 2;
      if (words) {
        const k = Math.min(1, (right - left) / box(words).w);
        const fw = words.scale(k);
        const fb = box(fw);
        pieces.push(fw.translate([(left + right) / 2 - fb.cx, low - fb.y0]));
        low += fb.h + 4;
      }
      const high = H / 2 - m - 2;
      const n = Math.max(28, Math.min(96, Math.round((right - left) / 1.9)));
      const pitch = (right - left) / n,
        bw = Math.max(0.9, pitch * 0.6);
      const mid = (low + high) / 2,
        span = high - low;
      resample(n).forEach((v, i) => pieces.push(stadium(bw, Math.max(bw + 0.4, 1.6 + (span - 1.6) * v)).translate([left + (i + 0.5) * pitch, mid])));
      top = CS.union(pieces);
      facts.bars = n;
    } else {
      const D = s.size;
      plate = circle(D / 2);
      const pieces: CrossSection[] = [ring(D / 2 - 1.8, 1.2)];
      let r0: number;
      if (matrix) {
        const Q = D * 0.36;
        pieces.push(qrShape(Q));
        r0 = Q * 0.72 + 2;
        facts.module = Math.round((Q / matrix.length) * 100) / 100;
      } else {
        r0 = D * 0.27;
        if (s.title || s.subtitle) {
          const words = textBlock([{ text: s.title, height: D * 0.07 }, { text: s.subtitle, height: D * 0.045 }], s.font, D * 0.025);
          const k = Math.min(1, (r0 * 1.6) / box(words).w, (r0 * 1.3) / box(words).h);
          pieces.push(words.scale(k));
        }
      }
      const r1 = D / 2 - 5;
      const n = Math.max(40, Math.min(120, Math.round((2 * Math.PI * r0) / 2.1)));
      const bw = Math.max(0.9, ((2 * Math.PI * r0) / n) * 0.6);
      resample(n).forEach((v, i) => {
        const len = Math.max(bw + 0.4, 1.6 + (r1 - r0 - 1.6) * v);
        pieces.push(stadium(bw, len).translate([0, r0 + len / 2]).rotate((-360 * i) / n));
      });
      top = CS.union(pieces);
      facts.bars = n;
    }
    const solid = slab(plate, BASE).add(raised(top));
    // A separate stand that holds the plaque upright, tilted back 12°.
    const L = Math.min(84, s.size * 0.5);
    const stand = M.cube([L, 30, 4])
      .translate([-L / 2, -15, 0])
      .add(M.cube([L, 12, 15]).translate([-L / 2, -6, 0]))
      .subtract(M.cube([L + 4, BASE + 0.5, 40]).rotate([-12, 0, 0]).translate([-L / 2 - 2, -(BASE + 0.5) / 2, 3]));
    if (matrix) facts.qr = (matrix.length - 17) / 4;
    const pb = solid.boundingBox();
    return finish([part("Plaque", solid, 1), part("Stand", stand, 1, "stand", [0, pb.min[1] - 26, 0])], [{ z: BASE, filament: 2 }], s.colors.map(hex), facts);
  }

  function album(s: AlbumSpec): MakerModel {
    const body = albumBody(w, s);
    const { cover, middle, back, W, H } = body;
    const layers: CrossSection[] = [];
    // Centre each line by its ink bounds so a date and Georgian lettering fit independently.
    if (s.cover === "title" && s.motif !== "none") {
      const size = Math.min(W * 0.42, H * (s.title || s.subtitle ? 0.31 : 0.46));
      const r = size / 2;
      if (s.motif === "heart") layers.push(heart(size, size * 0.9));
      if (s.motif === "stars") layers.push(CS.union([
        star(r, 0.45, 4), star(r * 0.38, 0.5, 4).translate([r * 0.88, r * 0.56]),
        star(r * 0.26, 0.5, 4).translate([-r * 0.82, -r * 0.42]),
      ]));
      if (s.motif === "daisy") layers.push(CS.union(Array.from({ length: 8 }, (_, i) =>
        circle(r * 0.34).translate([0, r * 0.65]).rotate(45 * i)
      )).subtract(circle(r * 0.36)).add(circle(r * 0.23)));
    }
    const picture = s.cover !== "title";
    for (const [i, str] of (picture ? [s.title] : [s.title, s.subtitle]).entries()) {
      if (!str) continue;
      const scaleUp = s.width > 60 && !picture ? 2.5 : 1;
      const text = textLine(str, s.font, (i ? s.binding === "book" ? 4.4 : 3.8 : 6) * scaleUp).shape;
      const b = box(text);
      const scale = Math.min(1, (W - 13) / b.w, (picture ? 4.2 : (i ? s.binding === "book" ? 4.6 : 4.2 : 6.5) * scaleUp) / b.h);
      if (scale * b.h < 2.4) throw Error("long");
      if (scale * b.h < 3.1) warnings.push("small");
      layers.push(text.translate([-b.cx, -b.cy]).scale(scale).offset(0.09, "Round", 2, 12));
    }
    const gap = 2;
    let top = (layers.reduce((h, q) => h + box(q).h, 0) + (layers.length - 1) * gap) / 2;
    const ink = layers.map(q => {
      const b = box(q), placed = q.translate([-b.cx, top - b.y1]);
      top -= b.h + gap;
      return placed;
    });
    // Front and back carry the same book pattern. Raise it on the front
    // and recess it into the back so that the latter still lies flat on the bed.
    const trim: CrossSection[] = [];
    const rail = (x: number, height: number, width = 0.9) =>
      rrect(width, height, 0.35).translate([x, 1.6]);
    if (s.style === "classic") {
      trim.push(rail(-W/2+3.4,H-9,1.5), rail(-W/2+5.3,H-9,0.8), rail(W/2-2,H-9));
      for (const y of [H/2-5, H/2-9, -H/2+8, -H/2+12]) trim.push(rrect(5.5,1,0.4).translate([-W/2+3.4,y]));
    } else if (s.style === "cinema") {
      const n = Math.floor((H-10)/4);
      for (const x of [-W/2+3.3, W/2-2.8])
        for (let i=0; i<n; i++) trim.push(rrect(2.6,1.9,0.4).translate([x, 2+(i-(n-1)/2)*4]));
    } else if (s.style === "garden") {
      for (const x of [-W/2+3.4, W/2-2.6]) {
        trim.push(rail(x, H-11, 0.8));
        const n = Math.floor((H-12)/4);
        for (let i=0; i<n; i++) {
          const side = i%2 ? 1 : -1;
          trim.push(circle(1).scale([0.76,1.7]).rotate(-side*35).translate([x+side*0.86, 2+(i-(n-1)/2)*4]));
        }
      }
    }
    const border = trim.length ? CS.union(trim) : null;
    if (picture) {
      if (ink.length) ink[0] = ink[0].translate([0.6, H/2-3.8]);
      const rim = rrect(s.width+2.8,s.height+2.8,1.1).subtract(rrect(s.width+1.1,s.height+1.1,0.5));
      ink.push(rim.translate([1,0]).subtract(circle(2.6).translate([1+s.width/2,0])));
    }
    if (border) ink.push(border);
    const outside = border && s.rear === "plain" ? back.subtract(slab(border, 0.6, -0.2)) : back;
    const detail = ink.length > 0;
    const baseZ=s.binding==="case"?caseBoard:leaf;
    const face = detail ? cover.add(raised(CS.union(ink), baseZ, 0.8)) : cover;
    if (body.spine) {
      const {spine,first,last,axisSpan,liner,travel}=body;
      const parts=[part("Cover",face,1,"cover",[0,0,0])];
      const cols=Math.floor(236/(W+3)), rows=Math.floor(236/(H+3));
      for(let i=0;i<s.count;i++) {
        const x=(i%cols)*(W+3), y=(Math.floor(i/cols)%rows)*(H+3);
        const tray=i===0 ? first : i===s.count-1 ? last : middle;
        parts.push(part("Frame-"+String(i+1).padStart(2,"0"),tray.translate([x,y,0]),3,
          "frames-"+(1+Math.floor(i/(cols*rows))),[-x,-y,0]));
      }
      parts.push(part("Back",back,1,"back",[0,0,0]));
      parts.push(part("Spine",spine,1,"spine",[0,0,0]));
      if(s.rear!=="plain") parts.push(part("Inside-Frame",liner,3,"liner",[0,0,0]));
      return {parts, colors:s.colors.map(hex), warnings, supports:false,
        changes:detail && s.colors[0]!==s.colors[1] ? [{z:caseBoard,filament:2}] : [],
        size:[W+pivot+caseBoard/2,H,+(axisSpan+caseBoard+(detail ? .8 : 0)).toFixed(1)],
        facts:{binding:"case",boardWidth:W,axisSpan,count:s.count,pitch,travel,photoX:-photoX,photoZ,tileZ,
          width:s.width,height:s.height}};
    }
    if (body.leafPage) {
      const { spreads, half, depth, blankPage, leafPage, hinges } = body;
      const parts = [part("Cover", face, 1, "cover", [0,0,0])];
      // The knuckles stand up to 4.6 mm beside one long edge of every page.
      const cols = Math.floor(236 / (W + 7)), rows = Math.floor(236 / (H + 4));
      const motif = heart(Math.min(W,H)*0.24, Math.min(W,H)*0.21);
      const stamp = slab(motif, 0.6, -0.2);
      for (let i = 0; i < 2 * spreads; ++i) {
        const x = (i % cols) * (W + 7), y = (Math.floor(i/cols) % rows) * (H + 4);
        const page = leafPage(i < s.count ? middle : blankPage.subtract(stamp.translate([0,0,half-0.2])), i);
        const name = i < s.count ? "Photo-" + String(i+1).padStart(2,"0") : "Endpaper";
        parts.push(part(name, page.translate([x,y,0]), 3, "pages-" + (1 + Math.floor(i/(cols*rows))), [-x,-y,0]));
      }
      // Both exterior panels print face up. The back is engraved, then turned
      // over at assembly, just like the reverse side of each interior leaf.
      const backDetail = border ? border.add(motif) : motif;
      const rearFace = s.rear === "plain" ? back.subtract(slab(backDetail,0.6,leaf-0.4)) : back;
      parts.push(part("Back", rearFace, 1, "back", [0,0,0]));
      return {
        parts, colors: s.colors.map(hex), warnings, supports: false,
        changes: detail && s.colors[0] !== s.colors[1] ? [{ z: leaf, filament: 2 }] : [],
        size: [+(W + hingeOffset + barrel).toFixed(1), +(H + (s.loop ? 7.8 : 0)).toFixed(1), +(depth + (detail ? 0.8 : 0)).toFixed(1)],
        facts: { binding: "book", spreads, half, depth, boardWidth: W, photoX: 0,
          pins: hinges.map(g => Math.round(g.y1 - g.y0)).join(" "),
          photoZ: photoZ + half - leaf, tileZ: tileZ + half - leaf, width: s.width, height: s.height },
      };
    }
    const { keeper, keeperAt, deck, travel } = body;
    const parts = [part("Cover", face, 1, "cover", [0, 0, pitch * s.count])];
    const cols = Math.floor(236 / (W + 5)), rows = Math.floor(236 / (H + 5));
    for (let i = 0; i < s.count; i++) {
      const last = i === s.count - 1;
      const x = (i % cols) * (W + 5), y = (Math.floor(i / cols) % rows) * (H + 5);
      parts.push(part(last ? "Back" : "Frame-" + (i + 1), (last ? outside : middle).translate([x, y, 0]),
        last ? 1 : 3, last ? "back" : "frames-" + (1 + Math.floor(i / (cols * rows))), [-x, -y, (s.count - i - 1) * pitch]));
    }
    parts.push(part("Keeper", keeper, 1, "keeper", keeperAt));
    const height = +(deck + 3.4).toFixed(1);
    return {
      parts, colors: s.colors.map(hex), warnings, supports: false,
      changes: detail && s.colors[0] !== s.colors[1] ? [{ z: leaf, filament: 2 }] : [],
      size: [W + (s.loop ? 9.5 : 3.4), H + 1.2, height],
      facts: { travel, photoX, photoZ, tileZ, width: s.width, height: s.height, cover: s.cover, pages: s.pages },
    };
  }

  switch (spec.product) {
    case "album":
      return album(spec);
    case "ornament":
      return ornament(spec);
    case "keychain":
      return keychain(spec);
    case "topper":
      return topper(spec);
    case "puzzle":
      return puzzle(spec);
    case "duo":
      return duo(spec);
    case "voice":
      return voice(spec);
  }
}

/** Binary STL of one part (millimetres). */
export function partStl(p: MakerPart) {
  const { positions: v, triangles: t } = p.mesh;
  const count = t.length / 3;
  const out = new Uint8Array(84 + count * 50);
  const d = new DataView(out.buffer);
  out.set(new TextEncoder().encode(("PIJILO Maker / " + p.name).slice(0, 80)));
  d.setUint32(80, count, true);
  let k = 84;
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
      d.setFloat32(k, x, true);
      k += 4;
    }
    k += 2;
  }
  return out;
}

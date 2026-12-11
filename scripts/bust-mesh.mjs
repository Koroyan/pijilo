// Isolated CPU process. All dimensions after import are millimetres. Z is up,
// the inscription faces -Y. Never evaluate geometry instructions supplied by a user.
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import Module from "manifold-3d";
import opentype from "opentype.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Vector3 } from "three";

const [dir, options] = process.argv.slice(2);
// `stand: true` builds the stand with a faceless mannequin, for the template previews on the site.
// `sculpted: true`: the portrait already carries its own pedestal (drawn by the image model); only the
// plinth and the inscription are added here.
const { count, height, base, inscription, joint = false, turns = [], stand = false, sculpted = false } = JSON.parse(options);
const wasm = await Module();
wasm.setup();
const { Manifold: M, Mesh, CrossSection: CS } = wasm;
const check = (ok, message) => {
  if (!ok) throw new Error(message);
};
const center = (b, i) => (b.max[i] + b.min[i]) / 2;
const span = (b, i) => b.max[i] - b.min[i];

async function portrait(i, target) {
  const bytes = readFileSync(join(dir, i + ".glb"));
  check(
    bytes.length <= 64 * 1024 * 1024 &&
      bytes.toString("ascii", 0, 4) === "glTF" &&
      bytes.readUInt32LE(4) === 2 &&
      bytes.readUInt32LE(8) === bytes.length,
    "glb header",
  );
  const json = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  check(
    json.buffers?.length === 1 &&
      !json.buffers[0].uri &&
      !json.images?.length &&
      !json.textures?.length &&
      !json.animations?.length,
    "expected self-contained textureless GLB",
  );
  const { scene } = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
  scene.updateMatrixWorld(true);
  const parts = [];
  scene.traverse((node) => {
    if (!node.isMesh) return;
    const g = node.geometry,
      p = g.getAttribute("position"),
      idx = g.index;
    const n = idx?.count ?? p.count;
    check(n > 0 && n % 3 === 0 && n <= 3000000 && p.count <= 3000000, "invalid count");
    const pos = new Float32Array(p.count * 3),
      tri = new Uint32Array(n);
    const v = new Vector3();
    for (let j = 0; j < p.count; j++) {
      v.fromBufferAttribute(p, j).applyMatrix4(node.matrixWorld);
      check(Number.isFinite(v.x + v.y + v.z), "invalid vertex");
      pos[3 * j] = v.x;
      pos[3 * j + 1] = -v.z;
      pos[3 * j + 2] = v.y;
    }
    for (let j = 0; j < n; j++) tri[j] = idx ? idx.getX(j) : j;
    if (node.matrixWorld.determinant() < 0) for (let j = 0; j < n; j += 3) [tri[j], tri[j + 1]] = [tri[j + 1], tri[j]];
    const mesh = new Mesh({ numProp: 3, vertProperties: pos, triVerts: tri });
    const part = new M(mesh.merge());
    check(part.status() === "NoError" && part.volume() > 0, "needs mesh repair");
    parts.push(part);
  });
  check(parts.length > 0, "no geometry");
  const model = M.union(parts).rotate([0, 0, Number(turns[i] || 0)]);
  const b = model.boundingBox();
  check(span(b, 2) > 0, "no height");
  // Remove the lowest 4% to give the support a flat mating surface (1% when the sculpture already
  // ends in its own pedestal foot: just enough to make that foot perfectly flat).
  const trimmed = model.trimByPlane([0, 0, 1], b.min[2] + span(b, 2) * (sculpted ? 0.01 : 0.04));
  if (joint) check(trimmed.decompose().length === 1, "couple must be joined above the base");
  const t = trimmed.boundingBox();
  return trimmed.translate([-center(t, 0), -center(t, 1), -t.min[2]]).scale(target / span(t, 2));
}

// Use the project's local font files. Never ask the image model to spell names.
let fonts;
function glyphRun(value) {
  fonts ??= ["noto-serif-georgian/georgian-700", "noto-serif-georgian/latin-700", "cormorant-garamond/cyrillic-600"].map(
    (pair) => {
      const [family, variant] = pair.split("/");
      return opentype.loadSync(`node_modules/@fontsource/${family}/files/${family}-${variant}-normal.woff`);
    },
  );
  const contours = [];
  let x = 0;
  for (const char of value) {
    if (char === " ") {
      x += 38;
      continue;
    }
    const font = fonts.find((f) => f.charToGlyphIndex(char) > 0);
    check(font, "missing glyph");
    const glyph = font.charToGlyph(char);
    let line = [];
    for (const c of glyph.getPath(x, 0, 100).commands) {
      if (c.type === "M") {
        line = [[c.x, -c.y]];
        contours.push(line);
      }
      if (c.type === "L") line.push([c.x, -c.y]);
      if (c.type === "Q" || c.type === "C") {
        const [u, v] = line.at(-1);
        for (let k = 1; k <= 10; k++) {
          const t = k / 10,
            a = 1 - t;
          line.push(
            c.type === "Q"
              ? [a * a * u + 2 * a * t * c.x1 + t * t * c.x, a * a * v - 2 * a * t * c.y1 - t * t * c.y]
              : [
                  a ** 3 * u + 3 * a * a * t * c.x1 + 3 * a * t * t * c.x2 + t ** 3 * c.x,
                  a ** 3 * v - 3 * a * a * t * c.y1 - 3 * a * t * t * c.y2 - t ** 3 * c.y,
                ],
          );
        }
      }
    }
    x += (100 * glyph.advanceWidth) / font.unitsPerEm + 5;
  }
  return CS.evenOdd(contours);
}
// Letter size is measured on a fixed reference (a Georgian ascender + descender), so every
// name gets the same letter height and baseline, whatever letters it happens to contain.
let reference;
const lineBox = () => (reference ??= glyphRun("ბყ").bounds());
// Width of the inscription per millimetre of letter height.
const aspect = (value) => span(glyphRun(value).bounds(), 0) / span(lineBox(), 1);
// The inscription as a flat 2D outline centred on the origin, fitted inside w × h mm.
function letters(value, w, h) {
  const cs = glyphRun(value);
  const b = cs.bounds(),
    ref = lineBox();
  const scale = Math.min(w / span(b, 0), h / span(ref, 1));
  check(scale > 0 && Number.isFinite(scale), "inscription size");
  return cs
    .translate([-center(b, 0), -center(ref, 1)])
    .scale(scale)
    .offset(0.12)
    .simplify(0.025);
}
// Widens a plinth (up to `grow` ×) until the inscription reaches `least` mm letter height.
// Raised PLA letters stay crisp from about 5.5 mm on a vertical face, 4.5 mm on a top face.
function roomFor(value, W, room, target, least = 5.5, grow = 1.5) {
  if (!value) return W;
  const a = aspect(value),
    max = Math.min(W * grow, 230);
  while (Math.min(target(W), room(W) / a) < least && W < max) W += 1;
  return W;
}
// Raised lettering, sunk 0.4 mm into the surface so it fuses into one solid.
const SINK = 0.4;
// On a vertical face at y = face, readable from the front (-Y). 1 mm proud.
const onFront = (cs, face, z) =>
  cs
    .extrude(1 + SINK)
    .translate([0, 0, -SINK])
    .rotate([90, 0, 0])
    .translate([0, face, z]);
// On a horizontal top face at height z, the tops of the letters pointing away from the viewer.
// 1.2 mm proud: seen from above, a little more relief reads better.
const onTop = (cs, y, z) =>
  cs
    .extrude(1.2 + SINK)
    .translate([0, y, z - SINK]);

function stl(model, name) {
  const mesh = model.getMesh();
  const { vertProperties: v, triVerts: idx, numProp: stride } = mesh;
  const bytes = Buffer.alloc(84 + (idx.length / 3) * 50);
  bytes.write("PIJILO / mm / Z up");
  bytes.writeUInt32LE(idx.length / 3, 80);
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    normal = new Vector3(),
    u = new Vector3();
  let at = 84;
  for (let i = 0; i < idx.length; i += 3) {
    a.fromArray(v, idx[i] * stride);
    b.fromArray(v, idx[i + 1] * stride);
    c.fromArray(v, idx[i + 2] * stride);
    normal.subVectors(b, a).cross(u.subVectors(c, a)).normalize();
    for (const p of [normal, a, b, c]) {
      bytes.writeFloatLE(p.x, at);
      bytes.writeFloatLE(p.y, at + 4);
      bytes.writeFloatLE(p.z, at + 8);
      at += 12;
    }
    at += 2;
  }
  writeFileSync(join(dir, name + ".part"), bytes);
  renameSync(join(dir, name + ".part"), join(dir, name));
}

// ---- The stand: a plinth in the chosen template, a turned socle, and raised lettering. ----
// Classical bust anatomy: the portrait rests on a narrower socle, the socle on the plinth.
// All sizes follow the total height (mm) and the real portrait footprint.
const H = height;
const hp = Math.min(18, Math.max(10, H * 0.12)); // plinth height
const museum = base === "museum";
const hs = H * (museum ? 0.15 : 0.085); // socle height: the museum template stands on a tall pedestal
const SEAT = 0.6; // the portrait sinks into the socle top so both fuse into one solid

const ellipse = (w, d) => CS.circle(0.5, 144).scale([w, d]);
const rounded = (w, d) => {
  const r = Math.min(w, d) * 0.07;
  return CS.square([w - 2 * r, d - 2 * r], true).offset(r, "Round", 2, 64);
};
// Classic heart curve, the point toward the front (-Y), the lobes at the back.
const heart = (w, d) =>
  CS.evenOdd([
    Array.from({ length: 240 }, (_, k) => {
      const a = (k * Math.PI) / 120;
      return [
        (Math.sin(a) ** 3 * w) / 2,
        ((13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2) * d) / 29,
      ];
    }),
  ]);
// A slab whose top edge is a soft 45° chamfer in small steps, so the plinth reads as finished, not cut.
// Every profile in the stand only steps inward going up (or flares ≤ 45°): it prints without supports.
const slab = (outline, h, z = 0, bevel = 0.8) =>
  outline
    .extrude(h - 2 * bevel)
    .add(outline.offset(-bevel, "Round").extrude(bevel).translate([0, 0, h - 2 * bevel]))
    .add(outline.offset(-2 * bevel, "Round").extrude(bevel).translate([0, 0, h - bevel]))
    .translate([0, 0, z]);
// Stacked tiers [height share, inset mm, bevel?] → a moulded plinth.
const tiers = (outline, hp, parts) => {
  let z = 0,
    solid = null;
  for (const [share, inset, bevel] of parts) {
    const h = hp * share;
    const shape = inset ? outline.offset(-inset, "Round") : outline;
    const part = bevel ? slab(shape, h + 0.01, z - 0.01, Math.min(0.8, h / 3)) : shape.extrude(h + 0.01).translate([0, 0, z - 0.01]);
    solid = solid ? solid.add(part) : part;
    z += h;
  }
  return solid;
};
// A turned socle like a classical bust's: a foot, a slender waist, then a seat that flares (< 45°)
// to carry the portrait.
const socle = (shape, w, d, h) =>
  shape(w, d)
    .extrude(h * 0.2 + 0.01, 0, 0, [0.88, 0.88])
    .add(
      shape(w * 0.8, d * 0.8)
        .extrude(h * 0.44 + 0.01, 0, 0, [0.95, 0.95])
        .translate([0, 0, h * 0.2]),
    )
    .add(
      shape(w * 0.76, d * 0.76)
        .extrude(h * 0.36, 0, 0, [1.27, 1.27])
        .translate([0, 0, h * 0.64]),
    );

// The museum pedestal, turned like marble: a foot ring, a concave sweep to a slender waist, then a
// flare to the seat that stays under 45°, so it prints without supports.
function trumpet(rb, rt, h) {
  const rw = Math.min(rt * 0.62, rb * 0.5);
  const pts = [
    [0, 0],
    [rb, 0],
    [rb, h * 0.07],
  ];
  for (let i = 1; i <= 20; i++) {
    const t = i / 20;
    pts.push([rw + (rb - rw) * (1 - t) ** 2.2, h * (0.07 + 0.4 * t)]);
  }
  for (let i = 1; i <= 20; i++) {
    const s = i / 20;
    pts.push([rw + (rt - rw) * s ** 1.15, h * (0.47 + 0.45 * s)]);
  }
  pts.push([rt, h], [0, h]);
  return M.revolve(new CS([pts]), 160);
}
// The classical bust cut: below the shoulders the chest narrows (40° from vertical) to the seat of the
// pedestal. It is also what lets the shoulders print without supports. Tiny loose fragments are dropped.
function taper(head, seat) {
  const b = head.boundingBox();
  const A = span(b, 0) * 0.66,
    B = span(b, 1) * 0.78;
  const r0 = Math.min(0.9, seat / A);
  const zc = Math.min(span(b, 2) * 0.6, (A - seat) / Math.tan((40 * Math.PI) / 180));
  const cutter = M.cylinder(zc, r0, 1, 192)
    .add(M.cylinder(span(b, 2) - zc + 2, 1, 1, 192).translate([0, 0, zc - 0.01]))
    .scale([A, B, 1])
    .translate([0, 0, b.min[2] - 0.01]);
  const parts = head.intersect(cutter).decompose();
  return parts.reduce((big, p) => (p.volume() > big.volume() ? p : big));
}

// A neutral, faceless mannequin for the template previews on the site, never a real person.
function mannequin(h) {
  const w = H * 0.68,
    d = H * 0.45;
  // A tailor's-dummy torso: the hull of a flat oval cut and two rounded shoulders.
  const shoulder = (side) =>
    M.sphere(1, 64)
      .scale([w * 0.17, d * 0.36, h * 0.1])
      .translate([side * w * 0.31, 0, h * 0.3]);
  const torso = M.hull([
    M.cylinder(0.5, 1, 1, 128).scale([w / 2, d / 2, 1]),
    shoulder(-1),
    shoulder(1),
    M.sphere(1, 64)
      .scale([w * 0.2, d * 0.42, h * 0.09])
      .translate([0, -d * 0.04, h * 0.31]),
  ]);
  const neck = M.cylinder(h * 0.28, w * 0.125, w * 0.11, 64).translate([0, 0, h * 0.3]);
  const head = M.sphere(1, 96)
    .scale([w * 0.19, w * 0.23, h * 0.25])
    .translate([0, -d * 0.04, h * 0.75]);
  return M.union([torso, neck, head]);
}

// The heart is a lighter slab than the other plinths.
const plinthTop = base === "heart" ? Math.max(9, hp * 0.75) : hp;
// A sculpted portrait stands straight on the plinth; otherwise a socle of height hs goes between them.
const figure = sculpted && !stand ? H - plinthTop + SEAT : H - hp - hs + SEAT;
const heads = [];
if (stand) heads.push(mannequin(figure));
else for (let i = 0; i < count; i++) heads.push(await portrait(i, figure));
// The sculpted pedestal's foot: the plinth must carry all of it, and it must be broad enough to stand.
const feet = heads.map((m) => (sculpted && !stand ? m.slice(0.6) : null));
const footW = Math.max(0, ...feet.map((f) => (f ? span(f.bounds(), 0) : 0)));
const footD = Math.max(0, ...feet.map((f) => (f ? span(f.bounds(), 1) : 0)));
if (sculpted && !stand)
  for (const [i, f] of feet.entries()) {
    const b = heads[i].boundingBox();
    check(span(f.bounds(), 0) >= span(b, 0) * 0.18 && f.area() >= span(b, 0) * span(b, 1) * 0.04, "pedestal foot too small to stand");
  }
const gap = H * 0.025;
let widths = heads.map((m) => span(m.boundingBox(), 0));
let socleH = hs;
// Two separate portraits side by side (legacy two-photo-set jobs): keep the plate limit, keep the height.
if (heads.length === 2) {
  const fit = (232 - gap) / (widths[0] + widths[1]);
  if (fit < 1) {
    check(fit >= 0.85, "pair needs a larger build plate");
    for (let i = 0; i < 2; i++) heads[i] = heads[i].scale(fit);
    widths = heads.map((m) => span(m.boundingBox(), 0));
    socleH = H - hp + SEAT - span(heads[0].boundingBox(), 2);
  }
}
// Portrait footprint.
const BW = widths.reduce((a, b) => a + b, 0) + gap * (heads.length - 1);
const BD = Math.max(...heads.map((m) => span(m.boundingBox(), 1)));
const text = inscription ? inscription.trim() : "";

let W, D, shape, plinth, lettering, ys;
let top = hp; // height of the plinth's top face, where the socle stands
if (museum) {
  // Round stepped base; with an inscription its front is cut flat to carry the letters.
  const step = (w) => Math.min(4, Math.max(1.8, w * 0.03));
  const letterH = Math.min(hp * 0.56, 10);
  W = roomFor(text, Math.max(H * 0.5, BW * 0.66, footW + 12, footD + 12), (w) => (w - 2.6 * step(w)) * 0.6 - 6, () => letterH);
  D = W;
  shape = ellipse;
  const k = step(W);
  plinth = tiers(ellipse(W, D), hp, [
    [0.36, 0, true],
    [0.12, k * 0.5, false],
    [0.52, k * 1.3, true],
  ]);
  ys = 0;
  if (text) {
    const yc = (D / 2 - k * 1.3) * 0.8;
    plinth = plinth.trimByPlane([0, 1, 0], -yc);
    lettering = onFront(letters(text, (W - 2.6 * k) * 0.6 - 6, letterH), -yc, hp / 2);
  }
} else if (base === "classic") {
  // Stepped oval. With an inscription the front is cut flat (a "D" plan) to carry the letters.
  const step = (w) => Math.min(5, Math.max(2, w * 0.035));
  const letterH = Math.min(hp * 0.56, 10);
  // The flat front facet is 60 % of the upper tier, minus a 3 mm margin each side.
  W = roomFor(text, Math.max(H * 0.6, BW * 0.84, footW + 14), (w) => (w - 3.1 * step(w)) * 0.6 - 6, () => letterH);
  D = Math.max(H * 0.46, BD * 0.86, footD + 14);
  shape = ellipse;
  const k = step(W);
  // A classical moulding: a base band, a small fillet step, the body, and a narrow top tier.
  plinth = tiers(ellipse(W, D), hp, [
    [0.3, 0, true],
    [0.1, k * 0.45, false],
    [0.44, k, true],
    [0.16, k * 1.55, true],
  ]);
  ys = 0;
  if (text) {
    const yc = (D / 2 - k * 1.55) * 0.8;
    plinth = plinth.trimByPlane([0, 1, 0], -yc);
    const facet = (W - 3.1 * k) * 0.6;
    lettering = onFront(letters(text, facet - 6, letterH), -yc, hp / 2);
  }
} else if (base === "heart") {
  // A wide heart seen from above. The portrait stands over the lobes, the name sits in front of it.
  // The foot stands at 13 % behind the centre: the heart must reach past its back edge.
  const depthOf = (w) => Math.max(w * 0.9, BD * 1.42, footD * 1.8);
  const letterH = (w) => Math.min(11, depthOf(w) * 0.1);
  // A heart grows at most 1.2×: wider than that it stops looking like a stand.
  W = roomFor(text, Math.max(H * 0.78, BW * 1.1, footW * 1.8), (w) => w * 0.46, letterH, 4.5, 1.2);
  D = depthOf(W);
  shape = ellipse;
  const thick = plinthTop; // a heart reads best as a lighter slab
  const outline = heart(W, D);
  // A low band under a slightly inset body gives the heart a crisp, jewellery-box edge.
  plinth = tiers(outline, thick, [
    [0.32, 0, true],
    [0.68, 1.2, true],
  ]);
  // A fine raised border follows the heart's outline on its top face.
  const rim = outline.offset(-4.2, "Round").subtract(outline.offset(-5.4, "Round"));
  plinth = plinth.add(rim.extrude(0.8 + SINK).translate([0, 0, thick - SINK]));
  ys = D * 0.13;
  if (text) {
    const y = -D * 0.17;
    const fitted = letters(text, W * 0.46, letterH(W)).translate([0, y]);
    // Keep every letter inside the border with a margin, even near the point.
    lettering = onTop(fitted.intersect(outline.offset(-7, "Round")).translate([0, -y]), y, thick);
  }
  // The socle starts on this thinner slab: lengthen it so the total height stays exact.
  socleH += hp - thick;
  top = thick;
} else {
  // Minimal: a rounded rectangle, the name on its flat front face.
  const letterH = Math.min(hp * 0.56, 10);
  W = roomFor(text, Math.max(H * 0.58, BW * 0.8, footW + 14), (w) => w * 0.86 - 8, () => letterH);
  D = Math.max(H * 0.44, BD * 0.84, footD + 14);
  shape = rounded;
  // A clean block with a 45° chamfer at the foot and a soft bevel on top: modern and quiet,
  // the name on the flat front face. The chamfer grows outward at 45°, so it needs no support.
  const c = 1.2;
  plinth = rounded(W - 2 * c, D - 2 * c)
    .extrude(c + 0.01, 0, 0, [W / (W - 2 * c), D / (D - 2 * c)])
    .add(slab(rounded(W, D), hp - c, c));
  ys = 0;
  if (text) lettering = onFront(letters(text, W * 0.86 - 8, letterH), -D / 2, c + (hp - c - 1.6) / 2);
}

let foot = plinth;
const seats = heads.map((m, i) => ({ w: widths[i], d: span(m.boundingBox(), 1) }));
let x = -BW / 2;
for (const [i, s] of seats.entries()) {
  const mid = seats.length === 1 ? 0 : x + s.w / 2;
  if (sculpted && !stand) {
    // The portrait brings its own pedestal: it stands straight on the plinth.
    foot = foot.add(heads[i].translate([mid, ys, top - SEAT]));
  } else if (museum) {
    // The seat matches the tapered chest; the pedestal foot fills the base's top tier.
    const seat = Math.max(H * 0.09, s.w * 0.2);
    const rb = Math.min(W / 2 - Math.min(4, Math.max(1.8, W * 0.03)) * 1.3 - 1.5, seat * 2.2);
    foot = foot.add(trumpet(rb, seat, socleH + 0.5).translate([mid, ys, top - 0.5]));
    foot = foot.add(taper(heads[i], seat * 0.97).translate([mid, ys, top + socleH - SEAT]));
  } else {
    const sw = Math.min(Math.max(s.w * 0.5, H * 0.26), W * 0.8),
      sd = Math.min(Math.max(s.d * 0.6, H * 0.2), D * 0.8);
    foot = foot.add(socle(shape, sw, sd, socleH + 0.5).translate([mid, ys, top - 0.5]));
    foot = foot.add(heads[i].translate([mid, ys, top + socleH - SEAT]));
  }
  x += s.w + gap;
}
if (lettering) foot = foot.add(lettering);
const dims = foot.boundingBox();
check(foot.status() === "NoError" && foot.volume() > 0 && foot.decompose().length === 1, "model needs manual inspection");
check(Math.max(span(dims, 0), span(dims, 1)) <= 245, "check build plate");
check(Math.abs(span(dims, 2) - H) < 0.1, "check height");
if (stand) {
  stl(foot, "stand.stl");
  console.log(JSON.stringify({ mm: [0, 1, 2].map((i) => Math.round(span(dims, i) * 10) / 10) }));
  process.exit(0);
}
stl(foot, "print.stl");
const draft = foot.simplify(0.36);
check(draft.status() === "NoError" && draft.numTri() > 0, "preview");
stl(draft, "preview.stl");
console.log(JSON.stringify({ mm: [0, 1, 2].map((i) => Math.round(span(dims, i) * 10) / 10), triangles: foot.numTri() }));

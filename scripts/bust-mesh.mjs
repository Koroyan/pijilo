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
const { count, height, base, inscription, joint = false, turns = [] } = JSON.parse(options);
const wasm = await Module();
wasm.setup();
const { Manifold: M, Mesh, CrossSection: CS } = wasm;
const check = (ok, message) => {
  if (!ok) throw new Error(message);
};
const box = (w, d, h, z) => M.cube([w, d, h], true).translate([0, 0, z + h / 2]);
const disc = (w, d, h, z) =>
  M.cylinder(h, 1, 1, 96)
    .scale([w / 2, d / 2, 1])
    .translate([0, 0, z]);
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
  // Remove the lowest 4% to give the support a flat mating surface.
  const trimmed = model.trimByPlane([0, 0, 1], b.min[2] + span(b, 2) * 0.04);
  if (joint) check(trimmed.decompose().length === 1, "couple must be joined above the base");
  const t = trimmed.boundingBox();
  return trimmed.translate([-center(t, 0), -center(t, 1), -t.min[2]]).scale(target / span(t, 2));
}

// Use the project's local font files. Never ask the image model to spell names.
function letters(value, w, h) {
  const fonts = ["noto-serif-georgian/georgian-700", "noto-serif-georgian/latin-700", "cormorant-garamond/cyrillic-600"].map(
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
  const cs = CS.evenOdd(contours);
  const b = cs.bounds();
  const scale = Math.min(w / span(b, 0), h / span(b, 1));
  check(scale > 0 && Number.isFinite(scale), "inscription size");
  return cs
    .translate([-center(b, 0), -center(b, 1)])
    .scale(scale)
    .offset(0.12)
    .simplify(0.025)
    .extrude(1.05)
    .rotate([90, 0, 0]);
}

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

const plinth = height * 0.135;
let shoulder = height * 0.185;
const heads = [];
for (let i = 0; i < count; i++) heads.push(await portrait(i, height - shoulder));
// For wide couples preserve proportions and overall height by raising both mounts equally.
const gap = height * 0.025;
const spanX = heads.reduce((w, m) => w + span(m.boundingBox(), 0), 0);
const fit = (244 - gap * (count - 1) - 4) / spanX;
if (count === 2 && fit < 1) {
  check(fit >= 0.85, "pair needs a larger build plate");
  for (let i = 0; i < count; i++) heads[i] = heads[i].scale(fit);
  shoulder = height - (height - shoulder) * fit;
}
const bounds = heads.map((m) => m.boundingBox());
const widths = bounds.map((b) => span(b, 0));
const width = Math.max(height * 0.64, widths.reduce((x, y) => x + y, 0) + gap * (count - 1) + 4);
const depth = Math.max(height * 0.48, ...bounds.map((b) => span(b, 1) * 0.88));
let foot;
if (base === "classic") {
  foot = disc(width, depth, plinth * 0.25, 0)
    .add(disc(width * 0.93, depth * 0.92, plinth, 0.0))
    .add(disc(width * 0.98, depth * 0.98, plinth * 0.18, plinth * 0.85));
} else if (base === "heart") {
  const path = Array.from({ length: 160 }, (_, k) => {
    const a = (k * Math.PI) / 80;
    return [
      (Math.sin(a) ** 3 * width) / 2,
      ((13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2) * depth) / 29,
    ];
  });
  foot = CS.evenOdd([path]).extrude(plinth);
} else {
  foot = box(width, depth, plinth, 0);
}
let x = -width / 2 + 2;
for (const [i, head] of heads.entries()) {
  const mid = count === 1 ? 0 : x + widths[i] / 2;
  const post = disc(Math.min(widths[i] * 0.62, height * 0.42), depth * 0.63, shoulder - plinth + height * 0.06, plinth - 1);
  foot = foot.add(post.translate([mid, 0, 0])).add(head.translate([mid, 0, shoulder]));
  x += widths[i] + gap;
}
if (inscription) {
  const w = width * 0.84,
    front = -depth * 0.55;
  foot = foot.add(box(w, depth * 0.38, plinth * 0.85, plinth * 0.075).translate([0, front + depth * 0.19, 0]));
  foot = foot.add(letters(inscription, w - 5, plinth * 0.57).translate([0, front + 0.25, plinth / 2]));
}
const dims = foot.boundingBox();
check(foot.status() === "NoError" && foot.volume() > 0 && foot.decompose().length === 1, "model needs manual inspection");
check(Math.abs(span(dims, 2) - height) < 0.1 && Math.max(span(dims, 0), span(dims, 1)) <= 245, "check build plate");
stl(foot, "print.stl");
const draft = foot.simplify(0.36);
check(draft.status() === "NoError" && draft.numTri() > 0, "preview");
stl(draft, "preview.stl");
console.log(JSON.stringify({ mm: [0, 1, 2].map((i) => Math.round(span(dims, i) * 10) / 10), triangles: foot.numTri() }));

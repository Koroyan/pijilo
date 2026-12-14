// PIJILO String Art: from the customer's prepared photo to everything the studio needs.
//   node scripts/string-art-mesh.mjs <dir> '<options json>'
// Reads <dir>/target.png (RES×RES darkness, written by the order route). Writes:
//   sequence.json, instructions.txt, preview.png, frame.stl (one piece) or frame-1…4.stl (4 parts)
// and prints a JSON summary. Units: millimetres, Z up. Isolated CPU process; never runs user code.
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Module from "manifold-3d";
import opentype from "opentype.js";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const E = await import(pathToFileURL(join(root, "src", "lib", "string-art", "engine.ts")).href);
const [dir, options] = process.argv.slice(2);
const opt = JSON.parse(options);
const { shape, size, pins: n, density, reference = "", threadColor = "black" } = opt;
const check = (ok, message) => {
  if (!ok) throw new Error(message);
};
check(E.shapes.includes(shape) && E.sizes.includes(size) && E.pinCounts.includes(n), "options");
// Printed pins where there is room, metal nails in printed holes for dense pin rows.
const style = E.pinStyle(shape, size, n);
check(style, "that many pins do not fit this frame");

// ---- 1. The thread path, from the same engine the customer's browser used. ----
const R = E.RES;
const { data, info } = await sharp(join(dir, "target.png")).greyscale().raw().toBuffer({ resolveWithObject: true });
check(info.width === R && info.height === R, "target size");
const target = new Uint8Array(data.buffer, data.byteOffset, R * R);
const plan = E.problem({ shape, pins: n, size, density, target });
const approved = join(dir, "approved.json");
// Reproduce the exact path the customer saw, even across JS runtimes.
// Legacy orders and standalone jobs compute from the stored target instead.
const sequence = existsSync(approved) ? JSON.parse(readFileSync(approved, "utf8")) : E.solveAll(plan).sequence;
check(E.validSequence(plan, sequence), "invalid pin sequence");
const metres = E.threadMetres(shape, n, sequence, size);
const save = (name, bytes) => {
  writeFileSync(join(dir, name + ".part"), bytes);
  renameSync(join(dir, name + ".part"), join(dir, name));
};
save("sequence.json", JSON.stringify({ shape, size, pins: n, sequence, metres }));

// ---- 2. Winding instructions. ----
const lines = sequence.length - 1;
const rows = [];
for (let k = 1; k < sequence.length; k += 10) {
  const chunk = sequence.slice(k, k + 10);
  rows.push(`${String(k).padStart(5)}–${String(k + chunk.length - 1).padEnd(5)}  ${chunk.map((p) => String(p).padStart(3)).join("  ")}`);
}
const shapeName = { circle: "წრე / circle", square: "კვადრატი / square", heart: "გული / heart" }[shape];
save(
  "instructions.txt",
  [
    `PIJILO · String Art${reference ? " · " + reference : ""}`,
    ``,
    `ფორმა / Shape: ${shapeName} · ${size / 10} სმ · ${n} ლურსმანი / pins · ${lines} ხაზი / lines`,
    `ძაფი / Thread: ≈ ${metres} მ / m · ${threadColor === "white" ? "თეთრი / white" : "შავი / black"} 0.18 მმ პოლიესტერი / polyester`,
    style === "nail"
      ? `ლურსმნები / Pins: ${n} ც. ლითონის ლურსმანი ${E.nail.d} × ${E.nail.length} მმ, ჩაარჭე ჩარჩოს ხვრელებში / ${n} metal nails ${E.nail.d} × ${E.nail.length} mm, pressed into the frame's holes`
      : `ლურსმნები / Pins: დაბეჭდილია ჩარჩოსთან ერთად / printed with the frame`,
    ``,
    `ლურსმანი 0 ზემოთაა, ნომრები საათის ისრის მიმართულებით იზრდება (ყოველი მე-10 ნომერი დაბეჭდილია ჩარჩოზე).`,
    `Pin 0 is at the top; numbers increase clockwise (every 10th number is printed on the frame).`,
    `მიაბი ძაფი 0 ლურსმანს და მიჰყევი რიგს, თითოეულ ლურსმანს ერთხელ შემოახვიე. ბოლოს ძაფი მიაბი ბოლო ლურსმანს.`,
    `Tie the thread to pin 0 and follow the order, wrapping once around each pin. Tie off at the last pin.`,
    `ძაფი ყოველთვის მსუბუქად დაჭიმე, არა ძალიან. / Keep the thread gently taut, never tight.`,
    ``,
    `  ნაბიჯი / steps   ლურსმნები / pins`,
    ...rows,
    ``,
  ].join("\r\n"),
);

// ---- 3. Preview: the threads as they will look, with the frame band. ----
{
  const S = 1400;
  const half = E.pinSpan(size) / 2;
  const mmToPx = (S / 2 - 4) / (half + E.frame.band - E.frame.inset);
  const c = S / 2;
  const toPx = ([x, y]) => [c + x * half * mmToPx, c + y * half * mmToPx];
  const pp = E.pins(shape, n).map(toPx);
  const acc = new Float32Array(S * S);
  const alpha = Math.min(1, E.frame.width * mmToPx) * 0.9;
  const plot = (x, y, cov) => {
    if (x >= 0 && y >= 0 && x < S && y < S) {
      const i = y * S + x;
      acc[i] = 1 - (1 - acc[i]) * (1 - alpha * cov);
    }
  };
  for (let k = 1; k < sequence.length; k++) {
    let [x0, y0] = pp[sequence[k - 1]],
      [x1, y1] = pp[sequence[k]];
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    if (steep) [x0, y0, x1, y1] = [y0, x0, y1, x1];
    if (x0 > x1) [x0, x1, y0, y1] = [x1, x0, y1, y0];
    const g = (y1 - y0) / (x1 - x0 || 1);
    let y = y0;
    for (let x = Math.round(x0); x <= Math.round(x1); x++) {
      const f = y - Math.floor(y);
      if (steep) {
        plot(Math.floor(y), x, 1 - f);
        plot(Math.floor(y) + 1, x, f);
      } else {
        plot(x, Math.floor(y), 1 - f);
        plot(x, Math.floor(y) + 1, f);
      }
      y += g;
    }
  }
  const white = threadColor === "white";
  const bg = white ? [24, 26, 28] : [251, 249, 245];
  const fg = white ? [245, 245, 242] : [20, 20, 22];
  const img = Buffer.alloc(S * S * 3);
  for (let i = 0; i < S * S; i++)
    for (let ch = 0; ch < 3; ch++) img[i * 3 + ch] = Math.round(bg[ch] + (fg[ch] - bg[ch]) * acc[i]);
  // The band and pins on top, as an SVG overlay.
  const ring = E.outline(shape).map(toPx);
  const path = ring.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("") + "Z";
  const band = (E.frame.band * mmToPx).toFixed(1);
  const overlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">` +
      `<path d="${path}" fill="none" stroke="#c8b99c" stroke-width="${band}" stroke-linejoin="round" transform="translate(0,0)" opacity="0.95"/>` +
      pp
        .map(
          ([x, y]) =>
            `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${Math.max(1.2, ((style === "nail" ? E.nail.d : E.frame.pinD) / 2) * mmToPx).toFixed(1)}" fill="${style === "nail" ? "#9a9aa0" : "#8d7b5a"}"/>`,
        )
        .join("") +
      `</svg>`,
  );
  const png = await sharp(img, { raw: { width: S, height: S, channels: 3 } })
    .composite([{ input: overlay }])
    .png()
    .toBuffer();
  save("preview.png", png);
}

// ---- 4. The frame to print. ----
const wasm = await Module();
wasm.setup();
const { Manifold: M, Mesh, CrossSection: CS } = wasm;
const F = E.frame;
const half = E.pinSpan(size) / 2;
// Normalised (y down) → mm (y up), so the printed frame matches the picture seen from the front.
const mm = ([x, y]) => [x * half, -y * half];
const pinPts = E.pins(shape, n).map(mm);
// CrossSection keeps only counter-clockwise polygons (a clockwise one comes out empty): orient first.
const ccw = (poly) => {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i],
      [x1, y1] = poly[(i + 1) % poly.length];
    a += x0 * y1 - x1 * y0;
  }
  return a < 0 ? [...poly].reverse() : poly;
};
const region = (poly) => new CS([ccw(poly)], "NonZero");
const curve = region(E.outline(shape).map(mm));
const band2d = curve.offset(F.band - F.inset, "Round", 2, 96).subtract(curve.offset(-F.inset, "Round", 2, 96));
// Nails need a thicker band to grip them.
const thick = style === "nail" ? E.nail.thick : F.thick;
// The band with a soft stepped chamfer on its top edges.
const b = 0.8;
let frame = band2d
  .extrude(thick - 2 * b)
  .add(band2d.offset(-b, "Round").extrude(b).translate([0, 0, thick - 2 * b]))
  .add(band2d.offset(-2 * b, "Round").extrude(b).translate([0, 0, thick - b]));
const parts = [frame];
if (style === "printed") {
  // Pins: a flared foot for strength, a straight shank, a small chamfered tip (all print without supports).
  const r = F.pinD / 2;
  const pin = M.cylinder(1.4, r + 0.7, r, 32)
    .add(M.cylinder(F.pinH - 2, r, r, 32).translate([0, 0, 1.39]))
    .add(M.cylinder(0.6, r, r - 0.4, 32).translate([0, 0, F.pinH - 0.61]))
    .translate([0, 0, thick - 0.2]);
  parts.push(...pinPts.map(([x, y]) => pin.translate([x, y, 0])));
}
// Outward direction at each pin (away from the inside of the outline).
const normalAt = (i) => {
  const [ax, ay] = pinPts[(i - 1 + n) % n],
    [bx, by] = pinPts[(i + 1) % n];
  // Points run clockwise seen from the front (y up): the outward normal is the tangent turned left.
  const tx = bx - ax,
    ty = by - ay,
    l = Math.hypot(tx, ty) || 1;
  return [-ty / l, tx / l];
};
// Raised numbers every 10th pin, between the pin and the outer edge, reading outward.
const font = opentype.loadSync(join(root, "node_modules/@fontsource/noto-serif-georgian/files/noto-serif-georgian-latin-700-normal.woff"));
function digits(text, height) {
  const contours = [];
  for (const c of font.getPath(text, 0, 0, 100).commands) {
    if (c.type === "M") contours.push([[c.x, -c.y]]);
    else if (c.type === "L") contours.at(-1).push([c.x, -c.y]);
    else if (c.type === "Q" || c.type === "C") {
      const line = contours.at(-1);
      const [u, v] = line.at(-1);
      for (let k = 1; k <= 8; k++) {
        const t = k / 8,
          a = 1 - t;
        line.push(
          c.type === "Q"
            ? [a * a * u + 2 * a * t * c.x1 + t * t * c.x, a * a * v - 2 * a * t * c.y1 - t * t * c.y]
            : [a ** 3 * u + 3 * a * a * t * c.x1 + 3 * a * t * t * c.x2 + t ** 3 * c.x, a ** 3 * v - 3 * a * a * t * c.y1 - 3 * a * t * t * c.y2 - t ** 3 * c.y],
        );
      }
    }
  }
  const cs = CS.evenOdd(contours);
  const bb = cs.bounds();
  const s = height / 72; // cap height of the font at size 100 ≈ 72 units
  return cs.translate([-(bb.min[0] + bb.max[0]) / 2, -(bb.min[1] + bb.max[1]) / 2]).scale(s);
}
// Frames over 250 mm print in four parts, cut between pin c and c+1 just past each axis: the pin
// nearest each axis direction, 3 pins on (so pin 0 at the top keeps its number). Pins follow arc
// length, so on a heart the axis pins are not at quarter counts. Numbers right at a joint are left out.
const split = size > 250;
const angleOf = ([x, y]) => {
  const a = Math.atan2(x, y); // from the top, clockwise
  return a < 0 ? a + 2 * Math.PI : a;
};
const cutAfter = [0, 1, 2, 3].map((k) => {
  let best = 0,
    bestD = Infinity;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(angleOf(pinPts[i]) - (k * Math.PI) / 2);
    const wrap = Math.min(d, 2 * Math.PI - d);
    if (wrap < bestD) {
      bestD = wrap;
      best = i;
    }
  }
  return (best + 3) % n;
});
const nearCut = (i) =>
  split &&
  cutAfter.some((c) => {
    const d = Math.abs(i - (c + 0.5));
    return Math.min(d, n - d) < 2.5;
  });
for (let i = 0; i < n; i += 10) {
  if (nearCut(i)) continue;
  const [x, y] = pinPts[i];
  const [nx, ny] = normalAt(i);
  const d = (F.band - F.inset) / 2 + 2.6; // past the pin, toward the outer edge
  const label = digits(String(i), 3.2)
    .rotate((Math.atan2(ny, nx) * 180) / Math.PI - 90)
    .translate([x + nx * d, y + ny * d]);
  parts.push(label.extrude(1.0).translate([0, 0, thick - 0.4]));
}
frame = M.union(parts);
if (style === "nail") {
  // A straight hole for each nail (a firm press fit), with a small lead-in at the top.
  const r = E.nail.hole / 2;
  const hole = M.cylinder(thick + 2, r, r, 16)
    .translate([0, 0, -1])
    .add(M.cylinder(0.5, r, r + 0.45, 16).translate([0, 0, thick - 0.49]));
  frame = frame.subtract(M.union(pinPts.map(([x, y]) => hole.translate([x, y, 0]))));
}
// Two countersunk screw holes near the top, in the outer half of the band, between pins.
{
  // Ø4.5 mm for a 3.5–4 mm wood screw, countersunk to Ø7.2 so the head sits flush. It stays inside
  // the band's outer edge and clear of the pins' feet.
  const hole = M.cylinder(thick + 2, 2.25, 2.25, 32)
    .translate([0, 0, -1])
    .add(M.cylinder(1.2, 2.25, 3.3, 32).translate([0, 0, thick - 1.19]));
  for (const side of [-1, 1]) {
    // The top-most pin on each side of the centre line, at about a sixth of the width.
    let best = 0,
      bestScore = -Infinity;
    for (let i = 0; i < n; i++) {
      const [x, y] = pinPts[i];
      if (x * side <= half * 0.14) continue;
      const s = y - Math.abs(x - side * half * 0.34) * 0.6;
      if (s > bestScore) {
        bestScore = s;
        best = i;
      }
    }
    const [x0, y0] = pinPts[best],
      [x1, y1] = pinPts[(best + side + n) % n];
    const [nx, ny] = normalAt(best);
    const d = 5.2;
    frame = frame.subtract(hole.translate([(x0 + x1) / 2 + nx * d, (y0 + y1) / 2 + ny * d, 0]));
  }
}

// ---- 5. Large frames: four interlocking parts that fit a 256 mm bed. ----
// Boolean cuts can leave hair-thin slivers (< 20 mm³; a pin alone is ≈ 96 mm³): drop them. Anything
// bigger that came loose means the part is broken, so it fails loudly instead.
const clean = (m, label) => {
  const parts = m.decompose().filter((p) => p.volume() >= 20);
  check(parts.length === 1, `${label} is in ${parts.length} pieces`);
  return parts[0];
};
frame = clean(frame, "frame");
const files = [];
const bed = 255; // Bambu Lab P2S: 256 × 256 mm
const bounds = frame.boundingBox();
const span = (bb, i) => bb.max[i] - bb.min[i];
check(frame.status() === "NoError" && frame.volume() > 0, "frame mesh");
if (!split) {
  check(Math.max(span(bounds, 0), span(bounds, 1)) <= bed, "frame fits the bed");
  files.push(["frame.stl", frame]);
} else {
  // Cuts along the two axes, turned by half a pin step so they pass between pins.
  // Each cut runs from the centre through the midpoint between pins c and c+1 (angle from the top, clockwise).
  const dirs = cutAfter
    .map((c) => {
      const [ax, ay] = pinPts[c],
        [bx, by] = pinPts[(c + 1) % n];
      const a = Math.atan2((ax + bx) / 2, (ay + by) / 2);
      return a < 0 ? a + 2 * Math.PI : a;
    })
    .sort((x, y) => x - y);
  const far = size * 2;
  const along = (a) => [Math.sin(a), Math.cos(a)]; // angle measured from the top, clockwise (y up)
  // Where a cut crosses the band: the middle of the band on that ray.
  const crossing = (a) => {
    const [ux, uy] = along(a);
    let bestT = 0;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pinPts[i],
        [bx, by] = pinPts[(i + 1) % n];
      // Ray (0,0)+t·u against segment a→b.
      const ex = bx - ax,
        ey = by - ay;
      const den = ux * ey - uy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (ax * ey - ay * ex) / den,
        s = (ax * uy - ay * ux) / den;
      if (t > 0 && s >= 0 && s <= 1) bestT = Math.max(bestT, t);
    }
    // 6.2 mm outward of the pin line: clear of the pins' flared feet, inside the band's outer edge.
    return bestT + 6.2;
  };
  // A dovetail key across each cut. It grows out of the part counter-clockwise of the cut (v < 0) and
  // locks into a socket in the part clockwise of it: narrow at the cut, wider inside the neighbour.
  const key = (a, grow) => {
    const [ux, uy] = along(a);
    const tx = uy,
      ty = -ux; // clockwise tangent
    const t = crossing(a);
    const cx = ux * t,
      cy = uy * t;
    const neck = 4 + grow,
      tail = 6.8 + grow,
      depth = 6.5 + grow;
    const pt = (u, v) => [cx + ux * u + tx * v, cy + uy * u + ty * v];
    const poly = [pt(-neck / 2, -0.6), pt(neck / 2, -0.6), pt(tail / 2, depth), pt(-tail / 2, depth)];
    return region(poly).extrude(thick + 2).translate([0, 0, -1]);
  };
  const wedgeOf = (k) => {
    const a0 = dirs[k],
      a1 = dirs[(k + 1) % 4] + (k === 3 ? 2 * Math.PI : 0);
    const wedge = [[0, 0]];
    for (let s = 0; s <= 16; s++) {
      const [x, y] = along(a0 + ((a1 - a0) * s) / 16);
      wedge.push([x * far, y * far]);
    }
    return { a0, a1, area: region(wedge) };
  };
  const key2d = (a, grow) => key(a, grow).slice(thick / 2);
  // A joint gets a dovetail only where the band is wide enough to take the socket without being cut
  // through (e.g. not in the heart's narrow cleft); there the parts are simply glued end to end.
  const keyed = dirs.map((a, c) => {
    const after = wedgeOf(c).area.intersect(band2d);
    return after.subtract(key2d(a, 0.3)).decompose().length === after.decompose().length;
  });
  for (let k = 0; k < 4; k++) {
    const { a0, a1, area } = wedgeOf(k);
    let part = frame.intersect(area.extrude(F.thick + F.pinH + 10).translate([0, 0, -5]));
    // Its clockwise end (a1) grows the key into the next part; its start (a0) takes the previous key,
    // with 0.3 mm clearance for an easy, glue-ready fit.
    if (keyed[(k + 1) % 4]) part = part.add(key(a1, 0).intersect(band2d.extrude(thick)));
    if (keyed[k]) part = part.subtract(key(a0, 0.3));
    part = clean(part, `part ${k + 1}`);
    const pb = part.boundingBox();
    check(Math.max(span(pb, 0), span(pb, 1)) <= bed, `part ${k + 1} is ${span(pb, 0).toFixed(1)} × ${span(pb, 1).toFixed(1)} mm`);
    files.push([`frame-${k + 1}.stl`, part]);
  }
}
for (const [name, m] of files) {
  const mesh = m.getMesh();
  const { vertProperties: v, triVerts: idx, numProp: stride } = mesh;
  const out = Buffer.alloc(84 + (idx.length / 3) * 50);
  out.write(`PIJILO string art ${reference} / mm / Z up`.slice(0, 79));
  out.writeUInt32LE(idx.length / 3, 80);
  let at = 84;
  for (let i = 0; i < idx.length; i += 3) {
    const p = [0, 1, 2].map((k) => [v[idx[i + k] * stride], v[idx[i + k] * stride + 1], v[idx[i + k] * stride + 2]]);
    const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2];
    const wx = p[2][0] - p[0][0], wy = p[2][1] - p[0][1], wz = p[2][2] - p[0][2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1;
    for (const q of [[nx / l, ny / l, nz / l], ...p]) {
      out.writeFloatLE(q[0], at);
      out.writeFloatLE(q[1], at + 4);
      out.writeFloatLE(q[2], at + 8);
      at += 12;
    }
    at += 2;
  }
  save(name, out);
}
const bb = frame.boundingBox();
console.log(
  JSON.stringify({
    lines,
    metres,
    style,
    parts: files.length,
    files: files.map(([name]) => name),
    mm: [0, 1, 2].map((i) => Math.round(span(bb, i) * 10) / 10),
  }),
);

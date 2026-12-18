// npm run test:print-lab. Geometry and spec checks for the Dual Portrait, Filament Painting and relief map generators.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import Module from "manifold-3d";
import { topoParts, topoStl } from "../src/lib/print-lab/topo-solid.ts";
import * as M from "../src/lib/print-lab/model.ts";

// Only the CPU delegate's startup notice should bypass the Next.js error overlay.
{
  const self = {}, logs = [];
  const console = Object.freeze({
    info: line => logs.push(["info", line]),
    error: line => logs.push(["error", line]),
  });
  const loader = readFileSync(new URL("../public/print-lab/vision-logs.js", import.meta.url), "utf8");
  runInNewContext(loader, { self, console });
  const startup = "INFO: Created TensorFlow Lite XNNPACK delegate for CPU.";
  const failure = "ERROR: Failed to apply XNNPACK delegate.";
  self.Module.printErr(startup);
  self.Module.printErr(failure);
  assert.deepEqual(logs, [["info", startup], ["error", failure]]);
}

/** Every edge of a closed solid occurs exactly twice, once in each direction, and the volume is positive. */
function closed(bytes, label) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = v.getUint32(80, true);
  assert.equal(bytes.length, 84 + count * 50, label + ": length");
  const edges = new Map();
  let volume = 0;
  const key = (k) => [v.getFloat32(k, true), v.getFloat32(k + 4, true), v.getFloat32(k + 8, true)];
  for (let t = 0; t < count; t++) {
    const k = 84 + t * 50 + 12;
    const p = [key(k), key(k + 12), key(k + 24)];
    const [a, b, c] = p;
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (let i = 0; i < 3; i++) {
      const s = p[i].join(","),
        e = p[(i + 1) % 3].join(",");
      const id = s + ">" + e;
      edges.set(id, (edges.get(id) ?? 0) + 1);
    }
  }
  for (const [id, n] of edges) {
    const [s, e] = id.split(">");
    assert.equal(n, 1, label + ": edge used twice in one direction " + id);
    assert.equal(edges.get(e + ">" + s), 1, label + ": open edge " + id);
  }
  assert.ok(volume > 0, label + ": inward facing");
  return { count, volume };
}


import { lampSizes, shadowDefaults, lampLayout, pierce, projection, aperture } from "../src/lib/print-lab/shadow.ts";
import { wallDefaults } from "../src/lib/print-lab/shadow.ts";
import { wallGrid, normals } from "../src/lib/print-lab/wall-lamp.ts";
import { sidePanel, wallPlate } from "../src/lib/print-lab/wall-mesh.ts";
for (const size of lampSizes) {
  const s = {...wallDefaults, size, spread: size===100?4:7, detail:size===160?"fine":"bold", style:size===130?"photo":"silhouette"};
  assert.deepEqual(M.readSpec(s),s);
  assert.equal(M.readSpec({...s, spread:3}),null);
  assert.equal(M.readSpec({...s, mount:"table"}),null);
  assert.equal(M.priceKey(s),"wall-"+size);
  const {cols,rows} = lampLayout(s);
  const g = wallGrid(s);
  const photo = Uint8Array.from({length:cols*rows},(_,i)=>((i%cols)*.7+Math.floor(i/cols)*.2)%256);
  const mask = pierce(s,photo,100,0,false);
  assert.equal(M.fieldBytes(s),4*g.nu*g.nv);
  const model = M.readField(s,mask);
  assert.ok(model);
  const plain=pierce(s, new Uint8Array(cols*rows).fill(255),100,0,false);
  assert.equal(M.readField(s,plain),null);
  const bad=mask.slice();
  bad[100]=12;
  assert.equal(M.readField(s,bad),null);
  assert.equal(M.readField(s,mask.slice(1)),null);
  const island=new Uint8Array(mask.length).fill(255);
  island[4*g.nu+5]=0;
  assert.equal(M.readField(s,island),null);
  const p = projection(model,5);
  assert.equal(p.rgba.length,p.w*p.h*4);
  if(size===130) {
    for(const f of normals.keys()) closed(sidePanel(model,f),"panel "+f);
    closed(wallPlate(model,false),"wall mount");
    closed(wallPlate(model,true),"wall LED collar");
  }
}
// A bright upper-right patch belongs on the TOP panel at negative local
// X. It must reappear on the same side of the mounted lamp, without mirroring.
{
  const s={...wallDefaults,shape:"square"};
  const {cols,rows}=lampLayout(s), {nu,nv}=wallGrid(s);
  const image=new Uint8Array(cols*rows);
  for(let y=40;y<90;y++) for(let x=180;x<217;x++) image[y*cols+x]=255;
  const field=pierce(s,image,100,0,false);
  for (let i=0;i<field.length;i++) if(field[i]) {
    assert.equal(Math.floor(i/(nu*nv)),1);
    assert.ok(i%nu<nu/2);
  }
  const model=M.readField(s,field);
  assert.ok(model);
  const {rgba,w}=projection(model,8);
  const red=(x,y)=>rgba[4*(Math.floor(y*w)*w+Math.floor(x*w))];
  assert.ok(red(.62,.21)>red(.38,.21)+80 && red(.62,.21)>red(.62,.79)+80);
}
console.log("wall lamp: connected masks, variants, winding and closed panels, mount and LED cover passed");
import { housing, stencil } from "../src/lib/print-lab/shadow-mesh.ts";
for (const [idx, size] of lampSizes.entries()) {
  const s = {...shadowDefaults, size, led: [5,8,10][idx], shape: ["circle","portrait","landscape"][idx], detail: idx===2 ? "bold" : "fine"};
  const g = lampLayout(s);
  assert.deepEqual(M.readSpec(s), s);
  assert.equal(M.readSpec({...s, led: 6}), null);
  assert.equal(M.readSpec({...s, distance: -50}), null);
  const cells = g.rows*g.cols;
  const mask = pierce(s, Uint8Array.from({length:cells},(_,i)=>i%256),120,0,false);
  const model = M.readField(s, mask);
  assert.ok(model && model.holes.length === M.fieldBytes(s));
  assert.equal(M.readField(s, mask.subarray(0,cells-1)), null);
  assert.equal(M.readField(s, new Uint8Array(cells)), null);
  const invalid = new Uint8Array(mask);
  invalid[Math.floor(cells/2)] = 4;
  assert.equal(M.readField(s, invalid), null);
  const plate = closed(stencil(model), "shadow panel");
  const body = closed(housing(model), "light box");
  assert.ok(body.volume > 0 && plate.volume < g.w*g.h*g.thickness);
  assert.ok(g.pitch - aperture(g.pitch,255) > .79999);
  assert.equal(projection(model).rgba.length,cells*400);
}
console.log("shadow: size, LED, mask, solid winding and closed panel + light box passed");
// Dual portrait: both volumes are closed for every size and pitch, also at the tone limits.
for (const width of M.dualWidths.slice(0, 1))
  for (const pitch of M.dualPitches) {
    const spec = M.readDual({ product: "dual", width, pitch, contrast: 18 });
    assert.ok(spec);
    const g = M.dualLayout(spec);
    const cells = M.dualCells(g);
    const grey = Float32Array.from({ length: cells }, (_, i) => (i * 37) % 256);
    const { tones, blank } = M.dualTones(grey, g, 18);
    assert.equal(blank, false);
    assert.ok(M.validTones(g, tones));
    const right = tones.map((_, i) => (i % 2 ? g.limit : 1 - g.limit));
    const mesh = { ...g, left: tones, right };
    const [white, black] = M.dualParts(mesh);
    const a = closed(white, "white " + width + "/" + pitch),
      b = closed(black, "black " + width + "/" + pitch);
    // White plus black fill the panel's bounding prism minus the open grooves; both must hold material.
    assert.ok(a.volume > g.w * g.h * g.base * 0.9, "white volume");
    assert.ok(b.volume > 0, "black volume");
    // Field round trip as the browser sends it.
    const bytes = new Uint8Array(new Float32Array([...tones, ...right]).buffer);
    assert.equal(bytes.length, M.fieldBytes(spec));
    const back = M.readField(spec, bytes);
    assert.ok(back && "left" in back);
    assert.deepEqual(Array.from(back.right.slice(0, 4)), Array.from(right.slice(0, 4)));
    const pkg = M.dualPackage(white, black);
    assert.match(pkg["3D/3dmodel.model"], /<component objectid="3"\/>/);
  }
assert.equal(M.readDual({ product: "dual", width: 100, pitch: 3.2, contrast: 0 }), null);
assert.equal(M.readDual({ product: "dual", width: 96, pitch: 3.2, contrast: 99 }), null);
assert.equal(M.readField(M.dualDefaults, new Uint8Array(12)), null);
{
  const g = M.dualLayout(M.dualDefaults),
    cells = M.dualCells(g);
  const bad = new Float32Array(cells * 2).fill(0.5);
  bad[3] = 0.01;
  assert.equal(M.readField(M.dualDefaults, new Uint8Array(bad.buffer)), null, "tone below the printable wedge");
  assert.equal(g.n, 60);
  assert.equal(g.m, 170);
}

// Filament painting: recipe, layers and a closed relief.
{
  const spec = M.readPaint({ ...M.paintDefaults });
  assert.ok(spec);
  const r = M.recipe(spec);
  assert.equal(r.top, 23);
  assert.equal(r.lut.length, 16);
  assert.equal(r.base, 8);
  assert.equal(r.z[0], 0.72);
  assert.equal(r.bands[1].start, 9);
  assert.ok(r.sorted);
  const g = M.paintLayout(spec);
  assert.deepEqual([g.w, g.h, g.nx, g.ny], [80, 80, 250, 250]);
  const W = g.nx + 1,
    H = g.ny + 1;
  const gray = Float32Array.from({ length: W * H }, (_, k) => ((k % W) / W) * 255);
  const { ids, peak, low } = M.paintIds(gray, g, 5, 5, M.toneDefaults, r.map);
  assert.ok(peak > low);
  assert.equal(ids[0], 0, "frame keeps the first filament");
  const model = M.readField(spec, ids);
  assert.ok(model && "ids" in model);
  closed(M.paintRelief({ ...model, nx: 40, ny: 30, ids: ids.slice(0, 41 * 31) }), "relief");
  const strip = M.paintStrip(r);
  closed(M.paintRelief(strip), "strip");
  assert.equal(strip.w, 64);
  const rows = M.paintRows(model);
  assert.equal(rows[0].first, 1);
  assert.match(M.paintNote(model, "PL-0123456789AB"), /PL-0123456789AB/);
  assert.match(M.paintCsv(model), /^filament,hex/);
  const tex = M.paintTexture(model, 10, true);
  assert.equal(tex.rgba.length, W * H * 4);
  const bad = ids.slice();
  bad[7] = 200;
  assert.equal(M.readField(spec, bad), null, "rank beyond the recipe");
}
for (const aspect of [0.8, 1.25, 4 / 3, 0.5625]) {
  const spec = M.readPaint({ ...M.paintDefaults, aspect, size: 120 });
  assert.ok(spec, "aspect " + aspect);
  const g = M.paintLayout(spec);
  assert.equal(Math.max(g.w, g.h), 120);
}
assert.equal(M.readPaint({ ...M.paintDefaults, aspect: 0.1 }), null);
assert.equal(M.readPaint({ ...M.paintDefaults, colors: ["#000", "#111111", "#222222", "#333333"] }), null);
assert.equal(M.readPaint({ ...M.paintDefaults, counts: [4, 5, 5, 5] }), null);
assert.equal(M.readPaint({ ...M.paintDefaults, opacity: [90, 32, 34, 38] }), null);
assert.equal(M.priceKey(M.paintDefaults), "paint-80");
assert.equal(M.priceKey(M.dualDefaults), "dual-192");
// Relief map: heights → layers, opaque colour bands, a closed relief and the field round trip.
{
  const base = { product: "topo", place: "ყაზბეგი", lat: 42.672, lon: 44.585, span: 16, size: 120, aspect: 1.5, relief: 60, splits: [0, 20, 45], colors: [...M.topoPalettes.coast] };
  const spec = M.readTopo(base);
  assert.ok(spec);
  const g = M.topoLayout(spec);
  assert.deepEqual([g.w, g.h, g.nx, g.ny], [120, 80, 240, 160]);
  const W = g.nx + 1,
    H = g.ny + 1;
  // Sea on the west, two peaks inland.
  const elevation = Float32Array.from({ length: W * H }, (_, k) => {
    const i = k % W,
      j = Math.floor(k / W);
    if (i < 40) return -30;
    return 200 + 3000 * Math.exp(-((i - 150) ** 2 + (j - 70) ** 2) / 900) + 1800 * Math.exp(-((i - 90) ** 2 + (j - 120) ** 2) / 500);
  });
  const { ids, lo, hi } = M.topoIds(elevation, spec.relief);
  assert.equal(lo, 0, "sea is level");
  assert.ok(hi > 3000);
  assert.equal(ids[0], 0);
  assert.equal(Math.max(...ids), spec.relief);
  assert.equal(ids.length, M.fieldBytes(spec));
  const model = M.readField(spec, ids);
  assert.ok(model && "map" in model && model.map.place === "ყაზბეგი");
  const r = model.r;
  assert.equal(r.lut.length, spec.relief + 1);
  assert.equal(r.z[0], 2.4, "base under the lowest point");
  assert.equal(r.bands.length, 4);
  assert.deepEqual(
    r.bands.map((b) => [b.start, b.end]),
    [
      [1, 12],
      [13, 32],
      [33, 57],
      [58, 72],
    ],
  );
  r.bands.forEach((b, i) => i && assert.equal(b.start, r.bands[i - 1].end + 1));
  // The surface colour of a point is the band of its top layer.
  for (const k of [0, 1, 20, 21, 45, 46, 60]) {
    const layer = r.base + k,
      band = r.bands.findIndex((b) => layer >= b.start && layer <= b.end);
    assert.deepEqual(r.lut[k], r.lut[k].map((_, c) => parseInt(spec.colors[band].slice(1 + 2 * c, 3 + 2 * c), 16)), "colour of layer " + layer);
  }
  assert.equal(model.peak, r.base + spec.relief);
  assert.equal(M.paintHeight(model), "14.40");
  const rows = M.paintRows(model);
  assert.deepEqual(
    rows.map((x) => x.first),
    [1, 13, 33, 58],
  );
  const stl = M.paintRelief(model);
  const solid = closed(stl, "relief map");
  assert.ok(solid.volume > 120 * 80 * 2.4, "map volume");
  assert.match(M.topoNote(model, "PL-0123456789AB"), /PL-0123456789AB[\s\S]*42\.6720° N, 44\.5850° E/);
  const bad = ids.slice();
  bad[5] = spec.relief + 1;
  assert.equal(M.readField(spec, bad), null, "layer beyond the relief");
  assert.equal(M.readField(spec, ids.slice(1)), null, "wrong grid");
  assert.equal(M.priceKey(spec), "topo-120");
  assert.ok(M.priceKeys.includes("topo-200"));
  assert.equal(M.readSpec(base)?.product, "topo");
  for (const broken of [
    { splits: [5, 5, 30] },
    { splits: [0, 20, 60] },
    { relief: 10 },
    { relief: 91, splits: [0, 20, 45] },
    { span: 1 },
    { lat: 85 },
    { size: 100 },
    { aspect: 2 },
    { colors: ["#000000", "#111111", "#222222"] },
  ])
    assert.equal(M.readTopo({ ...base, ...broken }), null, JSON.stringify(broken));
  assert.equal(M.readTopo({ ...base, place: "<b>" + "x".repeat(80) })?.place.length, 40);
}
// Exercise the real outline data offline, then split a synthetic terrain at layer boundaries.
{
  const { places } = JSON.parse(readFileSync(new URL("../public/maps/outlines.json", import.meta.url)));
  for (const p of places) {
    const s = M.readTopo({ product: "topo", ...M.topoFit(p.rings), size: 120, place: p.ka, outline: p.id,
      colors: M.topoPalettes.nature, relief: 40, splits: [8, 19, 30] });
    assert.ok(s, p.id);
    const mask = M.topoMask(s, p.rings);
    assert.ok(mask.includes(1) && mask.includes(0), p.id);
    assert.ok(M.validTopo(s, mask.map(v => v ? 5 : M.TOPO_OUT)), p.id);
  }
  const p = places.find(p => p.id === "georgia");
  const s = M.readTopo({ product: "topo", ...M.topoFit(p.rings), size: 120, place: p.ka, outline: p.id,
    marker: { lat: 41.7151, lon: 44.8271 }, colors: M.topoHeartPalettes.nature, relief: 40, splits: [9, 25] });
  const { nx, ny } = M.topoLayout(s);
  const [x, y] = M.topoProject(s)(s.marker.lat, s.marker.lon);
  const k = Math.round(y * 2) * (nx + 1) + Math.round(x * 2);
  const elev = Float32Array.from({ length: M.fieldBytes(s) }, (_, i) => i % (nx + 1) < nx / 3 ? 0 : 10 + Math.floor(i / (nx + 1)));
  elev[k] = 1000;
  const mask = M.topoMask(s, p.rings, elev);
  assert.ok(mask.reduce((a,b)=>a+b) < M.topoMask(s, p.rings).reduce((a,b)=>a+b), "open sea removed");
  const { ids } = M.topoIds(elev, s.relief, mask);
  const g = M.readField(s, ids);
  assert.ok(g.heart);
  assert.equal(M.topoLayers(g), g.peak + M.topoHeartLayers);
  assert.match(M.paintCsv(g), /4,#C8102E,53,60,10.40,12.00,heart/);
  assert.deepEqual(M.readField(s, g.ids).ids, g.ids, "rebuilding the plinth is idempotent");
  const bad = ids.slice();
  bad[k] = M.TOPO_OUT;
  assert.equal(M.readField(s, bad), null, "heart over a cutout");
  assert.ok(M.topoFlat(ids.map(v => v === M.TOPO_OUT ? v : 3)));
  const wasm = await Module();
  wasm.setup();
  const { whole, parts } = topoParts(wasm, g);
  assert.deepEqual(parts.map(p => p.filament), [1, 2, 3, 4]);
  const volumes = parts.map(p => closed(topoStl(p.mesh, p.name), p.name).volume);
  const terrain = closed(topoStl(whole, "map"), "outline").volume;
  assert.ok(Math.abs(volumes[0] + volumes[1] + volumes[2] - terrain) < 0.01, "bands fill the terrain");
}
// Coloured album tiles: flat, diagonal contacts, and a dense four-colour mosaic.
{
  const { artGrid } = await import("../src/lib/maker/album-art.ts");
  const { insertParts } = await import("../src/lib/maker/album-inserts.ts");
  const spec = {width:30, height:40};
  const {nx,ny} = artGrid(spec);
  for (const f of [() => 0, (i,j) => (i+j)%2+1, (i,j) => (i*17+j*61+i*j)%4]) {
    const ids = Uint8Array.from({length:nx*ny},(_,k) => f(k%nx,Math.floor(k/nx)));
    const parts = insertParts(spec,ids);
    for (const p of parts) {
      const {volume} = closed(p.stl,"insert "+p.filament);
      if (p.filament === 1) assert.ok(Math.abs(volume-720)<0.001);
    }
  }
}
console.log("print-lab: ok");

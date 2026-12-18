// Offline, with the same map plan, validation and WASM mesher as the studio and workshop.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadKit } from "./maker-kit.mjs";
import { amsSlots, cityLooks, defaultCity, readCity, fitContour, readOutline, unproject, frameSize } from "../src/lib/city-map/spec.ts";
import { cityPlan, loadCity, readPlan } from "../src/lib/city-map/source.ts";
import { citySolids, previewOptions, printOptions, profileSwaps, swapCount } from "../src/lib/city-map/solid.ts";
import { landmarks } from "../src/lib/city-map/landmarks.ts";
import { buildingSchema, compactBuildings } from "../src/lib/city-map/overture.ts";
import { findEntry, readDirectory, tileId } from "../src/lib/city-map/pmtiles.ts";

const base = defaultCity();
for (const [look, preset] of Object.entries(cityLooks)) {
  for (const ams of [4, 8]) {
    const colors = preset[ams];
    assert.ok(amsSlots(colors).length <= ams);
    assert.ok(readCity({ ...base, look, colors, ams }), look + "/" + ams);
  }
}

// A 100 m block. Keep a marker's surrounding building, courtyard, and two distinct tall roofs.
const spec = { ...base, size: 100, span: 100, heights: 1, markers: [{ lat: base.lat, lon: base.lon, icon: "heart" }] };
const box = (x, y, r) => [x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r];
const buildings = [
  { h: 12, rings: [box(0, 0, 12)] },
  { h: 60, rings: [box(-25, 0, 8), box(-25, 0, 4)] },
  { h: 120, rings: [box(25, 0, 8)] },
];
for (const y of [-40, -33, -26, 26, 33, 40])
  for (let x = -44; x <= 44; x += 5) buildings.push({ h: 9, rings: [box(x, y, 2)] });
const source = {
  buildings, water: [], green: [], sand: [], span: spec.span,
  roads: [{ kind: "primary", pts: [-65, 19, 65, 19] }],
  waterLines: [{ kind: "river", pts: [-65, -19, 65, -19] }],
  dem: { n: 2, step: 50, z: new Float32Array(9) },
};
const plan = cityPlan(source, spec);
assert.ok(readPlan(JSON.parse(JSON.stringify(plan)), spec), "close-up river plan must pass checkout");
assert.equal(readPlan({ ...plan, scale: 10 }, spec), null);
assert.equal(plan.buildings[1].p.length, 2);

const { wasm, fonts } = await loadKit();
const places = JSON.parse(readFileSync("src/lib/city-map/borders.json","utf8")).places;
for (const b of places) {
  const cfg = readCity({...base, ...b, shape:"boundary", title:b.ka, place:b.ka});
  assert.ok(cfg, b.id);
  assert.equal(JSON.stringify(cfg).length < 16000, true);
  const p = cityPlan(source, cfg);
  assert.ok(readPlan(p, cfg));
  assert.deepEqual(readCity(JSON.parse(JSON.stringify(cfg))), cfg);
  assert.equal(Math.max(...Object.values(frameSize(cfg))), cfg.size);
}
assert.equal(readOutline([[-.5,-.5],[.5,.5],[-.5,.5],[.5,-.5]]),null);
assert.equal(readCity({...base,shape:"boundary"}),null);
assert.equal(readCity({...base,span:36000}),null);
const concave = [[-50,-40],[50,-40],[50,40],[0,-18],[-50,40]];
const contour = fitContour(concave.map(([x,y]) => {
  const {lon,lat}=unproject(spec,x,y);
  return [lon,lat];
}));
assert.equal(contour.span,100);
const cutSpec=readCity({...spec,markers:[],shape:"draw",...contour,title:"ჩემი უბანი"});
assert.ok(cutSpec && frameSize(cutSpec).h===80);
const cutPlan=cityPlan(source,cutSpec);
assert.ok(readPlan(cutPlan,cutSpec));
const cutModel=citySolids(wasm,fonts,cutSpec,cutPlan,previewOptions);
assert.ok(cutModel.parts.some(p=>p.name==="Text"));
assert.ok(cutModel.buildings<buildings.length);
const v=cutModel.parts.find(p=>p.name==="Buildings").mesh.positions;
for(let i=0;i<v.length;i+=3) assert.ok(v[i+1] < -17 + Math.abs(v[i])*58/50, "roof outside concave outline");
console.log(places.length,"city and district boundaries, concavity and drawn polygon validation passed");
for (const options of [previewOptions, printOptions]) {
  const start = performance.now();
  const model = citySolids(wasm, null, spec, plan, options);
  assert.equal(model.buildings, buildings.length);
  assert.deepEqual(profileSwaps(model.profile, cityLooks.tuscany[8]), swapCount(model.parts, cityLooks.tuscany[8]));
  assert.ok(!model.warnings.includes("marker"));
  for (const layer of ["roads", "water", "markers", "buildings"])
    assert.ok(model.parts.some(p => p.layer === layer), layer);
  const { positions } = model.parts.find(p => p.layer === "buildings").mesh;
  const roofs = [0, 0];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1];
    if (Math.abs(x) < 16 || Math.abs(y) > 10) continue;
    const side = Number(x > 0);
    roofs[side] = Math.max(roofs[side], positions[i + 2]);
  }
  assert.ok(roofs[0] > 25 && roofs[1] > roofs[0] && roofs[1] < 50, "distinct, printable towers");
  const triangles = model.parts.reduce((n, p) => n + p.mesh.triangles.length / 3, 0);
  // Bound geometry complexity deterministically. Timing depends on the machine.
  assert.ok(triangles < 20000, "unexpected mesh growth");
  console.log(options === previewOptions ? "preview" : "print", model.buildings, "buildings,", triangles, "triangles,", Math.round(performance.now() - start), "ms");
}
for (const heights of [0.5, 0.75, 1]) assert.ok(readCity({ ...spec, heights }));
assert.equal(readCity({ ...spec, span: 99 }), null);
const offMap = { ...spec, markers: [{ ...spec.markers[0], lat: spec.lat + 0.02 }] };
const clipped = citySolids(wasm, null, offMap, plan, previewOptions);
assert.ok(clipped.warnings.includes("marker"));
assert.ok(!clipped.parts.some((p) => p.layer === "markers"));

// Landmarks: closed solids at every scale a map can ask for, as tall as asked, standing on their footprint.
for (const lm of landmarks)
  for (const [s, v] of [[0.03, 0.03], [0.1, 0.3], [0.2, 0.2], [0.33, 0.33]]) {
    const { solid, footprint } = lm.build(wasm, s, v, 0.6);
    assert.equal(solid.status(), "NoError", lm.name);
    const box = solid.boundingBox();
    assert.ok(Math.abs(box.max[2] - lm.height * v) < 0.5 && Math.abs(box.min[2] + 0.6) < 1e-6, lm.name + " height");
    assert.ok(footprint.area() > 0 && footprint.area() < (box.max[0] - box.min[0]) * (box.max[1] - box.min[1]), lm.name + " footprint");
  }

// ── 3D buildings from Overture's tile archive ──
// PMTiles: Hilbert ids (from the spec's examples) and a directory with a contiguous second entry.
assert.deepEqual([tileId(0, 0, 0), tileId(1, 0, 0), tileId(1, 0, 1), tileId(1, 1, 1), tileId(1, 1, 0), tileId(2, 0, 0)], [0, 1, 2, 3, 4, 5]);
const dir = readDirectory(new Uint8Array([2, 0, 1, 1, 1, 10, 5, 1, 0]));
assert.deepEqual(dir.map((e) => [e.id, e.offset, e.length, e.run]), [[0, 0, 10, 1], [1, 10, 5, 1]]);
assert.equal(findEntry(dir, 1).offset, 10);
assert.equal(findEntry(dir, 2), null);

// The compact tile keeps heights, bases and roofs; underground features go; outlines with parts are marked.
const sq = [[[0, 0], [100, 0], [100, 100], [0, 100]]];
const feature = (props) => ({ type: 3, props, geometry: sq });
const compact = compactBuildings({
  building: { name: "building", extent: 4096, features: [
    feature({ height: 20, roof_shape: "gabled", roof_height: 4, has_parts: false, is_underground: false }),
    feature({ height: 5, is_underground: true }),
    feature({ num_floors: 3, has_parts: true, roof_shape: "flat" }),
  ] },
  building_part: { name: "building_part", extent: 4096, features: [feature({ height: 40, min_height: 30, roof_shape: "onion" })] },
});
assert.deepEqual(compact.f.map((f) => [f.h, f.f, f.b, f.r, f.rh, f.k]), [
  [20, undefined, undefined, "g", 4, undefined],
  [undefined, 3, undefined, undefined, undefined, 2],
  [40, undefined, 30, "o", undefined, 1],
]);
assert.deepEqual(compact.f[0].p, [[0, 0, 100, 0, 100, 100, 0, 100]]);
assert.equal(compactBuildings({}), null);
const fields = Object.fromEntries(["height", "num_floors", "min_height", "roof_shape", "roof_height", "roof_direction", "roof_orientation", "is_underground", "has_parts"].map((k) => [k, "Number"]));
assert.ok(buildingSchema({ vector_layers: [{ id: "building", fields }, { id: "building_part", fields }] }));
assert.ok(!buildingSchema({ vector_layers: [{ id: "building", fields: { height: "Number" } }] }));

// Loading: the building tiles replace the base map's buildings; a failing tile never fails the map.
{
  const n = 2 ** 14, u = ((base.lon + 180) / 360) * n, rad = (base.lat * Math.PI) / 180;
  const v = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  const [tx, ty, px, py] = [Math.floor(u), Math.floor(v), (u % 1) * 4096, (v % 1) * 4096];
  let failed = 0;
  const io = {
    vector: async () => null,
    terrain: async () => new Float32Array(256 * 256),
    buildings: async (x, y) => {
      if (x !== tx || y !== ty) return failed++ ? null : Promise.reject(Error("down"));
      const r = (d) => [px - d, py - d, px + d, py - d, px + d, py + d, px - d, py + d];
      return { v: 1, e: 4096, f: [{ p: [r(20)], h: 30, r: "d", rh: 8 }, { p: [r(60)], f: 4, k: 2 }, { p: [r(30)], h: 40, b: 28, r: "x" }] };
    },
  };
  const src = await loadCity({ lat: base.lat, lon: base.lon, span: 250 }, io);
  assert.deepEqual(src.buildings.map((b) => [b.h, b.r, b.rh, b.k, b.b]), [[30, "d", 8, undefined, undefined], [12, undefined, undefined, 2, undefined], [40, undefined, undefined, undefined, 28]]);
  const spec250 = { ...base, span: 250, size: 100 };
  const shaped = cityPlan(src, spec250);
  assert.deepEqual(readPlan(JSON.parse(JSON.stringify(shaped)), spec250)?.buildings.map((b) => b.r), ["d", undefined, undefined]);
  assert.equal(readPlan({ ...shaped, buildings: [{ ...shaped.buildings[0], r: "x" }] }, spec250), null);
  assert.equal(readPlan({ ...shaped, buildings: [{ ...shaped.buildings[0], b: 99 }] }, spec250), null);
}

// Roofs: every shape cuts into the block and keeps its height; raised parts need something under them.
{
  const flat = { ...base, size: 100, span: 100, heights: 1, markers: [], title: "", subtitle: "", relief: 0 };
  const volume = (mesh) => {
    const p = mesh.positions, t = mesh.triangles;
    let sum = 0;
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i], t[i + 1], t[i + 2]].map((k) => [p[3 * k], p[3 * k + 1], p[3 * k + 2]]);
      sum += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    return sum / 6;
  };
  const solid = (list) => {
    const p = cityPlan({ buildings: list, water: [], green: [], sand: [], roads: [], waterLines: [], span: 100, dem: { n: 2, step: 50, z: new Float32Array(9) } }, flat);
    const checked = readPlan(JSON.parse(JSON.stringify(p)), flat);
    assert.ok(checked, "roof plan must pass checkout");
    const m = citySolids(wasm, null, flat, checked, previewOptions);
    const part = m.parts.find((q) => q.layer === "buildings");
    return part ? { volume: volume(part.mesh), top: part.max[2], count: m.buildings } : { volume: 0, top: 0, count: 0 };
  };
  const rect = [-8, -5, 8, -5, 8, 5, -8, 5];
  const disc = Array.from({ length: 32 }, (_, i) => [Math.cos((i * Math.PI) / 16) * 6, Math.sin((i * Math.PI) / 16) * 6]).flat();
  const plain = solid([{ h: 12, rings: [rect] }]);
  for (const r of ["g", "h", "m", "p", "s", "r"]) {
    const roofed = solid([{ h: 12, rings: [rect], r, rh: 4, ...(r === "s" ? { rd: 135 } : {}) }]);
    assert.ok(Math.abs(roofed.top - plain.top) < 0.25, r + " keeps its height");
    assert.ok(roofed.volume < plain.volume - 40 && roofed.volume > plain.volume - 16 * 10 * 4, r + " cuts a roof");
  }
  const drum = solid([{ h: 12, rings: [disc] }]);
  for (const r of ["d", "o"]) {
    const roofed = solid([{ h: 12, rings: [disc], r, rh: 5 }]);
    assert.ok(Math.abs(roofed.top - drum.top) < 0.25 && roofed.volume < drum.volume - 30, r + " dome");
  }
  // A bridge in the air is left out; a storey on a tower prints down to the ground.
  const tower = { h: 20, rings: [[-4, -4, 4, -4, 4, 4, -4, 4]] };
  assert.equal(solid([tower, { h: 12, b: 6, rings: [[10, -2, 30, -2, 30, 2, 10, 2]] }]).count, 1);
  assert.equal(solid([tower, { h: 30, b: 20, rings: [[-3, -3, 3, -3, 3, 3, -3, 3]] }]).count, 2);
  // An outline around its parts keeps only what they leave uncovered.
  const around = solid([{ h: 30, k: 2, rings: [[-10, -10, 10, -10, 10, 10, -10, 10]] }, { h: 30, k: 1, rings: [[-10, -10, 0, -10, 0, 10, -10, 10]] }]);
  assert.equal(around.count, 2);
}
console.log("city: ok");

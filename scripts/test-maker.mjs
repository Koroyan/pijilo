// npm run test:maker. Builds every Maker product from Georgian sample specs with the real fonts and manifold-3d, and
// checks that each printed object is one closed solid that fits the P2S bed, plus the product-specific promises
// (ornament loop, puzzle clearance, two-names legibility, voice QR). `--out <dir>` also writes STLs and PNG views.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { readFileSync } from "node:fs";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { loadKit } from "./maker-kit.mjs";
import { readMaker, makerPriceKey, makerPriceKeys, makerVariant } from "../src/lib/maker/spec.ts";
import { photoFit } from "../src/lib/maker/photo-fit.ts";
import { casePose,caseBoard,pivot } from "../src/lib/maker/case-book.ts";
import { bookPose, hingeOffset } from "../src/lib/maker/book.ts";
import { buildMaker, partStl } from "../src/lib/maker/build.ts";

prepareZXingModule({ overrides: { wasmBinary: readFileSync("node_modules/zxing-wasm/dist/reader/zxing_reader.wasm").buffer } });
const out = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : null;
if (out) mkdirSync(out, { recursive: true });
const { wasm, fonts } = await loadKit();
const bars = Array.from({ length: 128 }, (_, i) => Math.round(Math.abs(Math.sin(i / 5) * Math.sin(i / 23)) * 100));

const album = { product: "album", width: 30, height: 40, count: 6, colors: ["red", "gold", "white"], title: "ჩვენ", subtitle: "12.06.2026", font: "serif", motif: "heart", loop: true, filled: false, clearance: 0.3 };
const samples = {
  album,
  "case-small": {...album,binding:"case",width:20,height:20,count:3,cover:"paper",title:"",rear:"ams",loop:true},
  "case-mini": {...album,binding:"case",filled:true,cover:"ams",pages:"ams",rear:"paper",style:"garden"},
  "case-full": {...album,binding:"case",width:60,height:60,count:15,loop:false,style:"classic"},
  "book-portrait": {...album,binding:"book",rear:"ams",cover:"paper",loop:false,filled:true,width:101.6,height:152.4,count:12},
  "book-panorama": {...album,binding:"book",rear:"paper",cover:"ams",loop:false,filled:true,pages:"ams",width:152.4,height:101.6,count:12},
  "book-mini": {...album,binding:"book",count:5,title:"ჩვენ",subtitle:"",loop:true},
  "book-small": {...album,binding:"book",width:20,height:20,count:3,title:"",subtitle:"",cover:"ams",rear:"ams"},
  "book-large": {...album,binding:"book",count:15,width:60,height:60,filled:true,pages:"ams",rear:"paper"},
  "album-classic": { ...album, style: "classic", cover: "paper", pages: "ams", filled: true, title: "ჩვენ" },
  "album-cinema": { ...album, style: "cinema", cover: "ams", pages: "paper", palette:"studio", title: "Paris" },
  "album-garden": { ...album, style: "garden", cover: "ams", pages: "ams", filled: true, count: 4, width: 20, height: 30, title:"Love" },
  "album-min": { ...album, width: 20, height: 20, count: 3, motif: "daisy", loop: false, clearance: 0.2 },
  "album-max": { ...album, width: 60, height: 60, count: 15, motif: "stars", font: "script", title: "Summer", clearance: 0.4 },
  "album-plain": { ...album, motif: "none", title: "", subtitle: "" },
  "ornament-ball": { product: "ornament", shape: "ball", size: 85, name: "ნინო", line2: "2027", font: "sans", colors: ["red", "gold"] },
  "ornament-star": { product: "ornament", shape: "star", size: 100, name: "გიორგი", line2: "2027", font: "serif", colors: ["gold", "white"] },
  "ornament-tree": { product: "ornament", shape: "tree", size: 100, name: "ლუკა", line2: "", font: "sans", colors: ["green", "white"] },
  "ornament-heart": { product: "ornament", shape: "heart", size: 70, name: "ანა", line2: "2027", font: "sans", colors: ["pink", "white"] },
  "keychain-bubble": { product: "keychain", style: "bubble", text: "მარიამი", font: "sans", size: 13, colors: ["white", "purple"] },
  "keychain-tag": { product: "keychain", style: "tag", text: "Sandro", font: "serif", size: 10, colors: ["black", "gold"] },
  "keychain-long": { product: "keychain", style: "bubble", text: "ალექსანდრე-ლუკა", font: "sans", size: 16, colors: ["blue", "white"] },
  "topper-heart": { product: "topper", line1: "გილოცავ", line2: "ნინო 30", font: "script", width: 150, deco: "heart", colors: ["gold"] },
  "topper-rings": { product: "topper", line1: "Mr & Mrs", line2: "15.08.2027", font: "script", width: 180, deco: "rings", colors: ["white", "gold"] },
  "topper-crown": { product: "topper", line1: "დაბადების დღეს", line2: "", font: "sans", width: 120, deco: "crown", colors: ["gold"] },
  puzzle: { product: "puzzle", name: "ნიკოლოზი", size: 50, capitals: false, colors: ["wood", "red", "blue", "yellow", "green"] },
  "puzzle-caps": { product: "puzzle", name: "ანა", size: 60, capitals: true, colors: ["white", "pink", "sky", "purple", "yellow"] },
  duo: { product: "duo", a: "ნინო", b: "გიგა", cell: 25, capitals: true, colors: ["white"] },
  "duo-uneven": { product: "duo", a: "ანა", b: "ლევანი", cell: 20, capitals: true, colors: ["black"] },
  "voice-bars": { product: "voice", style: "bars", size: 180, title: "მიყვარხარ", subtitle: "14.02.2027", font: "sans", bars, qr: true, colors: ["white", "black"] },
  "voice-radial": { product: "voice", style: "radial", size: 150, title: "", subtitle: "", font: "sans", bars, qr: true, colors: ["white", "blue"] },
  "voice-plain": { product: "voice", style: "radial", size: 120, title: "დედა", subtitle: "2027", font: "serif", bars, qr: false, colors: ["gold", "black"] },
};

/** Closed, consistently oriented triangle mesh with positive volume (every edge used once in each direction). */
function closed(mesh, label) {
  const { positions: v, triangles: t } = mesh;
  const edges = new Map();
  let volume = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i], t[i + 1], t[i + 2]];
    const p = (k) => [v[3 * k], v[3 * k + 1], v[3 * k + 2]];
    const [A, B, C] = [p(a), p(b), p(c)];
    volume += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
    for (const [s, e] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const key = s + ">" + e;
      assert.ok(!edges.has(key), label + ": edge twice " + key);
      edges.set(key, true);
    }
  }
  for (const key of edges.keys()) {
    const [s, e] = key.split(">");
    assert.ok(edges.has(e + ">" + s), label + ": open edge");
  }
  assert.ok(volume > 0, label + ": volume");
  return volume;
}

// A tiny z-buffer renderer for eyeballing the results: views top / front (−Y) / right (+X) / iso.
async function render(model, view, file, mainOnly = false) {
  const S = 900;
  const parts = model.parts.filter((p) => p.group === model.parts[0].group || (view === "top" && !mainOnly));
  const project = {
    top: ([x, y, z]) => [x, y, z],
    front: ([x, y, z]) => [x, z, -y],
    right: ([x, y, z]) => [y, z, x],
    iso: ([x, y, z]) => [(y - x) * 0.7071, z * 0.8165 - (x + y) * 0.4082, (x + y + z) * 0.577],
  }[view];
  const at = (p, i) => [0, 1, 2].map((k) => p.mesh.positions[3 * i + k] + (p.at?.[k] ?? 0));
  const pts = parts.flatMap((p) => Array.from({ length: p.mesh.positions.length / 3 }, (_, i) => project(at(p, i))));
  const lo = [0, 1].map((k) => Math.min(...pts.map((q) => q[k]))),
    hi = [0, 1].map((k) => Math.max(...pts.map((q) => q[k])));
  const scale = (S - 40) / Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  const depth = new Float32Array(S * S).fill(-Infinity),
    rgb = Buffer.alloc(S * S * 3, 235);
  const colour = (hex) => hex.match(/[0-9a-f]{2}/gi).map((h) => parseInt(h, 16));
  for (const p of parts) {
    const v = p.mesh.positions,
      t = p.mesh.triangles;
    for (let i = 0; i < t.length; i += 3) {
      const w = [t[i], t[i + 1], t[i + 2]].map((k) => at(p, k));
      const zc = (w[0][2] + w[1][2] + w[2][2]) / 3;
      let f = p.filament;
      if (p.group === model.parts[0].group) for (const c of model.changes) if (zc - (p.at?.[2] ?? 0) > c.z + 1e-3) f = c.filament;
      const q = w.map(project).map(([x, y, z]) => [20 + (x - lo[0]) * scale, S - 20 - (y - lo[1]) * scale, z]);
      const n = [
        (w[1][1] - w[0][1]) * (w[2][2] - w[0][2]) - (w[1][2] - w[0][2]) * (w[2][1] - w[0][1]),
        (w[1][2] - w[0][2]) * (w[2][0] - w[0][0]) - (w[1][0] - w[0][0]) * (w[2][2] - w[0][2]),
        (w[1][0] - w[0][0]) * (w[2][1] - w[0][1]) - (w[1][1] - w[0][1]) * (w[2][0] - w[0][0]),
      ];
      const l = Math.hypot(...n) || 1;
      const shade = 0.45 + 0.55 * Math.abs((n[0] * -0.35 + n[1] * -0.45 + n[2] * 0.82) / l);
      const c = colour(model.colors[f - 1]).map((x) => Math.min(255, x * shade));
      const [x0, x1] = [Math.max(0, Math.floor(Math.min(...q.map((a) => a[0])))), Math.min(S - 1, Math.ceil(Math.max(...q.map((a) => a[0]))))];
      const [y0, y1] = [Math.max(0, Math.floor(Math.min(...q.map((a) => a[1])))), Math.min(S - 1, Math.ceil(Math.max(...q.map((a) => a[1]))))];
      const d = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
      if (Math.abs(d) < 1e-9) continue;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const b1 = ((q[2][0] - q[0][0]) * (y + 0.5 - q[0][1]) - (x + 0.5 - q[0][0]) * (q[2][1] - q[0][1])) / -d,
            b2 = ((q[1][0] - q[0][0]) * (y + 0.5 - q[0][1]) - (x + 0.5 - q[0][0]) * (q[1][1] - q[0][1])) / d;
          if (b1 < 0 || b2 < 0 || b1 + b2 > 1) continue;
          const z = q[0][2] + b1 * (q[1][2] - q[0][2]) + b2 * (q[2][2] - q[0][2]);
          const k = y * S + x;
          if (z <= depth[k]) continue;
          depth[k] = z;
          rgb.set(c, k * 3);
        }
    }
  }
  const png = sharp(rgb, { raw: { width: S, height: S, channels: 3 } }).png();
  return file ? png.toFile(file) : png.toBuffer();
}

for (const [name, raw] of Object.entries(samples)) {
  const spec = readMaker(raw);
  assert.ok(spec, name + ": spec");
  assert.ok(makerPriceKeys.includes(makerPriceKey(spec)), name + ": price key");
  assert.ok(makerVariant(spec).variant, name + ": variant");
  const t = Date.now();
  const model = buildMaker(wasm, fonts, spec, { qr: "https://pijilo.ge/m/abcdefghij" });
  const ms = Date.now() - t;
  for (const p of model.parts) {
    closed(p.mesh, name + "/" + p.name);
    assert.ok(p.min[2] > -1e-3 && p.min[2] < 1e-3, name + "/" + p.name + ": stands on z = 0, min z " + p.min[2]);
    assert.ok(p.max[0] - p.min[0] <= 245 && p.max[1] - p.min[1] <= 245, name + ": fits the bed");
    const solid = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: p.mesh.positions, triVerts: p.mesh.triangles }));
    assert.equal(solid.status(), "NoError", name + "/" + p.name + ": manifold");
    assert.equal(solid.decompose().length, 1, name + "/" + p.name + ": one piece");
  }
  for (const c of model.changes) assert.ok(Math.abs(c.z / 0.2 - Math.round(c.z / 0.2)) < 1e-6, name + ": change on a layer boundary");
  if (spec.product === "album") {
    assert.equal(model.parts.length, spec.binding==="case" ? spec.count+3+Number(spec.rear!=="plain") : spec.binding === "book" ? Math.ceil(spec.count/2)*2+2 : spec.count + 2);
    const groups = new Set(model.parts.map(p => p.group));
    for (const group of groups) {
      const plate = model.parts.filter(p => p.group === group);
      for (const axis of [0,1])
        assert.ok(Math.max(...plate.map(p => p.max[axis])) - Math.min(...plate.map(p => p.min[axis])) <= 240);
    }
    if (spec.binding==="case") {
      const {boardWidth,axisSpan,travel,pitch}=model.facts;
      const pieces=model.parts.map(p=>new wasm.Manifold(new wasm.Mesh({numProp:3,vertProperties:p.mesh.positions,triVerts:p.mesh.triangles})).translate(p.at));
      for(const [open,slide] of [[0,0],[.12,0],[.4,0],[.75,0],[1,0],[1,.5],[1,1]]) {
        const {cover,back,spine}=casePose(boardWidth,axisSpan,open);
        const placed=pieces.map((piece,i)=>{
          if(i>0&&i<=spec.count) return piece.translate([boardWidth/2+pivot+(spec.count-i)*slide*travel,0,caseBoard+(spec.count-i)*pitch]);
          const p=i===spec.count+1?back:i===spec.count+2?spine:cover;
          return piece.rotate([0,p.angle*180/Math.PI+(i>spec.count+2?180:0),0]).translate([p.x,0,p.z]);
        });
        for (let i=1;i<placed.length;i++) for(let j=0;j<i;j++){
          const a=placed[i].boundingBox(),b=placed[j].boundingBox();
          if (a.min.some((v,k)=>v>=b.max[k]-1e-4 || b.min[k]>=a.max[k]-1e-4)) continue;
          assert.ok(placed[i].intersect(placed[j]).volume()<1e-4,name+" collision "+i+" / "+j+" open="+open+" slide="+slide);
        }
      }
    } else if (spec.binding === "book") {
      const {spreads,half,boardWidth} = model.facts;
      // Every leaf turns on knuckle hinges: no part may enter another while the pages turn.
      assert.equal(String(model.facts.pins).split(" ").length, spreads);
      const panels = model.parts.map(p =>
        new wasm.Manifold(new wasm.Mesh({numProp:3,vertProperties:p.mesh.positions,triVerts:p.mesh.triangles})).translate(p.at));
      for(const turn of [0,0.1,0.25,0.5,0.75,0.9,1,1.1,1.5,1.9,spreads-0.5,spreads]) {
        const pose=bookPose(spreads,half,turn);
        const placed = panels.map((piece,i)=>{
          const {angle,x,z} = pose[Math.floor(i/2)];
          const r=hingeOffset+(boardWidth-(i===0||i===panels.length-1?0:1))/2;
          return piece.rotate([0,angle*180/Math.PI+(i%2?180:0),0]).translate([x+r*Math.cos(angle),0,z-r*Math.sin(angle)]);
        });
        for (let i=1; i<placed.length; ++i) {
          const p=placed[i];
          for (let j=0;j<i;j++) {
            const a=p.boundingBox(),b=placed[j].boundingBox();
            if (a.min.some((m,k)=>m>=b.max[k]-1e-4 || b.min[k]>=a.max[k]-1e-4)) continue;
            assert.ok(p.intersect(placed[j]).volume()<1e-4, name+" collision "+i+" "+j+" turn "+turn);
          }
        }
      }
    } else {
    const placed = model.parts.map(p =>
      new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: p.mesh.positions, triVerts: p.mesh.triangles })).translate(p.at));
    const keeper = model.parts.at(-1);
    const cap = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: keeper.mesh.positions, triVerts: keeper.mesh.triangles }))
      .rotate([-90,0,0]).translate(keeper.at);
    for (const piece of placed.slice(0,-1)) assert.ok(cap.intersect(piece).volume() < 1e-4, name + ": keeper clearance");
    assert.ok(cap.translate([0,-2,0]).intersect(placed[0]).volume() > 0.01, name + ": latch catches");
    assert.ok(cap.translate([0,-2,0]).intersect(placed[spec.count]).volume() > 0.01, name + ": rear latch catches");
    for (const i of [1,2,spec.count]) {
      const upper = placed[i - 1], lower = placed[i];
      for (const fraction of [0, 0.5, 1]) {
        const shifted = lower.translate([model.facts.travel * fraction, 0, 0]);
        assert.ok(upper.intersect(shifted).volume() < 1e-4, name + ": rails slide");
        assert.ok(upper.intersect(shifted.translate([0,0,1])).volume() > 0, name + ": captive shoes");
      }
      assert.ok(upper.intersect(lower.translate([model.facts.travel + 1,0,0])).volume() > 0, "blind stop");
    }
  }
  }
  if (spec.product === "duo") assert.ok(model.facts.a >= 85 && model.facts.b >= 85, name + ": legibility " + model.facts.a + "/" + model.facts.b);
  if (spec.product === "voice" && spec.qr) {
    // The printed QR, seen from above in its two filament colours, must scan.
    const found = await readBarcodes(new Uint8Array(await render(model, "top", null, true)), { formats: ["QRCode"] });
    assert.equal(found[0]?.text, "https://pijilo.ge/m/abcdefghij", name + ": printed QR scans");
  }
  if (spec.product === "puzzle") assert.equal(model.parts.length, Array.from(spec.name).length + 1, name + ": board + letters");
  console.log(name.padEnd(16), String(ms).padStart(5), "ms ·", model.size.join(" × "), "mm ·", model.parts.length, "part(s) ·", JSON.stringify(model.facts), model.warnings.length ? "· warnings " + model.warnings : "");
  if (out) {
    for (const [i, p] of model.parts.entries()) writeFileSync(join(out, name + "-" + (i + 1) + ".stl"), partStl(p));
    await render(model, "top", join(out, name + "-top.png"));
    if (spec.product === "duo") {
      await render(model, "front", join(out, name + "-front.png"));
      await render(model, "right", join(out, name + "-right.png"));
    }
    await render(model, "iso", join(out, name + "-iso.png"));
  }
}

// The whole subject, including the four corners, must be inside the exposed area.
for (const [w,h] of [[360,480],[240,240],[1016,1524],[1524,1016]]) for (const [a,b] of [[640,2000],[4000,600],[480,640]])
  for (const turn of [0,1,2,3]) for (const ams of [true,false]) for(const x of [0,50,100]){
    const p=photoFit({mode:"fit",zoom:100,x,y:100-x,turn},a,b,w,h,12,ams);
    const margin=ams?12:17;
    assert.ok(p.cx-p.width/2>=7 && p.cx+p.width/2<=w-7);
    assert.ok(p.cy-p.height/2>=margin && p.cy+p.height/2<=h-margin);
  }
// Invalid specs are refused.
for (const patch of [{binding:"bad"},{rear:"clip"},{width:101.6,height:152.4},{style:"bad"}, {cover:"bad"}, {palette:"constructor"}, {pages:"bad"}, {width:19}, {height:61}, {width:21.4}, {count:16}, {count:2}, {clearance:0}, {motif:"?"}, {loop:0}, {title:"<x>"}, {colors:["blue"]}])
  assert.equal(readMaker({ ...album, ...patch }), null);
assert.equal(readMaker({ ...samples["keychain-bubble"], text: "<script>" }), null);
assert.equal(readMaker({ ...samples.puzzle, name: "ა" }), null);
assert.equal(readMaker({ ...samples["voice-bars"], colors: ["black", "white"] }), null, "QR needs a light plaque");
assert.equal(readMaker({ ...samples.duo, a: "ძალიანგრძელისახელი" }), null);
console.log("maker: ok");

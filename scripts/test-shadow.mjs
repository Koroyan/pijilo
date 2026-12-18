// After npm run build. A disposable local shop, no external integrations.
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { DatabaseSync } from "node:sqlite";
import sharp from "sharp";
import { signSession, ADMIN_COOKIE } from "../src/lib/admin/session.ts";
import { categoryOf } from "../src/lib/order-categories.ts";
const probe = createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const { port } = probe.address();
await new Promise(resolve => probe.close(resolve));
const url = "http://127.0.0.1:" + port;
const dir = mkdtempSync(join(tmpdir(), "pijilo-shadow-"));
process.env.ADMIN_PASSWORD = randomBytes(32).toString("hex");
process.env.ADMIN_SESSION_SECRET = randomBytes(32).toString("hex");
const env = { ...process.env, DATA_DIR: dir, TELEGRAM_BOT_TOKEN: "", TELEGRAM_CHAT_ID: "", OPENAI_API_KEY: "", PRINTLAB_PRICE_SHADOW_160: "65", PRINTLAB_PRICE_WALL_130: " " };
const cookie = ADMIN_COOKIE + "=" + await signSession();
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], { env, stdio: "inherit" });
const closed = once(server, "exit");
import { albumPixels } from "../src/lib/maker/spec.ts";
import { artMap } from "../src/lib/maker/album-art.ts";
import { frontGrid, frontDefault } from "../src/lib/print-lab/wall-front.ts";
import { lampLayout, shadowDefaults, wallDefaults, pierce } from "../src/lib/print-lab/shadow.ts";
const photo = new Blob([await sharp("public/print-lab/sample.webp").jpeg().toBuffer()], {type:"image/jpeg"});
const spec = shadowDefaults;
const { cols, rows } = lampLayout(spec);
const image = await sharp("public/print-lab/sample.webp").extract({left:80,top:0,width:330,height:330}).resize(cols,rows).greyscale().raw().toBuffer();
const field = pierce(spec,image,113,0,false);
async function post(status, plate=field, cfg=spec, price="65", admin=false) {
  const f = new FormData();
  for (const [k,v] of Object.entries({spec:JSON.stringify(cfg),name:"Test",phone:"555000000",address:"Test",area:"tbilisi",delivery:"5",locale:"ka",consent:"yes",price})) f.set(k,v);
  f.set("field",new Blob([plate]),"field.bin");
  if(admin==="3mf") f.set("format","3mf");
  if(!admin) f.set("photo",photo,"photo.jpg");
  if(!admin && cfg.front?.source==="upload") f.append("photo",photo,"front.jpg");
  const r=await fetch(url+"/api/print-lab",{method:"POST",headers:{"x-pijilo":admin?"print-lab-files":"print-lab",...(admin?{cookie}:{})},body:f});
  if(r.status!==status)assert.fail(r.status+" "+await r.text());
  if(status===200)return admin?Buffer.from(await r.arrayBuffer()):(await r.json()).reference;
}
try {
  for(let i=0;i<60;i++) {
    if (await fetch(url + "/brand/wordmark.svg").then(r=>r.ok).catch(()=>false)) break;
    await wait(250);
  }
  for(const locale of ["ka","en","ru"]) {
    const r=await fetch(url+"/"+locale+"/custom-3d/shadow-lamp");
    assert.ok(r.ok && (await r.text()).includes("sl-scene"));
  }
  await post(400,field.slice(1));
  await post(400,new Uint8Array(field.length));
  await post(400,field,{...spec,led:17});
  await post(409,field,spec,"55");
  const ref=await post(200);
  assert.match(ref,/^PL-[A-F0-9]{12}$/);
  assert.equal(await post(200),ref);
  const db=new DatabaseSync(join(dir,"pijilo.db"),{readOnly:true});
  const row=db.prepare("SELECT * FROM requests WHERE id=?").get(ref);
  db.close();
  assert.equal(categoryOf(ref,JSON.parse(row.items)[0].title),"shadow");
  assert.equal(row.total,70);
  const path=url+"/api/print-lab?ref="+ref;
  assert.equal((await fetch(path)).status,404);
  const r=await fetch(path,{headers:{cookie}});
  assert.ok(r.ok);
  const data=Buffer.from(await r.arrayBuffer());
  const direct=await post(200,field,spec,"65",true);
  for(const file of ["01-Photo-Panel.stl","02-Light-Box.stl","01-Photo-Panel.3mf","02-Light-Box.3mf","Projection.png","PIJILO-KA.txt"]) {
    assert.ok(data.includes(file),file);assert.ok(direct.includes(file),file);
  }
  if(process.argv[2])writeFileSync(join(process.argv[2],"Shadow-Lamp.zip"),direct);
  const wall = lampLayout(wallDefaults);
  const owl=await sharp("public/print-lab/wall-owl.svg").resize(wall.cols,wall.rows).flatten({background:"white"}).greyscale().raw().toBuffer();
  const sides=pierce(wallDefaults,owl,113,0,false);
  await post(400,field,wallDefaults,"quote");
  await post(409,sides,wallDefaults,"65");
  const id=await post(200,sides,wallDefaults,"quote");
  assert.match(id,/^PL-[A-F0-9]{12}$/);
  assert.notEqual(id,ref);
  const wallPath=url+"/api/print-lab?ref="+id;
  assert.equal((await fetch(wallPath)).status,404);
  const files=await fetch(wallPath,{headers:{cookie}});
  assert.equal(files.status,200);
  const wallZip=Buffer.from(await files.arrayBuffer());
  const sample=await post(200,sides,wallDefaults,"quote",true);
  for(const name of ["01-Right","02-Top","03-Left","04-Bottom","05-Wall-Mount","06-LED-Cover"]) {
    for(const ext of [".stl",".3mf"]) {
      assert.ok(wallZip.includes(name+ext));
      assert.ok(sample.includes(name+ext));
    }
  }
  assert.ok(sample.includes("Projection.png")&&sample.includes("PIJILO-KA.txt"));
  if(process.argv[2])writeFileSync(join(process.argv[2],"Shadow-Wall.zip"),sample);
  const project=await post(200,field,spec,"65","3mf");
  assert.ok(project.includes("Metadata/model_settings.config"));
  if(process.argv[2]) writeFileSync(join(process.argv[2],"Projector-All.3mf"),project);
  for(const size of [100,130,160]) {
    const framed={...wallDefaults,size,front:frontDefault};
    const grid=frontGrid(framed), pixels=albumPixels(grid.width);
    const rgba=await sharp("public/print-lab/wall-owl.svg").resize(pixels,pixels).ensureAlpha().raw().toBuffer();
    const ids=artMap({...grid,palette:frontDefault.palette},rgba);
    assert.equal(new Set(ids).size,4);
    const both=Buffer.concat([pierce(framed,owl,113,0,false),ids]);
    const all=await post(200,both,framed,"quote","3mf");
    assert.ok(all.includes("3D/Objects/object_8.model"));
    if(process.argv[2]) writeFileSync(join(process.argv[2],"Wall-"+size+"-All.3mf"),all);
    if (size===130) {
      await post(400,both.subarray(1),framed,"quote",true);
      const order=await post(200,both,{...framed,front:{...frontDefault,source:"upload"}},"quote");
      const path=url+"/api/print-lab?format=3mf&ref="+order;
      assert.equal((await fetch(path)).status,404);
      const r=await fetch(path,{headers:{cookie}});
      assert.ok(r.ok && r.headers.get("content-type")==="model/3mf");
      const saved=Buffer.from(await r.arrayBuffer());
      // ZIP timestamps vary. Compare the actual compressed entries by name.
      function entries(b) {
        const out={};
        for (let k=0;b.readUInt32LE(k)===0x04034b50;) {
          const end=k+30+b.readUInt16LE(k+26);
          const start=end+b.readUInt16LE(k+28);
          const name=b.toString("utf8",k+30,end);
          k=start+b.readUInt32LE(k+18);
          out[name]=b.subarray(start,k);
        }
        return out;
      }
      assert.ok(entries(saved)["3D/Objects/object_8.model"]);
      assert.deepEqual(entries(saved),entries(all));
      const full=await post(200,both,framed,"quote",true);
      for(const name of ["00-PIJILO-Wall-Lamp-130-All.3mf","Front.png","07-Photo-Frame.stl","08-Photo.3mf","08-Photo-AMS4.stl"]) assert.ok(full.includes(name),name);
      if(process.argv[2]) writeFileSync(join(process.argv[2],"Wall-Color.zip"),full);
    }
    console.log("Complete wall project",size,all.length);
  }
  console.log("wall lamp: quote, persisted order, protected 6-part ZIP and direct export passed", sample.length);
  console.log("shadow lamp: locales, prices, order, duplicate, category, admin only ZIP and direct export passed",data.length);
} finally {
  server.kill();
  await closed;
  rmSync(dir,{recursive:true,force:true});
}

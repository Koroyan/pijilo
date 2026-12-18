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
import { albumPalettes } from "../src/lib/maker/spec.ts";
import { photoFit } from "../src/lib/maker/photo-fit.ts";
import { artMap } from "../src/lib/maker/album-art.ts";
import { albumSheet } from "../src/lib/maker/album-sheet.ts";

const probe = createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const { port } = probe.address();
await new Promise(resolve => probe.close(resolve));
const url = "http://127.0.0.1:" + port;
const dir = mkdtempSync(join(tmpdir(), "pijilo-album-"));
process.env.ADMIN_PASSWORD = randomBytes(32).toString("hex");
process.env.ADMIN_SESSION_SECRET = randomBytes(32).toString("hex");
const env = { ...process.env, DATA_DIR: dir, TELEGRAM_BOT_TOKEN: "", TELEGRAM_CHAT_ID: "", OPENAI_API_KEY: "", MAKER_PRICE_ALBUM_6: "38", MAKER_PRICE_ALBUM_AMS_3: "49" };
const cookie = ADMIN_COOKIE + "=" + await signSession();
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], { env, stdio: "inherit" });
const closed = once(server, "exit");
const spec = { product: "album", width: 30, height: 40, count: 6, title: "ჩვენ", subtitle: "2026", font: "sans",
  motif: "heart", colors: ["red", "white", "white"], filled: true, loop: true, clearance: 0.3 };
const photo = async (i, width=360, height=480) => new Blob([await sharp({
  create: { width, height, channels: 3, background: ["#f4aa73", "#23495a", "#db5960","#15674f","#cfa2d4","#ffdf81"][i%6] }
}).jpeg().toBuffer()], {type:"image/jpeg"});
try {
  for (let i = 0; i < 60; i++) {
    if (await fetch(url + "/brand/wordmark.svg").then(r => r.ok).catch(() => false)) break;
    await wait(250);
  }
  for (const locale of ["ka","en","ru"]) {
    const res = await fetch(url + "/" + locale + "/custom-3d/photo-album");
    assert.equal(res.status, 200);
    assert.match(await res.text(), /data-maker="album"/);
  }
  for (const path of ["?binding=book","?binding=slide","?size=4x6&rear=ams&view=open"]) {
    const res = await fetch(url + "/ka/custom-3d/photo-album"+path);
    assert.equal(res.status,200);
    const html = await res.text();
    assert.equal(html.includes("ab-spreads"),!path.includes("slide"));
    assert.ok(!html.includes("ab-themes"));
    assert.ok(html.includes("უკანა ყდის სურათი") && html.includes("წინა ყდის სურათი"));
    if(path.includes("4x6"))assert.ok(html.includes("Bambu Lab · AMS") && html.includes("152.4"));
  }
  const preview = await photo(0);
  const images = await Promise.all(Array.from({length:6},(_,i) => photo(i)));
  const post = async (code, files, options = spec, price = "38", admin = false) => {
    const body = new FormData();
    for (const [k,v] of Object.entries({ spec: JSON.stringify(options), name: "Test", phone: "555000000", address:"Test", area: "tbilisi", delivery:"5", locale:"ka", consent:"yes", price })) body.set(k,v);
    body.set("preview",preview);
    for (const file of files) body.append("photo",file);
    const res = await fetch(url + "/api/maker", { method:"POST", body, headers: { "x-pijilo": admin ? "maker-files" : "maker", ...(admin ? {cookie} : {}) } });
    if (res.status !== code) assert.fail(res.status + " " + await res.text());
    return admin ? Buffer.from(await res.arrayBuffer()) : (await res.json()).reference;
  };
  await post(400,images.slice(1));
  await post(400,[...images.slice(1), await photo(1,300)]);
  await post(409,images,spec,"1");
  await post(400,images,{...spec,filled:false});
  const ref = await post(200,images);
  assert.equal(await post(200,images),ref);
  assert.notEqual(await post(200,[...images].reverse()),ref);
  assert.match(await post(200,[],{...spec,filled:false,count:5},"quote"), /^MK-/);
  const db = new DatabaseSync(join(dir,"pijilo.db"), {readOnly:true});
  const row = db.prepare("SELECT * FROM requests WHERE id=?").get(ref);
  db.close();
  assert.equal(categoryOf(ref, JSON.parse(row.items)[0].title),"album");
  assert.equal(row.total,43);
  const endpoint = url + "/api/maker?ref=" + ref;
  assert.equal((await fetch(endpoint)).status,404);
  const res = await fetch(endpoint,{ headers:{cookie} });
  assert.equal(res.status,200);
  const data = Buffer.from(await res.arrayBuffer());
  const max = {...spec,width:60,height:60,count:15,filled:false};
  const sizes = await post(200,[],max,"quote",true);
  for (const name of ["01-Cover.3mf", "02-Frames-1.3mf", "Photos-A4.pdf", "Photos/06.jpg", "STL/07-Back.stl", "03-Back.3mf", "04-Keeper.3mf", "PIJILO-KA.txt"]) assert.ok(data.includes(name), name);
  assert.ok(sizes.includes("03-Frames-2.3mf"));
  const sheet = albumSheet(max, []);
  assert.ok(sheet.includes("/Count 3 ")); // 2 columns, 3 rows per sheet
  const numbered = albumSheet(spec, [], ["Cover", "01", "02"]);
  for (const id of ["Cover", "01", "02"]) assert.ok(numbered.includes("(" + id + ") Tj"));
  assert.ok(!numbered.includes("(03) Tj"));
  const film = {...spec, count:3, style:"cinema", palette:"sunset", cover:"ams", pages:"ams", colors:["black","white","red"]};
  const sample = await sharp("public/samples/photo.webp").resize(360,480).ensureAlpha().raw().toBuffer();
  const ids = artMap(film, new Uint8ClampedArray(sample));
  assert.equal(new Set(ids).size,4);
  const tile = new Blob([ids]);
  const invalid = ids.slice();
  invalid[1] = 4;
  await post(400,[new Blob([invalid]),tile,tile,tile],film,"49",true);
  await post(400,[tile,tile,tile,images[0]],film,"49",true);
  await post(409,Array(4).fill(tile),film,"38");
  const filmRef = await post(200,Array(4).fill(tile),film,"49");
  const filmResponse = await fetch(url + "/api/maker?ref=" + filmRef,{headers:{cookie}});
  assert.equal(filmResponse.status,200);
  const ams = Buffer.from(await filmResponse.arrayBuffer());
  for (const name of ["AMS/1-Cover-01-02-03.3mf","AMS/Cover.png","AMS/03.png"]) assert.ok(ams.includes(name),name);
  assert.ok(!ams.includes("Photos-A4.pdf"));
  const bound = {...spec,binding:"book",style:"modern",title:"",subtitle:"",loop:false,cover:"paper",rear:"ams"};
  const bookFiles=[images[0],...images,tile];
  await post(400,bookFiles.slice(0,-1),bound,"quote",true);
  const bookRef = await post(200,bookFiles,bound,"quote");
  const bookRes = await fetch(url + "/api/maker?ref=" + bookRef,{ headers:{cookie} });
  assert.equal(bookRes.status,200);
  const got = Buffer.from(await bookRes.arrayBuffer());
  for (const name of ["STL/01-Cover.stl","STL/08-Back.stl","Photos/Cover.jpg","Photos/06.jpg","AMS/1-Back.3mf","AMS/Back.png","03-Back.3mf"]) assert.ok(got.includes(name),name);
  assert.ok(!got.includes("Keeper") && !got.includes("Spine"));
  const boxed={...bound,binding:"case",title:"ჩვენ",loop:true,colors:["red","gold","white"]};
  const boxedFiles=await post(200,bookFiles,boxed,"quote",true);
  for(const key of ["00-Book.3mf","STL/09-Spine.stl","STL/10-Inside-Frame.stl","Photos/Cover.jpg","AMS/Inside.png","Photos/06.jpg"])
    assert.ok(boxedFiles.includes(key),key);
  const bodyForm=new FormData();
  bodyForm.set("spec",JSON.stringify(boxed));
  bodyForm.set("format","3mf");
  const standalone = await fetch(url+"/api/maker",{method:"POST",headers:{"x-pijilo":"maker-files",cookie},body:bodyForm});
  const caseRef=await post(200,bookFiles,boxed,"quote");
  const storedBook = await fetch(url+"/api/maker?format=3mf&ref="+caseRef,{headers:{cookie}});
  for(const response of [standalone,storedBook]) {
    assert.equal(response.status,200);
    assert.equal(response.headers.get("content-type"),"model/3mf");
    assert.ok(Buffer.from(await response.arrayBuffer()).includes("3D/Objects/object_10.model"));
  }
  const bookArt = await post(200,[tile,...Array(6).fill(tile),images[0]],{...bound,cover:"ams",pages:"ams",rear:"paper"},"quote",true);
  assert.ok(bookArt.includes("Photos/Back.jpg"));
  assert.ok(bookArt.includes("AMS/1-Cover-01-02-03-04-05-06.3mf"));
  const large = {...bound,cover:"title",title:"Love",width:101.6,height:152.4,count:12,filled:false,rear:"plain"};
  const fullBook = await post(200,[],large,"quote",true);
  assert.ok(fullBook.includes("Template-A4.pdf") && !fullBook.includes("12-Back.3mf"));
  assert.ok(fullBook.includes("13-Pages-12.3mf") && fullBook.includes("14-Back.3mf"));
  const largePhoto = await photo(1,1016,1524);
  const fullPaper = await post(200,[largePhoto],{...large,cover:"paper"},"quote",true);
  assert.ok(fullPaper.includes("Photos/Cover.jpg"));
  const garden = {...film,style:"garden",cover:"paper",colors:["pink","white","green"]};
  const mixed = await post(200,[images[0],tile,tile,tile],garden,"quote",true);
  for (const name of ["Photos-A4.pdf","Photos/Cover.jpg","AMS/1-01-02-03.3mf"]) assert.ok(mixed.includes(name),name);
  const hybrid = await post(200,[tile,...images],{...film,count:6,pages:"paper"},"quote",true);
  for (const name of ["Photos-A4.pdf","Photos/06.jpg","AMS/1-Cover.3mf"]) assert.ok(hybrid.includes(name),name);
  if (process.argv[2]) {
    writeFileSync(join(process.argv[2],"Book-4x6.zip"),fullBook);
    writeFileSync(join(process.argv[2],"Book-4x6-cover.zip"),fullPaper);
    const classic = {...spec,filled:false,style:"classic",colors:["green","gold","white"],font:"serif"};
    writeFileSync(join(process.argv[2],"classic.zip"),await post(200,[],classic,"quote",true));
    writeFileSync(join(process.argv[2],"cinema.zip"),await post(200,[tile],{...film,filled:false,count:6},"quote",true));
    const source = sharp("public/samples/photo.webp");
    const {width,height}=await source.metadata();
    async function fitted(ams) {
      const f=photoFit({mode:"fit",x:50,y:50,turn:0,zoom:100},width,height,360,480,12,ams);
      const image=await source.clone().resize(Math.round(f.width),Math.round(f.height),{fit:"inside"}).png().toBuffer();
      return sharp({create:{width:360,height:480,channels:4,background:"#fffaf2"}}).composite([{input:image,gravity:"centre"}]);
    }
    const portrait = new Blob([await (await fitted(false)).jpeg({quality:95}).toBuffer()],{type:"image/jpeg"});
    const pixels=new Uint8ClampedArray(await (await fitted(true)).raw().toBuffer());
    const coverTile=new Blob([artMap(film,pixels)]);
    const sampleCase={...boxed,palette:"sunset",filled:false};
    const insideTile=new Blob([artMap(sampleCase,pixels)]);
    const printableCase=await post(200,[portrait,insideTile],sampleCase,"quote",true);
    writeFileSync(join(process.argv[2],"Case-Book.zip"),printableCase);
    // Export examples using the same validation and print path as a workshop download.
    const story = async (design, front) => {
      const colors = albumPalettes[design.palette];
      const paper = design.pages === "paper";
      const files = [paper ? portrait : new Blob([artMap(design, pixels)])];
      for (const x of [94,268]) {
        const scene = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="480">
          <rect width="360" height="480" fill="${colors[2]}"/><circle cx="${x}" cy="136" r="64" fill="${colors[3]}"/>
          <path fill="${colors[1]}" d="M0 340L106 203L184 282L271 157L360 270V480H0Z"/>
          <path fill="${colors[0]}" d="M0 315Q102 375 186 324T360 310V480H0Z"/>
          <path fill="${colors[3]}" d="M52 94L79 105L104 90L79 117Z"/></svg>`);
        if (paper) {
          files.push(new Blob([await sharp(scene).jpeg({quality:95}).toBuffer()],{type:"image/jpeg"}));
          continue;
        }
        const raw = await sharp(scene).ensureAlpha().raw().toBuffer();
        files.push(new Blob([artMap(design,new Uint8ClampedArray(raw))]));
      }
      const contents = front ? [front,...files] : files;
      if (design.rear === "paper") contents.push(portrait);
      if (design.rear === "ams") contents.push(coverTile);
      return post(200,contents,design,"quote",true);
    };
    const flower = {...garden,palette:"berry",font:"script",motif:"daisy"};
    const simple = {...film,palette:"ocean",style:"modern",cover:"title",colors:spec.colors};
    writeFileSync(join(process.argv[2],"classic-full.zip"),await story({...classic,filled:true,count:3,palette:"sunset",pages:"paper"}));
    writeFileSync(join(process.argv[2],"cinema-full.zip"),await story(film,tile));
    const base={...bound,count:3,pages:"paper",loop:false,colors:["green","gold","white"],palette:"sunset",rear:"plain"};
    writeFileSync(join(process.argv[2],"Book-paper.zip"),await story(base,portrait));
    writeFileSync(join(process.argv[2],"Book-AMS.zip"),await story({...base,cover:"ams",pages:"ams",rear:"plain"},coverTile));
    writeFileSync(join(process.argv[2],"Book-both.zip"),await story({...base,rear:"ams"},portrait));
    writeFileSync(join(process.argv[2],"Book-mini.zip"),await post(200,[],{...bound,title:"ჩვენ",cover:"title",filled:false,rear:"plain"},"quote",true));
    writeFileSync(join(process.argv[2],"garden.zip"),await story(flower,portrait));
    writeFileSync(join(process.argv[2],"modern.zip"),await story(simple));
    writeFileSync(join(process.argv[2],"ams.zip"),ams);
    writeFileSync(join(process.argv[2],"mixed.zip"),mixed);
    writeFileSync(join(process.argv[2],"album.zip"),data);
    writeFileSync(join(process.argv[2],"max.zip"),sizes);
  }
  console.log("album: three bindings, standalone and saved 3MF, saved front and back, 4x6, paper/AMS, private order ZIP and three locales passed");
} finally {
  server.kill();
  await closed;
  rmSync(dir,{recursive:true,force:true});
}

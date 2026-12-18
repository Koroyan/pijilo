import "server-only";
import sharp from "sharp";
import { insertMeshes } from "../maker/album-relief";
import { topoStl } from "./topo-solid";
import { bambuProject, type BambuJob, type BambuObject } from "./bambu";
import { housing,stencil } from "./shadow-mesh";
import type { ShadowModel } from "./shadow";
import { frontFrame,sidePanel,wallPlate } from "./wall-mesh";
import { frontGrid, frontHeights, frontImage, frontPalettes } from "./wall-front";
import { panelNames } from "./wall-lamp";
import { heroColors, heroGrid, heroPanels } from "./hero-lamp";
import { baseTris, capTris, digitTris, heroPlates, lidTris, lowered, panelSize, panelTris, photoTris, trayTris } from "./hero-mesh";

const lampKind=(m:ShadowModel)=>m.lamp.mount==="hero" ? "Silhouette-Lamp-" : m.lamp.mount==="wall" ? "Wall-Lamp-" : "Projector-";

/**
 * Eight objects: four panels, the floor with its post and the number (AMS 2) or picture,
 * the reflector cap, the battery tray (2 × AA, KCD11) and its hatch lid.
 */
function heroJob(m:ShadowModel):BambuJob {
  const objects:BambuObject[]=heroPanels.map((name,f)=>({name,filament:1,stl:panelTris(m,f).stl("PIJILO Silhouette Lamp / "+name+" / bed side faces the light")}));
  const g=heroGrid(m.lamp), down=g.tray;
  const base=lowered(baseTris(m),down).stl("PIJILO Silhouette Lamp / floor and post / slab down");
  const colors=heroColors(m.lamp);
  const floor=colors.length>2
    ? [1,2,3].map(rank=>({rank,tris:photoTris(m,rank)})).filter(p=>p.tris.count).map(p=>({name:"05-Picture-AMS"+(p.rank+1),filament:p.rank+1,stl:lowered(p.tris,down).stl("PIJILO Silhouette Lamp / picture / AMS "+(p.rank+1))}))
    : [digitTris(m)].filter(d=>d.count).map(d=>({name:"05-Number",filament:2,stl:lowered(d,down).stl("PIJILO Silhouette Lamp / number")}));
  objects.push(floor.length
    ? {name:"05-Base",filament:1,stl:base,parts:[{name:"05-Base",filament:1,stl:base},...floor]}
    : {name:"05-Base",filament:1,stl:base});
  // White cap: AMS 2 with a number, the lightest picture colour otherwise.
  objects.push({name:"06-Reflector",filament:colors.length,stl:capTris(m).stl("PIJILO Silhouette Lamp / reflector cap / closed end down")});
  objects.push({name:"07-Tray",filament:1,stl:trayTris(m).stl("PIJILO Silhouette Lamp / battery tray / wall side down")});
  objects.push({name:"08-Hatch",filament:1,stl:lidTris(m).stl("PIJILO Silhouette Lamp / battery hatch lid")});
  const sizes=[...heroPanels.map((_,f)=>panelSize(m,f)),{w:g.W,h:g.H},{w:2*g.capOut,h:2*g.capOut},{w:g.W,h:g.H},{w:64,h:40}];
  const {place,count}=heroPlates(sizes);
  place.forEach(([plate,x,y],i)=>Object.assign(objects[i],{plate,x,y}));
  const plates=Array.from({length:count},(_,n)=>objects.filter(o=>o.plate===n).map(o=>o.name.slice(0,2)).join("+"));
  return {title:"PIJILO Silhouette Lamp "+m.lamp.size,objects,plates,colors,
    layer:.2,init:.2,changes:[],flush:"colors",
    settings:{wall_loops:"3",sparse_infill_density:"15%",wall_generator:"arachne"}};
}

export function lampJob(m:ShadowModel):BambuJob {
  if(m.lamp.mount==="hero") return heroJob(m);
  const cover=m.lamp.front;
  const colors=cover ? [...frontPalettes[cover.palette]] : ["#191A1F","#888888","#BBBBBB","#FFF8E7"];
  const objects:BambuObject[]=[];
  const plates:string[]=[];
  function add(name:string,stl:Uint8Array,filament=1) {
    objects.push({name,stl,filament});
  }
  function place(title:string,...entries:[number,number?,number?][]) {
    for (const [i,x=0,y=0] of entries) Object.assign(objects[i],{plate:plates.length,x,y});
    plates.push(title);
  }
  if(m.lamp.mount==="wall") {
    panelNames.forEach((name,i)=>add(name,sidePanel(m,i)));
    add("05-Wall-Mount",wallPlate(m,false));
    add("06-LED-Cover",wallPlate(m,true),cover?1:4);
    if(cover && m.art) {
      add("07-Photo-Frame",frontFrame(m));
      const parts=insertMeshes(frontGrid(m.lamp),m.art,frontHeights).map(({filament,mesh})=>{
        const name="08-Photo-AMS"+filament;
        return {name,filament,stl:topoStl(mesh,name)};
      });
      objects.push({name:"08-Photo",filament:1,stl:parts[0].stl,parts});
    }
    // Each plate has room for a skirt around every part. Keep artwork upright
    // and in one multipart object, all AMS meshes share a coordinate system.
    if(m.w===100) {
      place("01-04 Panels",[0,-55,37],[1,55,37],[2,-55,-37],[3,55,-37]);
      if(cover) place("05-08 Body and picture",[4,-55,55],[5,55,55],[6,-55,-55],[7,55,-55]);
      else place("05-06 Body",[4,-55],[5,55]);
    } else if(m.w===130 && cover) {
      for(let i=0;i<4;i++) place(panelNames[i]+" + "+objects[i+4].name,[i,0,69],[i+4,0,-45]);
    } else {
      const space=m.depth/2+5;
      place("01-02 Panels",[0,0,space],[1,0,-space]);
      place("03-04 Panels",[2,0,space],[3,0,-space]);
      for(let i=4;i<objects.length;i++) place(objects[i].name,[i]);
    }
  } else {
    add("01-Photo-Panel",stencil(m));
    add("02-Light-Box",housing(m));
    place("01 Photo panel",[0]);
    place("02 Light box",[1]);
  }
  return {title:"PIJILO "+(m.lamp.mount==="wall" ? "Wall Lamp " : "Projector ")+m.w,objects,plates,colors,
    layer:.2,init:.2,changes:[],flush:"colors",
    settings:{wall_loops:"3",sparse_infill_density:"15%",wall_generator:"arachne"}};
}

export function lampProject(m:ShadowModel,reference="",job=lampJob(m)) {
  const name="PIJILO-"+(reference ? reference+"-" : "")+lampKind(m)+m.lamp.size+"-All.3mf";
  return {name,data:bambuProject(job)};
}

export async function lampExtras(m:ShadowModel,job:BambuJob) {
  const files=job.objects.flatMap(o=>{
    const {name,stl,parts,filament}=o;
    const objects=parts ? [{name,stl,filament,parts}] : [{name,stl,filament:1}];
    return [
      ...(parts ?? [o]).map(p=>({name:p.name+".stl",data:Buffer.from(p.stl.buffer,p.stl.byteOffset,p.stl.byteLength)})),
      {name:name+".3mf",data:bambuProject({...job,title:name,objects,plates:undefined,colors:parts?job.colors:[job.colors[filament-1]]})},
    ];
  });
  if (m.art && m.lamp.mount==="wall") {
    const {rgba,n}=frontImage(m.lamp,m.art);
    const data=await sharp(Buffer.from(rgba.buffer),{raw:{width:n,height:n,channels:4}}).resize(n*5,n*5,{kernel:"nearest"}).png().toBuffer();
    files.push({name:"Front.png",data});
  }
  return files;
}

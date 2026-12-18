import { bezel, frameDepth, ledSpace } from "./wall-front.ts";
import { ShapeUtils, Vector2 } from "three";
import { writer, type Vec } from "./model.ts";
import type { ShadowModel } from "./shadow.ts";
import { back, lid, panelNames, wallGrid } from "./wall-lamp.ts";

// Print the inner face flat. The outer aperture follows each ray, widening
// towards the edges. Adjacent 45° mitres meet at the corners of the box.
export function sidePanel(m: ShadowModel, face: number) {
  const { nu, nv, led, edge, du, dv, min, a, depth, thickness } = wallGrid(m.lamp);
  const solid = (x:number,y:number) => x>=-1 && y>=-1 && x<=nu && y<=nv &&
    (x===-1 || y===-1 || x===nu || y===nv || m.holes[(face*nv+y)*nu+x]===0);
  const vert = (x:number, y:number, z:number): Vec => {
    const k = 1 + z/a;
    const u = x<0 ? -a : x>nu ? a : -edge+x*du;
    const v = y<0 ? 0 : y>nv ? depth : led-(led-min-y*dv)*k-back;
    return [m.w/2+u*k, v, z];
  };
  let count=0;
  for (let y=-1;y<=nv;y++) for (let x=-1;x<=nu;x++) if (solid(x,y)) {
    count+=4+2*(+!solid(x,y-1)+ +!solid(x+1,y)+ +!solid(x,y+1)+ +!solid(x-1,y));
  }
  const out = writer(count, "PIJILO Wall Light / "+panelNames[face]+" / bed faces LED");
  for (let y=-1;y<=nv;y++) for (let x=-1;x<=nu;x++) if (solid(x,y)) {
    const p=vert(x,y,0), q=vert(x+1,y,0), r=vert(x+1,y+1,0), s=vert(x,y+1,0);
    const P=vert(x,y,thickness), Q=vert(x+1,y,thickness), R=vert(x+1,y+1,thickness), S=vert(x,y+1,thickness);
    out.quad(s,r,q,p);
    out.quad(P,Q,R,S);
    if (!solid(x,y-1)) out.quad(p,q,Q,P);
    if (!solid(x+1,y)) out.quad(q,r,R,Q);
    if (!solid(x,y+1)) out.quad(r,s,S,R);
    if (!solid(x-1,y)) out.quad(s,p,P,S);
  }
  return out.finish();
}

function arc(x:number,y:number,r:number,start:number,end:number,n:number) {
  return Array.from({length:n+1},(_,i)=>{
    const a=start+(end-start)*i/n;
    return new Vector2(x+r*Math.cos(a),y+r*Math.sin(a));
  });
}

// Two aligned keyholes. The wider entries sit BELOW the narrow screw seats.
export const screwSpacing = (w:number) => w*.5;
function keyhole(x:number,y:number) {
  const a=Math.acos(2.25/4.75);
  return [...arc(x,y,4.75,a,-Math.PI-a,44),...arc(x,y+10,2.25,Math.PI,0,20)];
}
export function wallPlate(m: ShadowModel, front: boolean) {
  const w=m.w, c=w/2, h=front?lid:back;
  const outer=[new Vector2(0,0),new Vector2(w,0),new Vector2(w,w),new Vector2(0,w)];
  const circle = (r:number) => arc(c,c,r,0,-2*Math.PI,64).slice(0,-1);
  const bore=(m.lamp.led+.35)/2;
  const holes=front ? [circle(bore+3)] : [-1,1].map(sign=>keyhole(c+sign*screwSpacing(w)/2,c+w*.14));
  const faces=ShapeUtils.triangulateShape(outer,holes);
  const vertices=[outer,...holes].flat();
  const at = (v:Vector2,z:number):Vec=>[v.x,v.y,z];
  // A thicker collar on the room side holds the LED. The thin centre of the
  // lamp stays clear of the four light paths.
  const out=writer(faces.length*2+vertices.length*2+(front?64*6:0),"PIJILO Wall Light / "+(front?"LED cover":"keyhole mount"));
  for (const [i,j,k] of faces) {
    const p=vertices[i], q=vertices[j], r=vertices[k];
    out.tri(at(p,h),at(q,h),at(r,h));
    out.tri(at(r,0),at(q,0),at(p,0));
  }
  function sides(path: Vector2[],z:number,top:number) {
    path.forEach((p,i)=>{
      const q=path[(i+1)%path.length];
      out.quad(at(p,z),at(q,z),at(q,top),at(p,top));
    });
  }
  sides(outer,0,h);
  if (front) {
    const inner=circle(bore), ring=holes[0], top=h+1.2;
    sides(ring,top,h);
    sides(inner,0,top);
    inner.forEach((p,i)=>{
      const j=(i+1)%inner.length, q=inner[j];
      out.quad(at(p,0),at(ring[i],0),at(ring[j],0),at(q,0));
      out.quad(at(q,top),at(ring[j],top),at(ring[i],top),at(p,top));
    });
  } else {
    for (const path of holes) sides(path,0,h);
  }
  return out.finish();
}

/** The back of the frame rests on the cover. There is a 10 × 6 mm cable
 * exit in the lower edge. The upper lip traps the four-colour plaque in XY.
 * Each grid cell contributes only its exterior quads, with common vertices. */
export function frontFrame(m:ShadowModel) {
  const w=m.w;
  const xs=[0,bezel,8.2,w/2-5,w/2+5,w-8.2,w-bezel,w];
  const ys=[0,bezel,8.2,w-8.2,w-bezel,w];
  const zs=[0,6,ledSpace,frameDepth];
  function filled(i:number,j:number,k:number) {
    if (i<0 || i>=xs.length-1 || j<0 || j>=ys.length-1 || k<0 || k>=zs.length-1) return false;
    const x=(xs[i]+xs[i+1])/2,y=(ys[j]+ys[j+1])/2;
    if (i===3 && y<8.2 && k===0) return false;
    return Math.min(x,w-x,y,w-y)<(k===2 ? bezel : 8.2);
  }
  const faces: [Vec,Vec,Vec,Vec][]=[];
  for(let k=0;k<zs.length-1;k++) for(let j=0;j<ys.length-1;j++) for(let i=0;i<xs.length-1;i++) {
    if(!filled(i,j,k)) continue;
    const layer=(z:number):Vec[]=>[[xs[i],ys[j],z],[xs[i+1],ys[j],z],[xs[i+1],ys[j+1],z],[xs[i],ys[j+1],z]];
    const [a,b,c,d]=layer(zs[k]), [A,B,C,D]=layer(zs[k+1]);
    if (!filled(i,j,k-1)) faces.push([d,c,b,a]);
    if (!filled(i,j,k+1)) faces.push([A,B,C,D]);
    if (!filled(i,j-1,k)) faces.push([a,b,B,A]);
    if (!filled(i+1,j,k)) faces.push([b,c,C,B]);
    if (!filled(i,j+1,k)) faces.push([c,d,D,C]);
    if (!filled(i-1,j,k)) faces.push([d,a,A,D]);
  }
  const out=writer(2*faces.length,"PIJILO / Front frame / cable slot down");
  for(const face of faces) out.quad(...face);
  return out.finish();
}

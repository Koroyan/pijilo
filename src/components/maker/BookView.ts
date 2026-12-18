import type * as THREE from "three";
import type { MakerModel } from "@/lib/maker/build";
import { casePose, caseBoard, pivot } from "@/lib/maker/case-book";
import { bookPose, hingeOffset } from "@/lib/maker/book";

// Each leaf is a pair of bodies: the upright upper half and the turned-over
// lower half. Their knuckles are part of the meshes, so posing the rigid
// leaves about the hinge axes is all the animation needs.
export function createBook(model: MakerModel, bodies: THREE.Mesh[]) {
  const spreads = +model.facts.spreads, half = +model.facts.half, width = +model.facts.boardWidth;
  let turn = 0;
  function pose(t: number) {
    turn = t;
    bookPose(spreads, half, t).forEach(({ x, z, angle }, i) => {
      for (const reverse of [false, true]) {
        // Covers are 1 mm wider than the pages; the spine edges stay flush.
        const outside = reverse ? i === spreads : i === 0;
        const r = hingeOffset + (width - (outside ? 0 : 1)) / 2;
        const body = bodies[2 * i + (reverse ? 1 : 0)];
        body.rotation.y = angle + (reverse ? Math.PI : 0);
        body.position.set(x + Math.cos(angle) * r, 0, z - Math.sin(angle) * r);
      }
    });
  }
  pose(0);
  return { pose, get turn() { return turn; }, dispose() {} };
}

// First lift both cover joints. Only extend the stack after the lid clears it.
// Reverse the path on closing so that even fifteen trays stay under the lid.
export function createCase(model:MakerModel,bodies:THREE.Mesh[]) {
  const width=+model.facts.boardWidth, span=+model.facts.axisSpan;
  const count=+model.facts.count, r=width/2+pivot;
  let opened=0;
  let shifts=Array<number>(count).fill(0);
  function position(open:number,offsets:number[]) {
    opened=open;
    shifts=offsets;
    const {cover,spine,back}=casePose(width,span,open);
    const set=(index:number,p:typeof cover,angle=p.angle)=>{
      bodies[index].rotation.y=angle;
      bodies[index].position.set(p.x,0,p.z);
    };
    set(0,cover);
    set(count+1,back);
    set(count+2,spine);
    if(bodies[count+3]) set(count+3,cover,cover.angle+Math.PI);
    for (let i=0;i<count;i++) {
      bodies[i+1].position.set(r+offsets[i]*Number(model.facts.travel),0,caseBoard+(count-1-i)*Number(model.facts.pitch));
    }
  }
  position(0,shifts);
  return (page:number)=>{
    const from=opened, initial=shifts, to=page===0 ? 0 : 1;
    const target=initial.map((_,i)=>page<0?count-1-i:i+1<page?1:0);
    const slide=target.some((x,i)=>x!==initial[i]);
    return (t:number)=>{
      const ease=(v:number)=>.5-.5*Math.cos(Math.PI*Math.max(0,Math.min(1,v)));
      const a=slide && from!==to ? to ? t/.64 : (t-.36)/.64 : t;
      const b=slide && from!==to ? to ? (t-.64)/.36 : t/.36 : t;
      position(from+(to-from)*ease(a),target.map((v,i)=>initial[i]+(v-initial[i])*ease(b)));
    };
  };
}

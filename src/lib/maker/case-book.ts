import type { Manifold, ManifoldToplevel } from "manifold-3d";

// Continuous hard spine with two full-length axles. Both joints use the same
// alternating knuckle positions, independent of the number of photos.
export const caseBoard = 4, pivot = 2.6;
export function hardSpine(w:ManifoldToplevel, width:number, height:number, axisSpan:number, loop:boolean) {
  const {CrossSection:CS,Manifold:M}=w;
  const r=caseBoard/2;
  const gap=.38, step=height/5;
  // A flat web shares its end face with the board. Leave a roof over the bore.
  const section=CS.circle(r,48).translate([0,r])
    .add(CS.square([pivot+1,r*2]))
    .subtract(CS.circle(1.05,32).translate([0,r]));
  function joint(onSpine:boolean) {
    return M.union((onSpine ? [0,2,4] : [1,3]).map(i=>
      section.extrude(step-gap).rotate([90,0,0]).translate([0,height/2-step*i-gap/2,0])));
  }
  const coverSide=joint(false).translate([-width/2-pivot,0,0]);
  const strip=CS.square([axisSpan-2*pivot,height],true);
  const blank=loop ? strip.subtract(CS.circle(2,40).translate([0,height/2-4.3])) : strip;
  const edge=joint(true).translate([-axisSpan/2,0,0]);
  const spine=blank.extrude(caseBoard).add(edge).add(edge.mirror([1,0,0]));
  const board=(plate:Manifold,front:boolean)=>plate.add(front ? coverSide : coverSide.mirror([1,0,0]));
  return {spine,board};
}

/** The cover rotates through twice the angle of the spine. Keep the bottom
 * tray fixed and telescope the upper trays to the right only after opening. */
export function casePose(width:number, span:number, open:number) {
  const a=open*Math.PI/2, r=width/2+pivot, h=caseBoard/2;
  const dx=-span*Math.sin(a), dz=span*Math.cos(a);
  return {
    cover:{angle:-2*a,x:dx+r*Math.cos(2*a)+h*Math.sin(2*a),z:h+dz+r*Math.sin(2*a)-h*Math.cos(2*a)},
    spine:{angle:-Math.PI/2-a,x:dx/2+h*Math.cos(a),z:h+dz/2+h*Math.sin(a)},
    back:{angle:Math.PI,x:r,z:caseBoard},
  };
}

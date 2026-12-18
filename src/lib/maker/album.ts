import type { Manifold, ManifoldToplevel } from "manifold-3d";
import { caseBoard, hardSpine } from "./case-book.ts";
import { barrel, board, bookLayout, bore, foldGap, hingeKnuckles, hingeOffset } from "./book.ts";
import type { AlbumSpec } from "./spec.ts";
import type { Vec2 } from "./text.ts";

// Millimetres. Only the pocket and run length vary with the print size.
// A pair of short shoes on each page ride in the underside of the preceding one.
export const leaf = board;
export const pitch = 3.2;
export const photoX = 4;
export const photoZ = 2.1;
const tileBed = 1.6;
export const tileZ = tileBed + 0.1; // adhesive film

export function albumBody(w: ManifoldToplevel, s: AlbumSpec) {
  const { CrossSection: CS, Manifold: M } = w;
  const hard = s.binding === "case";
  const trackW=s.width+14, trackH=s.height+15;
  const W = trackW+(hard?2:0), H = trackH+(hard?2:0), left = -trackW / 2;
  const blank = CS.square([W - 4, H - 4], true).offset(2, "Round", 2, 48);
  const book = s.binding === "book";
  const ring = (r: number) => CS.circle(r, 48).translate(book ? [left + 10, H / 2 + 2.8] : [left - 2.8, H / 2 - 11]);
  const front = s.loop ? blank.add(ring(5)).subtract(ring(2.3)) : blank;
  const rail = trackH / 2 - 3.5;
  // Sweep a symmetric section in YZ along X. The sloping faces print at 45 degrees.
  function run(profile: Vec2[], x: number, length: number) {
    const both = [...profile, ...profile.slice().reverse().map(([y, z]): Vec2 => [-y, z])];
    const bar = CS.evenOdd([both]).extrude(length).rotate([90, 0, 90]);
    return M.union([-rail, rail].map(y => bar.translate([left + x, y, 0])));
  }
  const c = s.clearance;
  const slots = run([[0.8 + c, -0.2], [0.8 + c, 0.2], [1.7 + c, 1.1], [1.7 + c, 2]], -1, trackW - 0.6);
  const shoes = run([[0.8, -0.2], [0.8, 0.6], [1.7, 1.5], [1.7, 1.8]], 3.2, 5).translate([0, 0, leaf]);
  // Blind cross-bores for short stops cut from 1.75 mm filament after sliding the frames together.
  const pins = M.union([-1, 1].map(sign =>
    M.cylinder(7.5, 1.02, 1.02, 32).rotate([sign * 90, 0, 0]).translate([left + 1.8, sign * (trackH / 2 + 1), 1.3])
  ));
  const tracks = slots.add(pins);
  // Spring the paper gently under two 1 mm retaining lips. A scoop lets a fingernail lift it again.
  function recess(x: number, rigid: boolean) {
    const pocket = (width: number, height: number, bottom: number, thickness: number) =>
      M.cube([width, height, thickness]).translate([x - width / 2, -height / 2, bottom]);
    // Rigid PLA tiles drop in from the front on thin double-sided film.
    if (rigid) return pocket(s.width + 0.6, s.height + 0.6, tileBed, 2);
    return pocket(s.width + 0.6, s.height + 0.6, 1.8, 0.6)
      .add(pocket(s.width + 0.6, s.height - 1.6, 2.2, 1))
      .add(M.cylinder(2, 2.1, 2.1, 40).translate([x + s.width / 2 - 0.4, 0, 1.8]));
  }
  if (hard) {
    const deck=leaf+(s.count-1)*pitch, linerGap=s.rear==="plain" ? .8 : 2.2;
    const axisSpan=+(caseBoard+deck+linerGap).toFixed(2);
    const {spine,board}=hardSpine(w,W,H,axisSpan,s.loop);
    // Square binding edge. Only the two fore-edge corners are rounded.
    const shape=blank.add(CS.square([W/2,H]).translate([-W/2,-H/2]));
    let cover=board(shape.extrude(caseBoard),true);
    if(s.cover!=="title") cover=cover.subtract(recess(1,s.cover==="ams").translate([0,0,caseBoard-leaf]));
    const back=board(shape.extrude(caseBoard).mirror([1,0,0]),false);
    const tray=CS.square([trackW-4,trackH-4],true).offset(2,"Round",2,48).extrude(leaf)
      .subtract(recess(photoX,s.pages==="ams"));
    // A bottom tray is bonded to the back. The two runners of every lower
    // tray are hidden inside the tray above. The exposed top has no runners.
    const middle=tray.subtract(tracks).add(shoes).mirror([1,0,0]);
    const first=tray.subtract(tracks).mirror([1,0,0]);
    const last=tray.add(shoes).mirror([1,0,0]);
    const liner=CS.square([s.width+5,s.height+5],true).offset(.8,"Round",2,36)
      .subtract(CS.square([s.width+.7,s.height+.7],true)).extrude(1.6);
    return {W,H,cover,back,middle,first,last,spine,liner,axisSpan,travel:trackW-10};
  }
  if (book) {
    const { spreads, half, depth } = bookLayout(s);
    // Keep the binding edges flush. The covers overhang the other three edges by 1 mm.
    const pageW = W - 1, pageH = H - 2;
    const inset = CS.square([W-5, H-6], true).offset(2, "Round", 2, 48);
    const blankPage = inset.extrude(half);
    const middle = blankPage.subtract(recess(0, s.pages === "ams").translate([0,0,half-leaf]));
    // Two blind holes in every glue face take 2.5 mm pieces of 1.75 mm filament.
    // They sit near the spine, so a half glued the wrong way round does not fit.
    const dowels = (width: number, reversed: boolean) => M.union([1, -1].map(side =>
      M.cylinder(1.5, 0.95, 0.95, 24).translate([(reversed ? 1 : -1) * (width / 2 - 3), side * 0.3 * pageH, -0.1])));
    let cover = front.extrude(leaf).subtract(dowels(W, false));
    if (s.cover !== "title") cover = cover.subtract(recess(1, s.cover === "ams"));
    const rearBoard = blank.extrude(leaf).subtract(dowels(W, true));
    const back = s.rear === "plain" ? rearBoard : rearBoard.subtract(recess(0,s.rear === "ams"));
    // Knuckle section in XZ with the axis at x = 0 and the plate from x = hingeOffset.
    // The barrel stands half a fold gap above the photo face. Its flat-bottomed
    // teardrop and the web print without supports. The web stays on the plate's
    // side of the axis and below the face, clear of the neighbouring leaves. In an
    // open book the stacks meet at the spine; the chamfer keeps their webs apart.
    const za = half + foldGap / 2, e = hingeOffset, t = barrel / Math.SQRT2, f = barrel * (Math.SQRT2 - 1);
    const a = Math.atan2(half - za, e) + Math.acos(barrel / Math.hypot(e, half - za));
    const section = CS.circle(barrel, 48).translate([0, za])
      .add(CS.evenOdd([[[-t, za - t], [-f, za - barrel], [f, za - barrel], [t, za - t]]]))
      .add(CS.evenOdd([[[0, 0.6], [0.6, 0], [e + 1, 0], [e + 1, half], [e, half],
        [barrel * Math.cos(a), za + barrel * Math.sin(a)], [0, za]]]))
      .subtract(CS.circle(bore, 24).translate([0, za]));
    const hinges = hingeKnuckles(spreads, pageH);
    // Page i is the reversed lower half of leaf (i + 1) / 2 when i is even, the
    // upright upper half of leaf (i + 1) / 2 otherwise. The reversed half prints
    // its knuckles on the right, so they end up at the spine once it is turned over.
    // Mirrored with them, the fingernail scoop of every pocket stays at the fore-edge.
    function leafPage(plate: Manifold, i: number) {
      const reversed = i % 2 === 0, h = reversed ? i / 2 : (i - 1) / 2;
      const knuckles = M.union(hinges[h].knuckles.filter(k => k.below !== reversed).map(({ y0, y1 }) =>
        section.extrude(y1 - y0).rotate([90, 0, 0]).translate([-pageW / 2 - e, y1, 0])));
      const body = plate.add(knuckles).subtract(dowels(pageW, false));
      return reversed ? body.mirror([1, 0, 0]) : body;
    }
    return { W, H, cover, middle, blankPage, back, leafPage, hinges, spreads, half, depth };
  }
  const back = blank.extrude(leaf).subtract(recess(photoX, s.pages === "ams")).add(shoes);
  let face = front.extrude(leaf).subtract(tracks);
  if (s.cover !== "title") face = face.subtract(recess(1, s.cover === "ams"));
  // Slide the removable keeper over the bottom of the closed stack. Print it
  // standing on its flat end (XY in the print file becomes XZ in the preview).
  const deck = +(s.count * pitch + leaf).toFixed(1);
  const lip = 1.4, space = 0.3, floor = 1, depth = 4.6;
  const outer = CS.square([W + 2 * space - 1, deck + 2 * space - 1], true).offset(lip + 0.5, "Round", 2, 48);
  const inner = CS.square([W + 2 * space - 1, deck + 2 * space - 1], true).offset(0.5, "Round", 2, 32);
  let keeper = outer.extrude(depth + floor + 0.2).subtract(inner.extrude(depth + 1).translate([0, 0, floor]));
  // The centre of each long wall flexes by 0.3 mm as the two ramps pass over the edge.
  const y = deck / 2 + space, z = floor + 0.2 + 2.7;
  const ramp = CS.evenOdd([[[y + 0.2, z - 1], [y - 0.6, z - 0.2], [y - 0.6, z + 0.2], [y + 0.2, z + 1]]])
    .extrude(8).rotate([90, 0, 90]).translate([-4, 0, 0]);
  keeper = keeper.add(ramp).add(ramp.rotate([0, 0, 180]));
  const detent = M.cube([10, 2.4, 1]).translate([-5, -H / 2 + 1.5, -0.4]);
  return {
    cover: face.subtract(detent.translate([0, 0, leaf - 0.2])),
    middle: back.subtract(tracks), back: back.subtract(detent),
    keeper, keeperAt: [0, -H / 2 - floor - 0.2, deck / 2] as [number, number, number],
    W, H, deck, travel: W - 10,
  };
}

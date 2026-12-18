import { writer, type Vec } from "./model.ts";
import { aperture, type ShadowModel } from "./shadow.ts";

type Loop = Vec[];
type Mesh = ReturnType<typeof writer>;
// CCW loops as seen looking down on the print bed. Join outer to inner for
// a face pointing up, or a lower to an upper ring for an exterior wall.
function bridge(m: Mesh, a: Loop, b: Loop, reverse = false) {
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    if (reverse) m.quad(a[j], a[i], b[i], b[j]);
    else m.quad(a[i], a[j], b[j], b[i]);
  }
}
const rect = (x: number, y: number, w: number, h: number, z: number): Loop =>
  [[x,y,z], [x+w,y,z], [x+w,y+h,z], [x,y+h,z]];

/** Plate printed LED side on bed. Through-holes follow rays from the source instead
 * of vertical bores, which would cut off the light toward the top and sides. */
export function stencil(g: ShadowModel) {
  const { w, h, holes, rows, cols, pitch, thickness: t, depth, lightY, base } = g;
  const open = holes.reduce((n,v) => n + Number(v !== 0), 0);
  const count = 4 * (cols + 2) * (rows + 2) + 20 * open + 4 * (cols + rows + 4);
  const m = writer(count, "PIJILO Shadow Lamp / slide / wide edge down");
  const far = (a: Vec): Vec => [a[0] + (a[0] - w/2)*t/depth, a[1] + (a[1] - lightY)*t/depth, t];
  const edge = (x: number, y: number, z: number): Vec => {
    const vx = 6 + x * pitch, vy = base + y * pitch;
    return [x < 0 ? 0 : x > cols ? w : vx + (vx-w/2)*z/depth,
            y < 0 ? 0 : y > rows ? h : vy + (vy-lightY)*z/depth, z];
  };
  for (let y = -1; y <= rows; y++) for (let x = -1; x <= cols; x++) {
    const cell = (z: number) => [edge(x,y,z), edge(x+1,y,z), edge(x+1,y+1,z), edge(x,y+1,z)];
    const bottom = cell(0), top = cell(t);
    // The viewer looks from the light toward the wall, opposite the print-bed view.
    const b = (x < 0 || x >= cols || y < 0 || y >= rows) ? 0 : holes[(rows - 1 - y)*cols + cols - 1 - x];
    if (b) {
      const d = aperture(pitch, b);
      const hole = rect(6 + (x+.5)*pitch - d/2, base + (y+.5)*pitch - d/2, d, d, 0);
      const exit = hole.map(far);
      bridge(m, bottom, hole, true);
      bridge(m, top, exit);
      bridge(m, hole, exit, true);
    } else {
      m.quad(bottom[3],bottom[2],bottom[1],bottom[0]);
      m.quad(top[0],top[1],top[2],top[3]);
    }
    for (let i=0; i<4; i++) if ([y===-1, x===cols, y===rows, x===-1][i]) {
      const j=(i+1)%4;
      m.quad(bottom[i],bottom[j],top[j],top[i]);
    }
  }
  return m.finish();
}

/** One upright print, closed end on the bed. The rim has a 2 mm deep recess
 * with 0.3 mm clearance all around the separate slide. */
export function housing(g: ShadowModel) {
  const w = g.caseW, h = g.caseH, d = g.caseD, ledY = g.lightY + 2.3;
  const n = 64;
  const m = writer(10 * 8 * n, "PIJILO Shadow Lamp / light box");
  function ring(inset: number, z: number): Loop {
    const r = rect(inset, inset, w-2*inset, h-2*inset, z);
    const out: Loop = [];
    for (let i = 0; i < 4; i++) {
      const a = r[i], b = r[(i+1)%4];
      for (let k = 0; k < n; k++) out.push([a[0]+(b[0]-a[0])*k/n, a[1]+(b[1]-a[1])*k/n, z]);
    }
    return out;
  }
  const outer = ring(0, 0), inside = ring(2, 3);
  const bore = (z: number): Loop => inside.map(([x,y]) => {
    const a = Math.atan2(y-ledY,x-w/2), r = (g.lamp.led + .35) / 2;
    return [w/2 + r*Math.cos(a), ledY + r*Math.sin(a), z];
  });
  bridge(m, outer, bore(0), true);
  bridge(m, bore(0), bore(3), true);
  bridge(m, inside, bore(3));
  bridge(m, outer, ring(0,d));
  bridge(m, ring(0,d), ring(2,d));
  bridge(m, ring(2,d-2), ring(2,d), true);
  bridge(m, ring(2,d-2), ring(4,d-2));
  bridge(m, inside, ring(2,d-6), true);
  bridge(m, ring(2,d-6), ring(4,d-4), true);
  bridge(m, ring(4,d-4), ring(4,d-2), true);
  return m.finish();
}

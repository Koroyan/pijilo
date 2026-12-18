import { artGrid, artHeights } from "./album-art.ts";
import type { AlbumSpec } from "./spec.ts";

type Point = [number, number];
type XY = Pick<AlbumSpec, "width" | "height">;

/** Base plus three relief colours. Neighbouring cells of a part share edges,
 * never interior walls. Separate diagonal contacts by tiny bevels to keep each
 * vertical STL edge incident to exactly two triangles. Y is up on the plate. */
export function insertMeshes(s: XY, ids: Uint8Array, heights: readonly number[] = artHeights) {
  const { nx, ny } = artGrid(s);
  if (ids.length !== nx * ny || ids.some(v => v > 3)) throw Error("photo");
  const dx = s.width / nx, dy = s.height / ny;
  const at = (x: number, y: number) => x < 0 || x >= nx || y < 0 || y >= ny ? -1 : ids[(ny - y - 1) * nx + x];
  const parts = [];
  for (let rank = 0; rank < 4; rank++) {
    const positions: number[] = [], triangles: number[] = [];
    function prism(poly: Point[], walls: boolean[]) {
      const base = positions.length / 3, n = poly.length;
      for (const z of [rank ? heights[0] : 0, heights[rank]]) {
        for (const [x,y] of poly) positions.push(x,y,z);
      }
      for (let i = 1; i < n - 1; i++) {
        triangles.push(base,base+i+1,base+i, base+n,base+n+i,base+n+i+1);
      }
      for (let i = 0; i < n; i++) if (walls[i]) {
        const a = base + i, b = base + (i + 1) % n;
        triangles.push(a,b,b+n, a,b+n,a+n);
      }
    }
    if (!rank) prism([[0,0],[s.width,0],[s.width,s.height],[0,s.height]], [true,true,true,true]);
    else for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (at(i,j) !== rank) continue;
      const corners: Point[] = [[-1,-1],[1,-1],[1,1],[-1,1]];
      const poly: Point[] = [], walls: boolean[] = [];
      corners.forEach(([a,b], k) => {
        const x = (i + (a+1)/2)*dx, y = (j + (b+1)/2)*dy;
        const [c,d] = corners[(k+1)%4];
        const outside = at(i+(a+c)/2,j+(b+d)/2) !== rank;
        if (outside && at(i+a,j+b) === rank && at(i+a,j) !== rank && at(i,j+b) !== rank) {
          const [u,v] = corners[(k+3)%4];
          poly.push([x+(u-a)*0.015,y+(v-b)*0.015],[x+(c-a)*0.015,y+(d-b)*0.015]);
          walls.push(true);
        } else poly.push([x,y]);
        walls.push(outside);
      });
      prism(poly,walls);
    }
    if (triangles.length) {
      const filament = rank + 1;
      const mesh = { positions: Float32Array.from(positions), triangles: Uint32Array.from(triangles) };
      parts.push({ filament, mesh });
    }
  }
  return parts;
}

import { frontGrid, frontImage, frameDepth } from "./wall-front.ts";
import type { ShadowModel, ShadowSpec } from "./shadow.ts";

// Right, top, left, bottom, seen from the room. The local axes of each printed
// panel are (-ny,nx,0), (0,0,1) and (nx,ny,0). The bed side faces the emitter.
export const normals = [[1,0],[0,1],[-1,0],[0,-1]] as const;
export const panelNames = ["01-Right", "02-Top", "03-Left", "04-Bottom"];
export const back = 3, lid = 2.4;
export function wallGrid(s: ShadowSpec) {
  const thickness = 1.6, a = s.size / 2 - thickness;
  const depth = Math.round(s.size * .63);
  const led = back + depth - 1; // z measured from wall, emitter just behind the lid
  const min = back + 4, max = led * (1 - 1 / (s.spread ?? 5));
  const edge = a - 1.25;
  const step = s.detail === "fine" ? .9 : 1.45;
  const nu = Math.floor(edge * 2 / step), nv = Math.floor((max - min) / step);
  return { thickness, depth, led, min, max, a, edge, nu, nv, du: 2*edge/nu, dv: (max-min)/nv };
}

export function wallLayout(s: ShadowSpec) {
  const { a, depth, thickness, du, led } = wallGrid(s);
  const w = s.size, h = s.size;
  const cols = s.shape === "portrait" ? 240 : 320, rows = s.shape === "landscape" ? 240 : 320;
  const width = 2*a*cols/320, height = 2*a*rows/320;
  return { w, h, cols, rows, width, height, pitch: du, depth, base: back, thickness, lightY: led,
    caseW:w, caseH:h, caseD:back+depth+lid+(s.front ? frameDepth : 1.2), magnification:s.spread ?? 5 };
}

// A disconnected dark island would simply fall out of a stencil. Grow a wave
// from the continuous rim, flood each solid component as soon as it is reached
// and retain a single thin path to the rim for that entire component.
function joinIslands(mask: Uint8Array, w: number, h: number) {
  const n = w*h;
  const parent = new Int32Array(n).fill(-2);
  const wave = new Int32Array(n), flood = new Int32Array(n);
  let tail = 0, count = 0;
  function visit(i: number, from: number) {
    if (parent[i] !== -2) return;
    parent[i] = from;
    wave[tail++] = i;
    if (mask[i]) return;
    for (let j = from; j >= 0 && mask[j]; j = parent[j]) mask[j] = 0;
    flood[count++] = i;
  }
  function neighbors(i: number, solidOnly: boolean) {
    const x = i % w;
    if (x && (!solidOnly || !mask[i-1])) visit(i-1,i);
    if (x+1<w && (!solidOnly || !mask[i+1])) visit(i+1,i);
    if (i>=w && (!solidOnly || !mask[i-w])) visit(i-w,i);
    if (i+w<n && (!solidOnly || !mask[i+w])) visit(i+w,i);
  }
  for (let x=0;x<w;x++) { visit(x,-1); visit(n-w+x,-1); }
  for (let y=1;y<h-1;y++) { visit(y*w,-1); visit(y*w+w-1,-1); }
  for (let k=0;k<tail;k++) {
    while (count) neighbors(flood[--count],true);
    neighbors(wave[k],false);
  }
  // Opposite corners touching at one edge produce non-manifold triangles.
  // Only add material, so this always terminates and cannot detach an island.
  let changed;
  do {
    changed = false;
    for (let y=0;y<h-1;y++) for (let x=0;x<w-1;x++) {
      const i = y*w+x;
      if (mask[i] === mask[i+w+1] && mask[i+1] === mask[i+w] && mask[i] !== mask[i+1]) {
        mask[i + (mask[i] ? 0 : 1)] = 0;
        changed = true;
      }
    }
  } while (changed);
}

// A single dark speck would need a bridge much longer than the speck itself.
// Suppress only tiny, detached components in silhouette mode. Keep photo dots.
function removeSpecks(mask: Uint8Array, w:number, h:number) {
  const visited=new Uint8Array(mask.length), q=new Int32Array(mask.length);
  for (let i=0;i<mask.length;i++) {
    if (mask[i] || visited[i]) continue;
    let length=1, border=false;
    q[0]=i;
    visited[i]=1;
    const add = (k:number) => {
      if (!mask[k] && !visited[k]) {
        visited[k]=1;
        q[length++]=k;
      }
    };
    for (let j=0;j<length;j++) {
      const k=q[j], x=k%w;
      if (x===0 || x===w-1 || k<w || k>=mask.length-w) border=true;
      if (x>0) add(k-1);
      if (x+1<w) add(k+1);
      if (k>=w) add(k-w);
      if (k+w<w*h) add(k+w);
    }
    if (!border && length<=4) for (let j=0;j<length;j++) mask[q[j]]=255;
  }
}

function inside(s: ShadowSpec,x:number,y:number) {
  return Math.abs(x)<.5 && Math.abs(y)<.5 && (s.shape!=="circle" || x*x+y*y<=.25);
}

export function validWalls(s: ShadowSpec, holes: Uint8Array) {
  const { nu, nv, min, led, a, edge, du, dv } = wallGrid(s);
  const n = nu*nv;
  if (holes.length !== 4*n || holes.some(b => b !== 0 && b !== 255)) return false;
  const copy = new Uint8Array(holes);
  for (let f=0;f<4;f++) joinIslands(copy.subarray(f*n,(f+1)*n),nu,nv);
  if (copy.some((v,i)=>v!==holes[i])) return false;
  // Exclude the opaque outer crop and the hidden centre when detecting
  // empty images. A plain disc of light is not a visible portrait.
  const {width,height,magnification}=wallLayout(s);
  let lit=0, dark=0;
  for (let f=0;f<4;f++) {
    const [nx,ny]=normals[f];
    for (let j=0;j<nv;j++) {
      const scale=led/(led-min-(j+.5)*dv);
      for (let i=0;i<nu;i++) {
        const u=(i+.5)*du-edge;
        if (!inside(s,(nx*a-ny*u)*scale/(width*magnification),(ny*a+nx*u)*scale/(height*magnification))) continue;
        if (holes[(f*nv+j)*nu+i]) lit++; else dark++;
        if (lit>=5 && dark>=5) return true;
      }
    }
  }
  return false;
}

const bayer = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
// Intersect each side cell's centre ray with z=0, then sample the single
// upright photograph in wall space. Store the actual four unfolded cutouts.
export function wallMasks(s: ShadowSpec, gray: Uint8Array, contrast: number, brightness: number, negative: boolean) {
  const { cols, rows, width, height, magnification } = wallLayout(s);
  const { nu, nv, min, led, a, edge, du, dv } = wallGrid(s);
  const holes = new Uint8Array(4*nu*nv);
  normals.forEach(([nx,ny],face) => {
    const mask = holes.subarray(face*nu*nv,(face+1)*nu*nv);
    for (let j=0;j<nv;j++) {
      const scale = led/(led-min-(j+.5)*dv);
      for (let i=0;i<nu;i++) {
        const u = (i+.5)*du-edge;
        const x = (nx*a-ny*u)*scale/(width*magnification);
        const y = -(ny*a+nx*u)*scale/(height*magnification);
        if (!inside(s,x,y)) continue;
        const v = gray[Math.floor((y+.5)*rows)*cols+Math.floor((x+.5)*cols)]/255;
        const l = ((negative ? 1-v : v)-.5)*contrast/100 + .5 + brightness/100;
        const threshold = s.style==="photo" ? (bayer[(j%4)*4+i%4]+.5)/16 : .5;
        if (l >= threshold) mask[j*nu+i] = 255;
      }
    }
    if (s.style==="silhouette") removeSpecks(mask,nu,nv);
    joinIslands(mask,nu,nv);
  });
  return holes;
}

// Trace the rays backwards through the same mask the slicer receives. Keep
// the housing in the picture even when the simulated LED is switched off.
export function wallProjection(m: ShadowModel, pixels: number, on = true) {
  const { nu, nv, min, led, a, edge, du, dv } = wallGrid(m.lamp);
  const w = pixels, h = w, mid = w/2, mm = 2*a*m.magnification/w;
  const light = new Float32Array(w*h), tmp = new Float32Array(w*h);
  if (on) for (let j=0;j<h;j++) for (let i=0;i<w;i++) {
    const x = (i+.5-mid)*mm, y = (mid-j-.5)*mm;
    const k = Math.max(Math.abs(x),Math.abs(y));
    if (k<=a) continue;
    const face = Math.abs(x)>Math.abs(y) ? (x>0?0:2) : (y>0?1:3);
    const [nx,ny] = normals[face];
    const col = Math.floor(((nx*y-ny*x)*a/k+edge)/du);
    const row = Math.floor((led*(1-a/k)-min)/dv);
    if (col<0 || col>=nu || row<0 || row>=nv) continue;
    if (m.holes[(face*nv+row)*nu+col]) light[j*w+i] = 1;
  }
  const blur = (src:Float32Array,dst:Float32Array,stride:number,step:number,r:number) => {
    for (let i=0;i<w;i++) {
      const k=i*step;
      let sum=0;
      for (let j=-r;j<w;j++) {
        if (j+r<w) sum+=src[k+(j+r)*stride];
        if (j>=0) dst[k+j*stride]=sum/(2*r+1);
        if (j>=r) sum-=src[k+(j-r)*stride];
      }
    }
  };
  const r = Math.max(1,Math.round(w*.0045));
  if (on) for (let pass=0;pass<3;pass++) {
    blur(light,tmp,1,w,r);
    blur(tmp,light,w,1,r);
  }
  const rgb = { warm:[255,185,89],neutral:[251,242,217],ice:[125,197,255] }[m.lamp.color];
  const rgba = new Uint8ClampedArray(w*h*4);
  const face = m.art && m.lamp.front ? frontImage(m.lamp,m.art) : null;
  const picWidth=frontGrid(m.lamp).width;
  for (let j=0;j<h;j++) for (let i=0;i<w;i++) {
    const x=(i+.5-mid)*mm, y=(j+.5-mid)*mm, radius2=x*x+y*y;
    const k=j*w+i, q=Math.max(Math.abs(x),Math.abs(y));
    const falloff = 1/(1+radius2/(led*led));
    const texture = (((i*137+j*91+i*j*61)%73)/73-.5)*5;
    const vignette = Math.max(0,1-radius2/(mid*mid*mm*mm*1.15));
    let glow = on ? (light[k]*2*falloff**.44*(.14+.86*vignette)+.085*falloff) : 0;
    let base = texture+4+6*vignette;
    if (q<=m.w/2 && face) {
      const u=Math.floor((x/picWidth+.5)*face.n), v=Math.floor((y/picWidth+.5)*face.n);
      const border=u<0 || v<0 || u>=face.n || v>=face.n;
      const index=border ? 0 : 4*(v*face.n+u);
      for (let c=0;c<3;c++) {
        const value=border ? 21+(y<0?11:0) : face.rgba[index+c];
        rgba[k*4+c]=value*(on ? .99 : .58)+texture;
      }
      rgba[k*4+3]=255;
      continue;
    }
    if (q<=m.w/2) {
      // Frosted front plate, centre bore and the concentric retaining collar.
      const d = Math.sqrt(radius2), bore=(m.lamp.led+.35)/2, rim=m.w/2-q;
      base += 24-10*(x+y)/m.w;
      glow = on ? .55+.5/(1+radius2/(m.w*m.w*.06)) : 0;
      if (rim<1.5 || d<bore+3) { base+=y<0?11:0; glow*=.42; }
      if (d<bore) { base=16+texture; glow=0; }
      if (d<bore*.55) base+=17;
    }
    for (let c=0;c<3;c++) rgba[k*4+c]=base+rgb[c]*glow;
    rgba[k*4+3]=255;
  }
  return { w,h,rgba };
}

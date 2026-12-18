import { aperture, lampLayout, pierce, projection, type ShadowModel, type ShadowSpec } from "@/lib/print-lab/shadow";
import { wallGrid, back } from "@/lib/print-lab/wall-lamp";
import type { Picture } from "./render";

export type Adjust = { zoom: number; x: number; y: number; brightness: number; contrast: number; negative: boolean; fill: boolean };
export const initialPhoto: Adjust = { zoom: 100, x: 50, y: 50, brightness: 0, contrast: 113, negative: false, fill: false };
export const sampleAdjust: Adjust = { ...initialPhoto, fill: true, zoom: 152, x: 47, y: 0 };

export function composeLamp(pic: Picture, s: ShadowSpec, a: Adjust) {
  const g = lampLayout(s);
  const c = document.createElement("canvas");
  const wall = s.mount === "wall";
  const f = wall ? 2 : 6;
  c.width = g.cols*f;
  c.height = g.rows*f;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const { width: w, height: h } = pic.image;
  const fit = (a.fill ? Math.max : Math.min)(c.width/w, c.height/h) * a.zoom/100;
  const dw = w*fit, dh = h*fit;
  const freeX = wall ? 1 : 1-dw/c.width, freeY = wall ? 1 : 1-dh/c.height;
  const dx = (c.width-dw)/2+(a.x-50)*c.width*freeX/100;
  const dy = (c.height-dh)/2+(a.y-50)*c.height*freeY/100;
  ctx.fillStyle = wall !== a.negative ? "#fff" : "#000";
  ctx.fillRect(0,0,c.width,c.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(pic.image,dx,dy,dw,dh);
  const data = ctx.getImageData(0,0,c.width,c.height).data;
  const gray = new Uint8Array(g.cols*g.rows);
  let min = 255, max = 0;
  for (let row = 0; row < g.rows; row++) for (let col = 0; col < g.cols; col++) {
    let sum = 0;
    for (let y = 0; y < f; y++) for (let x = 0; x < f; x++) {
      const k = ((row*f+y)*c.width+col*f+x)*4;
      sum += .2126*data[k] + .7152*data[k+1] + .0722*data[k+2];
    }
    const v = gray[row*g.cols+col] = Math.round(sum/(f*f));
    if (col*f >= dx && (col+1)*f <= dx+dw && row*f >= dy && (row+1)*f <= dy+dh) {
      min = Math.min(min,v);
      max = Math.max(max,v);
    }
  }
  const holes = pierce(s, gray, a.contrast, a.brightness, a.negative);
  if (wall) {
    // Show the area hidden by the actual fixture, only on the crop guide.
    const side = g.w*c.width/(g.width*g.magnification);
    const rect = [(c.width-side)/2,(c.height-side)/2,side,side] as const;
    ctx.fillStyle="#ffbe5da8";
    ctx.fillRect(...rect);
    ctx.strokeStyle="#9d5518";
    ctx.lineWidth=5;
    ctx.setLineDash([12,7]);
    ctx.strokeRect(...rect);
  }
  return { model: { ...g, holes, lamp: s }, image: c, blank: max-min < 4, freeX, freeY };
}

export function drawLamp(el: HTMLCanvasElement, model: ShadowModel, plate: boolean, on = true, draft = false) {
  const ctx = el.getContext("2d")!;
  if (!plate) {
    const { w,h,rgba } = projection(model, draft ? 6 : 12, on);
    el.width = w;
    el.height = h;
    ctx.putImageData(new ImageData(rgba,w,h),0,0);
    return;
  }
  const { w,h,cols,rows,pitch,holes } = model;
  if (model.lamp.mount === "wall") {
    const {nu,nv,du,dv,min,depth,edge} = wallGrid(model.lamp);
    el.width=1024;
    el.height=Math.round(el.width*(depth+5)/(w+5));
    const scale=el.width/(2*(w+5));
    ctx.scale(scale,scale);
    for (let f=0;f<4;f++) {
      const ox=(f%2)*(w+5)+2.5, oy=Math.floor(f/2)*(depth+5)+2.5;
      ctx.fillStyle="#25262a";
      ctx.fillRect(ox,oy,w,depth);
      ctx.fillStyle="#ffda92";
      for (let j=0;j<nv;j++) for (let i=0;i<nu;i++) {
        if (holes[(f*nv+j)*nu+i]) ctx.fillRect(ox+w/2-edge+i*du,oy+depth-(min-back)-(j+1)*dv,du+.05,dv+.05);
      }
      ctx.fillStyle="#ffffff";
      ctx.font="bold "+Math.min(6,(depth-min)/10)+"px sans-serif";
      ctx.fillText("0"+(f+1),ox+3,oy+6);
    }
    return;
  }
  el.width = Math.round(w*8);
  el.height = Math.round(h*8);
  ctx.scale(el.width/w,el.height/h);
  const mat = ctx.createLinearGradient(0,0,w,h);
  mat.addColorStop(0,"#4c4a4d");
  mat.addColorStop(.45,"#24242a");
  mat.addColorStop(1,"#18171c");
  ctx.fillStyle = mat;
  ctx.fillRect(0,0,w,h);
  ctx.fillStyle = "#ffdc96";
  for (let y=0;y<rows;y++) for (let x=0;x<cols;x++) {
    const d = aperture(pitch,holes[y*cols+x]);
    if (d) ctx.fillRect(6+(x+.5)*pitch-d/2,6+(y+.5)*pitch-d/2,d,d);
  }
}

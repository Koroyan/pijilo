"use client";
import { useMemo, useRef, useState, type PointerEvent } from "react";
import { ImagePlus, Move, Pencil, Undo2 } from "lucide-react";
import { frontDefault, frontGrid, frontImage, frontPalettes, type Front } from "@/lib/print-lab/wall-front";
import { artMap } from "@/lib/maker/album-art";
import { albumPixels } from "@/lib/maker/spec";
import type { ShadowSpec } from "@/lib/print-lab/shadow";
import { loadPicture, type Picture } from "./render";
import type { T } from "./shared";

const start={x:0,y:0,zoom:100};
type Point = [number,number];
type Stroke = {color:number; width:number; points:Point[]};
const palettes=Object.keys(frontPalettes) as Front["palette"][];

function paint(ctx:CanvasRenderingContext2D, line:Stroke, color:string) {
  const n=ctx.canvas.width;
  ctx.lineWidth=n*line.width/100;
  ctx.lineCap="round";
  ctx.lineJoin="round";
  ctx.strokeStyle=color;
  ctx.beginPath();
  ctx.moveTo(line.points[0][0]*n,line.points[0][1]*n);
  for (const [x,y] of line.points) ctx.lineTo(x*n+.001,y*n);
  ctx.stroke();
}

export function useWallFront(spec:ShadowSpec, original:Picture | undefined, t:T, update:(front?:Front)=>void) {
  const front=spec.front;
  const [upload,setUpload]=useState<Picture>();
  const [pose,setPose]=useState(start);
  const [color,ink]=useState(0);
  const [width,brush]=useState(4);
  const [pen,setPen]=useState(false);
  const [lines,setLines]=useState<Stroke[]>([]);
  const [failed,fail]=useState(false);
  const [busy,setBusy]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const seq=useRef(0);
  const drag=useRef<{first:Point;line?:Stroke} | null>(null);
  const source=front?.source;
  const palette=front?.palette ?? frontDefault.palette;
  const colors=frontPalettes[palette];
  const pic=source==="upload"?upload:source==="same"?original:undefined;
  const grid=frontGrid(spec);
  const size=grid.width;
  // Base indices are calculated once per image/pose. Drawing is a separate
  // indexed layer so palette changes and undo do not degrade the photograph.
  const base=useMemo(()=>{
    if(!source) return;
    if(source==="draw") return new Uint8Array(grid.count).fill(3);
    if(!pic) return;
    const canvas=document.createElement("canvas");
    const n=canvas.width=canvas.height=albumPixels(size);
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle="#fff";
    ctx.fillRect(0,0,n,n);
    const {width:w,height:h}=pic.image;
    const f=n/Math.max(w,h)*pose.zoom/100;
    ctx.drawImage(pic.image,(n-w*f)/2+pose.x*n,(n-h*f)/2+pose.y*n,w*f,h*f);
    return artMap({width:size,height:size,palette},ctx.getImageData(0,0,n,n).data);
  },[pic,pose,palette,size,source,grid.count]);
  const art=useMemo(()=>{
    if(!base || !lines.length) return base;
    const canvas=document.createElement("canvas");
    const n=canvas.width=canvas.height=grid.n;
    const ctx=canvas.getContext("2d")!;
    for (const line of lines) paint(ctx,line,"rgb("+line.color*80+",0,0)");
    const mask=ctx.getImageData(0,0,n,n).data;
    return base.map((v,i)=>mask[i*4+3]>=128?Math.min(3,Math.round(mask[i*4]/80)):v);
  },[base,lines,grid.n]);
  const reset=()=>{
    seq.current++;
    setBusy(false);fail(false);setUpload(undefined);setLines([]);setPose(start);setPen(false);
  };
  const choose=(next?:Front["source"])=>{
    setLines([]);setPose(start);fail(false);setPen(next==="draw");
    update(next?{source:next,palette}:undefined);
  };
  const replace=async(file:File)=>{
    const id=++seq.current;
    setBusy(true);
    try {
      const loaded=await loadPicture(file);
      if(id!==seq.current)return;
      setUpload(loaded);choose("upload");
    } catch { if(id===seq.current) fail(true); }
    finally { if(id===seq.current)setBusy(false); }
  };
  const point=(e:PointerEvent<HTMLCanvasElement>):Point=>{
    const b=e.currentTarget.getBoundingClientRect();
    return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height];
  };
  const position=(el:HTMLCanvasElement|null)=>{
    if(!el || !art) return;
    const {n,rgba}=frontImage(spec,art);
    el.width=el.height=n;
    el.getContext("2d")!.putImageData(new ImageData(rgba,n,n),0,0);
  };
  const draw=pen || source==="draw";
  const paletteNames={sunset:t("დაისი","Sunset","Закат"),studio:t("სტუდია","Studio","Студия"),berry:t("კენკრა","Berry","Ягоды"),ocean:t("ოკეანე","Ocean","Океан")};
  const controls=<fieldset className="sl-front" disabled={busy}>
    <legend>{t("სურათი წინა ჩარჩოში","Front picture","Фото в рамке")} <span>{t("4 ფერი","4 colours","4 цвета")}</span></legend>
    <input ref={input} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void replace(f);}}/>
    <div className="sl-options">
      <button type="button" aria-pressed={source==="same"} onClick={()=>{if(source!=="same")choose("same");}}>{t("იგივე ფოტო","Same","То же")}</button>
      <button type="button" aria-pressed={source==="upload"} onClick={()=>input.current?.click()}><ImagePlus size={15}/>{t("სხვა ფოტო","Upload","Другое")}</button>
      <button type="button" aria-pressed={source==="draw"} onClick={()=>{if(source!=="draw")choose("draw");}}>{t("დახატე","Draw","Рисунок")}</button>
      <button type="button" aria-pressed={!front} onClick={()=>choose()}>{t("სადა","Plain","Без фото")}</button>
    </div>
    {failed && <small role="alert">{t("ფოტო ვერ გაიხსნა. აირჩიე სხვა სურათი.","Choose another image.","Выберите другое фото.")}</small>}
    {front && <div className="sl-front-editor">
      <canvas ref={position} data-pen={draw} aria-label={t("ოთხფერიანი ჩარჩო","Four-colour artwork","Четырёхцветный рисунок")}
        onPointerDown={e=>{
          if(!art||busy||drag.current)return;
          const first=point(e);
          const line=draw?{color,width,points:[first]}:undefined;
          drag.current={first,line};
          e.currentTarget.setPointerCapture(e.pointerId);
          if(line)paint(e.currentTarget.getContext("2d")!,line,colors[color]);
        }}
        onPointerMove={e=>{
          const d=drag.current;
          if(!d)return;
          const next=point(e);
          if(d.line){
            paint(e.currentTarget.getContext("2d")!,{...d.line,points:[d.line.points.at(-1)!,next]},colors[d.line.color]);
            d.line.points.push(next);
          } else {
            const clamp=(v:number)=>Math.min(.5,Math.max(-.5,v));
            setPose(p=>({...p,x:clamp(p.x+next[0]-d.first[0]),y:clamp(p.y+next[1]-d.first[1])}));
            d.first=next;
          }
        }}
        onLostPointerCapture={()=>{
          const line=drag.current?.line;
          drag.current=null;
          if(line)setLines(old=>[...old,line]);
        }}/>
      <div className="sl-field">
        <div className="sl-palettes">{palettes.map(key=><button key={key} type="button" aria-pressed={palette===key} title={paletteNames[key]} aria-label={paletteNames[key]} onClick={()=>update({...front,palette:key})}>
          {frontPalettes[key].map(c=><i style={{background:c}} key={c}/>)}
        </button>)}</div>
        <div className="sl-options">
          {source!=="draw" && <button type="button" aria-pressed={!draw} onClick={()=>setPen(false)}><Move size={16}/>{t("მორგება","Fit","Кадр")}</button>}
          <button type="button" aria-pressed={draw} onClick={()=>setPen(true)}><Pencil size={15}/>{t("ფუნჯი","Brush","Кисть")}</button>
          <button type="button" aria-label={t("გაუქმება","Undo","Назад")} disabled={!lines.length} onClick={()=>setLines(old=>old.slice(0,-1))}><Undo2 size={16}/></button>
        </div>
        {draw && <div className="sl-inks">{colors.map((c,i)=><button type="button" key={c} aria-label={t("ფერი","Colour","Цвет")+" "+(i+1)} aria-pressed={color===i} style={{background:c}} onClick={()=>ink(i)}/>)}</div>}
        <label className="sl-slider">
          <span>{draw ? t("სისქე","Width","Толщина") : t("ზუმი","Zoom","Масштаб")}<output>{draw?width:pose.zoom}%</output></span>
          <input type="range" min={draw?1:60} max={draw?16:300} value={draw?width:pose.zoom}
            onChange={e=>{const v=e.currentTarget.valueAsNumber;if(draw)brush(v);else setPose({...pose,zoom:v});}}/>
        </label>
        <small className="sl-tip">{draw?t("დახატე პირდაპირ ჩარჩოში.","Draw on the picture.","Рисуйте на картинке."):t("კადრი გადაათრიე ჩარჩოში.","Drag to position.","Перетащите фото.")}</small>
      </div>
    </div>}
  </fieldset>;
  return {art,controls,reset,busy,file:source==="upload"?upload?.file:undefined};
}

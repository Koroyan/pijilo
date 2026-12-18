"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, ChevronLeft, ChevronRight, Eye, Images, RotateCw, Trash2 } from "lucide-react";
import { artColors, artGrid, artMap } from "@/lib/maker/album-art";
import { albumFormats, albumPalettes, albumPixels, type AlbumSpec } from "@/lib/maker/spec";
import { photoFit, type PhotoFit } from "@/lib/maker/photo-fit";
import type { AlbumPrint } from "./MeshView";
import type { T } from "../print-lab/shared";
import { loadPhoto } from "../lithophane/photo";

type Page = PhotoFit & { source: HTMLCanvasElement; background: string };
const centre = { x: 50, y: 50, zoom: 100, turn: 0, mode:"fit" as const, background:"#fffaf2" };
const canvas = (width: number, height: number) => Object.assign(document.createElement("canvas"), { width, height });

async function loadPage(file?: File): Promise<Page> {
  const { image } = await loadPhoto(file, 24);
  // Keep a bounded local working copy, even when fifteen phone photos are selected.
  const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
  const source = canvas(Math.round(image.width * scale), Math.round(image.height * scale));
  const ctx = source.getContext("2d")!;
  ctx.drawImage(image, 0, 0, source.width, source.height);
  return { source, ...centre };
}

// A drawing in unfilled slots, never sent to the workshop.
function sample(ctx: CanvasRenderingContext2D, w: number, h: number, i: number) {
  const colors = [["#ffd6a4","#fff5c4","#df8857","#a74843","#53344c"],["#b5d9dc","#fff2ac","#6c9ba5","#316278","#193844"],["#f5c9be","#fff9d9","#c490b2","#916489","#3f3b5a"]][i % 3];
  ctx.fillStyle = colors[0];
  ctx.fillRect(0,0,w,h);
  ctx.fillStyle = colors[1];
  ctx.beginPath();
  ctx.arc(w * (i % 2 ? 0.32 : 0.66), h * 0.32, Math.min(w, h) * 0.17, 0, 2 * Math.PI);
  ctx.fill();
  for (let k = 0; k < 3; k++) {
    ctx.fillStyle = colors[k + 2];
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let j = 0; j <= 6; j++)
      ctx.lineTo(w * j / 6, h * (0.48 + k * 0.16 + Math.sin(j * 1.42 + i + k * 3) * 0.105));
    ctx.lineTo(w, h);
    ctx.fill();
  }
}

const cache = new WeakMap<Page, { image: HTMLCanvasElement; ams: boolean }>();
function crop(p: Page | undefined, s: AlbumSpec, i: number, ams: boolean) {
  const w=albumPixels(s.width), h=albumPixels(s.height);
  const old = p && cache.get(p);
  if (old && old.image.width === w && old.image.height === h && old.ams === ams) return old.image;
  const image = canvas(w,h), ctx = image.getContext("2d")!;
  if (!p) sample(ctx,w,h,i);
  else {
    const { scale, cx, cy } = photoFit(p,p.source.width,p.source.height,w,h,w/s.width,ams);
    ctx.fillStyle = p.background;
    ctx.fillRect(0,0,w,h);
    ctx.translate(cx,cy);
    ctx.rotate(p.turn * Math.PI / 2);
    ctx.scale(scale,scale);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(p.source, -p.source.width / 2, -p.source.height / 2);
    cache.set(p, {image,ams});
  }
  return image;
}

const artCache = new WeakMap<HTMLCanvasElement, { palette: string; print: AlbumPrint }>();
function prepare(s: AlbumSpec, p: Page | undefined, i: number, ams: boolean): AlbumPrint {
  const source = crop(p, s, i, ams);
  if (!ams) return {image: source};
  const old = artCache.get(source);
  if (old?.palette === s.palette) return old.print;
  const ids = artMap(s, source.getContext("2d")!.getImageData(0,0,source.width,source.height).data);
  const {nx,ny} = artGrid(s);
  const image = canvas(nx,ny), ctx = image.getContext("2d")!, pixels = ctx.createImageData(nx,ny);
  const colors = artColors(s).map(rgb => [...rgb,255]);
  ids.forEach((v,k) => pixels.data.set(colors[v],k*4));
  ctx.putImageData(pixels,0,0);
  const print = {image, relief: { ids, width:s.width, height:s.height, colors:albumPalettes[s.palette] }};
  artCache.set(source,{palette:s.palette,print});
  return print;
}

export function useAlbum(s: AlbumSpec | null, checkout: boolean, faceUp: (rear?: boolean) => void, showOpen = false) {
  const [rear, setRear] = useState<Page>();
  const [front, setFront] = useState<Page>();
  const [example, setExample] = useState<Page>();
  const isAlbum = !!s;
  useEffect(() => {
    if (!isAlbum) return;
    let current = true;
    void loadPage().then(p => { if (current) setExample(p); }).catch(() => {});
    return () => { current = false; };
  }, [isAlbum]);
  const [pages, setPages] = useState<Page[]>([]);
  const [index, select] = useState(showOpen || s?.cover === "title" ? 0 : -1);
  const [page, setPage] = useState(s?.binding !== "slide" && !showOpen ? 0 : 1);
  function open(n: number) {
    faceUp();
    setPage(n);
  }
  const [loading, setLoading] = useState(false);
  const [failed, fail] = useState<"cover" | "rear" | "pages" | null>(null);
  const [empty, setEmpty] = useState(!s?.filled);
  const count = s?.count ?? 0, w = s?.width ?? 0, h = s?.height ?? 0;
  const editingCover = index === -1 && s?.cover !== "title";
  const active = index === -2 && s?.rear !== "plain" ? -2 : editingCover ? -1 : Math.max(0, Math.min(index, pages.length - 1));
  const missingFront = !!s && s.cover !== "title" && !front;
  const missingRear = !!s && s.rear !== "plain" && !rear;
  const complete = !loading && !missingFront && !missingRear && (!s?.filled || pages.length === count);
  const blank = empty || checkout;
  // Reuse the illustrations when adjusting a single crop. Rebuilding them on
  // each pointer event is expensive for a 12-photo 4 × 6 inch book.
  const samples = useMemo(() => {
    const cache = new Map<number,AlbumPrint>();
    return (i:number) => {
      if (!s) return null;
      if (!cache.has(i)) cache.set(i,prepare(s,i===0 ? example : undefined,i,s.filled && s.pages==="ams"));
      return cache.get(i)!;
    };
  },[w,h,s?.filled,s?.pages,s?.palette,example]);
  const images = useMemo(() => {
    if (!s || typeof document === "undefined") return [];
    const cover = s.cover === "title" ? null : prepare(s, front ?? example, 0, s.cover === "ams");
    const back = s.rear === "plain" ? null : prepare(s,rear ?? example,0,s.rear === "ams");
    return [cover, ...Array.from({ length: count }, (_, i) =>
      blank && !s.filled ? null : s.filled && pages[i] ? prepare(s,pages[i],i,s.pages==="ams") : samples(i)), back];
  }, [count, w, h, s?.filled, s?.pages, s?.cover, s?.palette, s?.rear, rear, pages, blank, example, front, samples]);
  function focus(i: number) {
    select(i);
    if (i===-2 && s?.binding==="case") open(1);
    else if (i === -2) { setPage(0); faceUp(true); }
    else open(i + 1);
  }
  async function add(files: File[], replace: boolean, side?: "cover" | "rear") {
    if (!files.length || loading) return;
    setLoading(true);
    fail(null);
    try {
      if (side) {
        const uploaded = await loadPage(files[0]);
        if (side === "cover") setFront(uploaded); else setRear(uploaded);
        focus(side === "cover" ? -1 : -2);
        return true;
      }
      const next = pages.slice();
      const start = replace ? active : next.length;
      if (files.length > (replace ? 1 : 15 - start)) throw Error();
      for (const [i,file] of files.entries()) next[start + i] = await loadPage(file);
      setPages(next);
      focus(start);
      return true;
    } catch {
      fail(side ?? "pages");
    } finally {
      setLoading(false);
    }
  }
  function append(data: FormData) {
    if (!s) return;
    if (!complete) throw Error("photo");
    for (const [index,print] of images.entries()) {
      if (!s.filled && index>0 && index<=count) continue;
      if (!print) continue;
      if (print.relief) {
        data.append("photo", new Blob([print.relief.ids.slice()]), "insert.bin");
        continue;
      }
      const raw = atob(print.image.toDataURL("image/jpeg", s.width>60 ? 0.9 : 0.94).split(",")[1]);
      data.append("photo", new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))], { type: "image/jpeg" }), "photo.jpg");
    }
  }
  return { width:w, height:h, pages, setPages, active, focus, add, front, setFront, rear, setRear, missingRear, missingFront, empty: blank, setEmpty, loading, failed, complete, append,
    view: { page: Math.min(count, page), images }, open };
}

type Album = ReturnType<typeof useAlbum>;
type Props = { t: T; s: AlbumSpec; album: Album };
type Edit = { change: (patch: Partial<AlbumSpec>) => void };

export function AlbumSlider({ s, t, album }: Props) {
  const { view: {page}, open, empty } = album;
  const cover = t("ყდა", "Cover", "Обложка");
  const all = t("გაშლა", "Expand", "Развернуть");
  const boxed=s.binding==="case", book = s.binding === "book", spread = Math.ceil(page/2), last = Math.ceil(s.count/2);
  const pair = 2*spread > s.count ? String(s.count) : (2*spread-1) + "–" + 2*spread;
  const previous = book ? (spread <= 0 ? last*2-1 : Math.max(0,2*spread-3)) : page <= 0 ? s.count : page-1;
  const next = book ? (spread === last ? 0 : Math.max(1,2*spread+1)) : page === s.count ? 0 : Math.max(1,page+1);
  return <div className="ab-view">
    <div className="ab-nav">
      <button type="button" aria-pressed={page === 0} onClick={() => open(0)}>{cover}</button>
      <button type="button" aria-label={t("წინა", "Previous", "Назад")} onClick={() => open(previous)}><ChevronLeft /></button>
      <strong aria-live="polite">{page < 0 ? s.count + " / " + s.count : page === 0 ? cover : (book ? pair : page) + " / " + s.count}</strong>
      <button type="button" aria-label={t("შემდეგი", "Next", "Далее")} onClick={() => open(next)}><ChevronRight /></button>
      {book ? <button type="button" className="ab-turn" onClick={() => open(next)}><BookOpen size={16}/>{page === 0 ? t("გახსენი","Open","Открыть") : spread === last ? t("დახურე","Close","Закрыть") : t("გადაშალე","Turn","Листать")}</button> :
        <button type="button" aria-pressed={page < 0} onClick={() => open(page < 0 ? 1 : -1)}><BookOpen size={16}/>{boxed ? page<0 ? t("შეკეცე","Retract","Сложить") : t("გაშალე","Extend","Разложить") : all}</button>}
    </div>
    {boxed && <div className="ab-spreads">
      <button type="button" aria-pressed={page===0} onClick={()=>open(page===0?1:0)}>{page===0?t("გახსენი წიგნი","Open book","Открыть"):t("დახურე","Close","Закрыть")}</button>
      {Array.from({length:s.count},(_,i)=><button type="button" key={i} aria-pressed={page===i+1} onClick={()=>open(i+1)}>{i+1}</button>)}
    </div>}
    {book && <div className="ab-spreads">{Array.from({length:last},(_,i)=>
      <button type="button" key={i} aria-pressed={spread === i+1} onClick={()=>open(2*i+1)}>{2*i+1}{2*i+2<=s.count ? "–"+(2*i+2) : ""}</button>
    )}</div>}
    {(!s.filled && !empty || s.filled && album.pages.length < s.count || album.missingFront || album.missingRear) && <small>{t("სადაც ფოტო ჯერ არ აგიტვირთავს, ნიმუშს ხედავ.", "Examples fill the places where you haven’t added photos yet.", "Вместо ещё не загруженных фото показаны примеры.")}</small>}
  </div>;
}

export function AlbumSize({ s, t, change, album }: Props & Edit) {
  const mm = t("მმ","mm","мм");
  return <>
    <fieldset disabled={album.loading}>
      <legend className="b-label">{t("ფოტოს ზომა", "Photo size", "Размер фото")} <small>{s.width} × {s.height} {mm}</small></legend>
      <div className="ab-formats">
        {albumFormats.map(([width,height]) => <button key={width + "-" + height} type="button"
          aria-pressed={width === s.width && height === s.height} onClick={() => change({width,height})}>
          <i style={{width: 24 * width / height}}/>{width}×{height}
        </button>)}
      </div>
      {s.binding === "book" && <div className="ab-full">
        {([[101.6,152.4],[152.4,101.6]] as const).map(([width,height]) =>
          <button type="button" key={width} aria-pressed={s.width === width}
            onClick={()=>{change({width,height,loop:false,count:album.pages.length ? s.count : 12});album.open(1);}}>
            <i style={{width: 19*width/height}}/>{width < height ? "4 × 6″" : "6 × 4″"} · {width < height ? t("ვერტიკალური","Portrait","Портрет") : t("ჰორიზონტალური","Landscape","Альбом")}
          </button>)}
      </div>}
      {s.width <= 60 && <details className="ab-custom">
        <summary>{t("სხვა ზომა", "Custom size", "Свой размер")} · 20–60 {mm}</summary>
        {(["width","height"] as const).map(key => <label key={key} className="ab-range">
          {key === "width" ? t("სიგანე","Width","Ширина") : t("სიმაღლე","Height","Высота")}
          <input type="range" min={20} max={60} value={s[key]} onChange={e => change({[key]: e.target.valueAsNumber})}/>
          <b>{s[key]} {mm}</b>
        </label>)}
      </details>}
    </fieldset>
    <label className="ab-range ab-count">
      {t("ფოტოების რაოდენობა", "Photo capacity", "Количество фото")}
      <input type="range" disabled={album.loading} min={3} max={15} value={s.count}
        onChange={e => change({count: e.target.valueAsNumber})}/>
      <b>{s.count}</b>
    </label>
  </>;
}

function Thumb({ image }: { image?: HTMLCanvasElement | null }) {
  if (!image) return null;
  return <canvas width={image.width} height={image.height}
    ref={el => { if (el) el.getContext("2d")!.drawImage(image, 0, 0); }} />;
}

const themes = {
  classic: { colors: ["green","gold","white"], motif: "heart", font:"serif" },
  cinema: { colors: ["black","white","red"], motif:"stars", font:"sans" },
  garden: { colors: ["pink","white","green"], motif:"daisy", font:"script" },
  modern: { colors: ["red","white","white"], motif:"heart", font:"sans" },
} as const;

export function albumTheme(style: AlbumSpec["style"]): Pick<AlbumSpec, "font" | "motif" | "colors" | "style"> {
  const theme = themes[style];
  return { style, ...theme, colors: [...theme.colors] };
}

export function AlbumPreviewLink({ t }: { t: T }) {
  return <button type="button" className="ab-preview" onClick={() => document.getElementById("album-preview")?.scrollIntoView({block:"start"})}>
    <Eye/>{t("3D ნახვა","View in 3D","Смотреть в 3D")}
  </button>;
}

function UploadError({ t }: { t: T }) {
  return <small className="lt-warning" role="alert">{t(
    "ფოტო ვერ დაემატა. აირჩიე JPG, PNG ან WebP, მინიმუმ 24×24, თითო 12 მბ-მდე.",
    "Couldn’t add the photo. Choose JPG, PNG or WebP, at least 24×24 and up to 12 MB each.",
    "Не удалось добавить фото. Выберите JPG, PNG или WebP, от 24×24, до 12 МБ каждое.",
  )}</small>;
}

export function AlbumCovers({s, t, album, change, admin}: Props & Edit & {admin: boolean}) {
  const ams = s.cover === "ams" || s.rear === "ams" || s.filled && s.pages === "ams";
  const paletteLabels = { sunset:t("მზის ჩასვლა","Sunset","Закат"), ocean:t("ოკეანე","Ocean","Океан"),
    berry:t("კენკრა","Berry","Ягоды"), studio:t("სტუდია","Studio","Студия") };
  function panel(back: boolean) {
    const part = back ? "rear" : "cover";
    const current = s[part], picture = back ? album.rear : album.front, index = back ? -2 : -1;
    const options = back ? ["paper","ams","plain"] as const : ["paper","ams","title"] as const;
    const setImage = back ? album.setRear : album.setFront;
    const upload = (files: File[]) => {
      if (!files.length || album.loading) return;
      void album.add(files,false,part);
    };
    return <fieldset disabled={album.loading} className="ab-outside">
      <legend className="b-label ab-label">{back && s.binding==="case" ? t("ყდის შიდა მხარე","Inside cover","Внутри обложки") : back ? t("უკანა ყდა","Back cover","Задняя обложка") : t("წინა ყდა","Front cover","Передняя обложка")}<AlbumPreviewLink t={t}/></legend>
      <div className="b-choice ab-modes">
        {options.map(kind => <button type="button" key={kind} aria-pressed={current === kind}
          onClick={() => { change({[part]:kind}); album.focus(index); }}>
          {kind === "paper" ? t("ფოტოქაღალდი","Photo paper","Фотобумага") : kind === "ams" ? t("4 ფერი · 3D","4-colour 3D","4 цвета · 3D")
            : back ? t("ფოტოს გარეშე","No photo","Без фото") : t("წარწერა","Lettering","Надпись")}
        </button>)}
      </div>
      <div className="ab-front" hidden={current === "plain" || current === "title"}>
        <label className="ab-add" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault(); upload(Array.from(e.dataTransfer.files));}}>
          <Images size={19}/>{picture ? t("სურათის შეცვლა","Replace artwork","Заменить изображение") :
            t("ატვირთე ფოტო, ნახატი ან ლოგო","Upload a photo, drawing or logo","Загрузите фото, рисунок или логотип")}
          <input type="file" id={"mk-" + part} disabled={current === "plain" || current === "title"} accept="image/png,image/jpeg,image/webp" aria-label={back && s.binding==="case" ? t("შიდა ფოტო","Inside photo","Фото внутри") : back ? t("უკანა ყდის სურათი","Back image","Фото сзади") : t("წინა ყდის სურათი","Front image","Фото спереди")}
            onChange={e=>{upload(Array.from(e.target.files??[]));e.target.value="";}}/>
        </label>
        {picture && current !== "plain" && current !== "title" && <button type="button" className="ab-add" onClick={()=>album.focus(index)}>{t("მორგება","Adjust","Настроить")}</button>}
      </div>
      {current !== "plain" && current !== "title" && <>
        {album.failed === part && <UploadError t={t}/>}
        {!!album.pages.length && !picture && <button type="button" className="ab-use" onClick={()=>{setImage(album.pages[0]);album.focus(index);}}>{t("გამოიყენე პირველი ფოტო","Use first photo","Использовать первое фото")}</button>}
        {album.active === index && picture && <Editor album={album} t={t} cover/>}
      </>}
    </fieldset>;
  }
  return <>
    {panel(false)}
    {panel(true)}
    {ams && <fieldset>
      <legend className="b-label ab-label">{admin ? "Bambu Lab · AMS" : t("ფოტოს ფერები","Photo colours","Цвета фото")} <small>{paletteLabels[s.palette]}</small><AlbumPreviewLink t={t}/></legend>
      <div className="ab-formats ab-palettes">
        {(Object.keys(albumPalettes) as AlbumSpec["palette"][]).map(palette =>
          <button type="button" key={palette} aria-pressed={palette === s.palette} onClick={() => {
            change({palette});
            if (s.cover === "ams") album.open(0);
            else if (s.rear === "ams") album.focus(-2);
            else album.open(Math.min(s.count, Math.max(album.active + 1, 1)));
          }}>
            <span>{albumPalettes[palette].map(color=><i key={color} style={{background:color}}/>)}</span>
            {paletteLabels[palette]}
          </button>)}
      </div>
      <small className="mk-note">{t("სურათი ოთხ ფერში, რელიეფურად გამოჩნდება. წვრილი დეტალები გამარტივდება.",
        "The raised image uses four colours. Fine details will be simplified.",
        "Изображение станет рельефным, в четырёх цветах. Мелкие детали будут упрощены.")}</small>
    </fieldset>}
  </>;
}

function Editor({ album, t, cover, replace }: { album: Album; t: T; cover?: boolean; replace?: () => void }) {
  const { pages, setPages, active, focus, view } = album;
  const back = active === -2;
  const p = (cover ? back ? album.rear : album.front : pages[active])!;
  const setImage = back ? album.setRear : album.setFront;
  const drag = useRef<{x:number; y:number; start:Page; w:number; h:number} | null>(null);
  const print = back ? view.images.at(-1) : active+1<view.images.length-1 ? view.images[active+1] : null;
  const update = (patch: Partial<Page>) => {
    if (cover) setImage({...p,...patch});
    else setPages(pages.map((q,i) => i === active ? { ...q, ...patch } : q));
    if (back || view.page !== active+1) focus(active);
  };
  function move(by: number) {
    const list = pages.slice(), to = active + by;
    [list[active],list[to]] = [list[to],list[active]];
    setPages(list);
    focus(to);
  }
  return <div className="ab-editor">
        <div className="ab-fit b-choice">
          <button type="button" aria-pressed={p.mode === "fit" && p.zoom === 100} onClick={()=>update({mode:"fit",zoom:100,x:50,y:50})}>{t("სრული სურათი","Fit whole image","Целиком")}</button>
          <button type="button" aria-pressed={p.mode === "fill"} onClick={()=>update({mode:"fill",zoom:100,x:50,y:50})}>{t("შევსება","Fill frame","Заполнить")}</button>
          <label>{t("ფონი","Mat","Фон")}<input type="color" value={p.background} onChange={e=>update({background:e.target.value})}/></label>
        </div>
        <div className="ab-position"
          onPointerDown={e=>{
            if (!print) return;
            const rect=e.currentTarget.getBoundingClientRect();
            drag.current={x:e.clientX,y:e.clientY,start:p,w:rect.width,h:rect.height};
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={e=>{
            const d=drag.current;
            if (!d || !print) return;
            const w=albumPixels(album.width), h=albumPixels(album.height);
            const f=photoFit(d.start,p.source.width,p.source.height,w,h,w/album.width,!!print.relief);
            const scale=Math.min(d.w/w,d.h/h);
            const pan = (start:number,delta:number,range:number) => Math.abs(range)<1 ? start :
              Math.min(100,Math.max(0,start+100*delta/(range*scale)));
            update({x:pan(d.start.x,e.clientX-d.x,f.freeX),y:pan(d.start.y,e.clientY-d.y,f.freeY)});
          }}
          onLostPointerCapture={()=>{drag.current=null;}}>
          <Thumb image={print?.image ?? p.source}/>
        </div>
        <div>
          {(["zoom","x","y"] as const).map((key,i) => <label key={key}>
            {[t("მასშტაბი","Zoom","Масштаб"),t("მარცხნივ / მარჯვნივ","Horizontal","По горизонтали"),t("ზემოთ / ქვემოთ","Vertical","По вертикали")][i]}
            <input type="range" min={i ? 0 : 40} max={i ? 100 : 300} value={p[key]} onChange={e => update({[key]:e.target.valueAsNumber})}/>
          </label>)}
        </div>
        <small className="ab-drag-hint">{t("კადრის გადასაადგილებლად სურათს თითით ან მაუსით გაუსვი.", "Drag the picture to position it.", "Перетащите изображение для настройки кадра.")}</small>
        <div className="ab-tools">
          {!cover && <><button type="button" aria-label={t("წინ გადატანა","Move earlier","Раньше")} disabled={!active} onClick={() => move(-1)}><ArrowLeft/></button>
          <button type="button" aria-label={t("უკან გადატანა","Move later","Позже")} disabled={active === pages.length-1} onClick={() => move(1)}><ArrowRight/></button></>}
          <button type="button" aria-label={t("მობრუნება","Rotate","Повернуть")} onClick={() => update({...centre,background:p.background,turn:(p.turn+1)%4})}><RotateCw/></button>
          {!cover && <button type="button" onClick={() => replace?.()}>{t("შეცვლა","Replace","Заменить")}</button>}
          <button type="button" aria-label={t("წაშლა","Remove","Удалить")} onClick={() => {if (cover) return setImage(undefined); setPages(pages.filter((_,i) => i !== active));focus(Math.max(0,active-1));}}><Trash2/></button>
        </div>
      </div>;
}

export function AlbumPhotos({ s, t, change, album }: Props & Edit) {
  const { pages, active, focus, view, add, setEmpty, loading } = album;
  const input = useRef<HTMLInputElement>(null);
  const replace = useRef(false);
  const left = s.count - pages.length;
  const pick = (one: boolean) => {
    replace.current = one;
    if (input.current) {
      input.current.multiple = !one;
      input.current.click();
    }
  };
  return <fieldset className="ab-photos" disabled={loading}>
    <legend className="b-label ab-label">{t("შიდა გვერდები","Inside pages","Внутренние страницы")} <small>{s.filled ? pages.length : 0} / {s.count}</small><AlbumPreviewLink t={t}/></legend>
    <div className="b-choice ab-modes">
      {(["paper","ams"] as const).map(mode => <button key={mode} type="button" aria-pressed={s.filled && s.pages === mode}
        onClick={() => { change({filled:true,pages:mode}); focus(Math.max(0,active)); }}>
        {mode === "paper" ? t("ფოტოქაღალდი","Photo paper","Фотобумага") : t("4 ფერი · 3D","4-colour 3D","4 цвета · 3D")}
      </button>)}
      <button type="button" aria-pressed={!s.filled} onClick={() => { change({filled:false, pages:"paper"}); setEmpty(true); album.open(1); }}>
        {t("ცარიელი","Empty","Пустые")}
      </button>
    </div>
    <input hidden ref={input} type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
      const files = Array.from(e.target.files ?? []);
      e.target.value = "";
      if (!files.length) return;
      const total = pages.length + files.length;
      const one = replace.current;
      void add(files, one).then(added => {
        if (added) change({filled:true, ...(!one && total>s.count ? {count:total} : {})});
      });
    }}/>
    {s.filled && <progress className="ab-progress" value={Math.min(pages.length, s.count)} max={s.count} aria-label={t("დამატებული ფოტოები", "Photos added", "Добавленные фото")}/>}
    {(!s.filled || left > 0) && <button type="button" id="mk-add-pages" className="ab-add" onClick={() => {
      if (!s.filled && pages.length) { change({filled:true}); focus(0); }
      else pick(false);
    }}>
      <Images size={20}/>{loading ? t("იტვირთება…","Loading…","Загрузка…") : !s.filled && pages.length
        ? t("ფოტოების დაბრუნება","Restore photos","Вернуть фото")
        : t("ფოტოების დამატება","Add photos","Добавить фото") + " · " + left}
    </button>}
    {album.failed === "pages" && <UploadError t={t}/>}
    {s.filled && <>
      {pages.length >= 3 && left !== 0 && <button type="button" id="mk-match-pages" className="ab-use" onClick={()=>change({count:pages.length})}>
        {t("მოარგე გვერდების რაოდენობა ფოტოებს","Match capacity to photos","Подогнать число страниц")} · {pages.length}
      </button>}
      {pages.length > 1 && pages.some(p=>p.mode!=="fit" || p.zoom!==100) && <button type="button" className="ab-use"
        onClick={()=>album.setPages(pages.map(p=>({...p,mode:"fit",zoom:100,x:50,y:50})))}>
        {t("ყველა სურათი სრულად ჩაატიე","Fit all photos","Показать все фото целиком")}
      </button>}
      {left < 0 && <small role="alert">{t("გაზარდე რაოდენობა ან წაშალე ზედმეტი ფოტოები.", "Increase the capacity or remove extra photos.", "Увеличьте количество или уберите лишние фото.")}</small>}
      {pages.length > 0 && <div className="ab-thumbs">{pages.map((q,i) =>
        <button type="button" key={i} aria-pressed={i === active} onClick={() => focus(i)}>
          <Thumb image={(i<s.count ? view.images[i+1]?.image : null) ?? q.source}/><span>{i+1}</span>
        </button>)}</div>}
      {active >= 0 && pages[active] && <Editor album={album} t={t} replace={() => pick(true)}/>}
    </>}
  </fieldset>;
}

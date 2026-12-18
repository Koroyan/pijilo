"use client";
import { useEffect, useRef, useState } from "react";
import type { Map as MapLibre, Marker } from "maplibre-gl";
import { SPAN_MAX, SPAN_MIN, frameSize, shapeOutline, unproject, type Point, type CityMarker, type CityShape, type CitySize } from "@/lib/city-map/spec";

type Lib = typeof import("maplibre-gl");
let lib: Promise<Lib> | null = null;
/** MapLibre GL from /vendor/maplibre (copied from node_modules on install), so it finds its worker beside itself. */
function loadLib() {
  if (!lib) {
    if (!document.querySelector("link[data-maplibre]")) {
      const css = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "/vendor/maplibre/maplibre-gl.css" });
      css.dataset.maplibre = "1";
      document.head.appendChild(css);
    }
    lib = import(/* turbopackIgnore: true */ /* webpackIgnore: true */ "/vendor/maplibre/maplibre-gl.mjs" as string) as Promise<Lib>;
    lib.catch(() => (lib = null));
  }
  return lib;
}

const EARTH = 40075016.686;
const STYLE = "https://tiles.openfreemap.org/styles/liberty";

export type Area = { lat: number; lon: number; span: number };
type Props = {
  area: Area;
  shape: CityShape;
  size: CitySize;
  markers: CityMarker[];
  outline?: Point[];
  draft: Point[] | null;
  onDraft: (points: Point[]) => void;
  finish: () => void;
  focus: number;
  /** Tapping the map adds a marker there (the Places step). */
  placing: boolean;
  onArea: (a: Area) => void;
  onPlace: (lat: number, lon: number) => void;
  onMove: (index: number, lat: number, lon: number) => void;
  hint: string;
  failed: string;
};

const icons: Record<CityMarker["icon"], string> = {
  heart: '<svg viewBox="0 0 32 30" width="30" height="28"><path d="M16 29C6 21 1 15 1 9a7.5 7.5 0 0 1 15-1 7.5 7.5 0 0 1 15 1c0 6-5 12-15 20z" fill="#c8282e" stroke="#fff" stroke-width="2"/></svg>',
  pin: '<svg viewBox="0 0 26 36" width="24" height="34"><path d="M13 35S2 20 2 12a11 11 0 0 1 22 0c0 8-11 23-11 23z" fill="#c8282e" stroke="#fff" stroke-width="2"/><circle cx="13" cy="12" r="4.5" fill="#fff"/></svg>',
  star: '<svg viewBox="0 0 32 32" width="30" height="30"><path d="M16 1l4.4 9.6 10.4 1.1-7.8 7 2.3 10.3L16 23.8 6.7 29l2.3-10.3-7.8-7 10.4-1.1z" fill="#c8282e" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>',
};

/**
 * The map the customer moves under a fixed frame: what is inside the frame becomes the print. Dragging and zooming
 * change the centre and the span; the frame keeps the shape and proportions of the chosen print.
 */
export function AreaMap({ area, shape, size, markers, placing, onArea, onPlace, onMove, hint, failed, outline, draft, onDraft, finish, focus }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const pins = useRef<Marker[]>([]);
  const quiet = useRef(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [error, setError] = useState(false);
  const latest = useRef({ area, onArea, onPlace, onMove, placing, shape, size, outline, draft, onDraft });
  latest.current = { area, onArea, onPlace, onMove, placing, shape, size, outline, draft, onDraft };
  const { w: fw } = frameSize({ shape, size, outline });
  const [, repaint] = useState(0);
  const active = useRef<{ index: number; x: number; y: number; moved: boolean } | null>(null);
  const redraw = () => repaint((v) => v+1);
  // The frame in pixels: most of the view, in the print's proportions (the current shape, also inside map events).
  const framePx = (cw: number, ch: number) => {
    const fs = frameSize(latest.current);
    const s = Math.max(0.01, Math.min((Math.max(cw, 40) * 0.78) / fs.w, (Math.max(ch, 40) * 0.74) / fs.h));
    return { w: fs.w * s, h: fs.h * s, longest: latest.current.size * s };
  };
  const zoomFor = (span: number, lat: number, cw: number, ch: number) =>
    Math.log2((EARTH * Math.cos((lat * Math.PI) / 180) * framePx(cw, ch).longest) / (512 * span));
  const spanAt = (m: MapLibre) => {
    const c = m.getCenter(),
      el = m.getContainer();
    return (EARTH * Math.cos((c.lat * Math.PI) / 180) * framePx(el.clientWidth, el.clientHeight).w) / (512 * 2 ** m.getZoom());
  };

  useEffect(() => {
    let cancelled = false;
    let created: MapLibre | null = null;
    const el = host.current!;
    const observer = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    loadLib()
      .then((ml) => {
        if (cancelled) return;
        const { area: a } = latest.current;
        const m = new ml.Map({
          container: el,
          style: STYLE,
          center: [a.lon, a.lat],
          zoom: zoomFor(a.span, a.lat, el.clientWidth, el.clientHeight),
          attributionControl: { compact: true },
          doubleClickZoom: !latest.current.draft,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          maxPitch: 0,
        });
        m.touchZoomRotate.disableRotation();
        m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
        created = m;
        map.current = m;
        redraw();
        m.on("move", () => {
          if (latest.current.outline || latest.current.draft) redraw();
        });
        m.on("moveend", (event) => {
          // A border belongs to its coordinates, not to the viewport.
          if (latest.current.outline || latest.current.draft) return;
          // A hidden or collapsed map has no meaningful scale; our own jumps are already in the state.
          if (quiet.current || event.originalEvent?.type === "resize" || el.clientWidth < 40 || el.clientHeight < 40) return;
          const c = m.getCenter();
          const span = spanAt(m);
          const lat = Math.max(-80, Math.min(80, c.lat));
          const next = {
            lat: Math.round(lat * 1e5) / 1e5,
            lon: Math.round(c.wrap().lng * 1e5) / 1e5,
            span: Math.max(SPAN_MIN, Math.min(SPAN_MAX, Math.round(span / 10) * 10)),
          };
          // Clamp once even if the user wheels repeatedly at a limit. An animated
          // correction on every moveend could loop from floating-point drift.
          if (c.lat !== lat || Math.abs(span - next.span) > .1) {
            quiet.current = true;
            m.jumpTo({ center: [next.lon, next.lat], zoom: zoomFor(next.span, next.lat, el.clientWidth, el.clientHeight) });
            quiet.current = false;
          }
          const cur = latest.current.area;
          if (next.lat !== cur.lat || next.lon !== cur.lon || next.span !== cur.span) latest.current.onArea(next);
        });
        m.on("click", (e) => {
          const { draft, onDraft } = latest.current;
          if (draft) {
            const p = e.lngLat.wrap();
            if (Math.abs(p.lat) <= 80) onDraft([...draft,[p.lng,p.lat]]);
            return;
          }
          if (latest.current.placing && Math.abs(e.lngLat.lat) <= 80) latest.current.onPlace(Math.round(e.lngLat.lat * 1e5) / 1e5, Math.round(e.lngLat.wrap().lng * 1e5) / 1e5);
        });
        m.on("load", () => setError(false));
        m.on("error", (e) => {
          if (!m.isStyleLoaded() && !("sourceId" in e)) setError(true);
        });
      })
      .catch(() => setError(true));
    return () => {
      cancelled = true;
      observer.disconnect();
      created?.remove();
      map.current = null;
    };
    // The map is created once; later props reach it through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (m) {
      if (draft) m.doubleClickZoom.disable();
      else m.doubleClickZoom.enable();
    }
  }, [draft, box.w]);

  // Follow outside changes (search, size buttons): move only when they differ from what the map shows.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const c = m.getCenter(),
      el = m.getContainer();
    if (el.clientWidth < 40 || el.clientHeight < 40) return;
    const far = Math.abs(c.lat - area.lat) > 2e-5 || Math.abs(c.lng - area.lon) > 2e-5;
    const zoom = zoomFor(area.span, area.lat, el.clientWidth, el.clientHeight);
    if (far || Math.abs(m.getZoom() - zoom) > 0.01) {
      // The jump reports its own moveend: the state already holds this area.
      quiet.current = true;
      m.jumpTo({ center: [area.lon, area.lat], zoom });
      quiet.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area.lat, area.lon, area.span, shape, size, box.w, box.h, focus, outline]);

  // Markers: draggable pins.
  useEffect(() => {
    let live = true;
    void loadLib().then((ml) => {
      const m = map.current;
      if (!live || !m) return;
      for (const p of pins.current) p.remove();
      pins.current = markers.map((mk, i) => {
        const el = document.createElement("div");
        el.className = "cm-pin";
        el.innerHTML = icons[mk.icon];
        const pin = new ml.Marker({ element: el, draggable: true, anchor: mk.icon === "star" ? "center" : "bottom" }).setLngLat([mk.lon, mk.lat]).addTo(m);
        pin.on("dragend", () => {
          const p = pin.getLngLat();
          latest.current.onMove(i, Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5);
        });
        return pin;
      });
    });
    return () => {
      live = false;
    };
  }, [markers]);

  const f = framePx(box.w, box.h);
  const geographic = draft ?? (outline && outline.map(([x,y]): Point => {
    const q = unproject({ ...area,size }, x*size, y*size);
    return [q.lon, q.lat];
  }));
  const m = map.current;
  const px = geographic && m ? geographic.map((p) => m.project(p)) : shapeOutline({shape,size,outline}).map(([x,y]) => ({
    x:box.w/2+x*f.w/fw, y:box.h/2-y*f.w/fw,
  }));
  const path = px.map((p,i) => (i ? "L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1)).join(" ");
  const closed = px.length >= 3 ? path + " Z" : "";
  return (
    <div className={"cm-map" + (placing || draft ? " is-placing" : "")}>
      <div ref={host} className="cm-map-host" />
      {box.w > 0 && (
        <svg className="cm-frame" width={box.w} height={box.h} aria-hidden="true">
          <path d={closed ? `M0 0H${box.w}V${box.h}H0Z ${closed}` : ""} fillRule="evenodd" />
          <path d={draft ? path : closed} className="cm-frame-line" />
          {draft && px.length >= 3 && <line className="cm-closing" x1={px[0].x} y1={px[0].y} x2={px[px.length-1].x} y2={px[px.length-1].y} />}
          {m && draft && px.map((p,i) =>
            <g key={i} className="cm-vertex" transform={`translate(${p.x} ${p.y})`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                active.current = {index:i, x:e.clientX, y:e.clientY, moved:false};
              }}
              onPointerMove={(e) => {
                const d = active.current;
                if (!d || d.index !== i || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                if (!d.moved && Math.hypot(e.clientX-d.x,e.clientY-d.y)<4) return;
                d.moved = true;
                const b = m.getContainer().getBoundingClientRect();
                const q = m.unproject([e.clientX-b.left,e.clientY-b.top]).wrap();
                if (Math.abs(q.lat)<=80) onDraft(draft.map((p,j) => j===i ? [q.lng,q.lat] : p));
              }}
              onPointerUp={() => {
                if (i===0 && active.current && !active.current.moved && draft.length>=3) finish();
                active.current = null;
              }}
              onPointerCancel={() => {active.current=null;}}>
              <circle r={14} fill="transparent" />
              <circle r={i===0 ? 9 : 6} fill={i===0 ? "#bb553b" : "#174947"} stroke="white" strokeWidth={2.5}/>
              {i===0 && <circle r={2.4} fill="white"/>}
            </g>)}
          {!placing && !geographic && <circle className="cm-crosshair" cx={box.w / 2} cy={box.h / 2} r={3.6} />}
        </svg>
      )}
      <p className="cm-map-hint">{error ? failed : hint}</p>
    </div>
  );
}

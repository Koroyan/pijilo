"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import * as THREE from "three";
import { createBook, createCase } from "./BookView";
import { insertMeshes } from "@/lib/maker/album-relief";
import type { MakerModel } from "@/lib/maker/build";

/** Page 0 is the closed cover, -1 extends every joint. */
export type AlbumPrint = { image: HTMLCanvasElement; relief?: { ids: Uint8Array; width: number; height: number; colors: readonly string[] } };
export type AlbumView = { page: number; images: (AlbumPrint | null)[] };

// Cache CPU geometry by the actual crop. Orbit changes, editing other photos and
// changing the binding must not rebuild every individual island on all pages.
const reliefMeshes = new WeakMap<Uint8Array, ReturnType<typeof insertMeshes>>();
export type Orbit = { yaw: number; pitch: number };
export type MeshViewHandle = { snapshot: () => Promise<Blob | null> };

/** Triangles coloured by filament: a two-colour piece switches colour at the change height (as the AMS does). */
function partGeometry(model: MakerModel, index: number) {
  const p = model.parts[index];
  const main = p.group === model.parts[0].group;
  const v = p.mesh.positions,
    t = p.mesh.triangles;
  const n = t.length / 3;
  const positions = new Float32Array(n * 9),
    colors = new Float32Array(n * 9);
  const palette = model.colors.map((hex) => new THREE.Color(hex));
  for (let i = 0; i < n; i++) {
    let zc = 0;
    for (let k = 0; k < 3; k++) {
      const a = t[3 * i + k] * 3;
      positions.set([v[a], v[a + 1], v[a + 2]], 9 * i + 3 * k);
      zc += v[a + 2] / 3;
    }
    let f = p.filament;
    if (main) for (const c of model.changes) if (zc > c.z + 1e-3) f = c.filament;
    const c = palette[f - 1] ?? palette[0];
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], 9 * i + 3 * k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function setup(el: HTMLDivElement) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 5000);
  const key = new THREE.DirectionalLight(0xfff3e2, 2.3);
  const fill = new THREE.DirectionalLight(0xcfe6ff, 0.9);
  scene.add(key, fill, new THREE.HemisphereLight(0xffffff, 0x8a8f86, 1.5));
  // Model space is Z up (as printed); three.js is Y up.
  const world = new THREE.Group();
  world.rotation.x = -Math.PI / 2;
  scene.add(world);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 });
  el.replaceChildren(renderer.domElement);
  let radius = 50;
  const centre = new THREE.Vector3();
  let orbit: Orbit = { yaw: -18, pitch: 52 };
  let animation = 0;
  let bodies: THREE.Mesh[] = [];
  let hard: ReturnType<typeof createCase> | undefined;
  let book: ReturnType<typeof createBook> | undefined;
  type Picture = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial | THREE.MeshStandardMaterial>;
  let shown: MakerModel | undefined;
  const layers = new Map<number,{ front?: AlbumPrint | null; reverse?: AlbumPrint | null; parts: Picture[] }>();
  function release(parts: Picture[]) {
    for (const m of parts) {
      m.removeFromParent();
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
    }
  }
  function clear() {
    cancelAnimationFrame(animation);
    book?.dispose();
    book = undefined;
    hard = undefined;
    for (const m of bodies) m.geometry.dispose();
    for (const layer of layers.values()) release(layer.parts);
    layers.clear();
    shown = undefined;
    bodies = [];
    world.clear();
  }
  function frame() {
    world.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const body of bodies) if (body.visible) box.expandByObject(body);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    centre.copy(sphere.center);
    radius = Math.max(5, sphere.radius);
    render();
  }
  function size() {
    const w = Math.max(1, el.clientWidth),
      h = Math.max(1, el.clientHeight);
    if (camera.aspect !== w / h || renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio()) ||
        renderer.domElement.height !== Math.floor(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
    camera.aspect = w / h;
  }
  function render() {
    size();
    const yaw = (orbit.yaw * Math.PI) / 180,
      pitch = (orbit.pitch * Math.PI) / 180;
    const fit = radius / Math.sin(((camera.fov / 2) * Math.PI) / 180) / Math.min(1, camera.aspect);
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    camera.position.copy(centre).addScaledVector(dir, fit);
    camera.near = fit / 20;
    camera.far = fit * 4;
    camera.lookAt(centre);
    camera.updateProjectionMatrix();
    key.position.copy(camera.position).add(new THREE.Vector3(-radius * 2, radius * 3, radius));
    fill.position.copy(centre).add(new THREE.Vector3(radius * 3, -radius, -radius * 2));
    renderer.render(scene, camera);
  }
  return {
    show(model: MakerModel, images?: AlbumView["images"]) {
      const rebuild = shown !== model;
      const boxed=model.facts.binding==="case";
      const bound = model.facts.binding === "book" || boxed;
      if (rebuild) {
        clear();
        shown = model;
        model.parts.forEach((p,i)=>{
          const mesh = new THREE.Mesh(partGeometry(model,i),material);
          if (bound && p.at) mesh.geometry.translate(...p.at);
          else if (p.at) mesh.position.set(...p.at);
          if (p.group === "keeper") mesh.rotation.x = -Math.PI / 2;
          world.add(mesh);
          bodies.push(mesh);
        });
        if (boxed) hard=createCase(model,bodies);
        else if (bound) book = createBook(model,bodies);
      }
      model.parts.forEach((p,i)=>{
        const mesh = bodies[i];
        const img = boxed && p.group==="liner" ? images?.at(-1) : boxed && i>Number(model.facts.count) ? null : p.group === "back" && bound ? images?.at(-1) : images && i < images.length-1 ? images[i] : null;
        const rear = p.group === "back" && !bound ? images?.at(-1) : null;
        const old = layers.get(i);
        if (old && old.front?.image === img?.image && old.reverse?.image === rear?.image) return;
        if (old) release(old.parts);
        const pictures: Picture[] = [];
        layers.set(i,{front:img,reverse:rear,parts:pictures});
        function attach(img: AlbumPrint, reverse = false) {
          const w = +model.facts.width, h = +model.facts.height;
          const dx = bound ? 0 : -(p.at?.[0] ?? 0), y = bound ? 0 : -(p.at?.[1] ?? 0);
          const x = (i === 0 ? 1 : p.group === "back" || p.group==="liner" || reverse ? 0 : +model.facts.photoX) + dx;
          const outer = bound && (i === 0 || p.group === "back");
          const tileZ = p.group==="liner" ? .1 : outer ? (boxed?2.7:1.7) : +model.facts.tileZ;
          const photoZ = p.group==="liner" ? .2 : outer ? (boxed?3.1:2.1) : +model.facts.photoZ;
          if (img.relief) {
            const { ids, width, height, colors } = img.relief;
            if (width !== w || height !== h) return;
            const parts = reliefMeshes.get(ids) ?? insertMeshes(img.relief, ids);
            reliefMeshes.set(ids, parts);
            for (const { mesh: tile, filament } of parts) {
              const geometry = new THREE.BufferGeometry();
              geometry.setAttribute("position", new THREE.BufferAttribute(tile.positions, 3));
              geometry.setIndex(new THREE.BufferAttribute(tile.triangles, 1));
              const mat = new THREE.MeshStandardMaterial({ color: colors[filament - 1], flatShading: true, roughness: 0.75 });
              const piece = new THREE.Mesh(geometry, mat);
              if (reverse) piece.rotation.y = Math.PI;
              piece.position.set(x + (reverse ? w : -w)/2, y - h/2, reverse ? -0.1 : tileZ);
              mesh.add(piece);
              pictures.push(piece);
            }
          } else {
            const map = new THREE.CanvasTexture(img.image);
            map.colorSpace = THREE.SRGBColorSpace;
            const photo = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
            if (reverse) photo.rotation.y = Math.PI;
            photo.position.set(x, y, reverse ? -0.15 : photoZ);
            mesh.add(photo);
            pictures.push(photo);
          }
        }
        if (img && p.at) attach(img);
        if (rear) attach(rear,true);
      });
      frame();
    },
    slide(model: MakerModel, page: number, animate: boolean) {
      cancelAnimationFrame(animation);
      const start = performance.now();
      if (hard) {
        const move=hard(page);
        const tick=(now:number)=>{
          const t=animate ? Math.min(1,(now-start)/660) : 1;
          move(t);
          frame();
          if (t<1) animation=requestAnimationFrame(tick);
        };
        tick(start);
        return;
      }
      if (book) {
        const startTurn = book.turn;
        const target = page < 0 ? 1 : Math.ceil(page / 2);
        const duration = 680 + 160*Math.max(0,Math.abs(target-startTurn)-1);
        const flip = (now: number) => {
          if (!book) return;
          const f = animate ? Math.max(0,Math.min(1,(now-start)/duration)) : 1;
          book.pose(startTurn + (target-startTurn)*(0.5-0.5*Math.cos(Math.PI*f)));
          frame();
          if (f < 1) animation = requestAnimationFrame(flip);
        };
        flip(start);
        return;
      }
      const from = bodies.map(b => b.position.x);
      const move = (now: number) => {
        const u = animate ? Math.max(0, Math.min(1, (now - start) / 360)) : 1;
        bodies.forEach((body, i) => {
          if (model.parts[i].group === "keeper") {
            body.visible = page === 0 && u === 1;
            body.position.y = model.parts[i].at![1];
            return;
          }
          const steps = page < 0 ? i : page > 0 && i >= page ? 1 : 0;
          const target = (model.parts[i].at?.[0] ?? 0) + steps * Number(model.facts.travel);
          body.position.x = from[i] + (target - from[i]) * u * u * (3 - 2 * u);
        });
        frame();
        if (u < 1) animation = requestAnimationFrame(move);
      };
      move(start);
    },
    turn(o: Orbit) {
      orbit = o;
      render();
    },
    render,
    snapshot: () => new Promise<Blob | null>((resolve) => (render(), renderer.domElement.toBlob(resolve, "image/png"))),
    dispose() {
      clear();
      material.dispose();
      renderer.dispose();
      el.replaceChildren();
    },
  };
}

/** The design in 3D, in its filament colours. Drag to turn it. */
export const MeshView = forwardRef<MeshViewHandle, { model: MakerModel | null; orbit: Orbit; turn: (o: Orbit) => void; label: string; fallback: string; album?: AlbumView }>(
  function MeshView({ model, orbit, turn, label, fallback, album }, ref) {
    const host = useRef<HTMLDivElement>(null);
    const view = useRef<ReturnType<typeof setup> | null>(null);
    const drag = useRef<{ x: number; y: number; o: Orbit } | null>(null);
    const [failed, setFailed] = useState(false);
    useImperativeHandle(ref, () => ({ snapshot: async () => view.current?.snapshot() ?? null }), []);
    useEffect(() => {
      const el = host.current!;
      try {
        view.current = setup(el);
      } catch {
        setFailed(true);
        return;
      }
      const watch = new ResizeObserver(() => view.current?.render());
      watch.observe(el);
      const lost = (e: Event) => {
        e.preventDefault();
        setFailed(true);
      };
      el.firstChild?.addEventListener("webglcontextlost", lost);
      return () => {
        watch.disconnect();
        view.current?.dispose();
        view.current = null;
      };
    }, []);
    const lastPage = useRef<number | undefined>(undefined);
    const images = album?.images, page = album?.page;
    useEffect(() => {
      if (model) view.current?.show(model, images);
    }, [model, images]);
    useEffect(() => {
      if (model && page !== undefined) {
        const animate = lastPage.current !== undefined && page !== lastPage.current && !matchMedia("(prefers-reduced-motion: reduce)").matches;
        view.current?.slide(model, page, animate);
        lastPage.current = page;
      }
    }, [model, images, page]);
    useEffect(() => {
      view.current?.turn(orbit);
    }, [orbit]);
    return (
      <>
        <div
          ref={host}
          role="img"
          aria-label={label}
          className="lt-webgl mk-view"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, o: orbit };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            turn({ yaw: d.o.yaw - (e.clientX - d.x) * 0.5, pitch: Math.max(album ? -89.9 : -10, Math.min(90, d.o.pitch + (e.clientY - d.y) * 0.4)) });
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        />
        {failed && <span className="lt-fallback">{fallback}</span>}
      </>
    );
  },
);

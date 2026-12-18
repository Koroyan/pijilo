"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { brightness, point, indexAt, type Layout } from "@/lib/lithophane/engine";

import { flatSurface, globeVertex, joint, standProfile } from "@/lib/lithophane/solids";
import { proof } from "@/lib/lithophane/proof";

export type Panel = { g: Layout; field: Float32Array; map: Uint8Array; lowResolution: boolean };

function shapedPanel(g: Layout, field: Float32Array) {
  const geo = new THREE.BufferGeometry();
  const source = flatSurface(g, field, true);
  const positions = new Float32Array(source.count * 9),
    uv = new Float32Array(source.count * 6);
  let i = 0;
  for (const tri of source.facets())
    for (const [x, y, z] of tri) {
      positions[3 * i] = x;
      positions[3 * i + 1] = y;
      positions[3 * i + 2] = z - g.rim / 2;
      uv[2 * i] = x / g.width + 0.5;
      uv[2 * i + 1] = y / g.height + 0.5;
      i++;
    }
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.addGroup(0, i, 0);
  geo.computeVertexNormals();
  return geo;
}
function sphere(g: Layout, field: Float32Array) {
  const j = joint(g);
  const geo = new THREE.PlaneGeometry(1, 1, 324, 172);
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    const [x, y, z] = globeVertex(g, field, j, uv.getX(i), 1 - uv.getY(i)).xyz;
    geo.getAttribute("position").setXYZ(i, x, z + g.base!.rise - j.seating - j.assembled / 2, -y);
  }
  geo.addGroup(0, geo.index!.count, 0);
  geo.computeVertexNormals();
  return geo;
}
function woodGrain(wood: "oak" | "walnut") {
  const source = document.createElement("canvas");
  source.width = 768;
  source.height = 256;
  const ctx = source.getContext("2d")!,
    pixels = ctx.createImageData(source.width, source.height);
  const palette = wood === "oak" ? [196, 137, 80] : [105, 62, 38];
  for (let y = 0; y < source.height; y++)
    for (let x = 0; x < source.width; x++) {
      const a = (x * 2 * Math.PI) / source.width;
      const wave = y + Math.sin(a * 3 + y * 0.09) * 1.2 + Math.sin(a * 6 + y * 0.016) * 2.1 + Math.sin(a * 12 + y * 0.054) * 0.38;
      const v =
        0.98 +
        0.07 * Math.cos(wave * 0.58) +
        0.04 * Math.sin(wave * 2.8) +
        0.04 * Math.cos(wave * 5) +
        0.038 * Math.sin(x * 59 + y * 13) -
        0.12 * Math.sin(wave * 0.81) ** 16;
      pixels.data.set([palette[0] * v, palette[1] * v, palette[2] * v, 255], 4 * (y * source.width + x));
    }
  ctx.putImageData(pixels, 0, 0);
  const map = new THREE.CanvasTexture(source);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}
// Sample the printable surface for display and use the full-resolution map for transmitted light.
function geometry({ g, field }: Panel) {
  if (g.base) return sphere(g, field);
  if (g.style === "flat" && (g.shape !== "rectangle" || g.hole)) return shapedPanel(g, field);
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const segments = Math.min(g.copies > 1 ? 172 : 300, g.nx);
  const h = Math.min(g.copies > 1 ? 200 : 300, g.ny);
  const w = segments * g.copies;
  const centre = g.copies === 1 ? g.depth / 2 - g.rim : 0;
  const add = (x: number, y: number, front: boolean) => {
    const k = indexAt(g, x, y);
    const [a, b, c] = point(g, x, y, front ? field[k] : 0);
    positions.push(a, c - g.height / 2, -b + centre);
    uv.push(x / g.nx / g.images, 1 - y / g.ny);
  };
  for (let f = 0; f < 2; f++) {
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) add(Math.round((i * g.nx) / segments), Math.round((j * g.ny) / h), f === 0);
  }
  const off = (w + 1) * (h + 1);
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, a, c, d);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = j * (w + 1) + i,
        b = a + 1,
        d = a + w + 1,
        c = d + 1;
      quad(d, c, b, a);
      quad(a + off, b + off, c + off, d + off);
    }
  const faceCount = indices.length;
  for (let x = 0; x < w; x++) {
    const a = x + h * (w + 1);
    quad(x, x + 1, x + off + 1, x + off);
    quad(a + 1, a, a + off, a + off + 1);
  }
  if (g.copies === 1)
    for (let j = 0; j < h; j++) {
      const a = j * (w + 1),
        b = a + w,
        c = b + w + 1,
        d = a + w + 1;
      quad(d + off, d, a, a + off);
      quad(c, c + off, b + off, b);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.addGroup(0, faceCount, 0);
  geo.addGroup(faceCount, indices.length - faceCount, 1);
  geo.computeVertexNormals();
  return geo;
}
/** The colour of the light behind the print: a warm bulb or a neutral white LED. */
export type Tint = "warm" | "white";
function texture({ g, field }: Panel, lit: boolean, tint: Tint = "warm") {
  const result = document.createElement("canvas");
  const j = g.base && joint(g);
  const w = (result.width = j ? 1104 : (g.nx + 1) * g.images);
  const h = (result.height = j ? 570 : g.ny + 1);
  const ctx = result.getContext("2d")!;
  const image = ctx.createImageData(w, h);
  for (let iy = 0; iy < h; iy++)
    for (let ix = 0; ix < w; ix++) {
      const i = iy * w + ix,
        x = ix % (g.nx + 1),
        page = Math.floor(ix / (g.nx + 1));
      const y = iy / (h - 1);
      const sample = j && globeVertex(g, field, j, ix / (w - 1), y);
      const t = sample ? sample.thickness : field[(page * h + iy) * (g.nx + 1) + x];
      const grain = 0.985 + 0.015 * Math.sin(y * g.height * 29);
      const glow =
        sample && j
          ? 1.04 - 0.29 * ((sample.xyz[2] - j.centre) / j.outside) ** 2 - 0.24 * (sample.xyz[0] / j.outside) ** 2
          : 1 - 0.36 * ((x / g.nx - 0.5) ** 2 + (y - 0.5) ** 2);
      const v = Math.min(1, brightness(t) ** 0.85 * glow * (j ? 1.22 : 1.13)) * grain;
      const relief = 235 - t * 18;
      const white = tint === "white";
      image.data[i * 4] = lit ? (white ? 18 + 234 * v ** 1.02 : 26 + 229 * v) : relief;
      image.data[i * 4 + 1] = lit ? (white ? 17 + 233 * v ** 1.04 : 12 + 225 * v ** 1.13) : relief * 0.974;
      image.data[i * 4 + 2] = lit ? (white ? 16 + 230 * v ** 1.09 : 6 + 190 * v ** 1.38) : relief * 0.913;
      image.data[i * 4 + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  return result;
}
function setup(el: HTMLDivElement) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(1050, 1050, false);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
  const key = new THREE.DirectionalLight(0xffedd5, 2.55);
  key.position.set(-5, 8, 3);
  const fill = new THREE.DirectionalLight(0xb5d9ef, 1.3);
  fill.position.set(4, 2, -4);
  scene.add(key, fill, new THREE.HemisphereLight(0xfff8e8, 0xe3c7ab, 1.65));
  const ivory = new THREE.MeshStandardMaterial({ color: 0xf0eee5, roughness: 0.86, side: THREE.DoubleSide });
  const sides = new THREE.MeshStandardMaterial({ color: 0xe9b374, roughness: 0.82, side: THREE.DoubleSide });
  const light = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const mesh: THREE.Mesh = new THREE.Mesh(new THREE.BufferGeometry(), [ivory, ivory]);
  const model = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.72 });
  const collar = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: 0xeee3cc, roughness: 0.78 });
  const stand = new THREE.Mesh(new THREE.BufferGeometry(), wood);
  const neck = new THREE.Mesh(new THREE.BufferGeometry(), collar);
  model.add(mesh, stand, neck);
  scene.add(model);
  el.replaceChildren(renderer.domElement);
  let last: Panel | undefined;
  let shade: Tint | undefined;
  return {
    draw(panel: Panel, lit: boolean, angle: number, zoom: number, tint: Tint) {
      const { g } = panel;
      if (panel !== last || tint !== shade) {
        light.map?.dispose();
        const map = new THREE.CanvasTexture(texture(panel, true, tint));
        map.colorSpace = THREE.SRGBColorSpace;
        map.wrapS = THREE.RepeatWrapping;
        map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        light.map = map;
        light.needsUpdate = true;
        shade = tint;
      }
      if (panel !== last) {
        mesh.geometry.dispose();
        mesh.geometry = geometry(panel);
        stand.visible = neck.visible = !!g.base;
        if (g.base) {
          const j = joint(g);
          const neckTop = j.centre - Math.sqrt(j.outside ** 2 - j.outer ** 2);
          const lathe = (points: [number, number][], shift: number) =>
            new THREE.LatheGeometry(
              points.map(([r, z]) => new THREE.Vector2(r, z + shift - j.assembled / 2)),
              180,
            );
          stand.geometry.dispose();
          stand.geometry = lathe(standProfile(g), 0);
          neck.geometry.dispose();
          neck.geometry = lathe(
            [
              [j.inner, 0],
              [j.outer, 0],
              [j.outer, neckTop],
              [j.inner, g.base.neck],
            ],
            g.base.rise - j.seating,
          );
          wood.map?.dispose();
          wood.map = woodGrain(g.base.wood);
          wood.needsUpdate = true;
        }
        last = panel;
      }
      mesh.material = lit ? [light, sides] : [ivory, ivory];
      sides.color.setHex(tint === "white" ? 0xdcd9cf : 0xe9b374);
      collar.emissive.setHex(lit ? (tint === "white" ? 0x4a4a46 : 0x6e390e) : 0);
      model.rotation.y = (angle * Math.PI) / 180;
      const extent =
        (g.base
          ? Math.max(g.span, g.base.stand * 1.07, joint(g).assembled) * 1.29
          : Math.max(g.span * 1.18, (g.height + g.depth * 0.16) * 1.31)) /
        2 /
        zoom;
      camera.left = -extent;
      camera.right = extent;
      camera.top = extent;
      camera.bottom = -extent;
      camera.position.set(0, g.copies > 1 ? 96 : 58, 600);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      el.dataset.render = "3d";
    },
    dispose() {
      mesh.geometry.dispose();
      stand.geometry.dispose();
      neck.geometry.dispose();
      wood.map?.dispose();
      wood.dispose();
      collar.dispose();
      ivory.dispose();
      sides.dispose();
      light.map?.dispose();
      light.dispose();
      renderer.dispose();
      el.replaceChildren();
    },
  };
}

export default function Viewer({
  panel,
  lit,
  angle,
  zoom,
  turn,
  label,
  fallback,
  tint = "warm",
}: {
  panel: Panel;
  lit: boolean;
  tint?: Tint;
  angle: number;
  zoom: number;
  turn: (angle: number) => void;
  label: string;
  fallback: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof setup> | null>(null);
  const drag = useRef<{ x: number; angle: number } | null>(null);
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    const el = host.current!;
    try {
      instance.current = setup(el);
    } catch {
      setFlat(true);
    }
    function lost(e: Event) {
      e.preventDefault();
      setFlat(true);
    }
    const canvas = el.firstChild;
    canvas?.addEventListener("webglcontextlost", lost);
    return () => {
      canvas?.removeEventListener("webglcontextlost", lost);
      instance.current?.dispose();
      instance.current = null;
    };
  }, []);
  useEffect(() => {
    if (flat) {
      const el = host.current!;
      const fallback = document.createElement("canvas");
      const { width, height, rgba } = proof(panel.g, panel.field, lit);
      fallback.width = width;
      fallback.height = height;
      fallback.getContext("2d")!.putImageData(new ImageData(rgba, width, height), 0, 0);
      fallback.style.transform = "scale(" + zoom + ")";
      el.replaceChildren(fallback);
      el.dataset.render = "2d";
    } else {
      try {
        instance.current?.draw(panel, lit, angle, zoom, tint);
      } catch {
        setFlat(true);
      }
    }
  }, [panel, lit, angle, zoom, flat, tint]);
  return (
    <>
      <div
        ref={host}
        role="img"
        aria-label={flat ? fallback : label}
        className="lt-webgl"
        onPointerDown={(e) => {
          if (flat) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, angle };
        }}
        onPointerMove={(e) => {
          if (drag.current) turn(drag.current.angle + (e.clientX - drag.current.x) * 0.55);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      />
      {flat && <span className="lt-fallback">{fallback}</span>}
    </>
  );
}

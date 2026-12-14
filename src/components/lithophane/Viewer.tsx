"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { brightness, point, indexAt, type Layout } from "@/lib/lithophane/engine";

export type Panel = { g: Layout; field: Float32Array; map: Uint8Array; lowResolution: boolean };

// Sample the printable surface for display and use the full-resolution map for transmitted light.
function geometry({ g, field }: Panel) {
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const segments = Math.min(g.copies === 3 ? 172 : 300, g.nx);
  const h = Math.min(g.copies === 3 ? 200 : 300, g.ny);
  const w = segments * g.copies;
  const centre = g.copies === 1 ? g.depth / 2 - g.rim : 0;
  const add = (x: number, y: number, front: boolean) => {
    const k = indexAt(g, x, y);
    const [a, b, c] = point(g, x, y, front ? field[k] : 0);
    positions.push(a, c - g.height / 2, -b + centre);
    uv.push(x / g.nx, 1 - y / g.ny);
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
function texture({ g, field }: Panel, lit: boolean) {
  const result = document.createElement("canvas");
  const w = (result.width = g.nx + 1),
    h = (result.height = g.ny + 1);
  const ctx = result.getContext("2d")!;
  const image = ctx.createImageData(w, h);
  for (let i = 0; i < field.length; i++) {
    const x = (i % w) / g.nx,
      y = Math.floor(i / w) / g.ny;
    const grain = 0.98 + 0.02 * Math.sin(y * g.height * 29);
    const glow = 1 - 0.36 * ((x - 0.5) ** 2 + (y - 0.5) ** 2);
    const t = brightness(field[i]);
    // Warm white lamp. The flat fallback uses the same transfer function.
    const v = Math.min(1, Math.pow(t, 0.85) * glow * 1.13) * grain;
    const relief = Math.min(255, Math.max(115, 215 + ((field[i - 1] ?? field[i]) - (field[i + 1] ?? field[i])) * 85));
    image.data[i * 4] = lit ? 26 + 229 * v : relief;
    image.data[i * 4 + 1] = lit ? 12 + 225 * v ** 1.13 : relief * 0.974;
    image.data[i * 4 + 2] = lit ? 6 + 190 * v ** 1.38 : relief * 0.913;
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
  scene.add(mesh);
  el.replaceChildren(renderer.domElement);
  let last: Panel | undefined;
  return {
    draw(panel: Panel, lit: boolean, angle: number, zoom: number) {
      const { g } = panel;
      if (panel !== last) {
        mesh.geometry.dispose();
        light.map?.dispose();
        const map = new THREE.CanvasTexture(texture(panel, true));
        map.colorSpace = THREE.SRGBColorSpace;
        map.wrapS = THREE.RepeatWrapping;
        map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        light.map = map;
        light.needsUpdate = true;
        mesh.geometry = geometry(panel);
        last = panel;
      }
      mesh.material = lit ? [light, sides] : [ivory, ivory];
      mesh.rotation.y = (angle * Math.PI) / 180;
      const extent = Math.max(g.span * 1.18, (g.height + g.depth * 0.16) * 1.31) / 2 / zoom;
      camera.left = -extent;
      camera.right = extent;
      camera.top = extent;
      camera.bottom = -extent;
      camera.position.set(0, g.copies === 3 ? 96 : 58, 600);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      el.dataset.render = "3d";
    },
    dispose() {
      mesh.geometry.dispose();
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
}: {
  panel: Panel;
  lit: boolean;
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
      const fallback = texture(panel, lit);
      fallback.style.transform = "scale(" + zoom + ")";
      el.replaceChildren(fallback);
      el.dataset.render = "2d";
    } else {
      try {
        instance.current?.draw(panel, lit, angle, zoom);
      } catch {
        setFlat(true);
      }
    }
  }, [panel, lit, angle, zoom, flat]);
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

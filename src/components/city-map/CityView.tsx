"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { CityModel } from "@/lib/city-map/solid";
import { textLayer, type CityLayer } from "@/lib/city-map/spec";

export type CityViewHandle = {
  snapshot: () => Promise<Blob | null>;
  reset: () => void;
  top: () => void;
  zoom: (factor: number) => void;
};
type Props = { model: CityModel | null; colors: Record<CityLayer, string>; label: string };

type Scene = ReturnType<typeof setup>;

function setup(el: HTMLDivElement) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  // Full sharpness at rest; while the map turns, one pixel per CSS pixel keeps it smooth on dense screens.
  const canvas = renderer.domElement;
  canvas.style.cursor = "grab";
  renderer.shadowMap.enabled = true;
  // The sun turns with the model, never with the camera: the shadows are drawn once per model, not every frame.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  el.replaceChildren(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 5000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb7b1a6, 1.35));
  const sun = new THREE.DirectionalLight(0xfff6ea, 2.55);
  sun.castShadow = true;
  const shadowSize = Math.min(renderer.capabilities.maxTextureSize, el.clientWidth < 500 ? 1024 : 2048);
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  // Flat-shaded previews have no interpolated vertex normals. Base the bias
  // on shadow texel size to keep roof faces clear of self-shadow speckles.
  sun.shadow.bias = -0.65 / shadowSize;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xdbe8ff, 0.55);
  scene.add(fill);
  // Model space is Z up (as printed); three.js is Y up.
  const world = new THREE.Group();
  world.rotation.x = -Math.PI / 2;
  scene.add(world);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  floor.receiveShadow = true;
  scene.add(floor);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  controls.dampingFactor = 0.18;
  controls.rotateSpeed = 0.72;
  controls.zoomSpeed = 1.2;
  controls.zoomToCursor = true;
  controls.maxPolarAngle = Math.PI * 0.38;
  // Keep the orbit target on the map instead of panning into the sky or under the plinth.
  controls.screenSpacePanning = false;
  controls.keyPanSpeed = 32;
  controls.listenToKeyEvents(el);
  // One material per layer, plus "text", which follows partLayer (never the plate's colour).
  const materials = new Map<CityLayer | "text", THREE.MeshStandardMaterial>();
  const material = (layer: CityLayer | "text") => {
    let m = materials.get(layer);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ flatShading: true, roughness: layer === "water" ? 0.45 : 0.78, metalness: 0 });
      // The meshes come without their undersides (see the worker), so the shadows use the faces turned to the sun.
      m.shadowSide = THREE.FrontSide;
      materials.set(layer, m);
    }
    return m;
  };
  let meshes: THREE.Mesh[] = [];
  const bounds = new THREE.Box3();
  const center = new THREE.Vector3();
  const offset = new THREE.Vector3();
  let radius = 0;
  let raf = 0, settle = 0;
  let sharp = 1;
  function size() {
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    sharp = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(3_000_000 / (w * h)));
    renderer.setDrawingBufferSize(w, h, sharp);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wake();
  }
  function wake() {
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      // Damping dispatches "change" only while the camera is moving.
      controls.update();
      renderer.render(scene, camera);
    });
  }
  controls.addEventListener("change", () => {
    if (!bounds.isEmpty()) {
      offset.copy(controls.target);
      controls.target.clamp(bounds.min, bounds.max);
      camera.position.add(offset.subVectors(controls.target, offset));
    }
    wake();
  });
  controls.addEventListener("start", () => {
    clearTimeout(settle);
    canvas.style.cursor = "grabbing";
    if (renderer.getPixelRatio() !== Math.min(1, sharp)) renderer.setPixelRatio(Math.min(1, sharp));
    wake();
  });
  controls.addEventListener("end", () => {
    clearTimeout(settle);
    canvas.style.cursor = "grab";
    if (renderer.getPixelRatio() === sharp) return;
    settle = window.setTimeout(() => {
      renderer.setPixelRatio(sharp);
      wake();
    }, 160);
  });
  size();
  const resize = new ResizeObserver(size);
  resize.observe(el);
  function frameCamera(view: THREE.PerspectiveCamera, top = false) {
    const dir = (top ? new THREE.Vector3(0, 1, 0.00001) : new THREE.Vector3(-0.32, 1.15, 1)).normalize();
    const right = new THREE.Vector3().crossVectors(camera.up, dir).normalize();
    const up = new THREE.Vector3().crossVectors(dir, right);
    const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Fit all eight corners in perspective, leaving space for the overlay controls.
    let fit = 0;
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
      offset.set(x, y, z).sub(center);
      const extent = Math.max(Math.abs(offset.dot(right)) / camera.aspect / 0.9, Math.abs(offset.dot(up)) / 0.78);
      fit = Math.max(fit, offset.dot(dir) + extent / slope);
    }
    view.position.copy(center).addScaledVector(dir, fit);
    view.lookAt(center);
  }
  function frame(top = false) {
    if (bounds.isEmpty()) return;
    // Cancel any outstanding drag inertia before switching views.
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = damping;
    controls.target.copy(center);
    frameCamera(camera, top);
    controls.update();
    wake();
  }
  function fitModel(model: CityModel) {
    const previous = radius;
    const oldCenter = center.clone();
    bounds.makeEmpty();
    for (const mesh of meshes) bounds.union(mesh.geometry.boundingBox!);
    if (bounds.isEmpty()) return;
    bounds.applyMatrix4(world.matrixWorld);
    bounds.getCenter(center);
    radius = Math.max(10, bounds.getBoundingSphere(new THREE.Sphere()).radius);
    // Aim at street level. A single tall tower should not move the orbit pivot into the air.
    center.y = Math.min(center.y, 4 + model.relief / 2);
    const scale = radius / Math.min(1, camera.aspect);
    controls.minDistance = Math.max(12, radius * 0.14);
    controls.maxDistance = scale * 7;
    camera.near = radius / 200;
    camera.far = scale * 12;
    camera.updateProjectionMatrix();
    sun.position.set(-1.6, 2.1, 0.8).multiplyScalar(radius).add(center);
    sun.target.position.copy(center);
    const s = sun.shadow.camera;
    s.left = s.bottom = -radius * 1.1;
    s.right = s.top = radius * 1.1;
    s.near = radius * 0.5;
    s.far = radius * 5;
    s.updateProjectionMatrix();
    fill.position.set(2, 1, -2).multiplyScalar(radius).add(center);
    renderer.shadowMap.needsUpdate = true;
    if (!previous) return frame();
    // A size or relief edit preserves the inspected area and adjusts clipping and lighting.
    for (const point of [camera.position, controls.target]) point.sub(oldCenter).multiplyScalar(radius / previous).add(center);
    controls.update();
  }
  function focus(event: MouseEvent) {
    if (bounds.isEmpty()) return;
    const rect = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height), camera);
    // Intersect the ground plane in constant time, even for a city with millions of triangles.
    const point = ray.ray.intersectPlane(new THREE.Plane(camera.up, -center.y), new THREE.Vector3());
    if (!point || !bounds.containsPoint(point)) return frame();
    camera.position.add(offset.subVectors(point, controls.target));
    controls.target.copy(point);
    controls.dollyIn(0.5);
  }
  function zoom(factor: number) {
    if (radius && Number.isFinite(factor) && factor > 0) controls.dollyIn(1 / factor);
  }
  function keyboard(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "+" || event.key === "=") zoom(1.35);
    else if (event.key === "-") zoom(1 / 1.35);
    else if (event.key === "Home") frame();
    else return;
    event.preventDefault();
  }
  el.addEventListener("keydown", keyboard);
  canvas.addEventListener("dblclick", focus);
  canvas.addEventListener("webglcontextrestored", wake);
  function paint(colors: Record<CityLayer, string>) {
    for (const [layer, m] of materials) m.color.set(colors[layer === "text" ? textLayer(colors) : layer]);
    wake();
  }
  return {
    renderer,
    show(model: CityModel | null, colors: Record<CityLayer, string>) {
      for (const m of meshes) {
        m.removeFromParent();
        m.geometry.dispose();
      }
      meshes = [];
      if (!model) {
        bounds.makeEmpty();
        radius = 0;
      }
      if (model) {
        for (const p of model.parts) {
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.BufferAttribute(p.mesh.positions, 3));
          g.setIndex(new THREE.BufferAttribute(p.mesh.triangles, 1));
          // Reuse bounds from the geometry worker instead of rescanning every vertex here.
          g.boundingBox = new THREE.Box3(new THREE.Vector3(...p.min), new THREE.Vector3(...p.max));
          g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
          const mesh = new THREE.Mesh(g, material(p.name === "Text" ? "text" : p.layer));
          mesh.castShadow = p.layer === "buildings" || p.layer === "markers" || p.layer === "frame" || p.layer === "terrain";
          mesh.receiveShadow = true;
          world.add(mesh);
          meshes.push(mesh);
        }
      }
      renderer.shadowMap.needsUpdate = true;
      paint(colors);
      if (model) {
        world.updateMatrixWorld(true);
        fitModel(model);
      }
      wake();
    },
    paint,
    reset: () => frame(),
    top: () => frame(true),
    zoom,
    async snapshot() {
      if (bounds.isEmpty()) return null;
      // Always include the entire print in the order, even during close inspection.
      const preview = camera.clone();
      frameCamera(preview);
      if (renderer.getPixelRatio() !== sharp) renderer.setPixelRatio(sharp);
      scene.background = new THREE.Color(0xebe8e1);
      try {
        renderer.render(scene, preview);
        return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
      } finally {
        scene.background = null;
        renderer.render(scene, camera);
      }
    },
    dispose() {
      cancelAnimationFrame(raf);
      clearTimeout(settle);
      resize.disconnect();
      el.removeEventListener("keydown", keyboard);
      canvas.removeEventListener("dblclick", focus);
      canvas.removeEventListener("webglcontextrestored", wake);
      controls.dispose();
      for (const m of meshes) m.geometry.dispose();
      for (const m of materials.values()) m.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

/** Drag to turn, right-drag or two fingers to pan, scroll or pinch to zoom, double-click to focus. */
export const CityView = forwardRef<CityViewHandle, Props>(function CityView({ model, colors, label }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  useEffect(() => {
    if (!el.current) return;
    const s = setup(el.current);
    scene.current = s;
    return () => {
      s.dispose();
      scene.current = null;
    };
  }, []);
  useEffect(() => {
    scene.current?.show(model, colors);
    // Colours are applied separately below; rebuilding only follows the model.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);
  useEffect(() => {
    scene.current?.paint(colors);
  }, [colors]);
  useImperativeHandle(ref, () => ({
    snapshot: () => scene.current?.snapshot() ?? Promise.resolve(null),
    reset: () => scene.current?.reset(),
    top: () => scene.current?.top(),
    zoom: (factor) => scene.current?.zoom(factor),
  }));
  return <div ref={el} className="cm-view" role="img" aria-label={label} tabIndex={0}
    aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight Plus - Home" />;
});

"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";

export default function Viewer({
  url,
  color,
  fallback,
  hint,
  poster,
}: {
  poster: string;
  url: string;
  color: string;
  fallback: string;
  hint: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const repaint = useRef<(() => void) | null>(null);
  const material = useRef<THREE.MeshStandardMaterial | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const el = ref.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      setError(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 5000);
    const scene = new THREE.Scene();
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1 });
    material.current = mat;
    scene.add(new THREE.HemisphereLight(0xfff7ed, 0xb6c0d5, 1.5));
    const key = new THREE.DirectionalLight(0xfff0d9, 2.2);
    key.position.set(3, 6, 4);
    scene.add(key);
    const back = new THREE.DirectionalLight(0xbefafa, 3);
    back.position.set(-2, 2, -4);
    scene.add(back);
    const canvas = renderer.domElement;
    canvas.setAttribute("aria-label", hint);
    el.appendChild(canvas);
    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    const draw = () => renderer.render(scene, camera);
    repaint.current = draw;
    const resize = () => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      draw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    controls.addEventListener("change", draw);
    const abort = new AbortController();
    let geo: THREE.BufferGeometry | undefined;
    fetch(url, { signal: abort.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const data = await res.arrayBuffer();
        if (abort.signal.aborted) return;
        geo = new STLLoader().parse(data);
        geo.rotateX(-Math.PI / 2);
        geo.center();
        geo.computeBoundingSphere();
        scene.add(new THREE.Mesh(geo, mat));
        const radius = geo.boundingSphere!.radius;
        camera.position.set(radius * 0.5, radius * 0.7, radius * 3.65);
        controls.minDistance = radius * 1.25;
        controls.maxDistance = radius * 7;
        controls.update();
        resize();
        setLoading(false);
      })
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => {
      repaint.current = null;
      abort.abort();
      observer.disconnect();
      controls.dispose();
      mat.dispose();
      geo?.dispose();
      renderer.dispose();
      canvas.remove();
      material.current = null;
    };
  }, [url]);
  useEffect(() => {
    if (material.current) {
      material.current.color.set(color);
      repaint.current?.();
    }
  }, [color]);
  return (
    <div className="b-view" ref={ref}>
      {error ? (
        <>
          <img src={poster} alt="" className="b-poster" />
          <span className="b-hint">{fallback}</span>
        </>
      ) : (
        <span className="b-hint">{loading ? "…" : hint}</span>
      )}
    </div>
  );
}

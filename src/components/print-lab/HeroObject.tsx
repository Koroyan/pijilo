"use client";
import { useEffect, useRef, useState } from "react";
import { Box } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { ShadowModel } from "@/lib/print-lab/shadow";
import { heroColors, heroGrid } from "@/lib/print-lab/hero-lamp";
import { baseTris, capTris, digitTris, panelTris, photoTris, trayTris, type Tris } from "@/lib/print-lab/hero-mesh";
import type { T } from "./shared";

/** The assembled silhouette lamp from its print geometry; the button pulls the parts apart. */
export default function HeroObject({ model, t, admin }: { model: ShadowModel; t: T; admin: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const show = useRef<(open: boolean) => void>(() => {});
  useEffect(() => {
    if (!host.current) return;
    const el = host.current;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return;
    }
    const g = heroGrid(model.lamp);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 1, 4000);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enablePan = false;
    orbit.minDistance = 120;
    orbit.maxDistance = 1400;
    const black = new THREE.MeshStandardMaterial({ color: 0x2b2c33, roughness: .72, side: THREE.DoubleSide });
    const white = new THREE.MeshStandardMaterial({ color: 0xf1eee6, roughness: .55 });
    const mesh = (tris: Tris, material: THREE.Material) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(tris.positions(), 3));
      geometry.computeVertexNormals();
      return new THREE.Mesh(geometry, material);
    };
    // Wall coordinates: z grows from the wall to the room. Seen with the wall behind.
    const group = new THREE.Group();
    const base = mesh(baseTris(model), black), tray = mesh(trayTris(model), black);
    // The number in white, or the picture in its three palette colours (the dark one is the floor).
    const colors = heroColors(model.lamp);
    const paints = colors.slice(1).map((c) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: .6 }));
    const digits = new THREE.Group();
    if (colors.length > 2) [1, 2, 3].forEach((rank) => digits.add(mesh(photoTris(model, rank), paints[rank - 1])));
    else digits.add(mesh(digitTris(model), white));
    const panels = [0, 1, 2, 3].map((f) => mesh(panelTris(model, f, true), black));
    const cap = mesh(capTris(model, true), colors.length > 2 ? paints[2] : white);
    const led = new THREE.Mesh(new THREE.SphereGeometry(model.lamp.led / 2, 20, 14), new THREE.MeshBasicMaterial({ color: 0xbfe0ff }));
    led.position.set(0, 0, g.L + model.lamp.led * .45);
    const parts = [tray, base, digits, ...panels, cap, led];
    for (const p of parts) group.add(p);
    group.position.z = -g.L / 2;
    scene.add(group);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(g.W * 3.2, g.H * 2.6), new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: .95 }));
    wall.position.z = -g.L / 2 - .5;
    const light = new THREE.PointLight(0xa8d4ff, 9000, g.L * 3.5);
    light.position.set(0, 0, g.L - 2 - g.L / 2);
    const key = new THREE.DirectionalLight(0xfff7ef, 2.4);
    key.position.set(-1, 2, 2);
    const fill = new THREE.DirectionalLight(0xe4efff, 1.4);
    fill.position.set(1.4, -.4, 1);
    scene.add(wall, light, new THREE.HemisphereLight(0xfff3e7, 0x6f6a70, 1.5), key, fill);
    el.appendChild(renderer.domElement);
    const render = () => renderer.render(scene, camera);
    orbit.addEventListener("change", render);
    show.current = (apart) => {
      const d = apart ? g.W * .3 : 0;
      [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([x, y], f) => panels[f].position.set(x * d, y * d, d * .5));
      cap.position.z = apart ? d * 1.3 : 0;
      led.position.z = g.L + model.lamp.led * .45 + (apart ? d * .65 : 0);
      digits.position.z = apart ? d * .35 : 0;
      tray.position.z = apart ? -d * .6 : 0;
      wall.visible = !apart;
      render();
    };
    show.current(open);
    const resize = new ResizeObserver(() => {
      const x = Math.max(el.clientWidth, 1), y = Math.max(1, el.clientHeight);
      renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
      renderer.setSize(x, y);
      camera.aspect = x / y;
      camera.updateProjectionMatrix();
      camera.position.set(.95, .55, 1.6).normalize().multiplyScalar(g.H * 3.3 / Math.min(1, x / y));
      orbit.target.set(0, 0, 0);
      orbit.update();
      render();
    });
    resize.observe(el);
    return () => {
      resize.disconnect();
      orbit.dispose();
      for (const p of [tray, base, ...panels, cap, led, wall, ...digits.children as THREE.Mesh[]]) p.geometry.dispose();
      black.dispose(); white.dispose(); for (const p of paints) p.dispose(); (led.material as THREE.Material).dispose(); (wall.material as THREE.Material).dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // Geometry is rebuilt only for a new model; the button moves the same parts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);
  return <>
    <div className="sl-view3d" ref={host} />
    {failed ? <p className="sl-message">{t("3D ხედი ამ მოწყობილობაზე მიუწვდომელია.", "3D unavailable on this device.", "3D недоступен на этом устройстве.")}</p>
      : admin && <button type="button" className="sl-parts" aria-pressed={open} onClick={() => { show.current(!open); setOpen(!open); }}><Box size={15} />{open ? t("აწყობა", "Assemble", "Собрать") : t("ნაწილების ნახვა", "Separate parts", "Показать детали")}</button>}
  </>;
}

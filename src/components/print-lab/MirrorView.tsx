"use client";
import { useEffect, useRef, useState } from "react";
import { Eye } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mirrorEye, mirrorPicks, type MirrorModel } from "@/lib/print-lab/mirror";
import { plateImage } from "./mirror-art";
import type { T } from "./shared";

// The mirror reflects the plate: each pixel follows the eye's ray off the cylinder down to the
// plate (or the table, or the room). Plate coordinates are (x, −z) here; the plate's top is y = 0.
const vertex = `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const fragment = `
uniform sampler2D plate;
uniform vec4 rect;
uniform vec3 table;
uniform vec3 room;
varying vec3 vWorld;
void main() {
  vec3 n = normalize(vec3(vWorld.x, 0.0, vWorld.z));
  vec3 r = reflect(normalize(vWorld - cameraPosition), n);
  vec3 c = mix(room, vec3(1.0), clamp(r.y, 0.0, 1.0) * .6);
  if (r.y < -1e-4) {
    vec3 h = vWorld - vWorld.y / r.y * r;
    vec2 uv = (vec2(h.x, -h.z) - rect.xy) / rect.zw;
    c = uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0 ? texture2D(plate, uv).rgb : table;
  }
  // Chrome: a little darker than what it shows, with the window's light running down it.
  float streak = pow(max(dot(r, normalize(vec3(-.45, .75, .5))), 0.0), 40.0);
  gl_FragColor = vec4(c * .9 + streak * .3, 1.0);
  #include <colorspace_fragment>
}`;

/** The plate on a table with its mirror standing in the socket, seen first from where the picture reads. */
export default function MirrorView({ model, t }: { model: MirrorModel; t: T }) {
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const paint = useRef<(m: MirrorModel) => void>(() => {});
  const home = useRef<() => void>(() => {});
  const size = model.spec.size;
  useEffect(() => {
    if (!host.current) return;
    const el = host.current, g = model;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return;
    }
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 5, 6000);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enablePan = false;
    orbit.minDistance = 160;
    orbit.maxDistance = 1300;
    orbit.maxPolarAngle = Math.PI * .47;
    // The plate: its top carries the picture, its sides the paper colour.
    const texture = new THREE.CanvasTexture(document.createElement("canvas"));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const side = new THREE.MeshStandardMaterial({ roughness: .8 });
    const top = new THREE.MeshStandardMaterial({ map: texture, roughness: .85 });
    const thick = g.slab + g.ink;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(g.W, thick, g.H), [side, side, top, side, side, side]);
    plate.position.set(g.x0 + g.W / 2, -thick / 2, -(g.y0 + g.H / 2));
    const ring = new THREE.Shape().absarc(0, 0, g.socketOuter, 0, Math.PI * 2, false);
    ring.holes.push(new THREE.Path().absarc(0, 0, g.socketInner, 0, Math.PI * 2, true));
    const socketGeometry = new THREE.ExtrudeGeometry(ring, { depth: g.socketHeight, bevelEnabled: false, curveSegments: 72 });
    socketGeometry.rotateX(-Math.PI / 2);
    const black = new THREE.MeshStandardMaterial({ color: 0x1d1d22, roughness: .6 });
    const socket = new THREE.Mesh(socketGeometry, black);
    const chrome = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment,
      uniforms: { plate: { value: texture }, rect: { value: new THREE.Vector4(g.x0, g.y0, g.W, g.H) }, table: { value: new THREE.Color(0xe6ddcf) }, room: { value: new THREE.Color(0xd8dade) } },
    });
    const mirror = new THREE.Mesh(new THREE.CylinderGeometry(g.r, g.r, g.mirrorHeight, 160, 1, true), chrome);
    mirror.position.y = g.mirrorHeight / 2;
    const capMaterial = new THREE.MeshStandardMaterial({ color: 0x8d9097, metalness: .6, roughness: .35 });
    const cap = new THREE.Mesh(new THREE.CircleGeometry(g.r, 72), capMaterial);
    cap.rotation.x = -Math.PI / 2;
    cap.position.y = g.mirrorHeight;
    // A soft shadow under the plate instead of a table top.
    const soft = document.createElement("canvas");
    soft.width = soft.height = 128;
    const s2 = soft.getContext("2d")!, gradient = s2.createRadialGradient(64, 64, 20, 64, 64, 64);
    gradient.addColorStop(0, "rgba(40,30,20,.28)");
    gradient.addColorStop(1, "rgba(40,30,20,0)");
    s2.fillStyle = gradient;
    s2.fillRect(0, 0, 128, 128);
    const shadowTexture = new THREE.CanvasTexture(soft);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(g.W * 1.35, g.H * 1.5), new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(plate.position.x, -thick - .2, plate.position.z);
    const key = new THREE.DirectionalLight(0xfffaf2, 1.1);
    key.position.set(-.6, 2, 1.2);
    scene.add(plate, socket, mirror, cap, shadow, key, new THREE.HemisphereLight(0xffffff, 0xa59c90, 2.1));
    el.appendChild(renderer.domElement);
    // A close-up from the eye in the corner: it keeps the portrait readable however the view turns.
    const inset = new THREE.PerspectiveCamera(20, 1, 5, 6000);
    const near = new THREE.Box3(new THREE.Vector3(-g.r, 0, -g.r), new THREE.Vector3(g.r, g.mirrorHeight, g.r));
    inset.position.set(0, mirrorEye.height, mirrorEye.distance);
    inset.lookAt(near.getCenter(new THREE.Vector3()));
    inset.updateMatrixWorld();
    let reach = 0;
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? near.max.x : near.min.x, i & 2 ? near.max.y : near.min.y, i & 4 ? near.max.z : near.min.z).applyMatrix4(inset.matrixWorldInverse);
      reach = Math.max(reach, Math.abs(p.x / p.z), Math.abs(p.y / p.z));
    }
    inset.fov = 2 * Math.atan(reach * 1.22) * 180 / Math.PI;
    inset.updateProjectionMatrix();
    const view = { w: 1, h: 1, side: 0, gap: 14 };
    const render = () => {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, view.w, view.h);
      renderer.setClearColor(0x000000, 0);
      renderer.render(scene, camera);
      if (!view.side) return;
      const x = view.w - view.side - view.gap, y = view.h - view.side - view.gap;
      renderer.setScissorTest(true);
      renderer.setScissor(x, y, view.side, view.side);
      renderer.setViewport(x, y, view.side, view.side);
      renderer.setClearColor(0xf7f1e7, 1);
      renderer.render(scene, inset);
      renderer.setScissorTest(false);
    };
    orbit.addEventListener("change", render);
    paint.current = (m) => {
      texture.image = plateImage(m);
      texture.needsUpdate = true;
      side.color.set(mirrorPicks(m.spec)[0]);
      render();
    };
    paint.current(model);
    // The eye the picture is drawn for: in front, about 40° above the table. The lens, not the
    // eye, is fitted to the screen, since the picture only reads from that spot.
    const box = new THREE.Box3().setFromObject(plate).union(new THREE.Box3().setFromObject(cap));
    const target = box.getCenter(new THREE.Vector3());
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    const fit = () => {
      camera.position.set(0, mirrorEye.height, mirrorEye.distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      let tan = 0;
      for (const c of corners) {
        const p = c.clone().applyMatrix4(camera.matrixWorldInverse);
        tan = Math.max(tan, Math.abs(p.y / p.z), Math.abs(p.x / p.z) / camera.aspect);
      }
      camera.fov = 2 * Math.atan(tan * 1.1) * 180 / Math.PI;
      camera.updateProjectionMatrix();
    };
    home.current = () => {
      fit();
      orbit.target.copy(target);
      orbit.update();
      render();
    };
    let first = true;
    const resize = new ResizeObserver(() => {
      const x = Math.max(el.clientWidth, 1), y = Math.max(1, el.clientHeight);
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(x, y);
      camera.aspect = x / y;
      view.w = x;
      view.h = y;
      view.gap = x < 500 ? 10 : 14;
      view.side = Math.min(x, y) >= 320 ? Math.round(Math.min(x, y) * .34) : 0;
      const f = frame.current;
      if (f) {
        f.hidden = !view.side;
        f.style.cssText = "top:" + view.gap + "px;right:" + view.gap + "px;width:" + view.side + "px;height:" + view.side + "px";
      }
      if (first) { first = false; home.current(); return; }
      // Keep where the user turned to; only the lens follows the new shape.
      const at = camera.position.clone(), q = camera.quaternion.clone();
      fit();
      camera.position.copy(at);
      camera.quaternion.copy(q);
      render();
    });
    resize.observe(el);
    return () => {
      resize.disconnect();
      orbit.dispose();
      for (const m of [plate, socket, mirror, cap, shadow]) m.geometry.dispose();
      for (const m of [side, top, black, chrome, capMaterial, shadow.material]) m.dispose();
      texture.dispose();
      shadowTexture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // The scene is rebuilt for a new size; colours and the picture only repaint the texture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);
  useEffect(() => { paint.current(model); }, [model]);
  return <>
    <div className="sl-view3d mr-view3d" ref={host} />
    <div className="mr-inset" ref={frame} hidden><span>{t("შენი თვალით", "Through your eyes", "Вашими глазами")}</span></div>
    {failed ? <p className="sl-message">{t("3D ხედი ამ მოწყობილობაზე მიუწვდომელია.", "3D unavailable on this device.", "3D недоступен на этом устройстве.")}</p>
      : <button type="button" className="sl-parts" onClick={() => home.current()}><Eye size={15} />{t("სწორი კუთხე", "Best angle", "Лучший ракурс")}</button>}
  </>;
}

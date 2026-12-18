"use client";
import { useEffect, useRef, useState } from "react";
import { Box } from "lucide-react";
import type { ShadowModel } from "@/lib/print-lab/shadow";
import { stencil, housing } from "@/lib/print-lab/shadow-mesh";
import { frontFrame, sidePanel, wallPlate } from "@/lib/print-lab/wall-mesh";
import { insertMeshes } from "@/lib/maker/album-relief";
import { frontGrid, frontHeights, frontPalettes, ledSpace } from "@/lib/print-lab/wall-front";
import { normals, back, lid, wallGrid } from "@/lib/print-lab/wall-lamp";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import * as THREE from "three";
import type { T } from "./shared";

export default function ShadowObject({ model, t, admin }: { model: ShadowModel; t: T; admin: boolean }) {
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
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(31, 1, 1, 2500);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enablePan = false;
    orbit.minDistance = 100;
    orbit.maxDistance = 1150;
    const loader = new STLLoader();
    const black = new THREE.MeshStandardMaterial({ color: 0x303138, roughness: .74 });
    const face = new THREE.MeshStandardMaterial({ color: 0x49454a, roughness: .65 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(model.lamp.led/2, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffce80 }));
    const wall = model.lamp.mount === "wall";
    if (wall) face.color.setHex(model.art ? 0x303138 : 0xeee2cd);
    const part = (bytes: Uint8Array, material: THREE.Material) =>
      new THREE.Mesh(loader.parse(bytes.buffer as ArrayBuffer),material);
    const shell = part(wall ? wallPlate(model,false) : housing(model),black);
    const panel = part(wall ? wallPlate(model,true) : stencil(model),face);
    const sides = wall ? normals.map(([x,y],i)=>{
      const mesh=part(sidePanel(model,i),black);
      mesh.setRotationFromMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(-y,x,0),new THREE.Vector3(0,0,1),new THREE.Vector3(x,y,0)
      ));
      scene.add(mesh);
      return mesh;
    }) : [];
    const { caseW: w, caseH: h, caseD: d } = model;
    const frame=model.art ? part(frontFrame(model),black) : null;
    if(frame)scene.add(frame);
    const grid=frontGrid(model.lamp);
    const art=model.art && model.lamp.front ? insertMeshes(grid,model.art,frontHeights).map(({filament,mesh})=>{
      const geo=new THREE.BufferGeometry();
      geo.setAttribute("position",new THREE.BufferAttribute(mesh.positions,3));
      geo.setIndex(new THREE.BufferAttribute(mesh.triangles,1));
      const tile=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:frontPalettes[model.lamp.front!.palette][filament-1],flatShading:true}));
      scene.add(tile);
      return tile;
    }):[];
    shell.position.set(-w/2, -h/2, -d/2);
    if (wall) lamp.position.set(0,0,model.lightY - d/2);
    else lamp.position.set(0, -model.h/2 + model.lightY, 4 - d/2);
    const light = new THREE.PointLight(0xffb467, 25000, d*2);
    light.position.copy(lamp.position);
    const key = new THREE.DirectionalLight(0xfff7ef, 2.7);
    key.position.set(-1,2,1);
    const fill = new THREE.DirectionalLight(0xe4efff, 2);
    fill.position.set(1, .5, -1);
    scene.add(shell, panel, lamp, light, new THREE.HemisphereLight(0xfff3e7, 0x797277, 1.65), key, fill);
    el.appendChild(renderer.domElement);
    const render = () => renderer.render(scene, camera);
    orbit.addEventListener("change", render);
    show.current = (expand) => {
      if (wall) {
        const offset = expand ? w*(frame ? .18 : .27) : 0;
        const radius = wallGrid(model.lamp).a + offset;
        shell.position.z = -d/2 - offset;
        panel.position.set(-w/2,-h/2,back+model.depth-d/2+offset);
        lamp.position.z = model.lightY-d/2+offset;
        const frontZ=panel.position.z+lid+offset*.72;
        frame?.position.set(-w/2,-h/2,frontZ);
        for(const piece of art) piece.position.set(-grid.width/2,-grid.height/2,frontZ+ledSpace+offset*.75);
        light.position.copy(lamp.position);
        sides.forEach((mesh,i)=>{
          const [x,y]=normals[i];
          mesh.position.set(x*radius + y*w/2, y*radius - x*w/2, back-d/2);
        });
      } else panel.position.set(-model.w/2,-model.h/2,d/2 - 2 + (expand ? d*.46 : 0));
      render();
    };
    show.current(open);
    const resize = new ResizeObserver(() => {
      const x = Math.max(el.clientWidth,1), y = Math.max(1,el.clientHeight);
      renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
      renderer.setSize(x,y);
      camera.aspect = x/y;
      camera.updateProjectionMatrix();
      camera.position.set(wall ? 1.25 : .84,wall ? .9 : .52,1.32).normalize().multiplyScalar((wall ? w*4.15 : d*3.45) / Math.min(1, x/y));
      orbit.target.set(0,0,d*.08);
      orbit.update();
      render();
    });
    resize.observe(el);
    return () => {
      resize.disconnect();
      orbit.dispose();
      for (const obj of [panel,shell,lamp,...sides]) obj.geometry.dispose();
      frame?.geometry.dispose();
      for (const piece of art) {piece.geometry.dispose();piece.material.dispose();}
      black.dispose(); face.dispose(); lamp.material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // Recreate geometry only for a new model. The button moves the same slide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);
  return <>
    <div className="sl-view3d" ref={host} />
    {failed ? <p className="sl-message">{t("3D ხედი ამ მოწყობილობაზე მიუწვდომელია.", "3D unavailable on this device.", "3D недоступен на этом устройстве.")}</p>
      : admin && <button type="button" className="sl-parts" aria-pressed={open} onClick={() => { show.current(!open); setOpen(!open); }}><Box size={15} />{open ? t("აწყობა","Assemble","Собрать") : t("ნაწილების ნახვა","Separate parts","Показать детали")}</button>}
  </>;
}

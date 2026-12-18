import { insertMeshes } from "./album-relief.ts";
import { albumPalettes, type AlbumSpec } from "./spec.ts";
import { topoStl } from "../print-lab/topo-solid.ts";

export function insertParts(s: Pick<AlbumSpec, "width" | "height">, ids: Uint8Array) {
  return insertMeshes(s, ids).map(({filament, mesh}) => ({
    filament, name: "PLA " + filament, stl: topoStl(mesh, "PIJILO / ALBUM / PLA " + filament),
  }));
}

export function insertPlates(s: AlbumSpec, tiles: { id: string; data: Uint8Array }[]) {
  // Keep the inserts together in reading order and leave the upper bed clear for purging.
  const cols = Math.min(Math.floor(205 / (s.width + 5)), 4);
  const batch = Math.min(8, cols * Math.floor(160 / (s.height + 5)));
  const projects = [];
  for (let start = 0; start < tiles.length; start += batch) {
    const group = tiles.slice(start, start + batch);
    const objects = group.map(({id,data},i) => {
      const parts = insertParts(s,data);
      return {
        name: id, parts, stl: parts[0].stl, filament: 1,
        x: ((i % cols) - (Math.min(group.length, cols)-1)/2) * (s.width+5),
        y: ((Math.ceil(group.length / cols)-1)/2 - Math.floor(i / cols)) * (s.height+5) - 18,
      };
    });
    projects.push({ title: "PIJILO Album " + group.map(t => t.id).join(" "), colors: [...albumPalettes[s.palette]],
      layer: 0.2, init: 0.2, changes: [], objects,
      settings: { sparse_infill_density: "100%", wall_generator: "arachne" } });
  }
  return projects;
}

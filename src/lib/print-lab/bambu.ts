import "server-only";
import { zip } from "@/lib/server/zip";
import template from "./bambu-p2s-paint.json";
import { paintRows, type PaintModel } from "./model";

/**
 * A filament painting as a Bambu Studio project for the Bambu Lab P2S (0.4 mm nozzle, PLA): the relief, the four
 * filaments in their colours, and the filament changes at the first layer of every colour. An STL keeps none of this,
 * which is why the plain STL opens in one colour. The project opens with every setting in place: Slice, and Preview
 * shows the colours; the AMS swaps the filaments by itself.
 *
 * Settings (bambu-p2s-paint.json): Bambu Studio's own P2S project settings grown to four filaments, with 100 % infill
 * (rectilinear), no ironing and no prime tower (a 200 mm panel leaves it no room; the P2S purges into its chute).
 * The first layer and the layer height follow the recipe. Checked by slicing with Bambu Studio 2.9's command line:
 * the G-code changes filament exactly at the recipe's layers.
 */

/** The P2S bed is 256 × 256 mm: the panel goes in the middle. */
const CENTRE = 128;
const VERSION = "02.09.02.62";
const NS =
  'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" ' +
  'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p"';
const round = (n: number) => +n.toFixed(4);
const xml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Binary STL (paintRelief) → the 3MF mesh: shared vertices, centred on the panel, z from the bed up. */
function meshXml(stl: Uint8Array, cx: number, cy: number) {
  const d = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const count = d.getUint32(80, true);
  const index = new Map<string, number>();
  const vertices: string[] = [];
  const triangles: string[] = new Array(count);
  const id = [0, 0, 0];
  for (let t = 0; t < count; t++) {
    for (let v = 0; v < 3; v++) {
      const o = 84 + t * 50 + 12 + v * 12;
      const x = d.getFloat32(o, true),
        y = d.getFloat32(o + 4, true),
        z = d.getFloat32(o + 8, true);
      const key = x + "," + y + "," + z;
      let k = index.get(key);
      if (k === undefined) {
        k = vertices.length;
        index.set(key, k);
        vertices.push(`<vertex x="${round(x - cx)}" y="${round(y - cy)}" z="${round(z)}"/>`);
      }
      id[v] = k;
    }
    triangles[t] = `<triangle v1="${id[0]}" v2="${id[1]}" v3="${id[2]}"/>`;
  }
  return `<vertices>\n${vertices.join("\n")}\n</vertices>\n<triangles>\n${triangles.join("\n")}\n</triangles>`;
}

/** XY bounds of a binary STL. */
function stlBounds(stl: Uint8Array) {
  const d = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const count = d.getUint32(80, true);
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let t = 0; t < count; t++)
    for (let v = 0; v < 3; v++) {
      const o = 84 + t * 50 + 12 + v * 12;
      const x = d.getFloat32(o, true),
        y = d.getFloat32(o + 4, true);
      b[0] = Math.min(b[0], x);
      b[1] = Math.min(b[1], y);
      b[2] = Math.max(b[2], x);
      b[3] = Math.max(b[3], y);
    }
  return { x0: b[0], y0: b[1], x1: b[2], y1: b[3] };
}

/**
 * One part of an object: a binary STL in the object's coordinates and its filament (1-based). A `modifier` prints
 * nothing itself: inside it the object prints with the part's `settings` (Bambu Studio's keys and string values,
 * lists comma-separated), e.g. another infill direction or speed. Modifiers keep the object's filament.
 */
export type BambuPart = { name: string; stl: Uint8Array; filament: number; modifier?: boolean; settings?: Record<string, string> };
/**
 * One printed object: a binary STL standing on z = 0, its filament (1-based), and where its centre goes relative to
 * the bed's centre. With `parts` the object is made of several solids, each in its own filament: Bambu Studio shows
 * the colours straight away (Prepare too) and the AMS changes filament only where two parts share a layer.
 */
export type BambuObject = { name: string; stl: Uint8Array; filament: number; x?: number; y?: number; plate?: number; parts?: BambuPart[]; settings?: Record<string, string> };
export type BambuJob = {
  title: string;
  objects: BambuObject[];
  /** Zero-based plate indices on objects, one name per plate. */
  plates?: string[];
  /** Filament colours (#RRGGBB): AMS slots 1…; four in the template, up to 16 with more AMS units. */
  colors: string[];
  layer: number;
  init: number;
  /** Filament changes: from the layer whose top is `top` up, print with `filament`. */
  changes: { top: number; filament: number }[];
  /** Process settings that differ from the template (strings, as Bambu Studio stores them). */
  settings?: Record<string, string>;
  /**
   * "colors": purge volumes per pair of colours, as Bambu Studio's "Auto-calculate" gives them (red → white needs
   * twice what white → red does). Otherwise every change purges the template's single volume.
   */
  flush?: "colors";
};

/**
 * Purge (mm³) from one filament colour to the next, with Bambu Studio's own estimate (FlushVolCalculator): a light
 * colour after a dark or saturated one needs much more than the other way round. `min` is the nozzle's volume
 * (110 mm³ on the P2S); the result stays within 60 + min … 800.
 */
export function flushVolume(from: string, to: string, min = 110) {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const hsv = ([r, g, b]: number[]) => {
    const max = Math.max(r, g, b),
      d = max - Math.min(r, g, b);
    let h = 0;
    if (d > 0) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, max > 0 ? d / max : 0, max];
  };
  const lum = ([r, g, b]: number[]) => r * 0.3 + g * 0.59 + b * 0.11;
  const a = rgb(from),
    b = rgb(to);
  const [h1, s1, v1] = hsv(a),
    [h2, s2, v2] = hsv(b);
  const rad = Math.PI / 180;
  const dx = Math.cos(h1 * rad) * s1 * v1 - Math.cos(h2 * rad) * s2 * v2,
    dy = Math.sin(h1 * rad) * s1 * v1 - Math.sin(h2 * rad) * s2 * v2;
  let hs = Math.min(1.2, Math.hypot(dx, dy));
  const l1 = lum(a),
    l2 = lum(b);
  let lumi: number;
  if (l2 >= l1) lumi = Math.pow(l2 - l1, 0.7) * 560;
  else {
    lumi = (l1 - l2) * 80;
    hs = Math.min(0.67 * v2 + 0.33 * v1, hs);
  }
  const hsFlush = 230 * hs;
  // The two differences as sides of a triangle with a 120° angle between them.
  const volume = Math.max(60, Math.sqrt(hsFlush * hsFlush + lumi * lumi - 2 * hsFlush * lumi * Math.cos(120 * rad)));
  return Math.min(800, Math.round(volume + min));
}

const hex8 = (n: number) => n.toString(16).padStart(8, "0");
/** Per-object or per-part settings, as Bambu Studio writes them into model_settings.config. */
const settingsXml = (settings: Record<string, string> | undefined, pad: string) =>
  Object.entries(settings ?? {}).map(([key, value]) => `${pad}<metadata key="${xml(key)}" value="${xml(value)}"/>\n`).join("");

/** Template keys that hold four values for another reason than four filaments (bed corners). */
const notPerFilament = new Set(["printable_area", "wrapping_exclude_area"]);
/**
 * The template's settings for `n` filaments: every per-filament list (four values in the template) grows by
 * repeating its first value, the slot indices count on, and the flush matrix fills with the template's volume.
 */
function forFilaments(settings: Record<string, unknown>, n: number) {
  if (n === 4) return settings;
  const out: Record<string, unknown> = { ...settings };
  for (const [key, value] of Object.entries(settings)) {
    if (!Array.isArray(value) || notPerFilament.has(key)) continue;
    if (key === "flush_volumes_matrix") {
      const flush = String(value[1] ?? "280");
      out[key] = Array.from({ length: n * n }, (_, i) => (Math.floor(i / n) === i % n ? "0" : flush));
    } else if (key === "flush_volumes_vector") out[key] = Array.from({ length: 2 * n }, () => String(value[0]));
    else if (key === "filament_self_index") out[key] = Array.from({ length: n }, (_, i) => String(i + 1));
    // One entry for the process, one per filament, one for the printer.
    else if ((key === "different_settings_to_system" || key === "inherits_group") && value.length === 6)
      out[key] = [value[0], ...Array.from({ length: n }, (_, i) => value[1 + Math.min(i, 3)]), value[5]];
    else if (value.length === 4) out[key] = Array.from({ length: n }, (_, i) => value[Math.min(i, 3)] ?? value[0]);
  }
  return out;
}

/**
 * A Bambu Studio project for the P2S: every object on one plate with its filament (or its coloured parts), the
 * filament colours and the filament changes by layer, with the template's settings. Opens ready to slice; the AMS
 * swaps the filaments.
 */
export function bambuProject(job: BambuJob): Buffer {
  const name = xml(job.title);
  const today = new Date().toISOString().slice(0, 10);
  const n = Math.min(16, Math.max(4, job.colors.length));
  const colors = job.colors.slice(0, n).map((c) => c.toUpperCase());
  while (colors.length < n) colors.push("#FFFFFF");
  const changes = job.changes.map((c) => `<layer top_z="${+c.top.toFixed(3)}" type="2" extruder="${c.filament}" color="${colors[c.filament - 1]}" extra="" gcode="tool_change"/>`);
  const settings = {
    ...forFilaments({ ...template, ...job.settings }, n),
    filament_colour: colors,
    layer_height: String(job.layer),
    initial_layer_print_height: String(job.init),
    ...(job.flush === "colors"
      ? {
          flush_volumes_matrix: colors.flatMap((from, i) =>
            colors.map((to, j) => (i === j ? "0" : String(flushVolume(from, to, Number((template as Record<string, unknown> & { nozzle_volume?: string[] }).nozzle_volume?.[0]) || 110)))),
          ),
        }
      : {}),
  };
  const plates=job.plates ?? [""];
  if (!plates.length || job.objects.some(o=>!Number.isInteger(o.plate ?? 0) || (o.plate ?? 0)<0 || (o.plate ?? 0)>=plates.length)) throw Error("plate");
  const across=Math.ceil(Math.sqrt(plates.length));
  const stride=2*CENTRE*1.2;
  // Ids: the meshes of an object first, then the object that groups them.
  let next = 1;
  const objects = job.objects.map((o, i) => {
    const k = i + 1;
    const plate=o.plate ?? 0;
    const originX=plate%across*stride, originY=-Math.floor(plate/across)*stride;
    const list = o.parts?.length ? o.parts : [{ name: o.name, stl: o.stl, filament: o.filament }];
    const b = list.map((p) => stlBounds(p.stl));
    const cx = (Math.min(...b.map((v) => v.x0)) + Math.max(...b.map((v) => v.x1))) / 2,
      cy = (Math.min(...b.map((v) => v.y0)) + Math.max(...b.map((v) => v.y1))) / 2;
    const parts = list.map((p: BambuPart) => ({ ...p, id: next++, xml: meshXml(p.stl, cx, cy), label: xml(p.name) }));
    return {
      ...o,
      k,
      parts,
      top: next++,
      place: `1 0 0 0 1 0 0 0 1 ${round(originX + CENTRE + (o.x ?? 0))} ${round(originY + CENTRE + (o.y ?? 0))} 0`,
      label: xml(o.name),
    };
  });
  const files: Record<string, string> = {
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n' +
      ' <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n' +
      ' <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n' +
      ' <Default Extension="png" ContentType="image/png"/>\n <Default Extension="gcode" ContentType="text/x.gcode"/>\n</Types>\n',
    "_rels/.rels":
      '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
      ' <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>\n',
    "3D/3dmodel.model":
      `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" ${NS}>\n` +
      ` <metadata name="Application">BambuStudio-${VERSION}</metadata>\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n` +
      ` <metadata name="CreationDate">${today}</metadata>\n <metadata name="ModificationDate">${today}</metadata>\n <metadata name="Title">${name}</metadata>\n` +
      " <resources>\n" +
      objects
        .map(
          (o) =>
            `  <object id="${o.top}" p:UUID="${hex8(o.top)}-61cb-4c03-9d28-80fed5dfa1dc" type="model">\n   <components>\n` +
            o.parts
              .map(
                (p) =>
                  `    <component p:path="/3D/Objects/object_${o.k}.model" objectid="${p.id}" p:UUID="${hex8(p.id * 65536)}-b206-40ff-9872-83e8017abed1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>\n`,
              )
              .join("") +
            "   </components>\n  </object>\n",
        )
        .join("") +
      ' </resources>\n <build p:UUID="2c7c17d8-22b5-4d84-8835-1976022ea369">\n' +
      objects.map((o) => `  <item objectid="${o.top}" p:UUID="${hex8(o.k * 2)}-b1ec-4553-aec9-835e5b724bb4" transform="${o.place}" printable="1"/>\n`).join("") +
      " </build>\n</model>\n",
    "3D/_rels/3dmodel.model.rels":
      '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
      objects.map((o) => ` <Relationship Target="/3D/Objects/object_${o.k}.model" Id="rel-${o.k}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n`).join("") +
      "</Relationships>\n",
    ...Object.fromEntries(
      objects.map((o) => [
        `3D/Objects/object_${o.k}.model`,
        `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" ${NS}>\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n <resources>\n` +
          o.parts
            .map((p) => `  <object id="${p.id}" p:UUID="${hex8(p.id * 65536)}-81cb-4c03-9d28-80fed5dfa1dc" type="model">\n   <mesh>\n${p.xml}\n   </mesh>\n  </object>\n`)
            .join("") +
          " </resources>\n <build/>\n</model>\n",
      ]),
    ),
    "Metadata/model_settings.config":
      '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n' +
      objects
        .map(
          (o) =>
            `  <object id="${o.top}">\n    <metadata key="name" value="${o.label}"/>\n    <metadata key="extruder" value="${o.parts[0].filament}"/>\n` +
            settingsXml(o.settings, "    ") +
            o.parts
              .map(
                (p) =>
                  `    <part id="${p.id}" subtype="${p.modifier ? "modifier_part" : "normal_part"}">\n      <metadata key="name" value="${p.label}"/>\n` +
                  '      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>\n' +
                  (p.modifier ? "" : `      <metadata key="extruder" value="${p.filament}"/>\n`) +
                  settingsXml(p.settings, "      ") +
                  '      <mesh_stat edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>\n    </part>\n',
              )
              .join("") +
            "  </object>\n",
        )
        .join("") +
      plates.map((title,index)=>
      `  <plate>\n    <metadata key="plater_id" value="${index+1}"/>\n    <metadata key="plater_name" value="${xml(title)}"/>\n    <metadata key="locked" value="false"/>\n` +
      '    <metadata key="filament_map_mode" value="Auto For Flush"/>\n' +
      `    <metadata key="filament_maps" value="${Array(n).fill(1).join(" ")}"/>\n` +
      objects.filter(o=>(o.plate ?? 0)===index)
        .map(
          (o) =>
            `    <model_instance>\n      <metadata key="object_id" value="${o.top}"/>\n      <metadata key="instance_id" value="0"/>\n      <metadata key="identify_id" value="${99 + o.k}"/>\n    </model_instance>\n`,
        )
        .join("") +
      "  </plate>\n").join("") +
      "  <assemble>\n" +
      objects.map((o) => `   <assemble_item object_id="${o.top}" instance_id="0" transform="${o.place}" offset="0 0 0" />\n`).join("") +
      "  </assemble>\n</config>\n",
    "Metadata/custom_gcode_per_layer.xml":
      '<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n<plate>\n<plate_info id="1"/>\n' +
      changes.map((c) => c + "\n").join("") +
      '<mode value="MultiAsSingle"/>\n</plate>\n</custom_gcodes_per_layer>\n',
    "Metadata/project_settings.config": JSON.stringify(settings, null, 4),
  };
  return zip(Object.entries(files).map(([file, s]) => ({ name: file, data: Buffer.from(s, "utf8") })));
}

/** Painting.3mf for the ZIP. `stl` is the same relief as Painting.stl. */
export function paintProject(g: PaintModel, stl: Uint8Array, title: string): Buffer {
  const { r } = g;
  // A filament change before the first layer of every colour after the first: "top" is the top of that layer.
  const changes = paintRows(g)
    .slice(1)
    .map((row) => ({ top: r.init + (row.first - 1) * r.step, filament: row.n }));
  return bambuProject({
    title,
    objects: [{ name: title, stl, filament: 1 }],
    colors: r.colors,
    layer: r.step,
    init: r.init,
    changes,
    // A relief map is a solid terrain, not a translucent picture: light infill is enough.
    ...(g.map && { settings: { sparse_infill_density: "15%", sparse_infill_pattern: "grid" } }),
  });
}

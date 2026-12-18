import "server-only";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { getDelivery } from "@/lib/server/settings";
import { uploadsDir } from "@/lib/server/db";
import { adminConfigured } from "@/lib/admin/auth";
import { zip } from "@/lib/server/zip";
import { bambuProject } from "@/lib/print-lab/bambu";
import {
  amsSlots,
  cityFilaments,
  cityLooks,
  cityPriceKeys,
  partLayer,
  frameSize,
  layerNames,
  cityLayers,
  type CityLayer,
  type CitySpec,
} from "./spec";

const exec = promisify(execFile);
export const folder = (reference: string) => join(/* turbopackIgnore: true */ uploadsDir, "city-map", reference);

/** Prices in GEL from CITYMAP_PRICE_<size>_<colours> (e.g. CITYMAP_PRICE_150_4). Blank means "on request". */
export function settings() {
  const prices: Record<string, number | null> = {};
  for (const key of cityPriceKeys) {
    const value = Number(process.env["CITYMAP_PRICE_" + key.replace("-", "_")] || NaN);
    prices[key] = Number.isFinite(value) && value >= 0.01 && value <= 99999 ? Math.round(value * 100) / 100 : null;
  }
  return { prices, delivery: getDelivery(), open: adminConfigured() };
}

export type CityFacts = { size: [number, number, number]; swaps: number; layers: number; relief: number; buildings: number; warnings: string[] };
type Built = { parts: { name: string; layer: CityLayer; stl: Buffer; triangles: number }[]; facts: CityFacts };

export class CityBuildError extends Error {}

// Builds run one at a time (each is a short Node process with its own WebAssembly heap).
let queue: Promise<unknown> = Promise.resolve();

/** The print solids, built in scripts/city-build.mjs from the order's spec and plan (the same code as the preview). */
export function buildCity(spec: CitySpec, plan: Buffer): Promise<Built> {
  const job = queue.then(async () => {
    const dir = join(tmpdir(), "pijilo-city-" + randomBytes(8).toString("hex"));
    try {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "spec.json"), JSON.stringify(spec));
      await writeFile(join(dir, "plan.json"), plan);
      let out = "";
      try {
        out = (
          await exec(
            process.execPath,
            [
              "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
              "--disable-warning=ExperimentalWarning",
              "--max-old-space-size=3072",
              join(/* turbopackIgnore: true */ process.cwd(), "scripts", "city-build.mjs"),
              dir,
            ],
            {
              cwd: process.cwd(),
              timeout: 240000,
              maxBuffer: 1024 * 1024,
              env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
            },
          )
        ).stdout;
      } catch (e) {
        out = String((e as { stdout?: string }).stdout ?? "");
      }
      const result = JSON.parse(out.trim().split("\n").at(-1) || "{}") as { ok?: boolean; error?: string };
      if (!result.ok) throw new CityBuildError(result.error ?? "geometry");
      const model = JSON.parse(await readFile(join(dir, "model.json"), "utf8")) as CityFacts & {
        parts: { file: string; name: string; layer: CityLayer; triangles: number }[];
      };
      const parts = await Promise.all(model.parts.map(async (p) => ({ name: p.name, layer: p.layer, triangles: p.triangles, stl: await readFile(join(dir, p.file)) })));
      const { size, swaps, layers, relief, buildings, warnings } = model;
      return { parts, facts: { size, swaps, layers, relief, buildings, warnings } };
    } catch (e) {
      throw e instanceof CityBuildError ? e : new CityBuildError("geometry");
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });
  queue = job.catch(() => {});
  return job;
}

const text = (s: string) => Buffer.from("﻿" + s, "utf8");
const shapeKa: Record<CitySpec["shape"], string> = { square: "კვადრატი", rect: "მართკუთხედი", circle: "წრე", hexagon: "ექვსკუთხედი", heart: "გული", boundary: "ადგილის საზღვარი", draw: "დახატული კონტური" };
const reliefKa = (mm: number) => (mm ? mm + " მმ რელიეფი" : "ბრტყელი");

/** "1 · თეთრი #F4F3EF — შენობები, ჩარჩო" for every AMS slot. */
export function slotLines(spec: CitySpec) {
  return amsSlots(spec.colors).map((f, i) => {
    const used = cityLayers.filter((l) => spec.colors[l] === f).map((l) => layerNames[l].ka);
    return `${i + 1} · ${cityFilaments[f].ka} ${cityFilaments[f].hex} — ${used.join(", ")}`;
  });
}

/** Lines for the admin page and Telegram. */
export function describeCity(spec: CitySpec) {
  const { w, h } = frameSize(spec);
  const look = spec.look === "custom" ? "საკუთარი ფერები" : cityLooks[spec.look].ka;
  return {
    title: "3D ქალაქის რუკა",
    variant: `${w} × ${h} მმ · ${shapeKa[spec.shape]} · ${spec.ams} ფერი AMS`,
    details: [
      (spec.place ? spec.place + " · " : "") + spec.lat.toFixed(5) + ", " + spec.lon.toFixed(5) + " · " + (spec.span / 1000).toFixed(2) + " კმ",
      "https://www.google.com/maps/@" + spec.lat + "," + spec.lon + ",16z",
      `სტილი: ${look} · ${reliefKa(spec.relief)} · შენობები ×${spec.heights} · გზები: ${{ main: "მთავარი", all: "ყველა", paths: "ბილიკებითაც" }[spec.roads]}`,
      ...slotLines(spec).map((l) => "AMS " + l),
      ...spec.markers.map((m) => `${{ heart: "❤", pin: "📍", star: "★" }[m.icon]} ${m.lat}, ${m.lon} · https://www.google.com/maps?q=${m.lat},${m.lon}`),
      ...(spec.title || spec.subtitle ? ["წარწერა: " + [spec.title, spec.subtitle].filter(Boolean).join(" / ")] : []),
    ],
  };
}

function note(spec: CitySpec, facts: CityFacts, files: string[], reference: string) {
  const about = describeCity(spec);
  const grams = Math.round(facts.swaps * 0.35);
  return [
    "PIJILO · 3D ქალაქის რუკა" + (reference ? " · " + reference : ""),
    "",
    about.variant,
    ...about.details,
    "",
    `ზომა: ${facts.size.join(" × ")} მმ · ${facts.layers} ფენა 0.2 მმ-ით · ${facts.buildings} შენობა${facts.relief ? " · რელიეფი " + facts.relief + " მმ" : ""}`,
    `ფილამენტის ცვლა: ~${facts.swaps} (AMS ავტომატურად) · გამორეცხვა ~${grams} გ`,
    "",
    "როგორ დავბეჭდოთ (Bambu Lab P2S, 0.4 მმ საქშენი, PLA):",
    "1. გახსენი City-Map.3mf Bambu Studio-ში. ერთი ობიექტია, თითო ფენა ცალკე ნაწილია თავისი ფილამენტით.",
    `2. AMS-ში ჩადე ფილამენტები ამ რიგით (სლოტი = ფილამენტის ნომერი):`,
    ...slotLines(spec).map((l) => "   " + l),
    spec.ams === 8 || amsSlots(spec.colors).length > 4
      ? "   8 ფერისთვის საჭიროა ორი AMS (სლოტები 1–4 და 5–8)."
      : "   ყველა ფერი ერთ AMS-ში ეტევა: ბეჭდვისას ხელით ფილამენტის შეცვლა საჭირო არ არის.",
    "3. Slice → Preview: შეამოწმე, რომ შენობების ფერი ემთხვევა არჩეულს, გზები, წყალი და პარკები კი მიწაზე თხელ ფენად დევს.",
    "4. ფენა 0.2 მმ, პირველი ფენა 0.2 მმ, შევსება 15%. ფერის ცვლის ნარჩენი ობიექტის შევსებაში იწმინდება (Flush into infill).",
    "",
    "როგორ არის აწყობილი (ქვემოდან ზემოთ):",
    "  0 – 2.0 მმ: ჩარჩო (ერთი ფერი, ცვლის გარეშე)",
    "  2.0 მმ – მიწა: რელიეფის ფერი",
    "  მიწის ბოლო 0.6 მმ: წყალი (0.4 მმ-ით ჩაღრმავებული), ქვიშა, პარკები (+0.2), გზები (+0.4)",
    "  ზემოთ: მხოლოდ შენობები და ნიშნები",
    "",
    "ფაილები:",
    ...files.map((f) => "  " + f),
    "",
    "რუკის მონაცემები: © OpenStreetMap contributors (ODbL), Overture Maps Foundation (ODbL), OpenMapTiles / OpenFreeMap. რელიეფი: Terrain Tiles (AWS Open Data).",
  ].join("\r\n");
}

/** Everything the printer needs, as one ZIP: the Bambu project, one STL per layer, the preview and the instructions. */
export async function cityFiles(spec: CitySpec, plan: Buffer, reference = "", preview?: Buffer | null) {
  const built = await buildCity(spec, plan);
  const slots = amsSlots(spec.colors);
  const title = "PIJILO City Map" + (reference ? " " + reference : "");
  const parts = built.parts.map((p) => ({ ...p, filament: slots.indexOf(spec.colors[partLayer(p, spec.colors)]) + 1 }));
  const files = parts.map((p, i) => "STL/" + String(i + 1).padStart(2, "0") + "-" + p.name.replace(/[^\w]+/g, "-") + "-AMS" + p.filament + ".stl");
  const project = bambuProject({
    title,
    objects: [{ name: title, stl: parts[0].stl, filament: parts[0].filament, parts: parts.map((p) => ({ name: p.name, stl: p.stl, filament: p.filament })) }],
    colors: slots.map((f) => cityFilaments[f].hex),
    layer: 0.2,
    init: 0.2,
    changes: [],
    settings: { sparse_infill_density: "15%", sparse_infill_pattern: "grid", flush_into_infill: "1" },
    // Purge by colour pair to keep pale buildings clean above darker surfaces.
    flush: "colors",
  });
  const { w, h } = frameSize(spec);
  const name = "PIJILO-" + (reference ? reference + "-" : "") + "City-Map-" + w + "x" + h + "-" + slots.length + "colors.zip";
  return {
    name,
    facts: built.facts,
    data: zip([
      { name: "City-Map.3mf", data: project },
      ...parts.map((p, i) => ({ name: files[i], data: p.stl })),
      ...(preview ? [{ name: "Preview.jpg", data: preview }] : []),
      { name: "PIJILO-KA.txt", data: text(note(spec, built.facts, ["City-Map.3mf", ...files], reference)) },
    ]),
  };
}

export const zipHeaders = (name: string, size: number) => ({
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
  "Content-Type": "application/zip",
  "Content-Length": String(size),
  "Content-Disposition": 'attachment; filename="' + name.replace(/[^\w.-]/g, "_") + '"',
});

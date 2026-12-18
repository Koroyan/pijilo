import type { Locale } from "@/i18n/config";
export const angles = ["front", "back", "left", "right"] as const;
export const heights = [15, 20, 25] as const;
export type Angle = (typeof angles)[number];
export type Height = (typeof heights)[number];
export const isHeight = (n: number): n is Height => heights.some((h) => h === n);
// Older drafts predate the size picker.
export type Subject = "person" | "pet";
// Drafts made before pets existed have no subject: they are people.
export type Design = { initialCm?: Height; locale: Locale; count: 1 | 2; comment: string; angles: Angle[]; subject?: Subject };
export type Prices = Record<Height, number | null>;
export type Sheet = { cm: Height; state: "queued" | "running" | "ready" | "failed"; problem: string | null };
export type Project = {
  id: string;
  spec: Design;
  sheets: Sheet[];
  prices: Prices;
  selected: Height | null;
  reference: string | null;
  manual: boolean;
};
export type Settings = { prices: Record<1 | 2, Prices>; delivery: { tbilisi: number; regions: number }; enabled: boolean; open: boolean };
export const busy = (sheet: Sheet) => sheet.state === "running" || sheet.state === "queued";
export const filename = (cm: Height) => "PIJILO-" + cm + "cm.png";
export const original = (angle: Angle) => angle + ".jpg";

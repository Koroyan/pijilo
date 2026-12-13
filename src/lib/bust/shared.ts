export const views = ["front", "left", "back", "right"] as const;
export const bases = ["classic", "block", "heart"] as const;
export const colors = {
  ivory: "#e6d7bd",
  white: "#fafafa",
  bronze: "#a36c44",
  black: "#363638",
  silver: "#a3a8ab",
  gold: "#cb9e46",
} as const;
export const heights = [100, 120, 150] as const;
export type Filament = keyof typeof colors;
export type Base = (typeof bases)[number];
export type Spec = {
  count: 1 | 2;
  height: number;
  base: Base;
  inscription: string;
  instructions: string;
  color: Filament;
  photos: number[];
  consentAt: number;
  automatic: boolean;
  turns: number[];
  locale: "ka" | "ru" | "en";
};
export type Stage = "manual" | "views" | "proof" | "model" | "assemble" | "ready" | "failed";
export type Job = {
  id: string;
  spec: Spec;
  stage: Stage;
  completed: number;
  models: number;
  problem: string | null;
  reference: string | null;
  mm: number[] | null;
  price: number | null;
};
export type Config = {
  enabled: boolean;
  prices: Record<string, number | null>;
  delivery: { tbilisi: number; regions: number };
};
export const namePattern = /^[ა-ჰA-Za-zА-Яа-яЁё0-9 &.,'!+()-]{0,18}$/u;
export function active(stage: Stage) {
  return ["views", "model", "assemble"].includes(stage);
}

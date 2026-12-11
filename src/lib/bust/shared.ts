export const views = ["front", "left", "back", "right"] as const;
/**
 * The customer's photos, one per angle. Only the front is required. "left" is the subject's left
 * profile (nose pointing to the image's left), matching the generated "left" view.
 */
export const slots = ["front", "left", "right", "back", "top"] as const;
export type Slot = (typeof slots)[number];
/**
 * Stand templates. "museum" is the classical marble-bust look: the chest tapers into a tall turned
 * socle on a round stepped base (and needs no print supports under the shoulders).
 */
export const bases = ["museum", "classic", "block", "heart"] as const;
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
  /** The angle of each reference photo, in file order (`0-ref-0.jpg` …). Absent on older jobs. */
  slots?: Slot[];
  consentAt: number;
  automatic: boolean;
  /**
   * The image model draws the pedestal (socle) as part of the sculpture; the mesh step only adds the
   * plinth and the inscription. Absent on older jobs, which get a geometric socle instead.
   */
  sculpted?: boolean;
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
  /** Milliseconds since the current step started (server clock), for progress estimates. */
  elapsed: number;
  /** Tripo's own 0–100 progress while the model is being built, when known. */
  remote: number | null;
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

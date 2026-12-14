export const sizes = [100, 150, 200, 250] as const;
export type PopSpec = {
  count: 1 | 2;
  height: number;
  instructions: string;
  inscription: string;
  locale: "ka" | "en" | "ru";
  photos: number;
};
export type PopJob = {
  id: string;
  spec: PopSpec;
  stage: "queued" | "running" | "ready" | "failed" | "manual";
  price: number | null;
  reference: string | null;
  problem: string | null;
};
export type PopConfig = {
  enabled: boolean;
  prices: Record<string, number | null>;
  delivery: { tbilisi: number; regions: number };
};
export const photoName = (n: number) => "photo-" + (n + 1) + ".jpg";
export const pending = (stage: PopJob["stage"]) => stage === "queued" || stage === "running";

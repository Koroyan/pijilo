import type { Spec } from "@/lib/lithophane/engine";

export function Shape({ style }: { style: Spec["style"] }) {
  const face = {
    globe: "M20 2a15 15 0 1 1 0 30 15 15 0 1 1 0-30",
    flat: "M6 5 33 9V35L6 31Z",
    arc: "M4 8Q20 16 36 8V32Q20 40 4 32Z",
    lantern: "M7 8C7 15 33 15 33 8V31C33 39 7 39 7 31Z",
  }[style];
  const top = {
    globe: "M11 29H29V32L33 33V37Q20 40 7 37V33L11 32Z",
    flat: "M6 5L10 3 37 7 33 9M37 7V33L33 35",
    arc: "M4 8Q20 -1 36 8",
    lantern: "M7 8C7 1 33 1 33 8",
  }[style];
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" aria-hidden>
      <path d={top} fill="#ead8bb" />
      <path d={face} fill="#fff5e0" />
      <circle cx="15" cy="18" r="2.6" fill="#e8b370" strokeWidth="1" />
      <path d="m10 28 5-4 4 3 6-7 5 7" strokeLinecap="round" />
    </svg>
  );
}
export function Range({
  name,
  title,
  min,
  max,
  value,
  onChange,
  unit = "",
}: {
  name: string;
  title: string;
  min: number;
  max: number;
  value: number;
  onChange: (n: number) => void;
  unit?: string;
}) {
  return (
    <label className="lt-range">
      {title}
      <input name={name} type="range" min={min} max={max} value={value} onChange={(e) => onChange(e.currentTarget.valueAsNumber)} />
      <output>
        {value}
        {unit}
      </output>
    </label>
  );
}

import { Sparkle, TriHearts } from "./art";

/** Slow, quiet ribbon of gifting occasions between the hero and the gallery. */
export function Marquee({ items }: { items: string[] }) {
  const row = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center">
      {items.map((item, i) => (
        <li key={item} className="flex items-center">
          <span className="whitespace-nowrap px-6 font-display text-[1.65rem] italic text-cocoa [:lang(ka)_&]:text-lg [:lang(ka)_&]:not-italic [:lang(ka)_&]:font-semibold sm:px-9 sm:text-[2.1rem] sm:[:lang(ka)_&]:text-[1.35rem]">
            {item}
          </span>
          {i % 2 === 0 ? <TriHearts size="size-2" /> : <Sparkle className="size-3.5 text-apricot" />}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="marquee relative overflow-hidden border-y border-cocoa/10 bg-cream/60 py-4 sm:py-5">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-ivory to-transparent sm:w-24" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-ivory to-transparent sm:w-24" />
      <div className="marquee-track flex w-max">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}

"use client";

import { ArrowUpRight, Expand } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { m } from "motion/react";
import { activeSocials } from "@/config/site";
import { Heart } from "./art";
import { Lightbox, type LightboxItem } from "./Lightbox";

export type GalleryTile = LightboxItem & {
  id: string;
  ratio: string;
  column: 1 | 2 | 3;
  /** Pre-rendered photo or placeholder (server-rendered). */
  media: ReactNode;
};

type GalleryLabels = {
  open: string;
  swipe: string;
  moreTitle: string;
  moreText: string;
  lightbox: { label: string; close: string; prev: string; next: string; counter: string };
  social: Record<string, string>;
};

export function Gallery({ tiles, labels }: { tiles: GalleryTile[]; labels: GalleryLabels }) {
  const [active, setActive] = useState<number | null>(null);

  const open = (index: number) => setActive(index);
  const columns = [1, 2, 3] as const;

  return (
    <>
      {/* ── Mobile: swipeable carousel ── */}
      <MobileCarousel tiles={tiles} labels={labels} onOpen={open} />

      {/* ── Tablet & desktop: editorial staggered columns ── */}
      <div className="hidden gap-6 md:flex lg:gap-8">
        {columns.map((col) => (
          <div
            key={col}
            className={`flex flex-col gap-10 lg:gap-14 ${
              col === 1 ? "w-[41.5%]" : col === 2 ? "w-[33.5%] pt-24 lg:pt-32" : "w-[25%] pt-10 lg:pt-14"
            }`}
          >
            {tiles.map((tile, index) =>
              tile.column === col ? (
                <m.div
                  key={tile.id}
                  initial={{ opacity: 0, y: 34 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 1.1, delay: (col - 1) * 0.08, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Tile tile={tile} openLabel={labels.open} onOpen={() => open(index)} ratio={tile.ratio} />
                </m.div>
              ) : null,
            )}
            {col === 3 && <MoreCard labels={labels} />}
          </div>
        ))}
      </div>

      <Lightbox items={tiles} index={active} onChange={setActive} labels={labels.lightbox} />
    </>
  );
}

function Tile({
  tile,
  onOpen,
  openLabel,
  ratio,
}: {
  tile: GalleryTile;
  onOpen: () => void;
  openLabel: string;
  ratio: string;
}) {
  return (
    <figure className="group">
      <button
        type="button"
        onClick={onOpen}
        aria-label={openLabel.replace("{title}", tile.title)}
        className="relative block w-full overflow-hidden rounded-[1.75rem] bg-cream shadow-soft ring-1 ring-cocoa/[0.06] transition-shadow duration-700 ease-soft hover:shadow-lift"
        style={{ aspectRatio: ratio }}
      >
        <div className="absolute inset-0 transition-transform duration-[1.4s] ease-soft group-hover:scale-[1.04]">{tile.media}</div>
        <span className="absolute right-3 top-3 grid size-10 place-items-center rounded-full bg-paper/80 text-espresso opacity-0 backdrop-blur transition-all duration-500 ease-soft group-hover:opacity-100 group-focus-visible:opacity-100">
          <Expand className="size-4" strokeWidth={1.7} />
        </span>
      </button>
      <figcaption className="mt-4 px-1">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-cocoa/75 [:lang(ka)_&]:normal-case [:lang(ka)_&]:tracking-[0.02em] [:lang(ka)_&]:text-xs">
          {tile.category}
        </span>
        <span className="mt-1 block font-display text-[1.35rem] font-medium leading-snug text-espresso [:lang(ka)_&]:text-[1.05rem] [:lang(ka)_&]:font-semibold">
          {tile.title}
        </span>
      </figcaption>
    </figure>
  );
}

function MoreCard({ labels, compact = false }: { labels: GalleryLabels; compact?: boolean }) {
  return (
    <div
      className={`grain relative flex flex-col justify-between overflow-hidden rounded-[1.75rem] bg-blush/70 p-6 ${
        compact ? "h-full" : "min-h-[19rem] lg:p-7"
      }`}
    >
      <Heart className="size-4 text-rose-deep/70" />
      <div>
        <p className="font-display text-[1.6rem] font-medium leading-tight text-espresso [:lang(ka)_&]:text-lg [:lang(ka)_&]:font-semibold">
          {labels.moreTitle}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-cocoa">{labels.moreText}</p>
        <ul className="mt-5 flex flex-col gap-1">
          {activeSocials.map(({ key, href }) => (
            <li key={key}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="group/link flex min-h-11 items-center justify-between border-b border-cocoa/15 text-sm font-semibold text-espresso"
              >
                {labels.social[key]}
                <ArrowUpRight className="size-4 transition-transform duration-500 ease-soft group-hover/link:-translate-y-0.5 group-hover/link:translate-x-0.5" strokeWidth={1.8} />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function MobileCarousel({
  tiles,
  labels,
  onOpen,
}: {
  tiles: GalleryTile[];
  labels: GalleryLabels;
  onOpen: (i: number) => void;
}) {
  const track = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const count = tiles.length + 1;

  const onScroll = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const first = el.children[0] as HTMLElement | undefined;
    if (!first) return;
    const step = first.offsetWidth + 14;
    setCurrent(Math.min(count - 1, Math.round(el.scrollLeft / step)));
  }, [count]);

  useEffect(() => {
    const el = track.current;
    el?.addEventListener("scroll", onScroll, { passive: true });
    return () => el?.removeEventListener("scroll", onScroll);
  }, [onScroll]);

  return (
    <div className="md:hidden">
      <ul
        ref={track}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3.5 overflow-x-auto scroll-px-4 px-4 pb-2"
      >
        {tiles.map((tile, index) => (
          <li key={tile.id} className="w-[78%] max-w-[330px] shrink-0 snap-start">
            <Tile tile={tile} openLabel={labels.open} onOpen={() => onOpen(index)} ratio="4 / 5" />
          </li>
        ))}
        <li className="w-[78%] max-w-[330px] shrink-0 snap-start">
          <div className="aspect-[4/5]">
            <MoreCard labels={labels} compact />
          </div>
        </li>
      </ul>
      <div className="mt-5 flex items-center justify-between" aria-hidden="true">
        <div className="flex items-center gap-1.5">
          {Array.from({ length: count }).map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all duration-500 ease-soft ${i === current ? "w-6 bg-cocoa" : "w-1.5 bg-cocoa/25"}`}
            />
          ))}
        </div>
        <span className="flex items-center gap-2 text-xs font-semibold tracking-[0.08em] text-cocoa/70">
          {labels.swipe}
          <svg width="26" height="8" viewBox="0 0 26 8" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
            <path d="M1 4h23m-3-3 3 3-3 3" />
          </svg>
        </span>
      </div>
    </div>
  );
}

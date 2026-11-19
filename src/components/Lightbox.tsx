"use client";

import Image from "next/image";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, type ReactNode, type TouchEvent } from "react";

export type LightboxItem = {
  src: string | null;
  alt: string;
  title: string;
  category: string;
  media: ReactNode;
};

type Labels = { label: string; close: string; prev: string; next: string; counter: string };

/** Accessible image viewer built on the native <dialog> (focus trap, Esc, inert page). */
export function Lightbox({
  items,
  index,
  onChange,
  labels,
}: {
  items: LightboxItem[];
  index: number | null;
  onChange: (index: number | null) => void;
  labels: Labels;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const touchX = useRef<number | null>(null);
  const isOpen = index !== null;
  const item = isOpen ? items[index] : null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
      document.documentElement.style.overflow = "hidden";
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const onClose = () => {
      document.documentElement.style.overflow = "";
      onChange(null);
    };
    dialog.addEventListener("close", onClose);
    return () => dialog.removeEventListener("close", onClose);
  }, [onChange]);

  const go = (dir: 1 | -1) => {
    if (index === null) return;
    onChange((index + dir + items.length) % items.length);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") go(1);
    if (e.key === "ArrowLeft") go(-1);
  };

  const onTouchStart = (e: TouchEvent) => (touchX.current = e.touches[0].clientX);
  const onTouchEnd = (e: TouchEvent) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
    touchX.current = null;
  };

  return (
    <dialog
      ref={ref}
      className="lightbox"
      aria-label={labels.label}
      onKeyDown={onKeyDown}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
    >
      {item && (
        <div
          className="flex h-full w-full flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-8"
          onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-[0.14em] text-ivory/70">
              {labels.counter.replace("{current}", String(index! + 1)).replace("{total}", String(items.length))}
            </span>
            <button
              type="button"
              autoFocus
              onClick={() => ref.current?.close()}
              aria-label={labels.close}
              className="grid size-12 place-items-center rounded-full bg-ivory/10 text-ivory transition-colors hover:bg-ivory/20"
            >
              <X className="size-5" strokeWidth={1.6} />
            </button>
          </div>

          <figure className="relative mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col items-center justify-center gap-4 py-4">
            <div key={index} className="relative h-full max-h-[78dvh] w-full animate-[fade_.45s_ease]">
              {item.src ? (
                <Image src={item.src} alt={item.alt} fill sizes="100vw" className="object-contain" />
              ) : (
                <div className="mx-auto aspect-[4/5] h-full max-w-full overflow-hidden rounded-3xl">{item.media}</div>
              )}
            </div>
            <figcaption className="text-center">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-ivory/60 [:lang(ka)_&]:normal-case">{item.category}</span>
              <span className="mt-1 block font-display text-xl text-ivory [:lang(ka)_&]:text-base">{item.title}</span>
            </figcaption>
          </figure>

          {items.length > 1 && (
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label={labels.prev}
                className="grid size-12 place-items-center rounded-full bg-ivory/10 text-ivory transition-colors hover:bg-ivory/20"
              >
                <ChevronLeft className="size-5" strokeWidth={1.6} />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label={labels.next}
                className="grid size-12 place-items-center rounded-full bg-ivory/10 text-ivory transition-colors hover:bg-ivory/20"
              >
                <ChevronRight className="size-5" strokeWidth={1.6} />
              </button>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}

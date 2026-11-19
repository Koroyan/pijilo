"use client";

import { AnimatePresence, m } from "motion/react";
import { Check, ChevronDown } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { LOCALE_COOKIE, locales, localeMeta, type Locale } from "@/i18n/config";

export function rememberLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

/** The current path in another language, e.g. /ka/order → /en/order. */
export function useLocalizedPath() {
  const pathname = usePathname() ?? "/";
  return (locale: Locale) => {
    const rest = pathname.split("/").slice(2).join("/");
    return `/${locale}${rest ? `/${rest}` : ""}`;
  };
}

/** Switches language in place: same page and scroll position, remembered via cookie. */
export function useSwitchLocale() {
  const router = useRouter();
  const localized = useLocalizedPath();
  return (e: MouseEvent<HTMLAnchorElement>, locale: Locale) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    rememberLocale(locale);
    router.push(localized(locale), { scroll: false });
  };
}

export function LanguageSwitcher({ locale, label }: { locale: Locale; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const switchLocale = useSwitchLocale();
  const localized = useLocalizedPath();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={`${label}: ${localeMeta[locale].native}`}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold tracking-[0.08em] text-espresso transition-colors duration-300 hover:bg-blush/60"
      >
        {localeMeta[locale].short}
        <ChevronDown className={`size-3.5 transition-transform duration-500 ease-soft ${open ? "rotate-180" : ""}`} strokeWidth={2} />
      </button>

      <AnimatePresence>
        {open && (
          <m.ul
            id={menuId}
            initial={{ opacity: 0, y: -6, scale: 0.97, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -4, scale: 0.98, filter: "blur(3px)" }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-48 origin-top-right rounded-2xl border border-cocoa/10 bg-paper/95 p-1.5 shadow-lift backdrop-blur-xl"
          >
            {locales.map((l) => (
              <li key={l}>
                <a
                  href={localized(l)}
                  hrefLang={l}
                  lang={l}
                  aria-current={l === locale ? "true" : undefined}
                  onClick={(e) => {
                    setOpen(false);
                    switchLocale(e, l);
                  }}
                  className={`flex min-h-11 items-center justify-between rounded-xl px-3.5 text-sm transition-colors duration-300 ${
                    l === locale ? "bg-blush/60 font-semibold text-espresso" : "text-cocoa hover:bg-cream"
                  }`}
                >
                  <span>{localeMeta[l].native}</span>
                  {l === locale ? (
                    <Check className="size-4 text-rose-deep" strokeWidth={2} />
                  ) : (
                    <span className="text-[11px] font-semibold tracking-[0.12em] opacity-50">{localeMeta[l].short}</span>
                  )}
                </a>
              </li>
            ))}
          </m.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

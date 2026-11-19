"use client";

import type { Locale } from "@/i18n/config";
import { useLocalizedPath, useSwitchLocale } from "./LanguageSwitcher";

export function FooterLanguageLinks({ current, items }: { current: Locale; items: { locale: Locale; label: string }[] }) {
  const switchLocale = useSwitchLocale();
  const localized = useLocalizedPath();
  return (
    <ul className="flex gap-1">
      {items.map(({ locale, label }) => (
        <li key={locale}>
          <a
            href={localized(locale)}
            hrefLang={locale}
            lang={locale}
            aria-current={locale === current ? "true" : undefined}
            onClick={(e) => switchLocale(e, locale)}
            className={`inline-flex min-h-11 items-center rounded-full px-3.5 text-sm transition-colors ${
              locale === current ? "bg-blush/70 font-semibold text-espresso" : "text-cocoa hover:bg-blush/40"
            }`}
          >
            {label}
          </a>
        </li>
      ))}
    </ul>
  );
}

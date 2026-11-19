export const locales = ["ka", "en", "ru"] as const;
export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "ka";

/** Cookie that remembers the visitor's language choice. */
export const LOCALE_COOKIE = "pijilo-locale";

export const localeMeta: Record<Locale, { short: string; native: string; htmlLang: string; ogLocale: string }> = {
  ka: { short: "KA", native: "ქართული", htmlLang: "ka", ogLocale: "ka_GE" },
  en: { short: "EN", native: "English", htmlLang: "en", ogLocale: "en_US" },
  ru: { short: "RU", native: "Русский", htmlLang: "ru", ogLocale: "ru_RU" },
};

export const isLocale = (value: string): value is Locale =>
  (locales as readonly string[]).includes(value);

export type Localized<T = string> = Record<Locale, T>;

import type { MetadataRoute } from "next";
import { site } from "@/config/site";
import { locales } from "@/i18n/config";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    { path: "", priority: 1 },
    { path: "/shop", priority: 0.9 },
    { path: "/market", priority: 0.9 },
    { path: "/order", priority: 0.8 },
  ];
  return pages.flatMap(({ path, priority }) => {
    const languages = Object.fromEntries(locales.map((l) => [l, `${site.url}/${l}${path}`]));
    return locales.map((locale) => ({
      url: `${site.url}/${locale}${path}`,
      lastModified: new Date(),
      changeFrequency: "monthly" as const,
      priority: locale === "ka" ? priority : priority - 0.1,
      alternates: { languages },
    }));
  });
}

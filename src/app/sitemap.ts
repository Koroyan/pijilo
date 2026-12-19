import type { MetadataRoute } from "next";
import { site } from "@/config/site";
import { legalSlugs } from "@/content/legal";
import { locales } from "@/i18n/config";
import { getCatalog } from "@/lib/server/catalog";

// Rebuilt once a day so new products and price changes reach search engines.
export const revalidate = 86400;

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    { path: "", priority: 1, freq: "weekly" as const },
    { path: "/custom-3d", priority: 0.9, freq: "weekly" as const },
    { path: "/custom-3d/pijilo", priority: 0.9, freq: "weekly" as const },
    { path: "/custom-3d/pet", priority: 0.8, freq: "weekly" as const },
    { path: "/custom-3d/pop", priority: 0.8, freq: "weekly" as const },
    { path: "/custom-3d/bust", priority: 0.8, freq: "weekly" as const },
    { path: "/custom-3d/string-art", priority: 0.8, freq: "weekly" as const },
    { path: "/custom-3d/lithophane", priority: 0.8, freq: "weekly" as const },
    { path: "/custom-3d/dual-portrait", priority: 0.7, freq: "weekly" as const },
    { path: "/custom-3d/filament-painting", priority: 0.7, freq: "weekly" as const },
    { path: "/custom-3d/string-art-print", priority: 0.8, freq: "weekly" as const },
    { path: "/custom-3d/living-photo", priority: 0.8, freq: "weekly" as const },
    { path: "/custom-3d/mirror-portrait", priority: 0.8, freq: "weekly" as const },
    { path: "/custom-3d/invisible-photo", priority: 0.8, freq: "weekly" as const },
    ...["shadow-lamp", "ornament", "ornament-photo", "keychain", "two-names", "voice", "relief-map", "photo-album", "city-map"].map((p) => ({
      path: "/custom-3d/" + p,
      priority: 0.7,
      freq: "weekly" as const,
    })),
    { path: "/shop", priority: 0.9, freq: "weekly" as const },
    { path: "/market", priority: 0.9, freq: "daily" as const },
    { path: "/order", priority: 0.8, freq: "monthly" as const },
    ...legalSlugs.map((s) => ({ path: `/info/${s}`, priority: 0.3, freq: "yearly" as const })),
    ...getCatalog().products.map((p) => ({ path: `/market/${p.slug}`, priority: 0.6, freq: "weekly" as const })),
  ];
  const now = new Date();
  return pages.flatMap(({ path, priority, freq }) => {
    const languages = Object.fromEntries(locales.map((l) => [l, `${site.url}/${l}${path}`]));
    return locales.map((locale) => ({
      url: `${site.url}/${locale}${path}`,
      lastModified: now,
      changeFrequency: freq,
      priority: Math.round((locale === "ka" ? priority : priority - 0.1) * 10) / 10,
      alternates: { languages },
    }));
  });
}

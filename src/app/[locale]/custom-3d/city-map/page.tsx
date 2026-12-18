import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale } from "@/i18n/config";
import { isAdmin } from "@/lib/admin/auth";
import { borders, borderFrame } from "@/lib/city-map/borders";
import { cityLookKeys, cityLooks, defaultCity, readCity } from "@/lib/city-map/spec";
import { settings } from "@/lib/city-map/server";
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { CityStudio } from "@/components/city-map/CityStudio";
import "../studio.css";
import "../lithophane/lithophane.css";
import "../print-lab.css";
import "./city.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "3D ქალაქის რუკა", en: "3D city map", ru: "3D-карта города" }[locale];
  const description = {
    ka: "შენი ქალაქი, უბანი ან ადგილი 3D რუკად: რელიეფი, მდინარე, პარკები, გზები და შენობები, ნიშნითა და წარწერით.",
    en: "Your city, neighbourhood or special place as a 3D map: relief, river, parks, roads and buildings, with a marker and text.",
    ru: "Ваш город, район или особое место в виде 3D-карты: рельеф, река, парки, дороги и здания, с меткой и надписью.",
  }[locale];
  return {
    title: title + " · PIJILO",
    description,
    alternates: {
      canonical: "/" + locale + "/custom-3d/city-map",
      languages: { ka: "/ka/custom-3d/city-map", en: "/en/custom-3d/city-map", ru: "/ru/custom-3d/city-map" },
    },
  };
}
export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const query = await searchParams;
  const base = defaultCity();
  const border = borders.find((b) => b.id === query.boundary);
  const look = cityLookKeys.find((k) => k === query.look) ?? "atlas";
  const ams = query.ams === "8" ? 8 : 4;
  const initial = readCity({
    ...base, look, ams, colors: cityLooks[look][ams],
    lat: Number(query.lat ?? base.lat),
    lon: Number(query.lon ?? base.lon),
    span: Number(query.span ?? base.span),
    shape: query.shape ?? base.shape,
    size: Number(query.size ?? base.size),
    ...(border && borderFrame(border,locale)),
  }) ?? base;
  return (
    <>
      <SiteHeader locale={locale} page="custom" logo={<Logo />} labels={headerLabels(dict)} />
      <main id="main">
        <CityStudio initial={initial} drawing={query.draw === "1" && query.view !== "3d"} preview={query.view === "3d"} locale={locale} settings={settings()} admin={await isAdmin()} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

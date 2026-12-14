import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale } from "@/i18n/config";
import { settings } from "@/lib/lithophane/server";
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { LithophaneStudio } from "@/components/lithophane/Studio";
import "../studio.css";
import "./lithophane.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "ლითოფანის შექმნა ფოტოდან", en: "Create a photo lithophane", ru: "Литофания по фотографии" }[locale];
  return {
    title: title + " · PIJILO",
    alternates: {
      canonical: "/" + locale + "/custom-3d/lithophane",
      languages: { ka: "/ka/custom-3d/lithophane", en: "/en/custom-3d/lithophane", ru: "/ru/custom-3d/lithophane" },
    },
  };
}
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <>
      <SiteHeader locale={locale} page="custom" logo={<Logo />} labels={headerLabels(dict)} />
      <main id="main">
        <LithophaneStudio locale={locale} settings={settings()} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

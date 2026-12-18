import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale } from "@/i18n/config";
import { isAdmin } from "@/lib/admin/auth";
import { settings } from "@/lib/print-lab/server";
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { PaintStudio } from "@/components/print-lab/PaintStudio";
import "../studio.css";
import "../lithophane/lithophane.css";
import "../print-lab.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "ოთხფერიანი ნახატი ფოტოდან", en: "Four-colour artwork from a photo", ru: "Четырёхцветная картина по фото" }[locale];
  const description = {
    ka: "შენი ფოტო ოთხფერიან რელიეფურ ნახატად. ტონებს რელიეფის სიმაღლე ქმნის.",
    en: "Your photo as a four-colour relief artwork, with tones made by the relief height.",
    ru: "Ваше фото как четырёхцветная рельефная картина: тона создаёт высота рельефа.",
  }[locale];
  return {
    title: title + " · PIJILO",
    description,
    alternates: {
      canonical: "/" + locale + "/custom-3d/filament-painting",
      languages: { ka: "/ka/custom-3d/filament-painting", en: "/en/custom-3d/filament-painting", ru: "/ru/custom-3d/filament-painting" },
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
        <PaintStudio locale={locale} settings={settings()} admin={await isAdmin()} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

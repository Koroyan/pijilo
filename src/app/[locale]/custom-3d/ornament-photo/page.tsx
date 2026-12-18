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
import "../lithophane/lithophane.css";
import "../_maker/maker.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: { ka: "საახალწლო სათამაშო ფოტოთი", en: "Photo Christmas ornament", ru: "Ёлочная игрушка с фото" }[locale] + " · PIJILO",
    description: { ka: "ფოტო-ლითოფანი ნაძვის ხისთვის: სურათი შუქზე ჩნდება. თეთრი PLA, ხვრელი ლენტისთვის და წარწერა.", en: "A photo lithophane ornament that lights up on the tree, with a ribbon hole and caption.", ru: "Ёлочная литофания с фото, отверстием для ленты и подписью." }[locale],
    alternates: {
      canonical: "/" + locale + "/custom-3d/ornament-photo",
      languages: { ka: "/ka/custom-3d/ornament-photo", en: "/en/custom-3d/ornament-photo", ru: "/ru/custom-3d/ornament-photo" },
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
        <LithophaneStudio locale={locale} settings={settings()} preset="ornament" nameLink={"/" + locale + "/custom-3d/ornament"} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

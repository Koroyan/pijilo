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
import { ShadowStudio } from "@/components/print-lab/ShadowStudio";
import { HeroStudio } from "@/components/print-lab/HeroStudio";
import "../studio.css";
import "../lithophane/lithophane.css";
import "../print-lab.css";
import "./shadow.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "ჩრდილის სანათი", en: "Shadow Lamp", ru: "Теневой светильник" }[locale];
  const description = {
    ka: "ატვირთე ფოტო: სანათი კედელზე შენს სილუეტს აგდებს, ჩრდილში სახელი ანათებს, ნომერი კი სანათზეა. 3D პრინტერით დამზადებული ჩრდილის სანათი.",
    en: "Upload a photo: the lamp casts your silhouette on the wall with your name glowing in it and your number on the lamp. A 3D printed shadow lamp.",
    ru: "Загрузите фото: светильник отбрасывает ваш силуэт на стену, имя светится в тени, номер — на самом светильнике. Теневой светильник с 3D-печатью.",
  }[locale];
  return {
    title: title + " · PIJILO",
    description,
    alternates: {
      canonical: "/" + locale + "/custom-3d/shadow-lamp",
      languages: { ka: "/ka/custom-3d/shadow-lamp", en: "/en/custom-3d/shadow-lamp", ru: "/ru/custom-3d/shadow-lamp" },
    },
  };
}
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{mode?: string}> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const { mode } = await searchParams;
  return (
    <>
      <SiteHeader locale={locale} page="custom" logo={<Logo />} labels={headerLabels(dict)} />
      <main id="main">
        {mode === "projector" || mode === "wall"
          ? <ShadowStudio projector={mode === "projector"} locale={locale} settings={settings()} admin={await isAdmin()} />
          : <HeroStudio locale={locale} settings={settings()} admin={await isAdmin()} />}
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

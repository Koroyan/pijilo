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
import { LiveStudio } from "@/components/print-lab/LiveStudio";
import "../studio.css";
import "../lithophane/lithophane.css";
import "../print-lab.css";
import "../shadow-lamp/shadow.css";
import "./live.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "ცოცხალი ფოტო: შენი ვიდეო, რომელიც მოძრაობს", en: "Living Photo: your clip, moving in print", ru: "Живое фото: ваше видео оживает в печати" }[locale];
  const description = {
    ka: "მოკლე ვიდეოდან დაბეჭდილი სურათი ცხაურით: გადასწევ და ბავშვი დადის, ძაღლი კუდს აქიცინებს. ელემენტის გარეშე.",
    en: "A printed picture from a short clip with a sliding grille: push it and your child walks, your dog wags its tail. No batteries.",
    ru: "Печатная картинка из короткого видео с решёткой: сдвиньте её — и ребёнок шагает, собака виляет хвостом. Без батареек.",
  }[locale];
  return {
    title: title + " · PIJILO",
    description,
    alternates: {
      canonical: "/" + locale + "/custom-3d/living-photo",
      languages: { ka: "/ka/custom-3d/living-photo", en: "/en/custom-3d/living-photo", ru: "/ru/custom-3d/living-photo" },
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
        <LiveStudio locale={locale} settings={settings()} admin={await isAdmin()} gifs={!!process.env.GIPHY_API_KEY?.trim()} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

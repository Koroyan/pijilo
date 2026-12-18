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
import { DualStudio } from "@/components/print-lab/DualStudio";
import "../studio.css";
import "../lithophane/lithophane.css";
import "../print-lab.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "ორი პორტრეტი ერთ პანელზე", en: "Dual Portrait: two photos, one panel", ru: "Двойной портрет на одной панели" }[locale];
  const description = {
    ka: "3D ბეჭდილი პანელი, რომელზეც მარცხნიდან ერთი ფოტო ჩანს, მარჯვნიდან კი მეორე.",
    en: "A 3D printed panel that shows one photo from the left and another from the right.",
    ru: "Напечатанная панель: слева видно одно фото, справа — другое.",
  }[locale];
  return {
    title: title + " · PIJILO",
    description,
    alternates: {
      canonical: "/" + locale + "/custom-3d/dual-portrait",
      languages: { ka: "/ka/custom-3d/dual-portrait", en: "/en/custom-3d/dual-portrait", ru: "/ru/custom-3d/dual-portrait" },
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
        <DualStudio locale={locale} settings={settings()} admin={await isAdmin()} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

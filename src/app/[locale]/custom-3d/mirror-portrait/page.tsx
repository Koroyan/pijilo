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
import { MirrorStudio } from "@/components/print-lab/MirrorStudio";
import "../studio.css";
import "../lithophane/lithophane.css";
import "../print-lab.css";
import "../shadow-lamp/shadow.css";
import "../living-photo/live.css";
import "./mirror.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "სარკის პორტრეტი: ფოტო, რომელიც მხოლოდ სარკეში ჩანს", en: "Mirror Portrait: a photo only the mirror can read", ru: "Зеркальный портрет: фото, которое видно только в зеркале" }[locale];
  const description = {
    ka: "დაბეჭდილ ფირფიტაზე უცნაური ფერადი რკალია. შუაში სარკის ცილინდრს დადგამ და მასში შენი პორტრეტი აეწყობა.",
    en: "A printed plate with a strange coloured arc. Stand the mirror cylinder in the middle and your portrait appears in it.",
    ru: "На пластине — странная цветная дуга. Поставьте в центр зеркальный цилиндр, и в нём сложится ваш портрет.",
  }[locale];
  return {
    title: title + " · PIJILO",
    description,
    alternates: {
      canonical: "/" + locale + "/custom-3d/mirror-portrait",
      languages: { ka: "/ka/custom-3d/mirror-portrait", en: "/en/custom-3d/mirror-portrait", ru: "/ru/custom-3d/mirror-portrait" },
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
        <MirrorStudio locale={locale} settings={settings()} admin={await isAdmin()} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

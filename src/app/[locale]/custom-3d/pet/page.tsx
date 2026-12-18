import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale } from "@/i18n/config";
import { adminConfigured } from "@/lib/admin/auth";
import { config } from "@/lib/figurine/jobs";
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { FigurineStudio } from "@/components/figurine/Studio";
import "../studio.css";
import "../pijilo/figurine.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "შინაური ცხოველის ფიგურა ფოტოდან", en: "Pet figurine from a photo", ru: "Фигурка питомца по фото" }[locale];
  const description = {
    ka: "ატვირთე ძაღლის ან კატის ფოტო, ნახე ფიგურა ოთხი ხედით და შეუკვეთე ხელით შეღებილი 3D ფიგურა.",
    en: "Upload a photo of your dog or cat, see the figure in four views and order a hand-painted 3D figurine.",
    ru: "Загрузите фото собаки или кошки, посмотрите фигурку с четырёх сторон и закажите 3D-фигурку с ручной росписью.",
  }[locale];
  return {
    title: title + " · PIJILO",
    description,
    alternates: {
      canonical: "/" + locale + "/custom-3d/pet",
      languages: { ka: "/ka/custom-3d/pet", en: "/en/custom-3d/pet", ru: "/ru/custom-3d/pet" },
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
        <FigurineStudio locale={locale} subject="pet" settings={{ ...config(), open: adminConfigured() }} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

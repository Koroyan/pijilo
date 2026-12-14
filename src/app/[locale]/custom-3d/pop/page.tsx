import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale } from "@/i18n/config";
import { adminConfigured } from "@/lib/admin/auth";
import { config } from "@/lib/pop/jobs";
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { PopStudio } from "@/components/pop/Studio";
import "../studio.css";
import "./pop.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: PageProps<"/[locale]/custom-3d/pop">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "PIJILO Pop ფიგურა ფოტოდან", en: "PIJILO Pop figure from a photo", ru: "Фигурка PIJILO Pop по фото" }[locale];
  return {
    title: title + " · PIJILO",
    alternates: {
      canonical: "/" + locale + "/custom-3d/pop",
      languages: { ka: "/ka/custom-3d/pop", en: "/en/custom-3d/pop", ru: "/ru/custom-3d/pop" },
    },
  };
}
export default async function Page({ params }: PageProps<"/[locale]/custom-3d/pop">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <>
      <SiteHeader locale={locale} page="custom" logo={<Logo />} labels={headerLabels(dict)} />
      <main id="main">
        <PopStudio locale={locale} config={config()} open={adminConfigured()} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

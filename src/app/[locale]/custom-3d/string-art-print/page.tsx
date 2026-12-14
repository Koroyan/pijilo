import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale } from "@/i18n/config";
import { adminConfigured } from "@/lib/admin/auth";
import { stringConfig } from "@/lib/string-art/server";
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { StringArtStudio } from "@/components/string-art/Studio";
import "../studio.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: PageProps<"/[locale]/custom-3d/string-art-print">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "ბეჭდვადი String Art ფოტოდან", en: "Printed String Art from your photo", ru: "Печатный String Art по фото" }[locale];
  return {
    title: title + " · PIJILO",
    alternates: {
      canonical: "/" + locale + "/custom-3d/string-art-print",
      languages: { ka: "/ka/custom-3d/string-art-print", en: "/en/custom-3d/string-art-print", ru: "/ru/custom-3d/string-art-print" },
    },
  };
}
export default async function Page({ params }: PageProps<"/[locale]/custom-3d/string-art-print">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <>
      <SiteHeader locale={locale} page="custom" logo={<Logo />} labels={headerLabels(dict)} />
      <main id="main">
        <StringArtStudio locale={locale} config={stringConfig()} open={adminConfigured()} kind="print" />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

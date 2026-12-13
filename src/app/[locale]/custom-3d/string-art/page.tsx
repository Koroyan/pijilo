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
export async function generateMetadata({ params }: PageProps<"/[locale]/custom-3d/string-art">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "String Art ფოტოდან", en: "String Art from your photo", ru: "String Art по фото" }[locale];
  return {
    title: title + " · PIJILO",
    alternates: {
      canonical: "/" + locale + "/custom-3d/string-art",
      languages: { ka: "/ka/custom-3d/string-art", en: "/en/custom-3d/string-art", ru: "/ru/custom-3d/string-art" },
    },
  };
}
export default async function Page({ params }: PageProps<"/[locale]/custom-3d/string-art">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <>
      <SiteHeader locale={locale} page="custom" logo={<Logo />} labels={headerLabels(dict)} />
      <main id="main">
        <StringArtStudio locale={locale} config={stringConfig()} open={adminConfigured()} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

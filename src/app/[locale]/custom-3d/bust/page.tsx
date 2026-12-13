import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale } from "@/i18n/config";
import { config } from "@/lib/bust/jobs";
import { adminConfigured } from "@/lib/admin/auth";
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Studio } from "@/components/bust/Studio";
import "../studio.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: PageProps<"/[locale]/custom-3d/bust">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "3D ბიუსტი ფოტოდან", en: "Custom 3D portrait bust", ru: "3D-бюст по фото" }[locale];
  return {
    title: title + " · PIJILO",
    alternates: {
      canonical: "/" + locale + "/custom-3d/bust",
      languages: { ka: "/ka/custom-3d/bust", en: "/en/custom-3d/bust", ru: "/ru/custom-3d/bust" },
    },
  };
}
export default async function Page({ params }: PageProps<"/[locale]/custom-3d/bust">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <>
      <SiteHeader locale={locale} page="custom" logo={<Logo />} labels={headerLabels(dict)} />
      <main id="main">
        <Studio locale={locale} config={config()} open={adminConfigured()} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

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
import { TopoStudio } from "@/components/print-lab/TopoStudio";
import "../studio.css";
import "../lithophane/lithophane.css";
import "../print-lab.css";
import "../_maker/maker.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "რელიეფური რუკა", en: "3D relief map", ru: "Рельефная 3D-карта" }[locale];
  const description = {
    ka: "ყაზბეგი, უშგული, თბილისი ან ნებისმიერი ადგილი 3D რელიეფად, ოთხ ფერში.",
    en: "Kazbegi, Ushguli, Tbilisi or any place as a 3D relief map in four colours.",
    ru: "Казбеги, Ушгули, Тбилиси или любое место в виде 3D-рельефа в четырёх цветах.",
  }[locale];
  return {
    title: title + " · PIJILO",
    description,
    alternates: {
      canonical: "/" + locale + "/custom-3d/relief-map",
      languages: { ka: "/ka/custom-3d/relief-map", en: "/en/custom-3d/relief-map", ru: "/ru/custom-3d/relief-map" },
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
        <TopoStudio locale={locale} settings={settings()} admin={await isAdmin()} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

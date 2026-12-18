import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale } from "@/i18n/config";
import { gifts } from "@/lib/gifts";
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { GiftGallery } from "./GiftGallery";
import "./gallery.css";

export async function generateMetadata({ params }: PageProps<"/[locale]/custom-3d">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: { ka: "პერსონალური საჩუქრები", en: "Personalized 3D gifts", ru: "Персональные подарки" }[locale] + " · PIJILO",
    description: {
      ka: "შექმენი პირადი საჩუქარი ფოტოთი, სახელით, რუკით ან ხმის ჩანაწერით. მოარგე დეტალები და შეუკვეთე ონლაინ.",
      en: "Create a gift with a photo, name, map or voice recording. Make it yours and order online.",
      ru: "Создайте подарок с фотографией, именем, картой или записью голоса. Выберите детали и оформите заказ.",
    }[locale],
    alternates: { canonical: "/" + locale + "/custom-3d", languages: { ka: "/ka/custom-3d", en: "/en/custom-3d", ru: "/ru/custom-3d" } },
  };
}

export default async function Page({ params, searchParams }: PageProps<"/[locale]/custom-3d">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const { group, q } = await searchParams;
  return (
    <>
      <SiteHeader locale={locale} page="custom" logo={<Logo />} labels={headerLabels(dict)} />
      <main id="main">
        <GiftGallery locale={locale} products={gifts(locale)} initialGroup={typeof group === "string" ? group : ""} initialQuery={typeof q === "string" ? q.slice(0, 80) : ""} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

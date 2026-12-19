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
import { InvisibleStudio } from "@/components/print-lab/InvisibleStudio";
import "../studio.css";
import "../lithophane/lithophane.css";
import "../print-lab.css";
import "../shadow-lamp/shadow.css";
import "../living-photo/live.css";
import "../mirror-portrait/mirror.css";
import "./invisible.css";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const title = { ka: "უხილავი ფოტო: გამჭვირვალე ბარათი ფარული სურათით", en: "Invisible Photo: a clear card with a hidden picture", ru: "Невидимое фото: прозрачная карточка со скрытым снимком" }[locale];
  const description = {
    ka: "გამჭვირვალე ბარათზე არაფერი ჩანს. დადე ტელეფონის ეკრანზე, შეხედე ფილტრით და შენი ფოტო სიბნელეში გაბრწყინდება.",
    en: "A clear printed card that looks empty. Lay it on your phone screen, look through the filter, and your photo glows out of the dark.",
    ru: "Прозрачная карточка выглядит пустой. Положите её на экран телефона, посмотрите через фильтр — и ваше фото засияет в темноте.",
  }[locale];
  return {
    title: title + " · PIJILO",
    description,
    alternates: {
      canonical: "/" + locale + "/custom-3d/invisible-photo",
      languages: { ka: "/ka/custom-3d/invisible-photo", en: "/en/custom-3d/invisible-photo", ru: "/ru/custom-3d/invisible-photo" },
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
        <InvisibleStudio locale={locale} settings={settings()} admin={await isAdmin()} />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

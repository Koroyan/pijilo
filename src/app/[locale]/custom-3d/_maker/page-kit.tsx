import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale, type Locale } from "@/i18n/config";
import { isAdmin } from "@/lib/admin/auth";
import { settings, memoryUrl } from "@/lib/maker/server";
import type { AlbumPreset, MakerProduct } from "@/lib/maker/spec";
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { MakerStudio } from "@/components/maker/MakerStudio";

/** The PIJILO Maker pages: one route per product, the same studio. */
export const makerPages: Record<MakerProduct, { path: string; title: Record<Locale, string>; description: Record<Locale, string> }> = {
  ornament: {
    path: "ornament",
    title: { ka: "საახალწლო სათამაშო სახელით", en: "Personalised Christmas ornament", ru: "Ёлочная игрушка с именем" },
    description: {
      ka: "3D ბეჭდვით დამზადებული ორფეროვანი სათამაშო ნაძვის ხისთვის, სახელითა და წლით. აირჩიე ფორმა და ფერები.",
      en: "A two-colour 3D printed tree ornament with a name and year. Pick the shape and colours.",
      ru: "Двухцветная ёлочная игрушка с именем и годом, напечатанная на 3D-принтере.",
    },
  },
  album: {
    path: "photo-album",
    title: { ka: "ფოტოალბომი შენი დიზაინით", en: "Custom photo book", ru: "Фотоальбом с вашим дизайном" },
    description: {
      ka: "გადასაშლელი წიგნი ან გამოსაწევი ალბომი 3–15 ფოტოთი. მოარგე შენი სურათები ორივე ყდას და აირჩიე ფოტოქაღალდი ან ოთხფერიანი 3D ბეჭდვა.",
      en: "Design a flip or slide photo book for 3–15 pictures. Customise both covers and choose photo paper or four-colour 3D printing.",
      ru: "Альбом на 3–15 фото с перелистыванием или выдвижными рамками. Оформите обе обложки и выберите фотобумагу или четырёхцветную 3D-печать.",
    },
  },
  keychain: {
    path: "keychain",
    title: { ka: "სახელიანი ბრელოკი", en: "Name keychain", ru: "Брелок с именем" },
    description: {
      ka: "ქართული ან ლათინური სახელი ორფეროვან ბრელოკად. ნახე 3D ესკიზი და შეუკვეთე.",
      en: "Any name as a two-colour 3D printed keychain, Georgian letters included.",
      ru: "Любое имя в виде двухцветного брелока, в том числе грузинскими буквами.",
    },
  },
  topper: {
    path: "cake-topper",
    title: { ka: "ტორტის ტოპერი სახელით", en: "Custom cake topper", ru: "Топпер для торта с надписью" },
    description: {
      ka: "წარწერა ტორტისთვის: დაბადების დღე, ქორწილი, ნათლობა. ქართული შრიფტები და 3D ესკიზი.",
      en: "Lettering for birthdays, weddings and christenings, in Georgian, Latin or Cyrillic.",
      ru: "Надпись на торт: день рождения, свадьба, крестины. Грузинские, латинские и русские буквы.",
    },
  },
  puzzle: {
    path: "name-puzzle",
    title: { ka: "სახელის თავსატეხი ბავშვისთვის", en: "Kids' name puzzle", ru: "Пазл с именем ребёнка" },
    description: {
      ka: "ბავშვის სახელი ფერადი ასოებით და დაფა, სადაც თითოეულ ასოს თავისი ადგილი აქვს.",
      en: "A child's name in coloured letters with a board where each letter has its own place.",
      ru: "Имя ребёнка цветными буквами и доска с местом для каждой буквы.",
    },
  },
  duo: {
    path: "two-names",
    title: { ka: "ორი სახელი ერთ ფიგურაში", en: "Two names in one sculpture", ru: "Два имени в одной фигуре" },
    description: {
      ka: "3D ფიგურა, რომელშიც წინიდან ერთი სახელი იკითხება, გვერდიდან კი მეორე. საჩუქარი წყვილისთვის.",
      en: "A 3D sculpture that reads one name from the front and another from the side.",
      ru: "3D-фигура: спереди читается одно имя, сбоку другое.",
    },
  },
  voice: {
    path: "voice",
    title: { ka: "ხმის ქანდაკება QR კოდით", en: "Voice sculpture with a QR code", ru: "Скульптура голоса с QR-кодом" },
    description: {
      ka: "ჩაწერე ხმა: მისი ტალღა 3D ფირფიტად იბეჭდება, QR კოდი კი ჩანაწერს ტელეფონში ჩართავს.",
      en: "Record a voice: its wave is printed as a 3D plaque and the QR code plays it back.",
      ru: "Запишите голос: волна печатается на 3D-табличке, а QR-код включает запись.",
    },
  },
};

export async function makerMetadata(product: MakerProduct, params: Promise<{ locale: string }>): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const page = makerPages[product];
  return {
    title: page.title[locale] + " · PIJILO",
    description: page.description[locale],
    alternates: {
      canonical: "/" + locale + "/custom-3d/" + page.path,
      languages: { ka: "/ka/custom-3d/" + page.path, en: "/en/custom-3d/" + page.path, ru: "/ru/custom-3d/" + page.path },
    },
  };
}

export async function MakerPage({ product, params, photoLink, preset, showOpen }: { product: MakerProduct; params: Promise<{ locale: string }>; photoLink?: string; preset?: AlbumPreset; showOpen?: boolean }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <>
      <SiteHeader locale={locale} page="custom" logo={<Logo />} labels={headerLabels(dict)} />
      <main id="main">
        <MakerStudio
          locale={locale}
          settings={settings()}
          admin={await isAdmin()}
          product={product}
          preset={preset}
          showOpen={showOpen}
          qrSample={memoryUrl("PIJILOtest")}
          photoLink={photoLink && "/" + locale + photoLink}
        />
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

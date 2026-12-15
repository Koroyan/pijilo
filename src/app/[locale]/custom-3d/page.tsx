import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { getDictionary } from "@/i18n";
import { headerLabels } from "@/i18n/labels";
import { isLocale } from "@/i18n/config";
import { Logo } from "@/components/Logo";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import "./studio.css";

/** Personalized 3D: every product made from the customer's own photo, in one place. */
export async function generateMetadata({ params }: PageProps<"/[locale]/custom-3d">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const description = {
    ka: "პერსონალური საჩუქრები შენი ფოტოდან: ლითოფანი, PIJILO Pop, 3D ბიუსტი, String Art და PIJILO ფიგურა.",
    en: "Personal gifts made from your photo: lithophane, PIJILO Pop, a 3D bust, String Art and a PIJILO figurine.",
    ru: "Персональные подарки по вашему фото: литофания, PIJILO Pop, 3D-бюст, String Art и фигурка PIJILO.",
  }[locale];
  return {
    title: "Personalized 3D · PIJILO",
    description,
    alternates: { canonical: "/" + locale + "/custom-3d", languages: { ka: "/ka/custom-3d", en: "/en/custom-3d", ru: "/ru/custom-3d" } },
  };
}

export default async function Page({ params }: PageProps<"/[locale]/custom-3d">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "en" ? en : ru);
  const products = [
    {
      href: `/${locale}/custom-3d/pijilo`,
      img: "/pijilo/four-views.webp",
      badge: t("AI ნიმუში", "AI example", "Пример ИИ"),
      title: t("PIJILO ფიგურა", "PIJILO figurine", "Фигурка PIJILO"),
      text: t(
        "აირჩიე 15, 20 ან 25 სმ და ატვირთე ფოტო. შენს პიჭილოს ერთ სურათზე ოთხივე მხრიდან ნახავ.",
        "Choose 15, 20 or 25 cm and upload a photo. See your figure from four angles in one image.",
        "Выберите 15, 20 или 25 см и загрузите фото. Все четыре ракурса будут на одном изображении.",
      ),
    },
    {
      href: `/${locale}/custom-3d/pop`,
      img: "/pop/couple.webp",
      badge: t("AI ნიმუში", "AI example", "Пример ИИ"),
      title: "PIJILO Pop",
      text: t(
        "Funko Pop-ის სტილის ფიგურა შენი ფოტოდან. ნახე AI ესკიზი და შეუკვეთე ერთი ფიგურა ან წყვილი ერთ სადგამზე.",
        "A Funko Pop–style figure from your photo. Preview and order a single figure or a couple together on one base.",
        "Фигурка в стиле Funko Pop по фото. Посмотрите ИИ-эскиз и закажите одну фигурку или пару на общей подставке.",
      ),
    },
    {
      href: `/${locale}/custom-3d/bust`,
      img: "/bust/single.webp",
      badge: t("AI ნიმუში", "AI example", "Пример ИИ"),
      title: t("3D ბიუსტი", "3D bust", "3D-бюст"),
      text: t(
        "შენი ფოტოდან ქანდაკება: ერთი ადამიანი ან წყვილი, სადგამით და ამოზნექილი წარწერით.",
        "A sculpture from your photo, one person or a couple, on a stand with a raised inscription.",
        "Скульптура по вашему фото: один человек или пара, на подставке с надписью.",
      ),
    },
    {
      href: `/${locale}/custom-3d/lithophane`,
      img: "/lithophane/preview.webp",
      badge: t("განათებით", "Backlit", "На просвет"),
      title: t("ლითოფანი", "Lithophane", "Литофания"),
      text: t(
        "შექმენი ფოტო ბრელოკზე, თაღზე, რკალზე ან ხის სადგამიან სფეროზე. ცილინდრზე 6-მდე ფოტოს განათავსებ.",
        "Design a keyring, a panel, an arc or a globe on a wooden LED base. Wrap up to six photos around a cylinder.",
        "Создайте брелок, панель, дугу или сферу на деревянной LED-подставке. На цилиндре поместится до шести фото.",
      ),
    },
    {
      href: `/${locale}/custom-3d/string-art`,
      img: "/string-art/sample.webp",
      badge: t("ნიმუში", "Example", "Пример"),
      title: "String Art",
      text: t(
        "ძაფის პორტრეტი: ერთი უწყვეტი ძაფი ასობით ლურსმანს შორის, 3D-ბეჭდილ ჩარჩოზე. შედეგს ბრაუზერშივე ნახავ.",
        "A thread portrait: one continuous thread between hundreds of pins on a 3D-printed frame. Preview it live.",
        "Портрет из нити: одна непрерывная нить между сотнями гвоздей на 3D-печатной рамке. Результат сразу в браузере.",
      ),
    },
    {
      href: `/${locale}/custom-3d/string-art-print`,
      img: "/string-art/print-sample.webp",
      badge: t("ნიმუში", "Example", "Пример"),
      title: t("ბეჭდვადი String Art", "Printed String Art", "Печатный String Art"),
      text: t(
        "შენი ფოტო ათასობით წვრილ ძაფად, რომლებსაც 3D პრინტერი თვითონ ჭიმავს ქინძისთავებს შორის. ერთი ნაწილი, 25 სმ-მდე.",
        "Your photo in thousands of fine strands that the 3D printer stretches between pins itself. One piece, up to 25 cm.",
        "Ваше фото тысячами тонких нитей, которые 3D-принтер сам натягивает между штифтами. Одна деталь до 25 см.",
      ),
    },
  ];
  return (
    <>
      <SiteHeader locale={locale} page="custom" logo={<Logo />} labels={headerLabels(dict)} />
      <main id="main">
        <div className="b-studio hub" id="studio">
          <p className="hub-eyebrow">PIJILO</p>
          <h1 className="hub-title">Personalized 3D</h1>
          <p className="hub-lead">
            {t(
              "პერსონალური საჩუქრები შენი ფოტოდან. აირჩიე, რა შევქმნათ, ნახე შედეგი და გამოგზავნე შეკვეთა. ფასს და ვადას ბეჭდვამდე დაგიდასტურებთ.",
              "Personal gifts made from your photo. Choose what to make, see the result and send your order. We confirm price and timing before printing.",
              "Персональные подарки по вашему фото. Выберите, что создать, посмотрите результат и отправьте заказ. Цену и сроки подтвердим до печати.",
            )}
          </p>
          <div className="hub-grid">
            {products.map((p) => (
              <a key={p.href} href={p.href} className="hub-card">
                <span className="hub-image">
                  <img src={p.img} alt="" loading="lazy" />
                  <span className="b-badge">{p.badge}</span>
                </span>
                <span className="hub-body">
                  <strong>{p.title}</strong>
                  <span>{p.text}</span>
                  <span className="hub-go">
                    {t("დაწყება", "Start", "Начать")}
                    <ArrowRight size={17} />
                  </span>
                </span>
              </a>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo />} />
    </>
  );
}

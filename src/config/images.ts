import type { Localized } from "@/i18n/config";

/**
 * ─────────────────────────────────────────────────────────────
 *  PIJILO — photo slots
 *
 *  Drop a photo into /public at the path shown below and it
 *  appears on the site automatically (rebuild / redeploy after).
 *  .jpg, .jpeg, .png, .webp and .avif all work — the extension
 *  in `src` does not have to match.
 *
 *  Until a file exists, a softly styled, clearly labelled
 *  placeholder is shown in its place.
 * ─────────────────────────────────────────────────────────────
 */

export type ImageSlot = {
  src: string;
  alt: Localized;
};

export type GalleryCategory = "individual" | "couple" | "family" | "special" | "details";

export type GalleryItem = ImageSlot & {
  id: string;
  category: GalleryCategory;
  title: Localized;
  /** CSS aspect-ratio used on tablet/desktop, e.g. "4 / 5". */
  ratio: string;
  /** Column in the desktop editorial layout (1–3). */
  column: 1 | 2 | 3;
};

/**
 * Brand artwork in /public/brand (the first file that exists is used). The site logo itself is the
 * vector wordmark /brand/wordmark.svg, rendered by components/Logo.tsx.
 */
export const brandLogos = {
  /** Full logo (the PIJILO couple + lettering) for the social share image. */
  full: ["/brand/logo.svg", "/brand/logo.png"],
  /** The PIJILO couple, shown above the final call to action. */
  mascot: ["/brand/mascot.svg", "/brand/mascot.png"],
};

export const heroImages: { figurine: ImageSlot; photo: ImageSlot } = {
  figurine: {
    src: "/images/hero/hero-figurine.jpg",
    alt: {
      ka: "პიჭილოს პერსონალური ფიგურა, შექმნილი ფოტოს მიხედვით",
      en: "A personalized PIJILO figurine created from a photo",
      ru: "Персональная фигурка PIJILO, созданная по фотографии",
    },
  },
  photo: {
    src: "/images/hero/hero-photo.jpg",
    alt: {
      ka: "ორიგინალი ფოტო, რომლის მიხედვითაც ფიგურა შეიქმნა",
      en: "The original photo the figurine was based on",
      ru: "Исходная фотография, по которой создана фигурка",
    },
  },
};

export const galleryItems: GalleryItem[] = [
  {
    id: "couple",
    src: "/images/gallery/couple.jpg",
    category: "couple",
    ratio: "4 / 5",
    column: 1,
    title: { ka: "ორი ადამიანი, ერთი ისტორია", en: "Two people, one story", ru: "Двое — одна история" },
    alt: {
      ka: "პიჭილოს პერსონალური წყვილის ფიგურა",
      en: "Personalized PIJILO couple figurine",
      ru: "Персональная парная фигурка PIJILO",
    },
  },
  {
    id: "individual",
    src: "/images/gallery/individual.jpg",
    category: "individual",
    ratio: "3 / 4",
    column: 2,
    title: { ka: "ზუსტად ისეთი, როგორიც არის", en: "Just as they are", ru: "Точно как в жизни" },
    alt: {
      ka: "პიჭილოს ინდივიდუალური ფიგურა ფოტოს მიხედვით",
      en: "Individual PIJILO figurine made from a photo",
      ru: "Индивидуальная фигурка PIJILO по фотографии",
    },
  },
  {
    id: "special",
    src: "/images/gallery/special.jpg",
    category: "special",
    ratio: "4 / 5",
    column: 3,
    title: { ka: "დღესასწაულისთვის შექმნილი", en: "Made for the big day", ru: "Создано к празднику" },
    alt: {
      ka: "პიჭილოს ფიგურა განსაკუთრებული საჩუქრისთვის",
      en: "PIJILO figurine created as a special gift",
      ru: "Фигурка PIJILO — особенный подарок",
    },
  },
  {
    id: "family",
    src: "/images/gallery/family.jpg",
    category: "family",
    ratio: "5 / 4",
    column: 1,
    title: { ka: "მთელი ოჯახი ერთად", en: "The whole family, together", ru: "Вся семья вместе" },
    alt: {
      ka: "პიჭილოს საოჯახო ფიგურები",
      en: "PIJILO family figurines",
      ru: "Семейные фигурки PIJILO",
    },
  },
  {
    id: "details",
    src: "/images/gallery/details.jpg",
    category: "details",
    ratio: "1 / 1",
    column: 2,
    title: { ka: "პატარა დეტალები ახლოდან", en: "Little details, up close", ru: "Детали крупным планом" },
    alt: {
      ka: "პიჭილოს ფიგურის დეტალები ახლო ხედით",
      en: "Close-up of the details on a PIJILO figurine",
      ru: "Детали фигурки PIJILO крупным планом",
    },
  },
];

/** "Photo → Figurine" comparison. Set `enabled: false` to hide the block. */
export const comparison: { enabled: boolean; photo: ImageSlot; figurine: ImageSlot } = {
  enabled: true,
  photo: {
    src: "/images/gallery/before-photo.jpg",
    alt: {
      ka: "ორიგინალი ფოტო, რომელიც მომხმარებელმა გამოგვიგზავნა",
      en: "The original photo sent by the customer",
      ru: "Исходное фото, присланное клиентом",
    },
  },
  figurine: {
    src: "/images/gallery/after-figurine.jpg",
    alt: {
      ka: "იმავე ფოტოს მიხედვით შექმნილი პიჭილოს ფიგურა",
      en: "The PIJILO figurine created from that photo",
      ru: "Фигурка PIJILO, созданная по этому фото",
    },
  },
};

/** Optional photos for the three "How it works" steps. Illustrations are shown when missing. */
export const processImages: ImageSlot[] = [
  {
    src: "/images/process/step-1.jpg",
    alt: { ka: "ფოტოს გამოგზავნა", en: "Sending a photo", ru: "Отправка фото" },
  },
  {
    src: "/images/process/step-2.jpg",
    alt: { ka: "დეტალების შეთანხმება", en: "Agreeing on the details", ru: "Согласование деталей" },
  },
  {
    src: "/images/process/step-3.jpg",
    alt: { ka: "მზა ფიგურა საჩუქრად", en: "The finished figurine, ready to gift", ru: "Готовая фигурка в подарок" },
  },
];

export const giftImage: ImageSlot = {
  src: "/images/gift/gift-moment.jpg",
  alt: {
    ka: "პიჭილოს ფიგურა — პერსონალური საჩუქარი",
    en: "A PIJILO figurine — a truly personal gift",
    ru: "Фигурка PIJILO — по-настоящему личный подарок",
  },
};

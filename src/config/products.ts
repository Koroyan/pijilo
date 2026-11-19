import type { Localized } from "@/i18n/config";
import type { ImageSlot } from "./images";
import { site } from "./site";

/**
 * ─────────────────────────────────────────────────────────────
 *  PIJILO — shop catalog (the /shop page and the cart)
 *
 *  • Add a product: copy one block below, give it a new `id`.
 *  • Photo: put it at /public/images/shop/<id>.jpg (any image format works).
 *  • Prices: a number in GEL, or `null` for "price on request".
 *  • Prices here are the source of truth — the order sent to Telegram
 *    is always recalculated on the server from this file.
 * ─────────────────────────────────────────────────────────────
 */

export type ProductCategory = "figurines" | "custom";

export type Variant = { id: string; label: Localized; price: number | null };

export type Product = {
  id: string;
  category: ProductCategory;
  title: Localized;
  description: Localized;
  image: ImageSlot;
  /** Placeholder illustration while no photo exists. */
  art: "single" | "pair";
  variants: Variant[];
  /** Optional small label on the card, e.g. { ka: "ახალი", en: "New", ru: "Новинка" } */
  badge?: Localized;
};

const sizeLabel = (cm: number): Localized => ({ ka: `${cm} სმ`, en: `${cm} cm`, ru: `${cm} см` });

/** One variant per figurine size. Pass a price per size, or null for "price on request". */
const sizes = (prices: Record<(typeof site.sizes)[number]["id"], number | null>): Variant[] =>
  site.sizes.map((s) => ({ id: s.id, label: sizeLabel(s.cm), price: prices[s.id] }));

export const products: Product[] = [
  {
    id: "individual",
    category: "figurines",
    art: "single",
    // Same prices as the size cards on the home page (config/site.ts).
    variants: site.sizes.map((s) => ({ id: s.id, label: sizeLabel(s.cm), price: s.price })),
    title: { ka: "ინდივიდუალური ფიგურა", en: "Individual figurine", ru: "Индивидуальная фигурка" },
    description: {
      ka: "ერთი ადამიანი — სახე, ვარცხნილობა და ჩაცმულობა შენი ფოტოს მიხედვით.",
      en: "One person — face, hairstyle and outfit based on your photo.",
      ru: "Один человек — лицо, причёска и одежда по вашему фото.",
    },
    image: {
      src: "/images/shop/individual.jpg",
      alt: { ka: "ინდივიდუალური ფიგურა", en: "Individual figurine", ru: "Индивидуальная фигурка" },
    },
  },
  {
    id: "couple",
    category: "figurines",
    art: "pair",
    // TODO (owner): set the couple prices, e.g. sizes({ s15: 279, s20: 459, s25: 699 })
    variants: sizes({ s15: null, s20: null, s25: null }),
    title: { ka: "წყვილის ფიგურა", en: "Couple figurine", ru: "Парная фигурка" },
    description: {
      ka: "ორი ადამიანი ერთ კომპოზიციაში — წლისთავზე, ქორწილზე ან უბრალოდ სიყვარულით.",
      en: "Two people in one composition — for an anniversary, a wedding or just because.",
      ru: "Двое в одной композиции — к годовщине, свадьбе или просто так.",
    },
    image: {
      src: "/images/shop/couple.jpg",
      alt: { ka: "წყვილის ფიგურა", en: "Couple figurine", ru: "Парная фигурка" },
    },
  },
  {
    id: "family",
    category: "figurines",
    art: "pair",
    // TODO (owner): set the family prices
    variants: sizes({ s15: null, s20: null, s25: null }),
    title: { ka: "საოჯახო ფიგურა", en: "Family figurine", ru: "Семейная фигурка" },
    description: {
      ka: "მთელი ოჯახი ერთად — ზუსტად ისე, როგორც შენს ფოტოზე.",
      en: "The whole family together — just like in your photo.",
      ru: "Вся семья вместе — как на вашем фото.",
    },
    image: {
      src: "/images/shop/family.jpg",
      alt: { ka: "საოჯახო ფიგურა", en: "Family figurine", ru: "Семейная фигурка" },
    },
  },
  {
    id: "custom",
    category: "custom",
    art: "single",
    variants: [{ id: "idea", label: { ka: "შენი იდეით", en: "Your idea", ru: "По вашей идее" }, price: null }],
    title: { ka: "შენი იდეა", en: "Your own idea", ru: "Ваша идея" },
    description: {
      ka: "გაქვს განსაკუთრებული იდეა? აღწერე ის სურვილებში — ერთად შევქმნით.",
      en: "Have a special idea? Describe it under “Additional requests” — we’ll create it together.",
      ru: "Есть особая идея? Опишите её в пожеланиях — создадим вместе.",
    },
    image: {
      src: "/images/shop/custom.jpg",
      alt: { ka: "ფიგურა შენი იდეით", en: "Figurine based on your idea", ru: "Фигурка по вашей идее" },
    },
  },
];

export const findProduct = (id: string) => products.find((p) => p.id === id);
export const findVariant = (productId: string, variantId: string) => findProduct(productId)?.variants.find((v) => v.id === variantId);

/** Lowest known price of a product (null when every variant is "on request"). */
export const minPrice = (p: Product) => {
  const priced = p.variants.map((v) => v.price).filter((x): x is number => x !== null);
  return priced.length ? Math.min(...priced) : null;
};

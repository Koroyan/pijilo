/**
 * ─────────────────────────────────────────────────────────────
 *  PIJILO — business settings
 *  Edit prices, delivery fees, social links and the promotion here.
 *  Every part of the site reads from this one file.
 * ─────────────────────────────────────────────────────────────
 */

const facebook = "https://www.facebook.com/profile.php?id=61588386519975";

/** "pijilo.ge", "https://pijilo.ge/" or an empty value → a valid absolute origin (an invalid one would break every page's metadata). */
function siteOrigin(value: string | undefined) {
  const raw = (value ?? "").trim();
  if (!raw) return "http://localhost:3000";
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export const site = {
  name: "PIJILO",
  nameKa: "პიჭილო",

  /**
   * Public address of the site, used for SEO, sitemap and social previews.
   * Set NEXT_PUBLIC_SITE_URL in your hosting settings (e.g. https://pijilo.ge).
   */
  url: siteOrigin(process.env.NEXT_PUBLIC_SITE_URL),

  /**
   * Official social profiles. Set a value to `null` to hide that link everywhere.
   */
  social: {
    facebook,
    instagram: "https://www.instagram.com/pijilo3d/",
    tiktok: "https://www.tiktok.com/@pijilo3d",
  } as Record<"facebook" | "instagram" | "tiktok", string | null>,

  /**
   * Where every "Order" button leads: a Messenger chat with the PIJILO page
   * (checked 2026-10-19 — m.me resolves to the page's message shortlink).
   * To send people to the Facebook page instead, use: orderUrl: facebook,
   */
  orderUrl: "https://m.me/61588386519975",

  /** Second ordering channel: opens a direct message to the Instagram account. Set to null to hide. */
  instagramDm: "https://ig.me/m/pijilo3d" as string | null,

  /**
   * Real social proof only. The Facebook follower count was read from the page on 2026-10-21 —
   * update it now and then, or set to null to hide.
   */
  socialProof: {
    facebookFollowers: "5 800+" as string | null,
  },

  /**
   * Real customer reviews, quoted with permission (leave empty to hide the block).
   * Example: { name: "ნინო", text: { ka: "...", en: "...", ru: "..." } }
   */
  reviews: [] as { name: string; text: Record<"ka" | "en" | "ru", string> }[],

  /** Gentle seasonal note in the hero ("order New Year gifts in time"). */
  seasonal: {
    enabled: true,
  },

  currency: "₾",

  /** Reference prices in GEL — confirm before publishing. */
  sizes: [
    { id: "s15", cm: 15, price: 149, featured: false },
    { id: "s20", cm: 20, price: 249, featured: true },
    { id: "s25", cm: 25, price: 399, featured: false },
  ],

  /**
   * Optional promotion. Keep `enabled: false` unless the owner confirms it is active.
   */
  promotion: {
    enabled: false,
    minFigurines: 2,
    percent: 15,
  },

  /**
   * Business details shown on the legal pages and in the footer (card payment providers require them).
   * Fill these in before going live — empty (null) values are simply not shown.
   */
  legal: {
    /** Registered name, e.g. "ი/მ …" or "შპს …". */
    companyName: null as string | null,
    /** საიდენტიფიკაციო კოდი / personal number of the entrepreneur. */
    idCode: null as string | null,
    address: null as string | null,
    email: null as string | null,
    phone: null as string | null,
  },

  /** Delivery fees in GEL (the admin panel can change them). `null` means "price on request". */
  delivery: {
    tbilisi: 5,
    regions: 10,
    international: null as number | null,
  },
} as const;

export type SizeOption = (typeof site.sizes)[number];
export type SocialKey = keyof typeof site.social;

export const activeSocials = (Object.entries(site.social) as [SocialKey, string | null][])
  .filter((entry): entry is [SocialKey, string] => Boolean(entry[1]))
  .map(([key, href]) => ({ key, href }));

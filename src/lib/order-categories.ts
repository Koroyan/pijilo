/**
 * Categories of personalized orders (the requests table). The reference prefix says which studio an order came from;
 * studios with several products (String Art, Print Lab, Maker, Lithophane, PIJILO) are told apart by the first item's
 * title. Categories with a title are matched before the plain prefix ones.
 * One list for the admin panel and Telegram (headers, #hashtags, the bot's 🗂 orders menu).
 */
export type Category =
  | "figures"
  | "pijilo"
  | "pet"
  | "pop"
  | "bust"
  | "string-art"
  | "string-print"
  | "lithophane"
  | "ornament"
  | "album"
  | "keychain"
  | "topper"
  | "puzzle"
  | "duo"
  | "voice"
  | "shadow"
  | "dual"
  | "paint"
  | "topo"
  | "city"
  | "other";

type Info = { emoji: string; label: string; tag: string; prefix: string | string[]; title?: string; notTitle?: string };
export const CATEGORY: Record<Category, Info> = {
  pijilo: { emoji: "🧑‍🎨", label: "PIJILO ფიგურა", tag: "PIJILO_ფიგურა", prefix: "PJ-" },
  pet: { emoji: "🐾", label: "შინაური ცხოველის ფიგურა", tag: "ცხოველის_ფიგურა", prefix: "PJ-", title: "შინაური ცხოველის ფიგურა" },
  pop: { emoji: "🎎", label: "PIJILO Pop", tag: "PIJILO_Pop", prefix: "POP-" },
  bust: { emoji: "🗿", label: "3D ბიუსტი", tag: "ბიუსტი", prefix: "3D-" },
  lithophane: { emoji: "💡", label: "ლითოფანი", tag: "ლითოფანი", prefix: "LT-" },
  ornament: { emoji: "🎄", label: "საახალწლო სათამაშო", tag: "საახალწლო_სათამაშო", prefix: ["MK-", "LT-"], title: "საახალწლო სათამაშო" },
  album: { emoji: "📖", label: "მინი ფოტოალბომი", tag: "მინი_ფოტოალბომი", prefix: "MK-", title: "მინი ფოტოალბომი" },
  keychain: { emoji: "🔑", label: "სახელიანი ბრელოკი", tag: "ბრელოკი", prefix: "MK-", title: "სახელიანი ბრელოკი" },
  topper: { emoji: "🎂", label: "ტორტის ტოპერი", tag: "ტორტის_ტოპერი", prefix: "MK-", title: "ტორტის ტოპერი" },
  puzzle: { emoji: "🧩", label: "სახელის თავსატეხი", tag: "სახელის_თავსატეხი", prefix: "MK-", title: "სახელის თავსატეხი" },
  duo: { emoji: "🔠", label: "ორი სახელი", tag: "ორი_სახელი", prefix: "MK-", title: "ორი სახელი" },
  voice: { emoji: "🎙", label: "ხმის ქანდაკება", tag: "ხმის_ქანდაკება", prefix: "MK-", title: "ხმის ქანდაკება" },
  "string-art": { emoji: "🧵", label: "String Art", tag: "String_Art", prefix: "SA-", notTitle: "ბეჭდვადი String Art" },
  "string-print": { emoji: "🖨", label: "ბეჭდვადი String Art", tag: "ბეჭდვადი_String_Art", prefix: "SA-", title: "ბეჭდვადი String Art" },
  shadow: { emoji: "🌙", label: "ჩრდილის სანათი", tag: "ჩრდილის_სანათი", prefix: "PL-", title: "ჩრდილის სანათი" },
  dual: { emoji: "🪞", label: "ორი პორტრეტი", tag: "ორი_პორტრეტი", prefix: "PL-" },
  paint: { emoji: "🎨", label: "ოთხფერიანი ნახატი", tag: "ოთხფერიანი_ნახატი", prefix: "PL-", title: "ოთხფერიანი ნახატი" },
  topo: { emoji: "🏔", label: "რელიეფური რუკა", tag: "რელიეფური_რუკა", prefix: "PL-", title: "რელიეფური რუკა" },
  city: { emoji: "🏙", label: "3D ქალაქის რუკა", tag: "ქალაქის_რუკა", prefix: "CM-" },
  figures: { emoji: "🎁", label: "ფიგურები კატალოგიდან", tag: "ფიგურები", prefix: "RQ-" },
  other: { emoji: "📋", label: "სხვა", tag: "სხვა", prefix: "" },
};
/** Display order (the admin tabs and the bot's list). */
export const CATEGORIES = Object.keys(CATEGORY) as Category[];
export const isCategory = (s: string | undefined): s is Category => !!s && Object.hasOwn(CATEGORY, s);
const prefixes = (c: Info) => (Array.isArray(c.prefix) ? c.prefix : c.prefix ? [c.prefix] : []);
/** Matching order: categories that need a title first, then the plain prefix ones. */
const MATCH = [...CATEGORIES.filter((k) => CATEGORY[k].title), ...CATEGORIES.filter((k) => !CATEGORY[k].title)];

/** The category of an order from its reference and the title of its first item. */
export function categoryOf(id: string, firstTitle?: string | null): Category {
  for (const key of MATCH) {
    const c = CATEGORY[key];
    if (!prefixes(c).some((p) => id.startsWith(p))) continue;
    if (c.title && firstTitle !== c.title) continue;
    if (c.notTitle && firstTitle === c.notTitle) continue;
    return key;
  }
  return "other";
}

/** The same rule as SQL (for counts and filters): a CASE expression over the columns id and items. */
export const CATEGORY_SQL = (() => {
  const title = "(CASE WHEN json_valid(items) THEN json_extract(items, '$[0].title') END)";
  const quote = (s: string) => "'" + s.replace(/'/g, "''") + "'";
  const cases = MATCH.filter((k) => prefixes(CATEGORY[k]).length).map((k) => {
    const c = CATEGORY[k];
    const parts = ["(" + prefixes(c).map((p) => `id LIKE ${quote(p + "%")}`).join(" OR ") + ")"];
    if (c.title) parts.push(`${title} = ${quote(c.title)}`);
    if (c.notTitle) parts.push(`IFNULL(${title}, '') <> ${quote(c.notTitle)}`);
    return `WHEN ${parts.join(" AND ")} THEN ${quote(k)}`;
  });
  return `(CASE ${cases.join(" ")} ELSE 'other' END)`;
})();

/** "#ლითოფანი #შეკვეთა": tapping a hashtag in Telegram lists every message with it. */
export const hashtags = (c: Category) => `#${CATEGORY[c].tag} #შეკვეთა`;

/** The first lines of every new-order message in Telegram (references are plain letters, digits and dashes). */
export const orderHeader = (c: Category, reference: string, heading = "ახალი შეკვეთა") => [
  `${CATEGORY[c].emoji} <b>${CATEGORY[c].label}</b> · ${heading}`,
  `№ <code>${reference.replace(/[^\w-]/g, "")}</code>`,
  hashtags(c),
];

// ── status buttons under an order in Telegram (the bot handles the taps: "q:<code>:<reference>") ──
export type RequestStatusKey = "new" | "contacted" | "in_progress" | "done" | "cancelled";
export const STATUS_CODE: Record<string, RequestStatusKey> = { n: "new", c: "contacted", p: "in_progress", d: "done", x: "cancelled" };
const CODE: Record<RequestStatusKey, string> = { new: "n", contacted: "c", in_progress: "p", done: "d", cancelled: "x" };
export const STATUS_ICON: Record<RequestStatusKey, string> = { new: "🆕", contacted: "📞", in_progress: "🛠", done: "✅", cancelled: "✖️" };
type Button = { text: string; callback_data: string } | { text: string; url: string };

/** What can happen next from each status: two buttons at most, plus the admin page on the live site. */
export function requestButtons(reference: string, status: string, adminUrl?: string | null): Button[][] {
  const to = (s: RequestStatusKey, text: string) => ({ text, callback_data: `q:${CODE[s]}:${reference}` });
  const next: Record<string, Button[]> = {
    new: [to("contacted", "📞 დავუკავშირდი"), to("in_progress", "🛠 მზადდება")],
    contacted: [to("in_progress", "🛠 მზადდება"), to("cancelled", "✖️ გაუქმება")],
    in_progress: [to("done", "✅ დასრულდა"), to("cancelled", "✖️ გაუქმება")],
    done: [to("in_progress", "↩️ ხელახლა გახსნა")],
    cancelled: [to("new", "↩️ აღდგენა")],
  };
  return [next[status] ?? [], ...(adminUrl ? [[{ text: "📂 ადმინში გახსნა", url: adminUrl }]] : [])].filter((row) => row.length);
}

import { activeSocials, type SocialKey } from "@/config/site";
import type { Dictionary } from "@/i18n";
import { fill } from "@/lib/format";
import { FacebookIcon, InstagramIcon, TikTokIcon } from "./art";

const icons: Record<SocialKey, typeof FacebookIcon> = {
  facebook: FacebookIcon,
  instagram: InstagramIcon,
  tiktok: TikTokIcon,
};

/** Official profiles from config/site.ts. Profiles set to null are not shown. */
export function SocialLinks({ dict, variant = "pill" }: { dict: Dictionary; variant?: "pill" | "icon" }) {
  return (
    <ul className={variant === "pill" ? "flex flex-wrap justify-center gap-2.5 sm:gap-3" : "flex gap-2"}>
      {activeSocials.map(({ key, href }) => {
        const Icon = icons[key];
        const name = dict.social[key];
        return (
          <li key={key}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={fill(dict.social.opens, { name })}
              className={
                variant === "pill"
                  ? "group inline-flex min-h-12 items-center gap-2.5 rounded-full border border-cocoa/15 bg-paper/70 py-2 pl-2.5 pr-5 text-sm font-semibold text-espresso transition duration-500 ease-soft hover:-translate-y-0.5 hover:border-cocoa/30 hover:bg-paper hover:shadow-soft"
                  : "grid size-11 place-items-center rounded-full border border-cocoa/15 text-cocoa transition duration-500 ease-soft hover:-translate-y-0.5 hover:border-cocoa/30 hover:bg-paper hover:text-espresso"
              }
            >
              {variant === "pill" ? (
                <>
                  <span className="grid size-8 place-items-center rounded-full bg-blush text-cocoa transition-colors duration-500 group-hover:bg-espresso group-hover:text-ivory">
                    <Icon className="size-4" />
                  </span>
                  {name}
                </>
              ) : (
                <Icon className="size-[18px]" />
              )}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

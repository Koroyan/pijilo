import type { Dictionary } from "@/i18n";
import type { ResolvedImage } from "@/lib/images";
import { Accent } from "./Accent";
import { HeartLine, Sparkle, Squiggle, TriHearts } from "./art";
import { Photo } from "./Photo";
import { Reveal } from "./Reveal";

export function GiftInterlude({ dict, image }: { dict: Dictionary; image: ResolvedImage }) {
  const t = dict.gift;

  return (
    <section aria-labelledby="gift-title" className="relative overflow-hidden py-16 sm:py-20 lg:py-28">
      <div className="mx-auto grid max-w-[1240px] items-center gap-10 px-4 sm:px-6 md:grid-cols-12 md:gap-8 lg:gap-16 lg:px-10">
        <Reveal className="relative mx-auto w-full max-w-[420px] md:col-span-5 md:max-w-none">
          {/* organic background shape */}
          <svg aria-hidden="true" viewBox="0 0 400 400" className="absolute -left-[12%] -top-[8%] w-[124%] text-blush">
            <path
              fill="currentColor"
              d="M318 74c42 38 66 98 52 152-14 55-66 104-124 122-58 19-122 6-160-34C47 274 35 205 54 150 73 95 122 54 177 40c55-13 99-4 141 34Z"
            />
          </svg>
          <div className="arch relative mx-auto w-[78%] overflow-hidden shadow-lift">
            <Photo
              image={image}
              placeholderLabel={dict.placeholder.label}
              sizes="(min-width: 768px) 380px, 78vw"
              className="aspect-[3/4] w-full"
              tone="apricot"
            />
          </div>
          <HeartLine className="animate-float-slow absolute bottom-[8%] right-[2%] w-10 text-rose-deep/70" style={{ ["--r" as string]: "-10deg" }} />
          <Sparkle className="animate-float absolute left-[4%] top-[10%] size-5 text-paper" />
        </Reveal>

        <Reveal delay={0.12} className="md:col-span-7 md:pl-4 lg:pl-10">
          <p className="eyebrow">{t.eyebrow}</p>
          <h2 id="gift-title" className="t-display t-h2 mt-5 max-w-[16ch] text-espresso [:lang(ka)_&]:max-w-[20ch]">
            <Accent text={t.title} />
          </h2>
          <Squiggle className="mt-6 w-24 text-rose" />
          <p className="t-lead mt-6 max-w-lg">{t.text}</p>
          <p className="mt-5 flex items-center gap-3 font-display text-2xl italic text-espresso [:lang(ka)_&]:text-lg [:lang(ka)_&]:font-semibold [:lang(ka)_&]:not-italic">
            {t.signature}
            <TriHearts size="size-3" />
          </p>

        </Reveal>
      </div>
    </section>
  );
}

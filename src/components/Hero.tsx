import { ArrowDown } from "lucide-react";
import { site } from "@/config/site";
import type { Dictionary } from "@/i18n";
import { fill, formatPrice } from "@/lib/format";
import type { ResolvedImage } from "@/lib/images";
import { Accent } from "./Accent";
import { CurlyArrow, Heart, HeartLine, Sparkle } from "./art";
import { OrderButton } from "./OrderButton";
import { Photo } from "./Photo";

type HeroProps = {
  dict: Dictionary;
  images: { figurine: ResolvedImage; photo: ResolvedImage };
};

const minPrice = Math.min(...site.sizes.map((s) => s.price));

export function Hero({ dict, images }: HeroProps) {
  const t = dict.hero;
  const example = !images.figurine.src && !images.photo.src;
  const ph = dict.placeholder.label;
  const followers = site.socialProof.facebookFollowers;
  const trust = followers ? [...t.trust, fill(t.followers, { count: followers })] : t.trust;

  return (
    <section id="top" className="relative overflow-hidden pt-[calc(4rem+env(safe-area-inset-top))] md:pt-[76px]">
      {/* soft ambient wash */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -right-[20%] -top-[10%] h-[70vh] w-[70vh] rounded-full bg-blush/50 blur-3xl" />
        <div className="absolute -left-[15%] top-[35%] h-[45vh] w-[45vh] rounded-full bg-cream blur-3xl" />
      </div>

      <div className="mx-auto grid max-w-[1240px] items-center gap-y-7 px-4 pb-14 pt-4 sm:gap-y-8 sm:px-6 sm:pt-6 md:pb-20 md:pt-10 lg:min-h-[min(760px,calc(100svh-76px))] lg:grid-cols-12 lg:gap-x-10 lg:px-10 lg:pb-16 lg:pt-6">
        {/* ── Copy ── */}
        <div className="relative z-10 min-w-0 lg:col-span-6 lg:pr-4">
          {site.seasonal.enabled && (
            <p
              className="intro-rise mb-6 hidden items-center gap-2 rounded-full border border-rose/30 bg-blush/50 py-1.5 pl-2 pr-3.5 text-[12px] font-semibold text-cocoa sm:inline-flex"
              style={{ ["--d" as string]: "0ms" }}
            >
              <span className="grid size-5 place-items-center rounded-full bg-paper">
                <Sparkle className="size-2.5 text-rose-deep" />
              </span>
              {t.season}
            </p>
          )}
          <p className="eyebrow intro-rise" style={{ ["--d" as string]: "80ms" }}>
            {t.eyebrow}
          </p>
          <h1 className="t-display t-hero intro-rise mt-4 max-w-[11ch] text-espresso [:lang(ka)_&]:max-w-[13em] sm:mt-6" style={{ ["--d" as string]: "180ms" }}>
            <Accent text={t.title} />
          </h1>
          <p className="t-lead intro-rise mt-4 max-w-[34rem] sm:mt-7" style={{ ["--d" as string]: "320ms" }}>
            <span className="sm:hidden">{t.leadShort}</span>
            <span className="hidden sm:inline">{t.lead}</span>
          </p>

          <div className="intro-rise mt-6 flex flex-col items-stretch gap-3 sm:mt-9 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4" style={{ ["--d" as string]: "440ms" }}>
            <OrderButton label={t.primary} href="#order" className="w-full shrink-0 justify-between sm:w-auto" />
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 sm:justify-start">
              <a href="#prices" className="nums inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-paper px-3 py-2 text-[12.5px] font-semibold text-espresso shadow-soft ring-1 ring-cocoa/10 sm:px-3.5 sm:text-[13px]">
                <Heart className="size-2.5 text-rose" />
                {fill(t.priceFrom, { price: formatPrice(minPrice) })}
              </a>
              <a href="#gallery" className="link-quiet text-[13px] min-[380px]:text-[14px]">
                {t.secondary}
                <ArrowDown className="size-4" strokeWidth={1.8} />
              </a>
            </div>
          </div>

          <ul
            className="intro-rise mt-7 hidden flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-cocoa sm:flex lg:mt-12"
            style={{ ["--d" as string]: "560ms" }}
          >
            {trust.map((item, i) => (
              <li key={item} className="flex items-center gap-3">
                {i > 0 && <Heart className="size-2 text-rose" />}
                {item}
              </li>
            ))}
          </ul>
        </div>

        {/* ── Composition ── */}
        <div className="relative lg:col-span-6">
          <div className="relative mx-auto aspect-[10/11] w-full max-w-[560px] sm:aspect-[6/5] lg:aspect-[10/11]">
            {/* blush arch behind */}
            <div
              aria-hidden="true"
              className="arch intro-fade absolute right-0 top-[7%] h-[93%] w-[68%] bg-gradient-to-b from-blush to-apricot/70 sm:w-[54%] lg:w-[68%]"
              style={{ ["--d" as string]: "100ms" }}
            />
            {/* main figurine in arch */}
            <div className={`${example ? "rounded-[2rem] intro-fade" : "arch intro-unveil"} absolute right-[7%] top-0 h-[90%] w-[62%] overflow-hidden shadow-lift ring-1 ring-cocoa/5 sm:right-[12%] sm:w-[48%] lg:right-[7%] lg:w-[62%]`}>
              <Photo
                image={example ? { ...images.figurine, src: "/samples/model.webp", alt: t.example + " · " + t.figurineLabel } : images.figurine}
                imgClassName={example ? "object-[41%_center]" : ""}
                placeholderLabel={ph}
                priority
                sizes={example ? "(min-width: 1024px) 900px, (min-width: 640px) 720px, 145vw" : "(min-width: 1024px) 340px, (min-width: 640px) 280px, 62vw"}
                className="h-full w-full"
                tone="cream"
              />
            </div>

            {/* polaroid with the original photo */}
            <figure
              className="polaroid intro-settle absolute bottom-[6%] left-[1%] w-[32%] sm:left-[8%] sm:w-[30%] lg:left-0 lg:w-[33%]"
              style={{ ["--r" as string]: "-6deg", ["--d" as string]: "650ms" }}
            >
              <Photo
                image={example ? { ...images.photo, src: "/samples/photo.webp", alt: t.example + " · " + t.photoLabel } : images.photo}
                placeholderLabel={ph}
                sizes="(min-width: 1024px) 220px, 40vw"
                className="aspect-square w-full rounded-[2px]"
                tone="blush"
              />
              <figcaption className="py-2.5 text-center font-display text-[15px] italic text-cocoa [:lang(ka)_&]:not-italic [:lang(ka)_&]:text-[12px] sm:py-3 sm:text-lg">
                {example ? t.example : t.photoLabel}
              </figcaption>
            </figure>

            {/* hand-drawn arrow photo → figurine */}
            <div className="absolute bottom-[41%] left-[11%] w-[21%] text-cocoa/70 sm:left-[18%] sm:w-[20%] lg:left-[12%] lg:w-[20%]">
              <CurlyArrow drawClass="intro-draw" className="w-full -rotate-[18deg]" />
              <span className="intro-fade absolute -top-6 left-0 whitespace-nowrap font-display text-[15px] italic text-rose-deep [:lang(ka)_&]:not-italic [:lang(ka)_&]:text-[12px] sm:text-lg" style={{ ["--d" as string]: "1500ms" }}>
                {t.figurineLabel}
              </span>
            </div>

            {/* rotating stamp */}
            <div className="intro-fade absolute left-[3%] top-[3%] w-[24%] sm:left-[10%] sm:w-[17%] lg:left-[4%] lg:w-[23%]" style={{ ["--d" as string]: "900ms" }}>
              <svg viewBox="0 0 120 120" className="animate-spin-slow w-full text-cocoa" aria-hidden="true">
                <defs>
                  <path id="stamp-circle" d="M60 60m-46 0a46 46 0 1 1 92 0a46 46 0 1 1-92 0" />
                </defs>
                <circle cx="60" cy="60" r="58" fill="var(--color-paper)" opacity=".85" />
                <text className="fill-current text-[10.5px] font-semibold tracking-[0.18em] [:lang(ka)_&]:text-[10px] [:lang(ka)_&]:tracking-[0.06em]">
                  <textPath href="#stamp-circle" textLength="285">
                    {t.stamp}
                  </textPath>
                </text>
              </svg>
              <Heart className="absolute left-1/2 top-1/2 size-[22%] -translate-x-1/2 -translate-y-1/2 text-rose" />
            </div>

            {/* floating details */}
            <Sparkle className="animate-float absolute right-[2%] top-[4%] size-5 text-apricot sm:size-6" style={{ ["--r" as string]: "0deg" }} />
            <Sparkle className="animate-float-slow absolute bottom-[2%] right-[34%] size-3.5 text-rose" style={{ ["--r" as string]: "12deg", animationDelay: "-3s" }} />
            <HeartLine className="animate-float-slow absolute right-[0%] top-[44%] w-7 text-rose-deep/60 sm:w-9" style={{ ["--r" as string]: "10deg", animationDelay: "-5s" }} />
          </div>

          {/* mobile-only trust line, under the image */}
          <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-[12.5px] text-cocoa sm:hidden">
            {trust.map((item, i) => (
              <li key={item} className="flex items-center gap-3">
                {i > 0 && <Heart className="size-2 text-rose" />}
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

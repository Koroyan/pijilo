import { ArrowDown } from "lucide-react";
import type { Dictionary } from "@/i18n";
import type { ResolvedImage } from "@/lib/images";
import { Sparkle, StepDetails, StepGift, StepPhoto } from "./art";
import { Photo } from "./Photo";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

const illustrations = [StepPhoto, StepDetails, StepGift];

export function Process({ dict, images }: { dict: Dictionary; images: ResolvedImage[] }) {
  const t = dict.process;

  return (
    <section
      id="process"
      aria-labelledby="process-title"
      className="relative overflow-hidden bg-espresso py-24 text-ivory sm:py-28 lg:py-36"
    >
      {/* sculptural edges blending into the ivory sections */}
      <svg aria-hidden="true" viewBox="0 0 1440 60" preserveAspectRatio="none" className="absolute inset-x-0 -top-px h-8 w-full text-ivory sm:h-14">
        <path d="M0 0h1440v8c-240 40-480 52-720 52S240 48 0 8V0Z" fill="currentColor" />
      </svg>
      <svg aria-hidden="true" viewBox="0 0 1440 60" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px h-8 w-full rotate-180 text-ivory sm:h-14">
        <path d="M0 0h1440v8c-240 40-480 52-720 52S240 48 0 8V0Z" fill="currentColor" />
      </svg>

      {/* warm glow */}
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/3 h-[420px] w-[820px] -translate-x-1/2 rounded-full bg-cocoa/50 blur-[110px]" />
      <Sparkle aria-hidden="true" className="animate-float absolute left-[8%] top-[22%] size-4 text-apricot/70" />
      <Sparkle aria-hidden="true" className="animate-float-slow absolute bottom-[18%] right-[9%] size-5 text-rose/70" />

      <div className="relative mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-10">
        <SectionHeading id="process-title" eyebrow={t.eyebrow} title={t.title} align="center" tone="dark" />

        <ol className="relative mx-auto mt-14 max-w-md sm:mt-16 md:grid md:max-w-none md:grid-cols-3 md:gap-8 lg:mt-20 lg:gap-14">
          {/* desktop connector */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1000 80"
            preserveAspectRatio="none"
            className="absolute left-[16%] top-[28px] hidden h-16 w-[68%] text-apricot/60 md:block"
          >
            <path
              d="M0 40C120 -6 260 -6 380 40S640 86 760 40 940 -6 1000 40"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="2 9"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          {t.steps.map((step, i) => {
            const Art = illustrations[i];
            const photo = images[i];
            return (
              <Reveal
                as="li"
                key={step.title}
                delay={i * 0.12}
                className="relative flex gap-5 pb-11 last:pb-0 md:flex-col md:items-center md:gap-0 md:pb-0 md:text-center"
              >
                {/* mobile connector */}
                {i < t.steps.length - 1 && (
                  <span aria-hidden="true" className="absolute bottom-0 left-[39px] top-[92px] border-l border-dashed border-apricot/50 md:hidden" />
                )}
                <div className="relative shrink-0">
                  <div className="relative grid size-20 place-items-center rounded-full bg-cream shadow-[0_20px_40px_-18px_rgb(0_0_0/0.6)] ring-4 ring-ivory/5 md:size-[120px]">
                    {photo?.src ? (
                      <Photo image={photo} placeholderLabel="" sizes="120px" className="size-full rounded-full" />
                    ) : (
                      <Art className="size-14 text-cocoa md:size-20" />
                    )}
                  </div>
                  <span className="absolute -right-1 -top-1 grid size-8 place-items-center rounded-full bg-apricot font-display text-sm font-semibold text-espresso md:right-0 md:top-0 md:size-9">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </div>
                <div className="pt-1 md:mt-8 md:max-w-[19rem] md:pt-0">
                  <h3 className="t-display t-h3 text-ivory">{step.title}</h3>
                  <p className="mt-2.5 text-[15px] leading-relaxed text-ivory/70 md:mt-3">{step.text}</p>
                </div>
              </Reveal>
            );
          })}
        </ol>

        <Reveal className="mt-14 flex justify-center sm:mt-16">
          <a
            href="#prices"
            className="group inline-flex min-h-12 items-center gap-3 rounded-full border border-ivory/20 py-1.5 pl-6 pr-1.5 text-sm font-semibold text-ivory transition-colors duration-500 hover:border-ivory/40 hover:bg-ivory/5"
          >
            {t.cta}
            <span className="grid size-9 place-items-center rounded-full bg-ivory text-espresso transition-transform duration-500 ease-soft group-hover:translate-y-0.5">
              <ArrowDown className="size-4" strokeWidth={2} />
            </span>
          </a>
        </Reveal>
      </div>
    </section>
  );
}

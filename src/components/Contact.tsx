import { site } from "@/config/site";
import { getDelivery } from "@/lib/server/settings";
import type { Dictionary } from "@/i18n";
import { fill, formatPrice } from "@/lib/format";
import { Accent } from "./Accent";
import { Heart, IconGlobe, IconMap, IconPin, InstagramIcon, Sparkle } from "./art";
import { OrderButton } from "./OrderButton";
import { Reveal } from "./Reveal";
import { SocialLinks } from "./SocialLinks";

export function Contact({ dict, mascot }: { dict: Dictionary; mascot: string | null }) {
  const s = dict.shipping;
  const c = dict.contact;
  const d = { ...site.delivery, ...getDelivery() };

  const shipping = [
    { Icon: IconPin, label: s.tbilisi.label, value: fill(s.tbilisi.value, { price: formatPrice(d.tbilisi) }), note: null },
    { Icon: IconMap, label: s.regions.label, value: fill(s.regions.value, { price: formatPrice(d.regions) }), note: null },
    {
      Icon: IconGlobe,
      label: s.international.label,
      value: d.international === null ? s.international.value : formatPrice(d.international),
      note: s.international.note,
    },
  ];

  return (
    <section id="contact" aria-labelledby="contact-title" className="relative pb-20 pt-4 sm:pb-24 lg:pb-32">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-10">
        {/* ── Delivery ── */}
        <Reveal className="mx-auto max-w-5xl">
          <div className="flex flex-col items-center text-center">
            <p className="eyebrow justify-center">{s.eyebrow}</p>
            <h2 className="t-display t-h3 mt-4 max-w-xl text-espresso">{s.title}</h2>
          </div>
          <ul className="mt-8 grid gap-3 sm:mt-10 md:grid-cols-3 md:gap-0 md:divide-x md:divide-cocoa/10 md:rounded-[1.75rem] md:border md:border-cocoa/10 md:bg-paper/60">
            {shipping.map(({ Icon, label, value, note }) => (
              <li
                key={label}
                className="flex items-center gap-4 rounded-2xl border border-cocoa/10 bg-paper/60 px-5 py-4 md:flex-col md:gap-3 md:rounded-none md:border-0 md:bg-transparent md:px-6 md:py-8 md:text-center"
              >
                <Icon className="size-10 shrink-0 text-cocoa md:size-11" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-cocoa">{label}</p>
                  <p className="mt-0.5 font-display text-2xl font-semibold leading-tight text-espresso [:lang(ka)_&]:text-lg">{value}</p>
                  {note && <p className="mt-1 text-[12.5px] leading-snug text-cocoa/80">{note}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Reveal>

        {/* ── Final call to action ── */}
        <Reveal className="relative mt-16 sm:mt-20 lg:mt-24">
          <div className="grain relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-blush via-shell to-cream px-5 pb-10 pt-14 text-center sm:rounded-[2.5rem] sm:px-10 sm:pb-14 sm:pt-20 lg:px-20 lg:pb-20 lg:pt-24">
            {/* sculptural arch inside the card */}
            <div aria-hidden="true" className="absolute left-1/2 top-8 h-[150%] w-[min(560px,92%)] -translate-x-1/2 rounded-t-full border border-paper/80 bg-paper/35" />
            <Sparkle aria-hidden="true" className="animate-float absolute left-[9%] top-[14%] size-5 text-rose-deep/50" />
            <Sparkle aria-hidden="true" className="animate-float-slow absolute bottom-[22%] right-[8%] size-6 text-apricot" />
            <Heart aria-hidden="true" className="animate-float-slow absolute right-[16%] top-[12%] size-3.5 text-rose" />

            <div className="relative">
              {mascot && (
                <div className="relative mx-auto -mt-4 mb-6 w-44 sm:-mt-8 sm:mb-8 sm:w-56">
                  <div aria-hidden="true" className="absolute inset-x-6 bottom-0 h-4 rounded-[50%] bg-cocoa/15 blur-md" />
                  <p className="speech-bubble animate-float-slow absolute -right-5 -top-6 z-10 whitespace-nowrap rounded-2xl rounded-bl-sm bg-paper px-3 py-1.5 text-[11.5px] font-semibold text-espresso shadow-soft ring-1 ring-cocoa/10 sm:-right-24 sm:-top-3 sm:px-3.5 sm:py-2 sm:text-[13.5px]">
                    {c.bubble}
                  </p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={mascot}
                    alt={c.mascotAlt}
                    loading="lazy"
                    decoding="async"
                    className="relative w-full drop-shadow-[0_10px_18px_rgb(112_77_67/0.18)] transition-transform duration-700 ease-soft hover:-translate-y-1 hover:rotate-[-1.5deg]"
                  />
                </div>
              )}
              <p className="eyebrow justify-center">{c.eyebrow}</p>
              <h2 id="contact-title" className="t-display t-h2 mx-auto mt-5 max-w-[15ch] text-espresso [:lang(ka)_&]:max-w-[20ch]">
                <Accent text={c.title} />
              </h2>
              <p className="t-lead mx-auto mt-5 max-w-md">{c.text}</p>

              <div className="mx-auto mt-8 flex max-w-sm flex-col items-stretch justify-center gap-3 sm:mt-10 sm:max-w-none sm:flex-row sm:items-center">
                <OrderButton
                  label={c.cta}
                  wrapperClassName="w-full sm:w-auto"
                  className="min-h-14 w-full justify-between gap-2 pl-5 text-left text-[14px] min-[380px]:pl-6 min-[380px]:text-[15px] sm:w-auto sm:pl-7 sm:text-base"
                />
                {site.instagramDm && (
                  <a
                    href={site.instagramDm}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-burst
                    className="inline-flex min-h-14 w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-full border border-cocoa/20 bg-paper/70 px-5 text-[14.5px] font-semibold text-espresso transition-colors duration-300 hover:border-espresso hover:bg-paper sm:w-auto sm:px-6 sm:text-[15px]"
                  >
                    <InstagramIcon className="size-[18px] shrink-0" />
                    {c.igCta}
                  </a>
                )}
              </div>

              <div className="mx-auto mt-10 max-w-lg border-t border-cocoa/10 pt-8 sm:mt-12">
                <p className="mb-4 text-xs font-semibold tracking-[0.14em] text-cocoa/80 [:lang(ka)_&]:tracking-[0.02em]">{c.follow}</p>
                <SocialLinks dict={dict} />
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

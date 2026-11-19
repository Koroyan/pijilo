import type { Dictionary } from "@/i18n";
import type { ResolvedImage } from "@/lib/images";
import { Accent } from "./Accent";
import { CurlyArrow, Sparkle } from "./art";
import { Gallery, type GalleryTile } from "./Gallery";
import { Photo } from "./Photo";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

export type GalleryEntry = {
  id: string;
  image: ResolvedImage;
  title: string;
  category: string;
  categoryKey: string;
  ratio: string;
  column: 1 | 2 | 3;
};

export function GallerySection({
  dict,
  entries,
  comparison,
}: {
  dict: Dictionary;
  entries: GalleryEntry[];
  comparison: { photo: ResolvedImage; figurine: ResolvedImage } | null;
}) {
  const t = dict.gallery;
  const tones = ["blush", "cream", "apricot"] as const;

  const tiles: GalleryTile[] = entries.map((entry, i) => ({
    id: entry.id,
    src: entry.image.src,
    alt: entry.image.alt,
    title: entry.title,
    category: entry.category,
    ratio: entry.ratio,
    column: entry.column,
    media: (
      <Photo
        image={entry.image}
        placeholderLabel={dict.placeholder.label}
        sizes="(min-width: 1024px) 480px, (min-width: 768px) 40vw, 78vw"
        className="h-full w-full"
        art={entry.categoryKey === "couple" || entry.categoryKey === "family" ? "pair" : "single"}
        tone={tones[i % tones.length]}
      />
    ),
  }));

  return (
    <section id="gallery" aria-labelledby="gallery-title" className="relative py-20 sm:py-24 lg:py-32">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-10">
        <div className="mb-10 flex flex-col gap-6 md:mb-14 md:flex-row md:items-end md:justify-between">
          <SectionHeading id="gallery-title" eyebrow={t.eyebrow} title={t.title} />
          <Sparkle className="animate-float-slow hidden size-8 shrink-0 text-apricot md:mb-6 md:block" />
        </div>

        <Gallery
          tiles={tiles}
          labels={{
            open: t.open,
            swipe: t.swipe,
            moreTitle: t.more.title,
            moreText: t.more.text,
            lightbox: dict.lightbox,
            social: dict.social,
          }}
        />

        {comparison && (
          <div className="mt-20 grid items-center gap-10 sm:mt-24 lg:mt-32 lg:grid-cols-12 lg:gap-12">
            <Reveal className="lg:col-span-4">
              <p className="eyebrow">{t.comparison.eyebrow}</p>
              <h3 className="t-display t-h3 mt-4 text-espresso">
                <Accent text={t.comparison.title} />
              </h3>
              <p className="t-lead mt-4 max-w-md">{t.comparison.text}</p>
            </Reveal>

            <Reveal delay={0.1} className="relative lg:col-span-8">
              <div className="grain relative grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-[2rem] bg-cream px-4 py-8 sm:gap-4 sm:px-10 sm:py-12 lg:px-14">
                <figure className="polaroid -rotate-3 transition-transform duration-700 ease-soft hover:rotate-0">
                  <Photo
                    image={comparison.photo}
                    placeholderLabel={dict.placeholder.label}
                    sizes="(min-width: 1024px) 300px, 40vw"
                    className="aspect-[4/5] w-full rounded-[2px]"
                    tone="cream"
                  />
                  <figcaption className="py-2 text-center font-display text-base italic text-cocoa [:lang(ka)_&]:not-italic [:lang(ka)_&]:text-sm sm:py-3 sm:text-lg">
                    {t.comparison.photo}
                  </figcaption>
                </figure>

                <CurlyArrow className="w-10 text-rose-deep sm:w-20 lg:w-24" />

                <figure className="relative">
                  <div className="arch overflow-hidden shadow-lift">
                    <Photo
                      image={comparison.figurine}
                      placeholderLabel={dict.placeholder.label}
                      sizes="(min-width: 1024px) 300px, 40vw"
                      className="aspect-[4/5] w-full"
                      tone="blush"
                    />
                  </div>
                  <figcaption className="mt-3 text-center font-display text-base italic text-rose-deep [:lang(ka)_&]:not-italic [:lang(ka)_&]:text-sm sm:text-lg">
                    {t.comparison.figurine}
                  </figcaption>
                  <Sparkle className="animate-float absolute -right-2 -top-3 size-5 text-apricot" />
                </figure>
              </div>
            </Reveal>
          </div>
        )}
      </div>
    </section>
  );
}

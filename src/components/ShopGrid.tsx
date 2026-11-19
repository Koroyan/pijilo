"use client";

import { AnimatePresence, LayoutGroup, m } from "motion/react";
import { Check, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { minPrice, products, type ProductCategory } from "@/config/products";
import type { Locale } from "@/i18n/config";
import type { ResolvedImage } from "@/lib/images";
import { fill, formatPrice } from "@/lib/format";
import { burstHearts } from "./Delight";
import { useCart } from "./CartContext";
import { Photo } from "./Photo";

export type ShopLabels = {
  categories: Record<"all" | ProductCategory, string>;
  filterLabel: string;
  optionLabel: string;
  priceOnRequest: string;
  from: string;
  addToCart: string;
  added: string;
  viewCart: string;
  placeholder: string;
};

export function ShopGrid({ locale, labels, images }: { locale: Locale; labels: ShopLabels; images: Record<string, ResolvedImage> }) {
  const [filter, setFilter] = useState<"all" | ProductCategory>("all");
  const categories = Array.from(new Set(products.map((p) => p.category)));
  const visible = filter === "all" ? products : products.filter((p) => p.category === filter);
  const chips: ("all" | ProductCategory)[] = ["all", ...categories];

  return (
    <div>
      {categories.length > 1 && (
        <div role="group" aria-label={labels.filterLabel} className="no-scrollbar -mx-4 mb-8 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          {chips.map((c) => {
            const count = c === "all" ? products.length : products.filter((p) => p.category === c).length;
            const on = filter === c;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter(c)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-[14px] transition-all duration-300 ease-soft ${
                  on ? "border-espresso bg-espresso text-ivory shadow-soft" : "border-cocoa/20 bg-paper/70 text-espresso hover:border-cocoa/45"
                }`}
              >
                {labels.categories[c]}
                <span className={`nums rounded-full px-1.5 text-[11px] font-bold leading-5 ${on ? "bg-ivory/15 text-ivory" : "bg-blush text-cocoa"}`}>{count}</span>
              </button>
            );
          })}
        </div>
      )}

      <LayoutGroup>
        <ul className="grid gap-x-5 gap-y-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-6">
          <AnimatePresence mode="popLayout" initial={false}>
            {visible.map((p) => (
              <m.li
                key={p.id}
                layout
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              >
                <ProductCard productId={p.id} locale={locale} labels={labels} image={images[p.id]} />
              </m.li>
            ))}
          </AnimatePresence>
        </ul>
      </LayoutGroup>
    </div>
  );
}

function ProductCard({
  productId,
  locale,
  labels,
  image,
}: {
  productId: string;
  locale: Locale;
  labels: ShopLabels;
  image: ResolvedImage;
}) {
  const product = products.find((p) => p.id === productId)!;
  const { add, openCart } = useCart();
  const [variantId, setVariantId] = useState(product.variants[Math.min(1, product.variants.length - 1)].id);
  const [justAdded, setJustAdded] = useState(false);
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0];
  const from = minPrice(product);

  const onAdd = (e: React.MouseEvent<HTMLButtonElement>) => {
    add(product.id, variant.id);
    const r = e.currentTarget.getBoundingClientRect();
    burstHearts(r.left + r.width / 2, r.top + r.height / 2);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1800);
  };

  return (
    <article className="group flex h-full flex-col">
      <div className="relative overflow-hidden rounded-[1.75rem] bg-cream shadow-soft ring-1 ring-cocoa/[0.06] transition-shadow duration-700 ease-soft group-hover:shadow-lift">
        <div className="aspect-[4/5] transition-transform duration-[1.2s] ease-soft group-hover:scale-[1.035]">
          <Photo
            image={image}
            placeholderLabel={labels.placeholder}
            sizes="(min-width: 1024px) 300px, (min-width: 640px) 45vw, 92vw"
            className="h-full w-full"
            art={product.art}
            tone={product.category === "custom" ? "apricot" : "blush"}
          />
        </div>
        <span className="absolute left-3 top-3 rounded-full bg-paper/85 px-3 py-1 text-[11.5px] font-semibold text-cocoa backdrop-blur">
          {labels.categories[product.category]}
        </span>
        {product.badge && (
          <span className="absolute right-3 top-3 rounded-full bg-rose-deep px-3 py-1 text-[11.5px] font-semibold text-ivory">
            {product.badge[locale]}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col px-1 pt-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-[1.6rem] font-semibold leading-tight text-espresso [:lang(ka)_&]:text-[1.2rem]">{product.title[locale]}</h3>
          <p className="nums shrink-0 pt-1 text-right text-[13px] font-semibold text-cocoa">
            {from === null ? labels.priceOnRequest : fill(labels.from, { price: formatPrice(from) })}
          </p>
        </div>
        <p className="mt-2 text-[14px] leading-relaxed text-cocoa">{product.description[locale]}</p>

        {product.variants.length > 1 && (
          <fieldset className="mt-4 min-w-0">
            <legend className="sr-only">{labels.optionLabel}</legend>
            <div className="grid grid-cols-3 gap-1.5 rounded-full bg-cream p-1">
              {product.variants.map((v) => (
                <label key={v.id} className="relative min-w-0 cursor-pointer">
                  <input
                    type="radio"
                    name={`variant-${product.id}`}
                    className="peer sr-only"
                    checked={v.id === variant.id}
                    onChange={() => setVariantId(v.id)}
                  />
                  <span className="flex min-h-10 items-center justify-center rounded-full px-1 text-[13px] font-semibold text-cocoa transition-all duration-300 peer-checked:bg-espresso peer-checked:text-ivory peer-checked:shadow-soft peer-focus-visible:ring-2 peer-focus-visible:ring-cocoa">
                    {v.label[locale]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="mt-auto pt-5">
          <div className="mb-3 flex items-baseline justify-between">
            <span className="text-[12.5px] text-cocoa/75">{variant.label[locale]}</span>
            <AnimatePresence mode="wait" initial={false}>
              <m.span
                key={variant.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="nums font-display text-[1.6rem] font-semibold leading-none text-espresso"
              >
                {variant.price === null ? <span className="font-sans text-[14px] text-cocoa">{labels.priceOnRequest}</span> : formatPrice(variant.price)}
              </m.span>
            </AnimatePresence>
          </div>
          <button
            type="button"
            onClick={onAdd}
            className={`btn w-full justify-between pl-5 text-[14.5px] ${justAdded ? "bg-rose-deep text-ivory" : "btn-primary"}`}
            aria-live="polite"
          >
            {justAdded ? labels.added : labels.addToCart}
            <span className="btn-dot bg-ivory text-espresso">
              {justAdded ? <Check className="size-4" strokeWidth={2.4} /> : <ShoppingBag className="size-4" strokeWidth={1.9} />}
            </span>
          </button>
          <div className="flex h-9 items-center justify-center">
            <AnimatePresence>
              {justAdded && (
                <m.button
                  type="button"
                  onClick={openCart}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="link-quiet min-h-9 text-[13.5px]"
                >
                  {labels.viewCart}
                </m.button>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </article>
  );
}

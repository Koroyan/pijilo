import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Clock, Lock, Truck } from "lucide-react";
import { categories, departments, lineCategory, lines } from "@/config/market-taxonomy";
import { site } from "@/config/site";
import { getDictionary } from "@/i18n";
import { isLocale, locales, type Locale } from "@/i18n/config";
import { headerLabels } from "@/i18n/labels";
import { fill, formatPrice } from "@/lib/format";
import { isAvailable, maxOrderQty, onHand, salePercent, stockState, type MarketProduct } from "@/lib/market/catalog";
import { leadLong, stockText } from "@/lib/market/stock-text";
import { getCatalog } from "@/lib/server/catalog";
import { getDelivery } from "@/lib/server/settings";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { Logo } from "@/components/Logo";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { BuyBox } from "@/components/market/BuyBox";
import { ProductCard } from "@/components/market/MarketStore";
import { colorFill, ProductVisual, visualKind } from "@/components/market/ProductVisual";

type Params = { params: Promise<{ locale: string; slug: string }> };

// Product pages are generated on first visit and then cached (no segment above may set dynamicParams = false).
export const dynamicParams = true;
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = getCatalog().bySlug.get(slug);
  if (!isLocale(locale) || !p) return {};
  const lineName = lines[p.line]?.name[locale] ?? "";
  const title = p.custom ? `${p.name}${p.vol ? ` ${p.vol}` : ""} — ${p.brand} | PIJILO` : `${p.name} ${p.ref} — Vallejo ${lineName} | PIJILO`;
  const description = p.custom
    ? `${p.brand} ${p.name}${p.vol ? `, ${p.vol}` : ""} — ${formatPrice(p.price)}. ${p.description ?? ""}`.trim()
    : `${lineName} ${p.ref} ${p.name}${p.vol ? `, ${p.vol}` : ""} — ${formatPrice(p.price)}. ${lines[p.line]?.desc[locale] ?? ""}`;
  return {
    title,
    description,
    alternates: {
      canonical: `/${locale}/market/${slug}`,
      languages: Object.fromEntries(locales.map((l) => [l, `/${l}/market/${slug}`])),
    },
    openGraph: {
      title,
      description,
      url: `/${locale}/market/${slug}`,
      ...(p.image ? { images: [p.image] } : p.photo ? { images: [`/market/img/${p.photo}`] } : {}),
    },
  };
}

function hexDistance(a: string, b: string) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
}

function related(p: MarketProduct, all: MarketProduct[]) {
  if (p.custom) return all.filter((x) => x.category === p.category && x.id !== p.id).slice(0, 8);
  const sameLine = all.filter((x) => x.line === p.line && x.id !== p.id);
  if (p.color) {
    return sameLine
      .filter((x) => x.color)
      .sort((a, b) => hexDistance(a.color!, p.color!) - hexDistance(b.color!, p.color!))
      .slice(0, 8);
  }
  const pos = new Map(all.map((x, n) => [x.id, n]));
  const i = pos.get(p.id) ?? 0;
  return sameLine.sort((a, b) => Math.abs((pos.get(a.id) ?? 0) - i) - Math.abs((pos.get(b.id) ?? 0) - i)).slice(0, 8);
}

export default async function ProductPage({ params }: Params) {
  const { locale, slug } = await params;
  const catalog = getCatalog();
  const p = catalog.bySlug.get(slug);
  if (!isLocale(locale) || !p) notFound();
  const delivery = getDelivery();
  const sale = salePercent(p);
  const available = isAvailable(p);
  const state = stockState(p);
  const st = stockText(locale as Locale);
  const leadDays = catalog.preorder.leadDays;
  const dict = getDictionary(locale);
  const t = dict.market;
  const line = lines[p.line];
  const cat = p.custom ? categories.find((c) => c.id === p.category) : lineCategory(p.line);
  const dept = departments.find((d) => d.id === p.dept);
  const loc = locale as Locale;
  const more = related(p, catalog.products);

  const specs: [string, string | null][] = [
    [t.code, p.custom && p.ref === p.barcode ? null : p.ref],
    [t.barcode, p.barcode],
    [t.series, p.custom ? null : (line?.name[loc] ?? null)],
    [t.type, p.range && !["Color", "Colors"].includes(p.range) ? p.range : null],
    [t.volume, p.vol],
    [dict.market.category, cat ? `${dept?.name[loc]} · ${cat.name[loc]}` : null],
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${p.name} ${p.ref}`,
    sku: p.ref,
    ...(p.barcode && p.barcode.length === 13 ? { gtin13: p.barcode } : {}),
    brand: { "@type": "Brand", name: p.brand },
    category: line?.name.en ?? cat?.name.en,
    description: p.description ?? line?.desc[loc],
    ...(p.image ? { image: `${site.url}${p.image}` } : p.photo ? { image: `${site.url}/market/img/${p.photo}` } : {}),
    offers: {
      "@type": "Offer",
      price: p.price,
      priceCurrency: "GEL",
      availability: `https://schema.org/${state === "in" || state === "low" ? "InStock" : state === "preorder" ? "BackOrder" : "OutOfStock"}`,
      url: `${site.url}/${locale}/market/${p.slug}`,
      seller: { "@type": "Organization", name: site.name },
    },
  };

  const cardLabels = {
    products: t.products, all: t.all, search: t.search, clearSearch: t.clearSearch, sortLabel: t.sortLabel, sort: t.sort,
    filters: t.filters, category: t.category, line: t.line, color: t.color, finish: t.finish, price: t.price, min: t.min,
    max: t.max, clearAll: t.clearAll, showResults: t.showResults, results: t.results, loadMore: t.loadMore, shown: t.shown,
    empty: t.empty, add: t.add, added: t.added, ranges: t.ranges, outOfStock: t.outOfStock, newBadge: t.newBadge,
  };

  const kind = visualKind(p);

  return (
    <>
      <SiteHeader
        locale={loc}
        page="market"
        logo={<Logo />}
        labels={headerLabels(dict)}
      />

      <main id="main" className="pb-28 pt-[calc(4rem+env(safe-area-inset-top))] md:pb-20 md:pt-[76px]">
        <div className="mx-auto max-w-[1320px] px-4 pt-5 sm:px-6 sm:pt-7 lg:px-10">
          <Breadcrumbs
            label={dict.nav.breadcrumb}
            items={[
              { label: dict.nav.homeLink, href: `/${locale}` },
              { label: dict.nav.market, href: `/${locale}/market` },
              p.custom
                ? { label: cat?.name[loc] ?? p.brand, href: `/${locale}/market${cat ? `?cat=${cat.id}` : ""}` }
                : { label: line?.name[loc] ?? "", href: `/${locale}/market?line=${p.line}` },
              { label: p.name },
            ]}
          />

          <div className="mt-5 grid gap-8 md:grid-cols-2 md:gap-10 lg:gap-16">
            {/* visual */}
            <div className="relative">
              <div className="group relative aspect-square overflow-hidden rounded-[1.75rem] bg-plate md:sticky md:top-28">
                {kind === "swatch" && p.color && (
                  // Hover: the exact color floods the plate from the color chip.
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 transition-[clip-path] duration-700 ease-soft [clip-path:circle(0px_at_32px_calc(100%_-_32px))] group-hover:[clip-path:circle(150%_at_32px_calc(100%_-_32px))]"
                    style={{ background: colorFill(p) }}
                  />
                )}
                <div className="absolute inset-0 grid place-items-center p-[12%]">
                  <ProductVisual product={p} size="large" />
                </div>
                {p.color && (
                  <span className="nums absolute bottom-4 left-4 flex items-center gap-2 rounded-full bg-black/55 py-1.5 pl-1.5 pr-3 text-[12px] font-semibold text-white backdrop-blur">
                    <span className="size-5 rounded-full ring-1 ring-white/30" style={{ background: p.color }} />
                    {p.color.toUpperCase()}
                  </span>
                )}
                {kind !== "photo" && kind !== "icon" && (
                  <span className="absolute right-4 top-4 rounded-full bg-black/55 px-2.5 py-1 text-[11px] text-white/90 backdrop-blur">
                    {kind === "swatch" || kind === "palette" ? t.exampleBottle : t.illustrative}
                  </span>
                )}
              </div>
            </div>

            {/* details */}
            <div className="min-w-0">
              {p.custom ? (
                <p className="vx-kicker text-[12px] text-rose-deep">
                  {p.brand}
                  {cat ? ` · ${cat.name[loc]}` : ""}
                </p>
              ) : (
                <Link href={`/${locale}/market?line=${p.line}`} className="vx-kicker text-[12px] text-rose-deep hover:underline">
                  {line?.name[loc]?.startsWith("Vallejo") ? line.name[loc] : `Vallejo · ${line?.name[loc] ?? ""}`}
                </Link>
              )}
              <h1 className="mt-2 text-[1.9rem] font-semibold leading-tight tracking-tight text-espresso sm:text-[2.4rem]">{p.name}</h1>
              <p className="nums mt-2 text-[14px] text-cocoa/75">
                {p.ref}
                {p.vol ? ` · ${p.vol}` : ""}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="nums text-[2rem] font-bold leading-none text-espresso">{formatPrice(p.price)}</p>
                {sale > 0 && (
                  <>
                    <s className="nums text-[1.15rem] font-medium text-cocoa/55">{formatPrice(p.compareAt!)}</s>
                    <span className="nums rounded-full bg-rose-deep px-2.5 py-1 text-[12.5px] font-bold text-white">−{sale}%</span>
                  </>
                )}
              </div>
              {state === "preorder" ? (
                <div className="mt-5 flex gap-3 rounded-2xl bg-cream p-4 ring-1 ring-white/5">
                  <Clock className="mt-0.5 size-5 shrink-0 text-[#f0b44c]" strokeWidth={1.9} />
                  <div>
                    <p className="text-[14.5px] font-semibold text-espresso">{st.preorderTitle}</p>
                    <p className="mt-0.5 text-[13.5px] leading-relaxed text-cocoa">{fill(st.preorderText, { lead: leadLong(leadDays, loc) })}</p>
                  </div>
                </div>
              ) : state === "out" ? (
                <p className="mt-4 text-[14px] font-semibold text-cocoa/70">{st.out}</p>
              ) : (
                <p className={`nums mt-4 flex items-center gap-2.5 text-[14px] font-semibold ${state === "low" ? "text-rose-deep" : "text-[#4cc38a]"}`}>
                  <span className="relative flex size-2.5">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-40 motion-reduce:hidden" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-current" />
                  </span>
                  {fill(state === "low" ? st.low : st.inTitle, { count: onHand(p) })}
                  {state === "in" && <span className="font-medium text-cocoa">· {st.inText}</span>}
                </p>
              )}

              {p.palette && (
                <div className="mt-6">
                  <p className="vx-kicker text-[11px] text-cocoa/70">
                    {t.setColors} · <span className="nums">{p.palette.length}</span>
                  </p>
                  <ul className="mt-2.5 flex flex-wrap gap-1.5">
                    {p.palette.map((c, i) => (
                      <li
                        key={i}
                        title={c.toUpperCase()}
                        className="size-7 rounded-full ring-1 ring-white/15"
                        style={{ background: c, boxShadow: "inset 0 -4px 8px rgb(0 0 0 / 0.18), inset 0 3px 6px rgb(255 255 255 / 0.2)" }}
                      />
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-6">
                <BuyBox
                  productId={p.id}
                  price={formatPrice(p.price)}
                  max={maxOrderQty(p)}
                  onShelf={p.preorder ? onHand(p) : null}
                  partialText={st.partial}
                  lead={leadLong(leadDays, loc)}
                  locale={loc}
                  t={{ addToCart: t.addToCart, buyNow: t.buyNow, added: t.added, qty: t.qty, decrease: dict.cart.decrease, increase: dict.cart.increase, outOfStock: t.outOfStock }}
                />
              </div>

              <ul className="mt-6 space-y-2 rounded-2xl bg-paper p-4 text-[13.5px] text-espresso ring-1 ring-white/5">
                <li className="flex items-center gap-2.5">
                  <Truck className="size-[18px] shrink-0 text-rose-deep" strokeWidth={1.7} />
                  <span className="nums flex flex-wrap gap-x-1.5">
                    <span className="whitespace-nowrap">{dict.shipping.tbilisi.label} {formatPrice(delivery.tbilisi)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">{dict.shipping.regions.label} {formatPrice(delivery.regions)}</span>
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Lock className="size-[18px] text-rose-deep" strokeWidth={1.7} />
                  {t.securePayment}
                </li>
              </ul>

              {(p.description || line) && <p className="mt-7 whitespace-pre-line text-[15px] leading-relaxed text-cocoa">{p.description ?? line?.desc[loc]}</p>}

              <dl className="mt-7 divide-y divide-cocoa/10 border-y border-cocoa/10 text-[14px]">
                {specs
                  .filter((s): s is [string, string] => Boolean(s[1]))
                  .map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[40%_1fr] gap-3 py-2.5">
                      <dt className="text-cocoa/75">{k}</dt>
                      <dd className="nums font-medium text-espresso">{v}</dd>
                    </div>
                  ))}
              </dl>
            </div>
          </div>

          {more.length > 0 && (
            <section className="mt-16 sm:mt-20" aria-labelledby="related-title">
              <div className="mb-5 flex items-end justify-between gap-4">
                <h2 id="related-title" className="vx-title text-[1.7rem] text-espresso">
                  {p.color ? t.similar : t.sameLine}
                </h2>
                {!p.custom && (
                  <Link href={`/${locale}/market?line=${p.line}`} className="link-quiet text-[14px]">
                    {line?.name[loc]} →
                  </Link>
                )}
              </div>
              <ul className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-4 xl:grid-cols-8">
                {more.map((x) => (
                  <li key={x.id} className="w-[44%] shrink-0 snap-start sm:w-auto">
                    <ProductCard product={x} locale={loc} t={cardLabels} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>

      <SiteFooter dict={dict} locale={loc} logo={<Logo className="h-7 sm:h-8" />} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </>
  );
}

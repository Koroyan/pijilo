"use client";

import { AnimatePresence, m } from "motion/react";
import { Check, ChevronDown, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { market } from "@/config/market";
import { categories, colorFamilies, departments, lines, type DepartmentId } from "@/config/market-taxonomy";
import type { Locale } from "@/i18n/config";
import { fill, formatPrice } from "@/lib/format";
import { isAvailable, onHand, salePercent, type MarketProduct } from "@/lib/market/catalog";
import { stockText, type StockText } from "@/lib/market/stock-text";
import { track } from "@/lib/market/track";
import { buildSearchIndex, parseQuery, score, searchFilter } from "@/lib/market/search";
import { lineMedia, mediaUrl } from "@/lib/market/media";
import { useCatalog } from "./CatalogContext";
import { useMarketCart } from "./MarketCart";
import { colorFill, inkOn, isTinted, ProductVisual, visualKind } from "./ProductVisual";
import { STOCK_GREEN, StockLine } from "./StockLine";

export type MarketLabels = {
  products: string;
  all: string;
  search: string;
  clearSearch: string;
  sortLabel: string;
  sort: Record<SortKey, string>;
  filters: string;
  category: string;
  line: string;
  color: string;
  finish: string;
  price: string;
  min: string;
  max: string;
  clearAll: string;
  showResults: string;
  results: string;
  loadMore: string;
  shown: string;
  empty: string;
  add: string;
  added: string;
  ranges: string;
  outOfStock: string;
  newBadge: string;
};

type SortKey = "featured" | "priceAsc" | "priceDesc" | "name" | "code";
type Dept = "all" | DepartmentId;

type Filters = {
  q: string;
  dept: Dept;
  cat: string | null;
  lines: string[];
  colors: string[];
  finish: string[];
  min: string;
  max: string;
  sort: SortKey;
  /** Only products on the shelf right now. */
  stock: boolean;
};

const EMPTY: Filters = { q: "", dept: "all", cat: null, lines: [], colors: [], finish: [], min: "", max: "", sort: "featured", stock: false };
const GENERIC_RANGES = new Set(["Color", "Colors", "Assortment"]);
// Order of the range posters (brochure covers) on the store front.
const POSTER_LINES = [
  "model-color", "model-air", "game-color", "true-metallic", "mecha-color", "metal-color", "premium", "squidmar",
  "game-air", "diorama-fx", "pigment-fx", "weathering-fx", "wash-fx", "aerosol", "scenics", "tools",
  "artist-acrylic", "studio-acrylic", "artist-fluid", "watercolor", "textile", "artist-mediums",
];

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function readUrl(): Filters {
  if (typeof window === "undefined") return EMPTY;
  const s = new URLSearchParams(window.location.search);
  const arr = (k: string) => (s.get(k) ? s.get(k)!.split(",").filter(Boolean) : []);
  const dept = s.get("dept");
  return {
    q: s.get("q") ?? "",
    dept: dept === "models" || dept === "fine-arts" ? dept : "all",
    cat: s.get("cat"),
    lines: arr("line"),
    colors: arr("color"),
    finish: arr("type"),
    min: s.get("min") ?? "",
    max: s.get("max") ?? "",
    sort: (["featured", "priceAsc", "priceDesc", "name", "code"].includes(s.get("sort") ?? "") ? s.get("sort") : "featured") as SortKey,
    stock: s.get("stock") === "1",
  };
}

function writeUrl(f: Filters) {
  const s = new URLSearchParams();
  if (f.q) s.set("q", f.q);
  if (f.dept !== "all") s.set("dept", f.dept);
  if (f.cat) s.set("cat", f.cat);
  if (f.lines.length) s.set("line", f.lines.join(","));
  if (f.colors.length) s.set("color", f.colors.join(","));
  if (f.finish.length) s.set("type", f.finish.join(","));
  if (f.min) s.set("min", f.min);
  if (f.max) s.set("max", f.max);
  if (f.sort !== "featured") s.set("sort", f.sort);
  if (f.stock) s.set("stock", "1");
  const qs = s.toString();
  window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
}

export function MarketStore({ locale, t }: { locale: Locale; t: MarketLabels }) {
  const { products, preorder } = useCatalog();
  const st = stockText(locale, preorder.leadDays);
  const [f, setF] = useState<Filters>(EMPTY);
  const [limit, setLimit] = useState<number>(market.pageSize);
  const [sheet, setSheet] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const dq = useDeferredValue(f.q);

  // Read filters from the URL first; only then start mirroring state back into it
  // (a ref here would let the first write wipe ?line=… before it is read in dev/StrictMode).
  useEffect(() => {
    setF(readUrl());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) writeUrl(f);
  }, [f, hydrated]);

  // Anonymous demand statistics for the owner (lib/market/track.ts): the market was opened.
  useEffect(() => track({ e: "page", p: "market" }), []);

  const update = useCallback((patch: Partial<Filters>) => {
    setF((prev) => ({ ...prev, ...patch }));
    setLimit(market.pageSize);
  }, []);

  // Search index in all three languages (see lib/market/search.ts).
  const index = useMemo(() => buildSearchIndex(products), [products]);
  const terms = useMemo(() => parseQuery(dq), [dq]);
  const found = useMemo(() => searchFilter(index, terms), [index, terms]);

  const minN = Number(f.min) || 0;
  const maxN = Number(f.max) || Infinity;

  const pass = useCallback(
    (p: MarketProduct, skip?: "cat" | "lines" | "colors" | "finish" | "stock") => {
      if (f.dept !== "all" && p.dept !== f.dept) return false;
      if (skip !== "cat" && f.cat && p.category !== f.cat) return false;
      if (skip !== "lines" && f.lines.length && !f.lines.includes(p.line)) return false;
      if (skip !== "colors" && f.colors.length && !(p.family && f.colors.includes(p.family))) return false;
      if (skip !== "finish" && f.finish.length && !(p.range && f.finish.includes(p.range))) return false;
      if (p.price < minN || p.price > maxN) return false;
      if (skip !== "stock" && f.stock && onHand(p) <= 0) return false;
      if (found && !found(p.id)) return false;
      return true;
    },
    [f.dept, f.cat, f.lines, f.colors, f.finish, f.stock, minN, maxN, found],
  );

  const results = useMemo(() => {
    const list = products.filter((p) => pass(p));
    const q = dq.trim();
    const byScore = (p: MarketProduct) => score(index.get(p.id)!, terms, q);
    switch (f.sort) {
      case "priceAsc":
        return list.sort((a, b) => a.price - b.price);
      case "priceDesc":
        return list.sort((a, b) => b.price - a.price);
      case "name":
        return list.sort((a, b) => a.name.localeCompare(b.name));
      case "code":
        return list.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
      default:
        // Best match first; otherwise what is on the shelf right now comes first (stable sort keeps the catalog order).
        return q ? list.sort((a, b) => byScore(b) - byScore(a)) : list.sort((a, b) => Number(onHand(b) > 0) - Number(onHand(a) > 0));
    }
  }, [products, pass, f.sort, dq, index, terms]);

  // What visitors search for, once they stop typing (anonymous, for the owner's statistics).
  // The count is over the whole market, so "nothing found" really means the shop doesn't have it.
  useEffect(() => {
    const q = dq.trim();
    if (q.length < 2 || !found) return;
    const timer = window.setTimeout(() => track({ e: "search", q, n: products.filter((p) => found(p.id)).length }), 1500);
    return () => window.clearTimeout(timer);
  }, [dq, found, products]);

  // Facet counts (each facet ignores its own selection).
  const facet = useMemo(() => {
    const count = (skip: "cat" | "lines" | "colors" | "finish", key: (p: MarketProduct) => string | null) => {
      const map = new Map<string, number>();
      for (const p of products) {
        if (!pass(p, skip)) continue;
        const k = key(p);
        if (k) map.set(k, (map.get(k) ?? 0) + 1);
      }
      return map;
    };
    return {
      cats: count("cat", (p) => p.category),
      lines: count("lines", (p) => p.line),
      colors: count("colors", (p) => p.family),
      finish: count("finish", (p) => (p.range && !GENERIC_RANGES.has(p.range) ? p.range : null)),
    };
  }, [products, pass]);

  // "All products" / "In stock" switch: counts follow the other filters; hidden while nothing is on the shelf at all.
  const anyOnShelf = useMemo(() => products.some((p) => onHand(p) > 0), [products]);
  const avail = useMemo(() => {
    let all = 0;
    let inStock = 0;
    for (const p of products) {
      if (!pass(p, "stock")) continue;
      all += 1;
      if (onHand(p) > 0) inStock += 1;
    }
    return { all, inStock };
  }, [products, pass]);

  const deptCounts = useMemo(() => {
    const c = { all: products.length, models: 0, "fine-arts": 0 } as Record<Dept, number>;
    for (const p of products) c[p.dept] += 1;
    return c;
  }, [products]);

  const activeCount =
    (f.cat ? 1 : 0) + f.lines.length + f.colors.length + f.finish.length + (f.min ? 1 : 0) + (f.max ? 1 : 0) + (f.stock ? 1 : 0);

  const clearAll = () => update({ cat: null, lines: [], colors: [], finish: [], min: "", max: "", q: "", stock: false });

  const filtersPanel = (
    <FacetPanel f={f} t={t} locale={locale} facet={facet} update={update} avail={anyOnShelf ? avail : null} st={st} />
  );

  return (
    <div>
      {/* departments */}
      <div role="tablist" aria-label={t.category} className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto border-b border-cocoa/10 px-4 sm:mx-0 sm:px-0">
        {(["all", "models", "fine-arts"] as Dept[]).map((d) => {
          const on = f.dept === d;
          const label = d === "all" ? t.all : departments.find((x) => x.id === d)!.name[locale];
          return (
            <button
              key={d}
              role="tab"
              aria-selected={on}
              onClick={() => update({ dept: d, cat: null, lines: [] })}
              className={`relative flex min-h-12 shrink-0 items-center gap-2 px-3 text-[14px] font-semibold transition-colors sm:px-4 ${
                on ? "text-espresso" : "text-cocoa/70 hover:text-espresso"
              }`}
            >
              {label}
              <span className="nums text-[12px] font-medium text-cocoa/50">{deptCounts[d]}</span>
              {on && <m.span layoutId="dept-underline" className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-rose-deep" />}
            </button>
          );
        })}
      </div>

      {/* search + sort */}
      <div className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-20 -mx-4 bg-ivory/90 px-4 py-3 backdrop-blur-xl sm:mx-0 sm:px-0 md:top-[76px]">
        <div className="flex items-center gap-2">
          <label className="relative flex min-w-0 flex-1 items-center">
            <Search className="pointer-events-none absolute left-4 size-[18px] text-cocoa/60" strokeWidth={1.8} />
            <input
              type="search"
              value={f.q}
              onChange={(e) => update({ q: e.target.value })}
              placeholder={t.search}
              aria-label={t.search}
              className="h-12 w-full rounded-full border border-cocoa/15 bg-paper pl-11 pr-10 text-[15px] text-espresso shadow-[0_1px_2px_rgb(112_77_67/0.06)] outline-none transition-all placeholder:text-cocoa/45 focus:border-cocoa/40 focus:shadow-[0_0_0_3px_rgb(255_107_44/0.22)] [&::-webkit-search-cancel-button]:hidden"
            />
            {f.q && (
              <button
                type="button"
                onClick={() => update({ q: "" })}
                aria-label={t.clearSearch}
                className="absolute right-2 grid size-8 place-items-center rounded-full text-cocoa/70 hover:bg-blush/60"
              >
                <X className="size-4" strokeWidth={2} />
              </button>
            )}
          </label>
          <button
            type="button"
            onClick={() => setSheet(true)}
            aria-label={activeCount > 0 ? `${t.filters} (${activeCount})` : t.filters}
            className="relative inline-flex h-12 shrink-0 items-center gap-2 rounded-full border border-cocoa/15 bg-paper px-4 text-[14px] font-semibold text-espresso lg:hidden"
          >
            <SlidersHorizontal className="size-4" strokeWidth={1.8} />
            <span className="hidden sm:inline">{t.filters}</span>
            {activeCount > 0 && (
              <span className="nums grid size-5 place-items-center rounded-full bg-espresso text-[11px] text-ivory">{activeCount}</span>
            )}
          </button>
          <SortSelect value={f.sort} onChange={(sort) => update({ sort })} t={t} />
        </div>
      </div>

      {/* range posters (Vallejo brochure covers) */}
      {!f.q && !f.cat && f.lines.length === 0 && (
        <RangeStrip locale={locale} dept={f.dept} title={t.ranges} onPick={(line) => update({ lines: [line] })} />
      )}
      {f.lines.length === 1 && <LineHeader id={f.lines[0]} locale={locale} count={results.length} t={t} />}

      <div className="mt-4 grid gap-8 lg:grid-cols-[250px_1fr] xl:grid-cols-[264px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-[150px] max-h-[calc(100dvh-170px)] overflow-y-auto pb-6 pr-2 [scrollbar-width:thin]">
            {filtersPanel}
          </div>
        </aside>

        <section aria-live="polite" className="min-w-0">
          {anyOnShelf && (
            <AvailabilitySwitch value={f.stock} onChange={(stock) => update({ stock })} counts={avail} st={st} className="mb-3" />
          )}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <p className="nums mr-1 text-[13px] text-cocoa/80">{fill(t.results, { count: results.length })}</p>
            <ActiveChips f={f} t={t} locale={locale} update={update} />
            {activeCount > 0 && (
              <button type="button" onClick={clearAll} className="text-[13px] font-semibold text-rose-deep hover:underline">
                {t.clearAll}
              </button>
            )}
          </div>

          {results.length === 0 ? (
            <div className="grid place-items-center rounded-3xl border border-dashed border-cocoa/20 py-20 text-center">
              <Search className="size-8 text-cocoa/40" strokeWidth={1.4} />
              <p className="mt-3 text-[15px] font-semibold text-espresso">{t.empty}</p>
              {f.stock && avail.all > 0 ? (
                <button type="button" onClick={() => update({ stock: false })} className="link-quiet mt-1 text-[14px]">
                  {st.allProducts} <span className="nums">· {avail.all}</span>
                </button>
              ) : (
                <button type="button" onClick={clearAll} className="link-quiet mt-1 text-[14px]">
                  {t.clearAll}
                </button>
              )}
            </div>
          ) : (
            <>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-4 md:grid-cols-3 xl:grid-cols-4">
                {results.slice(0, limit).map((p) => (
                  <li key={p.id}>
                    <ProductCard product={p} locale={locale} t={t} />
                  </li>
                ))}
              </ul>
              {results.length > limit && (
                <div className="mt-10 flex flex-col items-center gap-3">
                  <div className="h-1 w-48 overflow-hidden rounded-full bg-cocoa/10">
                    <div className="h-full rounded-full bg-espresso" style={{ width: `${(limit / results.length) * 100}%` }} />
                  </div>
                  <p className="nums text-[12.5px] text-cocoa/70">{fill(t.shown, { shown: limit, total: results.length })}</p>
                  <button
                    type="button"
                    onClick={() => setLimit((l) => l + market.pageSize)}
                    className="inline-flex min-h-12 items-center rounded-full border border-cocoa/20 bg-paper px-7 text-[14px] font-semibold text-espresso transition-colors hover:border-espresso hover:bg-espresso hover:text-ivory"
                  >
                    {t.loadMore}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* mobile filter sheet */}
      <AnimatePresence>
        {sheet && (
          <m.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <button type="button" aria-label={t.clearSearch} onClick={() => setSheet(false)} className="absolute inset-0 bg-espresso/40 backdrop-blur-[2px]" />
            <m.div
              role="dialog"
              aria-modal="true"
              aria-label={t.filters}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[1.75rem] bg-ivory shadow-lift"
            >
              <div className="flex items-center justify-between border-b border-cocoa/10 px-5 py-4">
                <p className="text-[17px] font-semibold text-espresso">{t.filters}</p>
                <button type="button" onClick={() => setSheet(false)} aria-label="×" className="grid size-10 place-items-center rounded-full bg-cream">
                  <X className="size-5" strokeWidth={1.8} />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2">
                <div className="border-b border-cocoa/10 py-4">
                  <p className="pb-2.5 text-[12px] font-bold uppercase tracking-[0.1em] text-cocoa [:lang(ka)_&]:normal-case [:lang(ka)_&]:tracking-normal [:lang(ka)_&]:text-[13px]">{t.sortLabel}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(t.sort) as SortKey[]).map((k) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={f.sort === k}
                        onClick={() => update({ sort: k })}
                        className={`inline-flex min-h-9 items-center rounded-full border px-3 text-[13px] ${f.sort === k ? "border-espresso bg-espresso text-ivory" : "border-cocoa/15 bg-paper text-espresso"}`}
                      >
                        {t.sort[k]}
                      </button>
                    ))}
                  </div>
                </div>
                {filtersPanel}
              </div>
              <div className="flex gap-2 border-t border-cocoa/10 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
                <button type="button" onClick={clearAll} className="min-h-12 flex-1 rounded-full border border-cocoa/20 text-[14px] font-semibold text-espresso">
                  {t.clearAll}
                </button>
                <button type="button" onClick={() => setSheet(false)} className="min-h-12 flex-[1.4] rounded-full bg-espresso text-[14px] font-semibold text-ivory">
                  {fill(t.showResults, { count: results.length })}
                </button>
              </div>
            </m.div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ───────────────────────── product card ───────────────────────── */

export function ProductCard({ product, locale, t }: { product: MarketProduct; locale: Locale; t: MarketLabels }) {
  const { add, qtyOf } = useMarketCart();
  const [flash, setFlash] = useState(false);
  const qty = qtyOf(product.id);
  const href = `/${locale}/market/${product.slug}`;
  const kind = visualKind(product);
  const tinted = isTinted(product);
  const sale = salePercent(product);
  const available = isAvailable(product);

  return (
    <article className="group relative flex h-full flex-col">
      <Link
        href={href}
        className="relative block aspect-square overflow-hidden rounded-2xl bg-plate transition-shadow duration-500 group-hover:shadow-soft"
      >
        {kind === "swatch" && product.color && (
          // Exact color: a chip in the corner that floods the whole tile on hover.
          <span
            aria-hidden
            className={`pointer-events-none absolute inset-0 transition-[clip-path] duration-700 ease-soft group-hover:[clip-path:circle(150%_at_22px_calc(100%_-_22px))] ${
              tinted ? "[clip-path:circle(10px_at_22px_calc(100%_-_22px))]" : "[clip-path:circle(0px_at_22px_calc(100%_-_22px))]"
            }`}
            style={{ background: colorFill(product) }}
          />
        )}
        <div className="absolute inset-0 p-[12%] transition-transform duration-700 ease-soft group-hover:scale-[1.04]">
          <ProductVisual product={product} />
        </div>
        {tinted && (
          <span aria-hidden className="pointer-events-none absolute bottom-3 left-3 size-5 rounded-full ring-1 ring-black/15 transition-opacity duration-300 group-hover:opacity-0" />
        )}
        {kind === "swatch" && product.color && (
          <span
            aria-hidden
            className="nums pointer-events-none absolute bottom-2.5 left-3.5 text-[11px] font-semibold tracking-[0.08em] opacity-0 transition-opacity delay-150 duration-300 group-hover:opacity-90"
            style={{ color: inkOn(product.color) }}
          >
            {product.color.toUpperCase()}
          </span>
        )}
        {product.color && kind !== "swatch" && (
          <span className="absolute left-2.5 top-2.5 size-3.5 rounded-full ring-2 ring-white/80" style={{ background: product.color }} />
        )}
        {(sale > 0 || product.custom || !available) && (
          <span className="pointer-events-none absolute right-2.5 top-2.5 flex flex-col items-end gap-1">
            {!available ? (
              <span className="rounded-full bg-black/70 px-2 py-0.5 text-[10.5px] font-bold text-white backdrop-blur">{t.outOfStock}</span>
            ) : sale > 0 ? (
              <span className="nums rounded-full bg-rose-deep px-2 py-0.5 text-[11px] font-bold text-white">−{sale}%</span>
            ) : null}
            {product.custom && available && <span className="rounded-full bg-pj-blue px-2 py-0.5 text-[10.5px] font-bold text-white">{t.newBadge}</span>}
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col px-0.5 pt-2.5">
        <p className="vx-kicker truncate text-[10px] tracking-[0.12em] text-cocoa/60">{lines[product.line]?.name[locale] ?? product.brand}</p>
        <Link href={href} className="mt-0.5 line-clamp-2 text-[14px] font-semibold leading-snug text-espresso hover:underline">
          {product.name}
        </Link>
        <p className="nums mt-1 text-[12px] text-cocoa/65">
          {product.ref}
          {product.vol ? ` · ${product.vol}` : ""}
        </p>
        <StockLine product={product} locale={locale} className="mt-1.5" />
        <div className="mt-auto flex items-center justify-between gap-2 pt-2.5">
          <p className="nums flex flex-wrap items-baseline gap-x-1.5 text-[16px] font-bold text-espresso">
            {formatPrice(product.price)}
            {sale > 0 && <s className="text-[12px] font-medium text-cocoa/55">{formatPrice(product.compareAt!)}</s>}
          </p>
          <button
            type="button"
            disabled={!available}
            onClick={() => {
              add(product.id);
              setFlash(true);
              window.setTimeout(() => setFlash(false), 1200);
            }}
            aria-label={`${t.add}: ${product.name}`}
            className={`relative grid size-10 shrink-0 place-items-center rounded-full transition-all duration-300 active:scale-90 disabled:cursor-not-allowed disabled:opacity-35 ${
              flash ? "bg-rose-deep text-ivory" : "bg-espresso text-ivory hover:bg-cocoa"
            }`}
          >
            {flash ? <Check className="size-[18px]" strokeWidth={2.4} /> : <Plus className="size-[18px]" strokeWidth={2.2} />}
            {qty > 0 && !flash && (
              <span className="nums absolute -right-1 -top-1 grid min-w-[18px] place-items-center rounded-full bg-rose-deep px-1 text-[10.5px] font-bold leading-[18px] text-ivory ring-2 ring-ivory">
                {qty}
              </span>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

/* ───────────────────────── shop by range ───────────────────────── */

function RangeStrip({ locale, dept, title, onPick }: { locale: Locale; dept: Dept; title: string; onPick: (line: string) => void }) {
  const { products } = useCatalog();
  const posters = useMemo(() => {
    const seen = new Set<string>();
    return POSTER_LINES.flatMap((id) => {
      const cover = lineMedia(id)?.cover;
      const items = products.filter((p) => p.line === id);
      if (!cover || !items.length || seen.has(cover) || (dept !== "all" && items[0].dept !== dept)) return [];
      seen.add(cover);
      return [{ id, cover, count: items.length }];
    });
  }, [products, dept]);
  if (!posters.length) return null;
  return (
    <section aria-label={title} className="mt-3">
      <h2 className="vx-kicker mb-3 text-[11.5px] text-cocoa/70">{title}</h2>
      <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:scroll-px-0 sm:gap-4 sm:px-0">
        {posters.map(({ id, cover, count }) => (
          <button key={id} type="button" onClick={() => onPick(id)} className="group w-[128px] shrink-0 snap-start text-left sm:w-[150px]">
            <span className="relative block aspect-[3/4] overflow-hidden rounded-xl bg-paper ring-1 ring-white/10 transition-all duration-500 ease-soft group-hover:-translate-y-1 group-hover:shadow-lift group-hover:ring-rose-deep/60">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={mediaUrl(cover)}
                alt=""
                loading="lazy"
                decoding="async"
                className="size-full object-cover object-top transition-transform duration-700 ease-soft group-hover:scale-[1.04]"
              />
            </span>
            <span className="mt-2 block truncate text-[13px] font-semibold text-espresso">{lines[id]?.name[locale]}</span>
            <span className="nums block text-[11.5px] text-cocoa/60">{count}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ───────────────────────── range header ───────────────────────── */

function LineHeader({ id, locale, count, t }: { id: string; locale: Locale; count: number; t: MarketLabels }) {
  const line = lines[id];
  const media = lineMedia(id);
  if (!line) return null;
  const art = media?.banner ?? media?.cover;
  return (
    <section className="relative isolate mt-3 overflow-hidden rounded-3xl bg-paper ring-1 ring-white/5">
      {art && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={mediaUrl(art)}
          alt=""
          className={`absolute inset-0 -z-10 size-full object-cover ${media?.banner ? "opacity-70" : "scale-110 opacity-30 blur-md"}`}
        />
      )}
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ivory via-ivory/75 to-ivory/5" />
      <div className="flex min-h-[170px] items-end gap-5 p-5 sm:min-h-[220px] sm:p-8">
        {media?.cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaUrl(media.cover)} alt="" className="hidden w-[104px] shrink-0 -rotate-2 rounded-lg shadow-lift ring-1 ring-white/10 sm:block" />
        )}
        <div className="min-w-0 max-w-xl">
          <p className="vx-kicker text-[11px] text-rose-deep">Vallejo</p>
          <h2 className="vx-title mt-1 text-[2.3rem] text-espresso sm:text-[3.4rem]">{line.name[locale]}</h2>
          <p className="mt-2 text-[14px] leading-relaxed text-espresso/80">{line.desc[locale]}</p>
          <p className="nums mt-2 text-[12.5px] text-cocoa/70">{fill(t.results, { count })}</p>
        </div>
        {media?.bottle && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mediaUrl(media.bottle)}
            alt=""
            className="ml-auto hidden h-[170px] w-auto shrink-0 self-end drop-shadow-[0_18px_24px_rgb(0_0_0/0.6)] md:block lg:h-[190px]"
          />
        )}
      </div>
    </section>
  );
}

/* ───────────────────────── filters ───────────────────────── */

type FacetCounts = { cats: Map<string, number>; lines: Map<string, number>; colors: Map<string, number>; finish: Map<string, number> };

function FacetPanel({
  f,
  t,
  locale,
  facet,
  update,
  avail,
  st,
}: {
  f: Filters;
  t: MarketLabels;
  locale: Locale;
  facet: FacetCounts;
  update: (patch: Partial<Filters>) => void;
  /** null = nothing on the shelf at all → the group is hidden. */
  avail: { all: number; inStock: number } | null;
  st: StockText;
}) {
  const [allLines, setAllLines] = useState(false);
  const visibleCats = categories.filter((c) => (f.dept === "all" || c.dept === f.dept) && (facet.cats.get(c.id) ?? 0) > 0);
  const lineIds = Object.keys(lines)
    .filter((id) => (facet.lines.get(id) ?? 0) > 0 || f.lines.includes(id))
    .sort((a, b) => (facet.lines.get(b) ?? 0) - (facet.lines.get(a) ?? 0));
  const shownLines = allLines ? lineIds : lineIds.slice(0, 8);
  const finishes = [...facet.finish.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  const families = colorFamilies.filter((c) => (facet.colors.get(c.id) ?? 0) > 0 || f.colors.includes(c.id));

  return (
    <div className="divide-y divide-cocoa/10">
      {avail && (
        <Group title={st.availability}>
          <div role="radiogroup" aria-label={st.availability} className="space-y-0.5">
            {([false, true] as const).map((stock) => (
              <RadioRow
                key={String(stock)}
                checked={f.stock === stock}
                onChange={() => update({ stock })}
                label={stock ? st.inStock : st.allProducts}
                hint={stock ? st.inStockHint : undefined}
                count={stock ? avail.inStock : avail.all}
                dot={stock ? STOCK_GREEN : undefined}
              />
            ))}
          </div>
        </Group>
      )}
      <Group title={t.category}>
        <ul className="space-y-0.5">
          {visibleCats.map((c) => {
            const on = f.cat === c.id;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => update({ cat: on ? null : c.id, lines: [] })}
                  className={`flex min-h-10 w-full items-center justify-between rounded-lg px-2.5 text-left text-[14px] transition-colors ${
                    on ? "bg-espresso font-semibold text-ivory" : "text-espresso hover:bg-cream"
                  }`}
                >
                  <span className="truncate">{c.name[locale]}</span>
                  <span className={`nums text-[12px] ${on ? "text-ivory/70" : "text-cocoa/50"}`}>{facet.cats.get(c.id) ?? 0}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Group>

      <Group title={t.line}>
        <ul className="space-y-0.5">
          {shownLines.map((id) => (
            <li key={id}>
              <CheckRow
                checked={f.lines.includes(id)}
                onChange={() => update({ lines: toggle(f.lines, id) })}
                label={lines[id].name[locale]}
                count={facet.lines.get(id) ?? 0}
                accent={lines[id].accent}
              />
            </li>
          ))}
        </ul>
        {lineIds.length > 8 && (
          <button type="button" onClick={() => setAllLines((v) => !v)} className="mt-1 inline-flex min-h-9 items-center gap-1 px-2.5 text-[13px] font-semibold text-cocoa hover:text-espresso">
            {allLines ? "−" : `+ ${lineIds.length - 8}`}
            <ChevronDown className={`size-3.5 transition-transform ${allLines ? "rotate-180" : ""}`} />
          </button>
        )}
      </Group>

      {families.length > 0 && (
        <Group title={t.color}>
          <div className="grid grid-cols-6 gap-2">
            {families.map((c) => {
              const on = f.colors.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  title={`${c.name[locale]} (${facet.colors.get(c.id) ?? 0})`}
                  aria-label={c.name[locale]}
                  aria-pressed={on}
                  onClick={() => update({ colors: toggle(f.colors, c.id) })}
                  className={`relative aspect-square rounded-full ring-1 ring-cocoa/15 transition-transform hover:scale-110 ${on ? "ring-2 ring-espresso ring-offset-2 ring-offset-ivory" : ""}`}
                  style={{ background: c.swatch }}
                >
                  {on && <Check className={`absolute inset-0 m-auto size-3.5 ${["white", "yellow", "skin", "metallic", "pink"].includes(c.id) ? "text-espresso" : "text-white"}`} strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </Group>
      )}

      {finishes.length > 1 && (
        <Group title={t.finish}>
          <div className="flex flex-wrap gap-1.5">
            {finishes.map(([name, count]) => {
              const on = f.finish.includes(name);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => update({ finish: toggle(f.finish, name) })}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] transition-colors ${
                    on ? "border-espresso bg-espresso text-ivory" : "border-cocoa/15 bg-paper text-espresso hover:border-cocoa/40"
                  }`}
                >
                  {name}
                  <span className={`nums text-[11px] ${on ? "text-ivory/70" : "text-cocoa/50"}`}>{count}</span>
                </button>
              );
            })}
          </div>
        </Group>
      )}

      <Group title={`${t.price}, ₾`}>
        <div className="flex items-center gap-2">
          <input
            inputMode="numeric"
            value={f.min}
            onChange={(e) => update({ min: e.target.value.replace(/\D/g, "") })}
            placeholder={t.min}
            aria-label={t.min}
            className="field nums h-11 min-h-0 py-0 text-[14px]"
          />
          <span className="text-cocoa/50">–</span>
          <input
            inputMode="numeric"
            value={f.max}
            onChange={(e) => update({ max: e.target.value.replace(/\D/g, "") })}
            placeholder={t.max}
            aria-label={t.max}
            className="field nums h-11 min-h-0 py-0 text-[14px]"
          />
        </div>
      </Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details open className="group/d py-4 first:pt-0">
      <summary className="flex cursor-pointer list-none items-center justify-between pb-2.5 text-[12px] font-bold uppercase tracking-[0.1em] text-cocoa [:lang(ka)_&]:normal-case [:lang(ka)_&]:tracking-normal [:lang(ka)_&]:text-[13px] [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="size-4 text-cocoa/60 transition-transform group-open/d:rotate-180" />
      </summary>
      {children}
    </details>
  );
}

function RadioRow({ checked, onChange, label, hint, count, dot }: { checked: boolean; onChange: () => void; label: string; hint?: string; count: number; dot?: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[14px] text-espresso hover:bg-cream">
      <input type="radio" checked={checked} onChange={onChange} className="peer sr-only" />
      <span className="grid size-[18px] shrink-0 place-items-center rounded-full border border-cocoa/30 transition-colors peer-checked:border-espresso peer-focus-visible:ring-2 peer-focus-visible:ring-cocoa">
        {checked && <span className="size-2.5 rounded-full bg-espresso" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 truncate font-medium">
          {dot && <span className="size-2 shrink-0 rounded-full" style={{ background: dot }} />}
          {label}
        </span>
        {hint && <span className="block truncate text-[12px] text-cocoa/60">{hint}</span>}
      </span>
      <span className="nums text-[12px] text-cocoa/50">{count}</span>
    </label>
  );
}

/** Segmented "All products | ● In stock" switch above the product grid. */
function AvailabilitySwitch({
  value,
  onChange,
  counts,
  st,
  className = "",
}: {
  value: boolean;
  onChange: (stock: boolean) => void;
  counts: { all: number; inStock: number };
  st: StockText;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={st.availability} className={`nums flex w-full rounded-full border border-cocoa/15 bg-paper p-1 sm:inline-flex sm:w-auto ${className}`}>
      {([false, true] as const).map((stock) => {
        const on = value === stock;
        return (
          <button
            key={String(stock)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(stock)}
            className={`inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[13.5px] font-semibold transition-colors sm:flex-none ${
              on ? "bg-espresso text-ivory shadow-sm" : "text-espresso/80 hover:text-espresso"
            }`}
          >
            {stock && <span className="size-2 shrink-0 rounded-full" style={{ background: STOCK_GREEN }} />}
            <span className="truncate">{stock ? st.inStock : st.allProducts}</span>
            <span className={`text-[12px] font-medium ${on ? "text-ivory/70" : "text-cocoa/55"}`}>{stock ? counts.inStock : counts.all}</span>
          </button>
        );
      })}
    </div>
  );
}

function CheckRow({ checked, onChange, label, count, accent }: { checked: boolean; onChange: () => void; label: string; count: number; accent: string }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[14px] text-espresso hover:bg-cream">
      <input type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        className="grid size-[18px] shrink-0 place-items-center rounded-[5px] border border-cocoa/30 transition-colors peer-checked:border-transparent peer-focus-visible:ring-2 peer-focus-visible:ring-cocoa"
        style={checked ? { background: accent } : undefined}
      >
        {checked && <Check className="size-3 text-white" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="nums text-[12px] text-cocoa/50">{count}</span>
    </label>
  );
}

function ActiveChips({ f, t, locale, update }: { f: Filters; t: MarketLabels; locale: Locale; update: (patch: Partial<Filters>) => void }) {
  const chips: { key: string; label: string; onRemove: () => void }[] = [];
  if (f.cat) {
    const c = categories.find((x) => x.id === f.cat);
    chips.push({ key: "cat", label: c?.name[locale] ?? f.cat, onRemove: () => update({ cat: null }) });
  }
  f.lines.forEach((l) => chips.push({ key: `l-${l}`, label: lines[l]?.name[locale] ?? l, onRemove: () => update({ lines: f.lines.filter((x) => x !== l) }) }));
  f.colors.forEach((c) =>
    chips.push({ key: `c-${c}`, label: colorFamilies.find((x) => x.id === c)?.name[locale] ?? c, onRemove: () => update({ colors: f.colors.filter((x) => x !== c) }) }),
  );
  f.finish.forEach((x) => chips.push({ key: `f-${x}`, label: x, onRemove: () => update({ finish: f.finish.filter((y) => y !== x) }) }));
  if (f.min || f.max) chips.push({ key: "price", label: `${f.min || 0}–${f.max || "∞"} ₾`, onRemove: () => update({ min: "", max: "" }) });
  return (
    <>
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          onClick={c.onRemove}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-cream px-3 text-[12.5px] font-medium text-espresso transition-colors hover:bg-blush"
          aria-label={`${t.clearAll}: ${c.label}`}
        >
          {c.label}
          <X className="size-3.5 text-cocoa/70" strokeWidth={2} />
        </button>
      ))}
    </>
  );
}

function SortSelect({ value, onChange, t }: { value: SortKey; onChange: (v: SortKey) => void; t: MarketLabels }) {
  return (
    <label className="relative hidden shrink-0 sm:block">
      <span className="sr-only">{t.sortLabel}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as SortKey)}
        className="h-12 appearance-none rounded-full border border-cocoa/15 bg-paper pl-4 pr-10 text-[14px] font-semibold text-espresso outline-none focus:border-cocoa/40"
      >
        {(Object.keys(t.sort) as SortKey[]).map((k) => (
          <option key={k} value={k}>
            {t.sort[k]}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-cocoa/70" />
    </label>
  );
}

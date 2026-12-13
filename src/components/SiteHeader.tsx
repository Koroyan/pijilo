"use client";

import { AnimatePresence, m } from "motion/react";
import { ArrowUpRight, Gift, Palette, ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";
import type { Locale } from "@/i18n/config";
import { useCart } from "./CartContext";
import { useMarketCartOptional } from "./market/MarketCart";
import { LanguageSwitcher } from "./LanguageSwitcher";

type HeaderLabels = {
  label: string;
  shop: string;
  market: string;
  shopHint: string;
  marketHint: string;
  gallery: string;
  process: string;
  prices: string;
  faq: string;
  order: string;
  cart: string;
  menuOpen: string;
  menuClose: string;
  language: string;
  home: string;
};

export type HeaderPage = "custom" | "home" | "shop" | "order" | "market" | "info";

const SECTIONS = ["gallery", "process", "prices"] as const;

export function SiteHeader({
  locale,
  labels,
  logo,
  page = "home",
}: {
  locale: Locale;
  labels: HeaderLabels;
  logo: React.ReactNode;
  /** Which page the header is on — sets link targets and the active state. */
  page?: HeaderPage;
}) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const figurineCart = useCart();
  const marketCart = useMarketCartOptional();
  // On market pages the bag icon belongs to the market cart.
  const inMarket = page === "market" && marketCart !== null;
  const count = inMarket ? marketCart.count : figurineCart.count;
  const ready = inMarket ? marketCart.ready : figurineCart.ready;
  const openCart = inMarket ? marketCart.open : figurineCart.openCart;

  const onHome = page === "home";
  const prefix = onHome ? "" : `/${locale}`;
  const orderHref = page === "custom" ? "#studio" : page === "home" || page === "order" ? "#order" : `/${locale}/order#order`;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Highlight the section currently on screen (home page only).
  useEffect(() => {
    if (!onHome) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setActiveSection(e.target.id);
        });
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    SECTIONS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    const onTop = () => window.scrollY < 300 && setActiveSection(null);
    window.addEventListener("scroll", onTop, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onTop);
    };
  }, [onHome]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    const onResize = () => window.innerWidth >= 1024 && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [menuOpen]);

  const links = [
    { id: "shop", href: `/${locale}/shop`, label: labels.shop, active: page === "shop" },
    { id: "custom", href: `/${locale}/custom-3d`, label: "Personalized 3D", active: page === "custom" },
    { id: "market", href: `/${locale}/market`, label: labels.market, active: page === "market" },
    ...SECTIONS.map((id) => ({
      id,
      href: `${prefix}#${id}`,
      label: labels[id],
      active: onHome && activeSection === id,
    })),
  ];
  const mobileLinks = [...links.filter((l) => l.id !== "shop" && l.id !== "market"), { id: "faq", href: `${prefix}#faq`, label: labels.faq, active: false }];

  const solid = scrolled || menuOpen || !onHome;

  return (
    <header className="fixed inset-x-0 top-0 z-40 pt-[env(safe-area-inset-top)]">
      <div
        className={`absolute inset-0 -z-10 border-b transition-all duration-500 ease-soft ${
          solid ? "border-cocoa/10 bg-ivory/85 backdrop-blur-xl backdrop-saturate-150" : "border-transparent bg-transparent"
        }`}
      />
      <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-3 px-4 max-[380px]:gap-2 max-[380px]:px-3 sm:px-6 md:h-[76px] lg:px-10">
        <a href={`/${locale}`} aria-label={labels.home} className="-ml-1 flex min-h-11 shrink-0 items-center rounded-lg px-1">
          {logo}
        </a>

        <nav aria-label={labels.label} className="hidden lg:block">
          <ul className="flex items-center gap-0.5">
            {links.map((link) => (
              <li key={link.id} className={link.id === "process" ? "hidden xl:block" : undefined}>
                <a
                  href={link.href}
                  aria-current={link.active ? (link.id === "shop" || link.id === "custom" || link.id === "market" ? "page" : "location") : undefined}
                  className={`group relative inline-flex min-h-11 items-center px-2 text-[13px] font-medium whitespace-nowrap transition-colors duration-300 hover:text-espresso xl:px-3 xl:text-[14px] ${
                    link.active ? "text-espresso" : "text-cocoa"
                  }`}
                >
                  {link.id === "market" && <span aria-hidden="true" className="mr-1.5 size-1.5 rounded-full bg-rose-deep" />}
                  {link.label}
                  <span
                    className={`absolute inset-x-3.5 bottom-2.5 h-px origin-left bg-rose-deep transition-transform duration-500 ease-soft group-hover:scale-x-100 xl:inset-x-4 ${
                      link.active ? "scale-x-100" : "scale-x-0"
                    }`}
                  />
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-0.5 sm:gap-1.5">
          <LanguageSwitcher locale={locale} label={labels.language} />

          <button
            type="button"
            onClick={openCart}
            aria-label={`${labels.cart}${count ? ` (${count})` : ""}`}
            className="relative grid size-11 place-items-center rounded-full text-espresso transition-colors hover:bg-blush/60"
          >
            <ShoppingBag className="size-[21px]" strokeWidth={1.7} />
            <AnimatePresence>
              {ready && count > 0 && (
                <m.span
                  key={count}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.4, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 500, damping: 22 }}
                  className="nums absolute right-0.5 top-0.5 grid min-w-[19px] place-items-center rounded-full bg-rose-deep px-1 text-[11px] font-bold leading-[19px] text-ivory ring-2 ring-ivory"
                >
                  {count}
                </m.span>
              )}
            </AnimatePresence>
          </button>

          <a
            href={orderHref}
            className="group ml-1 hidden h-11 items-center gap-2 rounded-full bg-espresso pl-5 pr-2 text-[13.5px] font-semibold text-ivory transition-colors duration-300 hover:bg-cocoa sm:inline-flex"
          >
            {labels.order}
            <span className="grid size-7 place-items-center rounded-full bg-ivory text-espresso transition-transform duration-500 ease-soft group-hover:-rotate-45">
              <ArrowUpRight className="size-3.5" strokeWidth={2.2} />
            </span>
          </a>

          <button
            type="button"
            className="relative grid size-11 place-items-center rounded-full lg:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? labels.menuClose : labels.menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span
              className={`absolute h-[1.5px] w-5 rounded-full bg-espresso transition-transform duration-500 ease-soft ${
                menuOpen ? "rotate-45" : "-translate-y-[4px]"
              }`}
            />
            <span
              className={`absolute h-[1.5px] rounded-full bg-espresso transition-all duration-500 ease-soft ${
                menuOpen ? "w-5 -rotate-45" : "w-3.5 translate-x-[3px] translate-y-[4px]"
              }`}
            />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <m.div
            id="mobile-menu"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-cocoa/10 bg-ivory/95 backdrop-blur-xl lg:hidden"
          >
            <nav aria-label={labels.label} className="mx-auto max-w-[1240px] px-4 pb-6 pt-3 sm:px-6">
              {/* the two sides of PIJILO */}
              <div className="grid grid-cols-2 gap-2.5">
                <m.a
                  href={`/${locale}/shop`}
                  onClick={() => setMenuOpen(false)}
                  aria-current={page === "shop" ? "page" : undefined}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className={`flex min-h-[136px] flex-col justify-between rounded-[1.5rem] bg-blush/80 p-4 text-espresso ${page === "shop" ? "ring-2 ring-rose-deep/50" : ""}`}
                >
                  <span className="grid size-10 place-items-center rounded-full bg-ivory text-rose-deep">
                    <Gift className="size-5" strokeWidth={1.8} />
                  </span>
                  <span>
                    <span className="block text-[17px] font-semibold leading-tight">{labels.shop}</span>
                    <span className="mt-1 block text-[12.5px] leading-snug text-cocoa">{labels.shopHint}</span>
                  </span>
                </m.a>
                <m.a
                  href={`/${locale}/market`}
                  onClick={() => setMenuOpen(false)}
                  aria-current={page === "market" ? "page" : undefined}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.06, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className={`flex min-h-[136px] flex-col justify-between rounded-[1.5rem] bg-[#141416] p-4 text-[#f5f2ed] ${page === "market" ? "ring-2 ring-[#ff6b2c]/70" : ""}`}
                >
                  <span className="grid size-10 place-items-center rounded-full bg-[#ff6b2c] text-white">
                    <Palette className="size-5" strokeWidth={1.8} />
                  </span>
                  <span>
                    <span className="block text-[17px] font-semibold leading-tight">{labels.market}</span>
                    <span className="mt-1 block text-[12.5px] leading-snug text-[#b9b4ad]">{labels.marketHint}</span>
                  </span>
                </m.a>
              </div>
              <ul className="mt-3 divide-y divide-cocoa/10">
                {mobileLinks.map((link, i) => (
                  <m.li
                    key={link.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.05 * i + 0.05, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <a
                      href={link.href}
                      onClick={() => setMenuOpen(false)}
                      aria-current={link.active ? "page" : undefined}
                      className="flex min-h-[52px] items-center justify-between font-display text-[1.45rem] font-medium text-espresso [:lang(ka)_&]:text-lg [:lang(ka)_&]:font-semibold"
                    >
                      <span className="flex items-center gap-2.5">
                        {link.label}
                        {link.active && <span aria-hidden="true" className="size-1.5 rounded-full bg-rose-deep" />}
                      </span>
                      <span className="font-sans text-xs font-semibold tracking-[0.15em] text-cocoa/60">0{i + 1}</span>
                    </a>
                  </m.li>
                ))}
              </ul>
              <div className="mt-5 grid gap-2.5">
                <a href={orderHref} onClick={() => setMenuOpen(false)} className="btn btn-primary w-full justify-between">
                  {labels.order}
                  <span className="btn-dot">
                    <ArrowUpRight className="size-4" strokeWidth={2} />
                  </span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    openCart();
                  }}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-cocoa/20 bg-paper/70 text-[14px] font-semibold text-espresso"
                >
                  <ShoppingBag className="size-4" strokeWidth={1.8} />
                  {labels.cart}
                  {ready && count > 0 && (
                    <span className="nums rounded-full bg-rose-deep px-2 text-[11px] font-bold leading-5 text-ivory">{count}</span>
                  )}
                </button>
              </div>
            </nav>
          </m.div>
        )}
      </AnimatePresence>
    </header>
  );
}

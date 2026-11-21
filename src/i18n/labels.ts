import type { Dictionary } from "./index";

/** Labels for the site header, shared by every page. */
export const headerLabels = (dict: Dictionary) => ({
  label: dict.nav.label,
  shop: dict.nav.shop,
  market: dict.nav.market,
  shopHint: dict.nav.shopHint,
  marketHint: dict.nav.marketHint,
  gallery: dict.nav.gallery,
  process: dict.nav.process,
  prices: dict.nav.prices,
  faq: dict.nav.faq,
  order: dict.nav.order,
  cart: dict.nav.cart,
  menuOpen: dict.nav.menuOpen,
  menuClose: dict.nav.menuClose,
  language: dict.nav.language,
  home: dict.brand.home,
});

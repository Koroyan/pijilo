/**
 * ─────────────────────────────────────────────────────────────
 *  PIJILO Market (Vallejo) — business settings
 *
 *  Product data comes from the official Vallejo price lists:
 *    npm run market:import   (reads ./vallejo/*.xlsx + *.pdf)
 *  Prices on the site = Vallejo price (EUR) × multiplier × EUR→GEL rate,
 *  rounded up to a whole lari. These are the starting values — the owner changes
 *  them in the admin panel (/admin → Settings), which overrides this file.
 * ─────────────────────────────────────────────────────────────
 */
export const market = {
  /** Which Vallejo price is the base: "unit" = partner (dealer) price, "srp" = suggested retail price. */
  priceBase: "unit" as "unit" | "srp",
  /** Site price = base price × multiplier. */
  multiplier: 3,
  /** EUR → GEL. National Bank of Georgia official rate, valid from 2026-11-20 (nbg.gov.ge). Update now and then. */
  eurToGel: 2.8547,
  rateDate: "2026-11-20",

  /** Show the "official Vallejo partner" badge. Turn on once the partnership is official. */
  officialPartner: false,

  /** Products per "load more" step in the store grid. */
  pageSize: 48,

  /** Max quantity of one product per order. */
  maxQty: 20,

  /**
   * Products that are not on the shelf can still be ordered ("by individual order"): the owner brings them in
   * from the supplier. leadDays = delivery time shown to customers, or null = no time is promised
   * ("we'll agree the delivery time after you order"). Both are editable in /admin → Settings;
   * per product the owner can also switch to "only from stock".
   */
  preorder: { enabled: true, leadDays: null as number | null },

  /**
   * Online payment (Flitt). In test mode the public Flitt test merchant is used and no real money moves.
   * Live payments start as soon as FLITT_MERCHANT_ID and FLITT_SECRET_KEY are set in the environment.
   * FLITT_TEST_MODE: empty = automatic (test until both keys are set), "true" = always test,
   * "false" = always live (without keys the checkout then refuses instead of silently taking test payments).
   */
  payment: {
    provider: "flitt",
    testMode: paymentTestMode(),
  },
} as const;

function paymentTestMode() {
  const flag = (process.env.FLITT_TEST_MODE ?? "").trim().toLowerCase();
  if (flag === "true") return true;
  if (flag === "false") return false;
  return !(process.env.FLITT_MERCHANT_ID && process.env.FLITT_SECRET_KEY);
}

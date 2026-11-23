import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { productImages } from "@/lib/images";
import { Accent } from "./Accent";
import { OrderBuilder } from "./OrderBuilder";
import { SectionHeading } from "./SectionHeading";

export function OrderSection({
  dict,
  locale,
  logo,
  standalone = false,
}: {
  dict: Dictionary;
  locale: Locale;
  logo: string | null;
  standalone?: boolean;
}) {
  const t = dict.builder;
  return (
    <section
      id="order"
      aria-labelledby="order-title"
      className={`relative scroll-mt-20 ${standalone ? "pb-16 pt-3 sm:pb-20 sm:pt-5" : "pb-20 sm:pb-24 lg:pb-32"}`}
    >
      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-10">
        <div
          className={`grain relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-cream via-shell to-blush/60 px-5 sm:rounded-[2.5rem] sm:px-10 lg:px-16 ${
            standalone ? "py-8 sm:py-10 lg:py-12" : "py-12 sm:py-14 lg:py-20"
          }`}
        >
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-paper/50 blur-2xl" />
          <OrderBuilder
            logo={logo}
            locale={locale}
            // Orders are always kept in the admin panel (→ Figurine requests), Telegram is an extra
            // notification: the form sends directly whether or not Telegram is set up.
            direct
            heading={
              standalone ? (
                // The order page: just the page title, the form explains itself.
                <h1 id="order-title" className="t-display t-h2 text-espresso">
                  <Accent text={t.title} />
                </h1>
              ) : (
                <SectionHeading id="order-title" eyebrow={t.eyebrow} title={t.title} />
              )
            }
            images={productImages()}
            labels={{
              ...t,
              unit: dict.pricing.unit,
              total: dict.cart.total,
              plusQuote: dict.cart.plusQuote,
              remove: dict.cart.remove,
              decrease: dict.cart.decrease,
              increase: dict.cart.increase,
              priceOnRequest: dict.shop.priceOnRequest,
            }}
          />
        </div>
      </div>
    </section>
  );
}

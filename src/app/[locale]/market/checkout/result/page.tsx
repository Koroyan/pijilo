import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, CircleX, Clock3, RotateCw } from "lucide-react";
import { site } from "@/config/site";
import { getDictionary } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { headerLabels } from "@/i18n/labels";
import { flittConfig, flittOrderStatus } from "@/lib/flitt";
import { fill } from "@/lib/format";
import { isOrderId, notifyPaidOnce, paymentFailed } from "@/lib/market/orders";
import { orderStatus, SOLD } from "@/lib/server/sales";
import { Logo } from "@/components/Logo";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { ClearMarketCart } from "@/components/market/ClearMarketCart";

export const metadata: Metadata = { title: site.name, robots: { index: false, follow: false } };

export default async function ResultPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = dict.market.result;
  const raw = (await searchParams).order;
  const order = typeof raw === "string" && isOrderId(raw) ? raw : null;

  let kind: "success" | "pending" | "fail" = "fail";
  // Flitt's signed server callback usually arrives first: an order already marked paid is a success
  // without asking Flitt again (and still works if Flitt's status API is briefly unreachable).
  const known = order ? orderStatus(order) : null;
  if (order && known && SOLD.includes(known)) kind = "success";
  else if (order) {
    const s = await flittOrderStatus(order).catch(() => null);
    if (s?.status === "approved") {
      kind = "success";
      await notifyPaidOnce({ orderId: order, amount: s.amount, maskedCard: s.maskedCard, test: flittConfig().test });
    } else if (s?.status === "processing" || s?.status === "created" || !s) kind = "pending";
    else if (s.status === "declined" || s.status === "expired") await paymentFailed(order, flittConfig().test);
  }

  const ui = {
    success: { Icon: CircleCheck, tone: "bg-[#e6f2e9] text-[#2f7a46]", title: t.successTitle, text: fill(t.successText, { order: order ?? "" }) },
    pending: { Icon: Clock3, tone: "bg-pj-sun/25 text-cocoa", title: t.pendingTitle, text: t.pendingText },
    fail: { Icon: CircleX, tone: "bg-blush text-rose-deep", title: t.failTitle, text: t.failText },
  }[kind];

  return (
    <>
      <SiteHeader
        locale={locale}
        page="market"
        logo={<Logo />}
        labels={headerLabels(dict)}
      />
      <main id="main" className="pt-[calc(4rem+env(safe-area-inset-top))] md:pt-[76px]">
        {kind === "success" && <ClearMarketCart />}
        <div className="mx-auto flex max-w-lg flex-col items-center px-5 pb-24 pt-16 text-center sm:pt-24">
          <span className={`grid size-[72px] place-items-center rounded-full ${ui.tone}`}>
            <ui.Icon className="size-9" strokeWidth={1.6} />
          </span>
          <h1 className="mt-6 text-[28px] font-semibold tracking-tight text-espresso sm:text-[32px]">{ui.title}</h1>
          <p className="nums mt-3 text-[15.5px] leading-relaxed text-cocoa">{ui.text}</p>
          {order && kind !== "success" && <p className="nums mt-2 text-[13px] text-cocoa/60">№ {order}</p>}

          <div className="mt-9 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            {kind === "pending" && (
              <a href={`/${locale}/market/checkout/result?order=${order}`} className="btn btn-primary justify-center px-7">
                <RotateCw className="size-4" strokeWidth={2} />
                {t.refresh}
              </a>
            )}
            {kind !== "success" && (
              <Link href={`/${locale}/market/checkout`} className={`btn justify-center px-7 ${kind === "fail" ? "btn-primary" : "border border-cocoa/25 bg-paper text-espresso hover:bg-cream"}`}>
                {t.retry}
              </Link>
            )}
            <Link href={`/${locale}/market`} className={`btn justify-center px-7 ${kind === "success" ? "btn-primary" : "border border-cocoa/25 bg-paper text-espresso hover:bg-cream"}`}>
              {t.continue}
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter dict={dict} locale={locale} logo={<Logo className="h-7 sm:h-8" />} />
    </>
  );
}

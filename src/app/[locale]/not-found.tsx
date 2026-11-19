"use client";

import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getDictionary } from "@/i18n";
import { defaultLocale, isLocale } from "@/i18n/config";
import { FigurineArt } from "@/components/art";

export default function NotFound() {
  const params = useParams<{ locale?: string }>();
  const locale = params?.locale && isLocale(params.locale) ? params.locale : defaultLocale;
  const dict = getDictionary(locale);
  const t = dict.notFound;

  return (
    <main className="grid min-h-svh place-items-center px-6 py-20 text-center">
      <div className="max-w-md">
        <FigurineArt className="mx-auto h-32 text-rose-deep/60" />
        <p className="nums mt-8 text-[13px] font-semibold tracking-[0.2em] text-cocoa">404</p>
        <h1 className="t-display t-h2 mt-3 text-espresso">{t.title}</h1>
        <p className="mt-3 text-[15px] text-cocoa">{t.text}</p>
        <a href={`/${locale}`} className="btn btn-primary mt-8 pr-6">
          <ArrowLeft className="size-4" />
          {t.back}
        </a>
        <p className="mt-6 flex justify-center gap-6 text-[14px]">
          <a href={`/${locale}/shop`} className="link-quiet">
            {dict.nav.shop}
          </a>
          <a href={`/${locale}/market`} className="link-quiet">
            {dict.nav.market}
          </a>
        </p>
      </div>
    </main>
  );
}

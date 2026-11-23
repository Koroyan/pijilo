import Link from "next/link";
import { CircleCheck, CircleDashed, Rocket } from "lucide-react";
import { market } from "@/config/market";
import { site } from "@/config/site";
import { photoSrc } from "@/lib/images";
import { testOrderCount } from "@/lib/server/sales";
import { getSettings } from "@/lib/server/settings";
import { photoSlots } from "@/lib/server/site-photos";
import { telegramConfigured } from "@/lib/telegram";

type Item = { ok: boolean; title: string; text: string; href?: string; cta?: string };

/**
 * "Ready to go live?" — what is still missing before the site takes real orders.
 * Hidden once everything is done. Reads only whether settings exist, never their values.
 */
export function LaunchChecklist() {
  const s = getSettings();
  const slots = photoSlots().filter((p) => p.important);
  const photos = slots.filter((p) => photoSrc(p.key)).length;
  const tests = testOrderCount();
  const b = s.business;
  const backupDays = s.backupAt ? (Date.now() - new Date(s.backupAt).getTime()) / 86400_000 : Infinity;
  const pwLength = (process.env.ADMIN_PASSWORD ?? "").length;

  const items: Item[] = [
    {
      ok: photos >= Math.min(4, slots.length),
      title: `ნამუშევრების ფოტოები · ${photos}/${slots.length}`,
      text: "მთავარი ეკრანი და გალერეა — რეალური ფოტოები ყველაზე მეტად ზრდის შეკვეთებს.",
      href: "/admin/photos",
      cta: "ფოტოების ატვირთვა",
    },
    {
      ok: Boolean(b.companyName && b.idCode && (b.phone || b.email)),
      title: "კომპანიის რეკვიზიტები",
      text: "დასახელება, საიდენტიფიკაციო კოდი, მისამართი, კონტაქტი — საჭიროა ბარათით გადახდისთვის.",
      href: "/admin/settings#business",
      cta: "შევსება",
    },
    {
      ok: !market.payment.testMode,
      title: "რეალური ონლაინ გადახდა",
      text: market.payment.testMode ? "ახლა სატესტო რეჟიმია. სერვერზე ჩაწერე Flitt-ის FLITT_MERCHANT_ID და FLITT_SECRET_KEY." : "Flitt-ის რეალური გადახდები ჩართულია.",
    },
    {
      ok: telegramConfigured(),
      title: "შეტყობინებები Telegram-ში",
      text: "ყველა შეკვეთა მაშინვე მოგივა ტელეფონზე (სერვერზე TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID).",
      href: "/admin/settings#telegram",
      cta: "პარამეტრები",
    },
    {
      ok: site.url.startsWith("https://"),
      title: "საიტის მისამართი (https)",
      text: "სერვერზე NEXT_PUBLIC_SITE_URL — მაგ. https://pijilo.ge (Google, გაზიარება, გადახდის დაბრუნება).",
    },
    {
      ok: pwLength >= 12,
      title: "ძლიერი ადმინის პაროლი",
      text: "ADMIN_PASSWORD — მინიმუმ 12 სიმბოლო, მხოლოდ შენთვის ცნობილი.",
    },
    {
      ok: backupDays <= 14,
      title: "სარეზერვო ასლი",
      text: s.backupAt ? `ბოლო ასლი ${Math.floor(backupDays)} დღის წინ. ჩამოტვირთე კვირაში ერთხელ.` : "ჯერ არ ჩამოგიტვირთავს — ერთი დაჭერაა.",
      href: "/admin/settings#backup",
      cta: "ასლის აღება",
    },
    ...(tests > 0
      ? [
          {
            ok: false,
            title: `სატესტო შეკვეთები · ${tests}`,
            text: "გაშვებამდე წაშალე — სტატისტიკა და მარაგი სუფთა იქნება.",
            href: "/admin/settings#test-orders",
            cta: "წაშლა",
          },
        ]
      : []),
  ];

  const done = items.filter((i) => i.ok).length;
  if (done === items.length) return null;

  return (
    <section className="a-card mb-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
        <h2 className="flex items-center gap-2 text-[15px] font-bold">
          <Rocket className="size-4 text-brand" />
          საიტის გაშვებისთვის მზადყოფნა
        </h2>
        <span className="flex items-center gap-2">
          <span className="h-2 w-28 overflow-hidden rounded-full bg-canvas">
            <span className="block h-full rounded-full bg-good" style={{ width: `${(done / items.length) * 100}%` }} />
          </span>
          <span className="nums text-[12.5px] font-bold text-muted">
            {done}/{items.length}
          </span>
        </span>
      </div>
      <ul className="grid divide-y divide-line sm:grid-cols-2 sm:divide-y-0">
        {items.map((i) => (
          <li key={i.title} className="flex gap-3 px-4 py-3 sm:border-b sm:border-line sm:px-5 sm:odd:border-r">
            {i.ok ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-good" /> : <CircleDashed className="mt-0.5 size-5 shrink-0 text-[#c98a00]" />}
            <span className="min-w-0 flex-1">
              <span className={`block text-[13.5px] font-bold ${i.ok ? "text-muted line-through decoration-1" : "text-ink"}`}>{i.title}</span>
              {!i.ok && <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{i.text}</span>}
              {!i.ok && i.href && (
                <Link href={i.href} className="mt-1 inline-block text-[12.5px] font-bold text-brand hover:underline">
                  {i.cta} →
                </Link>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

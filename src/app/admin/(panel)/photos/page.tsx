import type { Metadata } from "next";
import { Camera, ExternalLink, Lightbulb } from "lucide-react";
import { photoSrc } from "@/lib/images";
import { photoSlots, photoSource } from "@/lib/server/site-photos";
import { PhotoSlotCard, type SlotView } from "@/components/admin/SitePhotos";
import { PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "საიტის ფოტოები" };

/** The owner uploads real photos of PIJILO figurines for every place on the site — no code, no redeploy. */
export default async function PhotosPage() {
  const slots: (SlotView & { group: string; important: boolean })[] = photoSlots().map((s) => ({
    key: s.key,
    label: s.label,
    ratio: s.ratio,
    hint: s.hint,
    group: s.group,
    important: s.important,
    src: photoSrc(s.key),
    source: photoSource(s.key),
  }));
  const done = slots.filter((s) => s.src).length;
  const groups = new Map<string, typeof slots>();
  for (const s of slots) groups.set(s.group, [...(groups.get(s.group) ?? []), s]);

  return (
    <>
      <PageHeader
        title="საიტის ფოტოები"
        subtitle="ატვირთე შენი ნამუშევრების რეალური ფოტოები — საიტზე მაშინვე გამოჩნდება, სამივე ენაზე."
        actions={
          <a href="/ka" target="_blank" rel="noreferrer" className="a-btn-ghost">
            <ExternalLink className="size-4" />
            საიტის ნახვა
          </a>
        }
      />

      <div className="a-card mb-4 grid gap-4 p-4 sm:grid-cols-[1fr_1.4fr] sm:p-5">
        <div>
          <p className="flex items-center gap-2 text-[13px] font-semibold text-muted">
            <Camera className="size-4" />
            ატვირთულია
          </p>
          <p className="nums mt-1 text-[26px] font-bold leading-none">
            {done} <span className="text-[16px] text-muted">/ {slots.length}</span>
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-canvas">
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.max(2, (done / slots.length) * 100)}%` }} />
          </div>
          <p className="mt-2 text-[12.5px] text-muted">სანამ ფოტო არ არის, საიტზე ლამაზი ილუსტრაცია ჩანს.</p>
        </div>
        <div className="rounded-xl bg-canvas p-3.5 text-[13px] leading-relaxed">
          <p className="flex items-center gap-1.5 font-bold text-ink">
            <Lightbulb className="size-4 text-sun" />
            კარგი ფოტოსთვის
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-muted">
            <li>დღის სინათლე, სადა ფონი, ფიგურა ცენტრში.</li>
            <li>ტელეფონის ფოტოც საკმარისია — ზომას სისტემა თვითონ შეამცირებს.</li>
            <li>მიჰყევი ფორმას (ვერტიკალური / კვადრატული) — ფოტო ჩარჩოს მთლიანად შეავსებს.</li>
            <li>მხოლოდ შენი ნამუშევრები; მომხმარებლის ფოტო — მხოლოდ მისი თანხმობით.</li>
          </ul>
        </div>
      </div>

      <div className="space-y-6">
        {[...groups.entries()].map(([group, list]) => (
          <section key={group}>
            <h2 className="mb-2.5 flex items-center justify-between text-[15px] font-bold">
              {group}
              <span className="nums text-[12.5px] font-semibold text-muted">
                {list.filter((s) => s.src).length} / {list.length}
              </span>
            </h2>
            <div className="grid grid-cols-2 items-start gap-2.5 sm:grid-cols-3 sm:gap-3 xl:grid-cols-4">
              {list.map((s) => (
                <PhotoSlotCard key={s.key} slot={{ key: s.key, label: s.label, ratio: s.ratio, hint: s.hint, src: s.src, source: s.source }} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

import { one } from "@/lib/server/db";
import { RequestDelivery } from "@/components/admin/RequestDelivery";
import { BustFiles } from "@/components/admin/BustFiles";
import { StringArtFiles } from "@/components/admin/StringArtFiles";
import { requireAdmin } from "@/lib/admin/auth";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download, MessageCircle, Phone, Send } from "lucide-react";
import { fmtDateTime, gel, intlPhone, REQUEST_STATUS_LABEL, REQUEST_STATUS_TONE } from "@/lib/admin/format";
import { getRequest, parseItems, parsePhotos, requestCategory, REQUEST_STATUSES } from "@/lib/server/requests";
import { CATEGORY } from "@/lib/order-categories";
import { requestStatusAction } from "@/app/admin/actions";
import { NoteForm } from "@/components/admin/NoteForm";
import { Badge, Card, PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "პერსონალური შეკვეთა" };

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const r = getRequest(decodeURIComponent(id));
  if (!r) notFound();
  const globe =
    r.id.startsWith("LT-") &&
    one<{ id: string }>("SELECT reference as id FROM lithophane_orders WHERE reference=? AND json_extract(spec, '$.style')='globe'", r.id);
  const caseBook =
    r.id.startsWith("MK-") &&
    one<{ id: string }>("SELECT reference AS id FROM maker_orders WHERE reference=? AND json_extract(spec, '$.spec.binding')='case'", r.id);
  const items = parseItems(r);
  const photos = parsePhotos(r);
  const digits = intlPhone(r.phone);
  const category = requestCategory(r);

  return (
    <>
      <PageHeader
        back={{ href: "/admin/requests?category=" + category, label: CATEGORY[category].label }}
        title={r.name ?? "შეკვეთა"}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-canvas px-2 py-0.5 text-[12px] font-semibold">
              {CATEGORY[category].emoji} {CATEGORY[category].label}
            </span>
            <Badge tone={REQUEST_STATUS_TONE[r.status]}>{REQUEST_STATUS_LABEL[r.status]}</Badge>
            <span className="nums">
              № {r.id} · {fmtDateTime(r.created_at)}
            </span>
          </span>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-3">
          <Card title={`ფოტოები · ${photos.length}`}>
            {photos.length ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {photos.map((p) => (
                  <a key={p} href={`/admin/media/${p}`} target="_blank" rel="noreferrer" className="group relative block overflow-hidden rounded-xl bg-canvas">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/admin/media/${p}`} alt="" className="aspect-square w-full object-cover transition-transform group-hover:scale-105" />
                    {((p.startsWith("pop/") && p.endsWith("/preview.png")) || (p.startsWith("pijilo/") && p.endsWith("cm.png"))) && <span className="absolute left-2 bottom-2 rounded bg-white/95 px-2 py-1 text-xs">დადასტურებული ესკიზი</span>}
                    {p.startsWith("pijilo/") && p.endsWith(".jpg") && (
                      <span className="absolute left-2 bottom-2 rounded bg-white/95 px-2 py-1 text-xs">
                        {({ "front.jpg": "წინიდან", "back.jpg": "უკნიდან", "left.jpg": "მარცხენა პროფილი", "right.jpg": "მარჯვენა პროფილი" } as Record<string,string>)[p.split("/").at(-1)!]}
                      </span>
                    )}
                    <span className="absolute bottom-2 right-2 grid size-8 place-items-center rounded-full bg-white/90 text-ink opacity-0 transition-opacity group-hover:opacity-100">
                      <Download className="size-4" />
                    </span>
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-[14px] text-muted">ფოტოები Telegram-შია.</p>
            )}
          </Card>

          {r.id.startsWith("3D-") && <BustFiles reference={r.id} />}
          {r.id.startsWith("SA-") && <StringArtFiles reference={r.id} />}
          {r.id.startsWith("LT-") && (
            <Card title="ლითოფანი · საბეჭდი ფაილი">
              <a className="a-btn-primary" href={"/api/lithophane?ref=" + r.id} download>
                <Download className="size-4" /> {globe ? "სფეროს STL" : "STL-ის ჩამოტვირთვა"}
              </a>
              {globe && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <a className="a-btn-primary" href={"/api/lithophane?ref=" + r.id + "&part=base"} download>
                    <Download className="size-4" /> სადგამის STL
                  </a>
                  <a className="a-btn-primary" href={"/api/lithophane?ref=" + r.id + "&part=guide"} download>
                    <Download className="size-4" /> ხის შაბლონი 1:1 · SVG
                  </a>
                </div>
              )}
              <p className="mt-3 text-sm text-muted">
                ზომები მილიმეტრებშია. ბეჭდვამდე სლაისერში შეამოწმე ორიენტაცია, შევსება და საყრდენები. გამოიყენე თეთრი PLA.
                {globe && " ხის შაბლონი დაბეჭდე 100%-ზე. გადაამოწმე 50 მმ-იანი ხაზი და LED მოდულის მორგება."}
              </p>
            </Card>
          )}
          {r.id.startsWith("PL-") && (
            <Card title="Print Lab · საბეჭდი ფაილები">
              {category === "shadow" && (
                <a className="a-btn-primary mr-2 mb-2" href={"/api/print-lab?format=3mf&ref=" + r.id} download>
                  <Download className="size-4" /> ერთიანი 3MF · ყველა ნაწილი
                </a>
              )}
              <a className="a-btn-primary" href={"/api/print-lab?ref=" + r.id} download>
                <Download className="size-4" /> ZIP · STL, 3MF და ინსტრუქცია
              </a>
              <p className="mt-3 text-sm text-muted">
                {category === "shadow"
                  ? "ერთიანი 3MF გახსენი Bambu Studio-ში პროექტად. ნაწილები ფირფიტებზეა განაწილებული. ZIP-ში ასევეა ცალკეული დეტალები, ესკიზი და აწყობის ინსტრუქცია. ბეჭდვამდე შეამოწმე LED-ის დიამეტრი და AMS-ის ფერები."
                  : "ZIP-ში არის მოდელი, სიმულაციის PNG და PIJILO-KA.txt ბეჭდვის ინსტრუქციით. ბეჭდვამდე სლაისერის Preview-ში შეამოწმე ფერების ცვლა. მოდელები ფიზიკურ პრინტერზე ჯერ არ გამოცდილა, ამიტომ პირველად დაბეჭდე მცირე ზომა."}
              </p>
            </Card>
          )}
          {r.id.startsWith("CM-") && (
            <Card title="3D ქალაქის რუკა · საბეჭდი ფაილები">
              <a className="a-btn-primary" href={"/api/city-map?ref=" + r.id} download>
                <Download className="size-4" /> ZIP · Bambu 3MF (AMS), STL და ინსტრუქცია
              </a>
              <p className="mt-3 text-sm text-muted">
                ფაილები შეკვეთის რუკიდან იწყობა (დაახლოებით 10–40 წამი). 3MF-ში ყოველი ფენა (რელიეფი, წყალი, პარკები, გზები,
                შენობები) ცალკე ნაწილია თავისი AMS სლოტით. PIJILO-KA.txt-ში წერია, რომელი ფერი რომელ სლოტში ჩადო და რამდენი
                ცვლა იქნება. პირველად დაბეჭდე 100 მმ ზომა.
              </p>
            </Card>
          )}
          {r.id.startsWith("MK-") && (
            <Card title="PIJILO Maker · საბეჭდი ფაილები">
              {caseBook && (
                <a className="a-btn-primary mr-2 mb-2" href={"/api/maker?format=3mf&ref=" + r.id} download>
                  <Download className="size-4" /> წიგნის კონსტრუქცია · ერთიანი 3MF
                </a>
              )}
              <a className="a-btn-primary" href={"/api/maker?ref=" + r.id} download>
                <Download className="size-4" /> ZIP · Bambu 3MF, STL და ინსტრუქცია
              </a>
              {photos.some((p) => p.startsWith("maker/")) && r.notes?.includes("voice.wav") && (
                <a className="a-btn-primary mt-2" href={`/admin/media/maker/${r.id}/voice.wav`} download>
                  <Download className="size-4" /> ხმის ჩანაწერი · WAV
                </a>
              )}
              <p className="mt-3 text-sm text-muted">
                ZIP-ში თითო ფირფიტაზე ერთი .3mf ფაილია: ფერები, ფერის ცვლის ფენა და პარამეტრები უკვე ჩაწერილია. გახსენი
                Bambu Studio-ში, დააჭირე Slice-ს და Preview-ში შეამოწმე. PIJILO-KA.txt-ში წერია, რომელი ფილამენტი რომელ
                AMS სლოტში ჩადო.
              </p>
            </Card>
          )}
          <Card title="შეკვეთა">
            <ul className="space-y-2 text-[14px]">
              {items.map((it, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span>
                    <span className="font-semibold">{it.title}</span> — {it.variant}
                    {it.qty > 1 ? ` × ${it.qty}` : ""}
                  </span>
                  <span className="nums font-semibold">{it.lineTotal === null ? "შეთანხმებით" : gel(it.lineTotal)}</span>
                </li>
              ))}
            </ul>
            {r.notes && <p className="mt-4 whitespace-pre-line rounded-xl bg-canvas px-3.5 py-3 text-[14px]">📝 {r.notes}</p>}
          </Card>
        </div>

        <div className="space-y-3">
          <RequestDelivery reference={r.id} />
          <Card title="კონტაქტი">
            <div className="space-y-3 text-[14px]">
              <p className="text-[15px] font-bold">{r.name}</p>
              <div className="flex flex-wrap gap-2">
                {r.phone && (
                  <a href={`tel:${r.phone}`} className="a-btn-ghost min-h-9 px-3 text-[13px]">
                    <Phone className="size-4" />
                    {r.phone}
                  </a>
                )}
                {digits && (
                  <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" className="a-btn-ghost min-h-9 px-3 text-[13px]">
                    <MessageCircle className="size-4" />
                    WhatsApp
                  </a>
                )}
                {digits && (
                  <a href={`https://t.me/+${digits}`} target="_blank" rel="noreferrer" className="a-btn-ghost min-h-9 px-3 text-[13px]">
                    <Send className="size-4" />
                    Telegram
                  </a>
                )}
              </div>
              {r.channel && <p className="text-muted">სასურველი არხი: {r.channel}</p>}
              {r.facebook && <p className="text-muted">Facebook: {r.facebook}</p>}
              {r.address && <p>📍 {r.address}</p>}
              <p className="text-muted">ენა: {r.locale}</p>
            </div>
          </Card>

          <Card title="სტატუსი">
            <div className="flex flex-wrap gap-2">
              {REQUEST_STATUSES.filter((s) => s !== r.status).map((s) => (
                <form key={s} action={requestStatusAction}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="status" value={s} />
                  <button type="submit" className={s === "cancelled" ? "a-btn-danger" : "a-btn-ghost"}>
                    {REQUEST_STATUS_LABEL[s]}
                  </button>
                </form>
              ))}
            </div>
          </Card>

          <Card title="შენიშვნა">
            <NoteForm kind="request" id={r.id} note={r.admin_note ?? ""} />
          </Card>
        </div>
      </div>
    </>
  );
}

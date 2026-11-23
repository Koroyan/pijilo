import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CreditCard, MessageCircle, Phone, Truck } from "lucide-react";
import { categories } from "@/config/market-taxonomy";
import { CHANNEL_LABEL, DELIVERY_LABEL, fmtDateTime, gel, intlPhone, ORDER_STATUS_LABEL, ORDER_STATUS_TONE, paymentLabel } from "@/lib/admin/format";
import { toOrderQty } from "@/lib/market/catalog";
import { getCatalog } from "@/lib/server/catalog";
import { getOrder, type OrderStatus } from "@/lib/server/sales";
import { orderStatusAction } from "@/app/admin/actions";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { NoteForm } from "@/components/admin/NoteForm";
import { PrintButton } from "@/components/admin/PrintButton";
import { Badge, Card, PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "შეკვეთა" };

/** Next steps offered for each status. */
const NEXT: Record<OrderStatus, { status: OrderStatus; label: string; primary?: boolean; danger?: boolean }[]> = {
  pending: [
    { status: "paid", label: "გადახდილად მონიშვნა" },
    { status: "cancelled", label: "გაუქმება", danger: true },
  ],
  paid: [
    { status: "shipped", label: "გაგზავნილია", primary: true },
    { status: "completed", label: "ჩაბარდა" },
    { status: "refunded", label: "თანხა დაბრუნდა", danger: true },
  ],
  shipped: [
    { status: "completed", label: "ჩაბარდა", primary: true },
    { status: "refunded", label: "თანხა დაბრუნდა", danger: true },
  ],
  completed: [{ status: "refunded", label: "დაბრუნება / თანხის დაბრუნება", danger: true }],
  cancelled: [{ status: "pending", label: "აღდგენა" }],
  refunded: [{ status: "completed", label: "დაბრუნების გაუქმება" }],
};

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = getOrder(decodeURIComponent(id));
  if (!data) notFound();
  const { order: o, items } = data;
  // Units of each line that were not on the shelf: stored when the order was paid; for a pending order, what it would be now.
  const catalog = getCatalog();
  const later = (it: (typeof items)[number]) => {
    if (o.channel !== "online") return 0;
    if (o.stock_applied) return it.backorder;
    const p = catalog.byId.get(it.product_id);
    return p ? toOrderQty(p, it.qty) : 0;
  };
  // Has the missing stock come in since (the product's count is no longer below zero)?
  const arrived = (it: (typeof items)[number]) => o.stock_applied === 1 && (catalog.byId.get(it.product_id)?.stock ?? 0) >= 0;
  const profit = o.total - o.shipping - o.cost;
  const wa = intlPhone(o.phone);

  return (
    <>
      <PageHeader
        back={{ href: "/admin/orders", label: "შეკვეთები" }}
        title={`№ ${o.id}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={ORDER_STATUS_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
            {o.test ? <Badge tone="amber">სატესტო გადახდა</Badge> : null}
            <span className="nums">
              {CHANNEL_LABEL[o.channel]} · {fmtDateTime(o.created_at)}
            </span>
          </span>
        }
        actions={<PrintButton />}
      />

      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-3">
          {o.channel === "online" && ["pending", "paid"].includes(o.status) && items.some((it) => later(it) > 0) && (
            <p className="flex items-start gap-2.5 rounded-2xl bg-[#fff4d6] px-4 py-3 text-[13.5px] text-[#7a5300]">
              <Truck className="mt-0.5 size-4 shrink-0" />
              <span>
                ამ შეკვეთაში არის პროდუქტი, რომელიც შეკვეთით გაიყიდა (მარაგში არ იყო).{" "}
                {items.some((it) => later(it) > 0 && !arrived(it)) ? (
                  <>
                    გაგზავნამდე ჩამოიტანე —{" "}
                    <Link href="/admin/purchase" className="font-semibold underline">
                      შესაკვეთის სია
                    </Link>
                    .
                  </>
                ) : (
                  <b>ყველაფერი ჩამოვიდა — შეგიძლია გააგზავნო.</b>
                )}
              </span>
            </p>
          )}
          <Card title={`პროდუქცია · ${items.reduce((s, i) => s + i.qty, 0)} ც.`} pad={false}>
            <ul className="divide-y divide-line">
              {items.map((it, i) => (
                <li key={i} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                  <span className="nums mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-canvas text-[13px] font-bold">{it.qty}×</span>
                  <span className="min-w-0 flex-1">
                    <Link href={`/admin/products/${encodeURIComponent(it.product_id)}`} className="block text-[14px] font-semibold text-ink hover:underline">
                      {it.name}
                    </Link>
                    <span className="nums block text-[12.5px] text-muted">
                      {it.ref ?? ""}
                      {it.category ? ` · ${categories.find((c) => c.id === it.category)?.name.ka ?? ""}` : ""} · {gel(it.price)} / ც.
                    </span>
                    {later(it) > 0 && ["pending", "paid"].includes(o.status) && (
                      <span className="mt-1 inline-flex">
                        {arrived(it) ? <Badge tone="green">{later(it)} ც. შეკვეთით · ჩამოვიდა ✓</Badge> : <Badge tone="amber">{later(it)} ც. შეკვეთით · ჯერ არ ჩამოსულა</Badge>}
                      </span>
                    )}
                  </span>
                  <span className="nums text-[14px] font-bold">{gel(it.price * it.qty)}</span>
                </li>
              ))}
            </ul>
            <dl className="nums space-y-1.5 border-t border-line px-4 py-4 text-[14px] sm:px-5">
              <div className="flex justify-between text-muted">
                <dt>პროდუქცია</dt>
                <dd>{gel(o.subtotal)}</dd>
              </div>
              {o.shipping > 0 && (
                <div className="flex justify-between text-muted">
                  <dt>მიწოდება{o.delivery ? ` (${DELIVERY_LABEL[o.delivery] ?? o.delivery})` : ""}</dt>
                  <dd>{gel(o.shipping)}</dd>
                </div>
              )}
              {o.discount > 0 && (
                <div className="flex justify-between text-good">
                  <dt>ფასდაკლება</dt>
                  <dd>−{gel(o.discount)}</dd>
                </div>
              )}
              <div className="flex justify-between pt-1 text-[16px] font-bold text-ink">
                <dt>სულ</dt>
                <dd>{gel(o.total)}</dd>
              </div>
              <div className="no-print flex justify-between pt-1 text-[12.5px] text-muted">
                <dt>თვითღირებულება / მოგება</dt>
                <dd>
                  {gel(o.cost)} / <span className={profit >= 0 ? "text-good" : "text-bad"}>{gel(profit)}</span>
                </dd>
              </div>
            </dl>
          </Card>

          <div className="no-print">
            <Card title="სტატუსის შეცვლა">
              <div className="flex flex-wrap gap-2">
                {NEXT[o.status].map((n) => (
                  <form key={n.status} action={orderStatusAction}>
                    <input type="hidden" name="id" value={o.id} />
                    <input type="hidden" name="status" value={n.status} />
                    {n.danger ? (
                      <ConfirmButton
                        className="a-btn-danger"
                        message={`შეკვეთა № ${o.id}: „${n.label}“? ${o.stock_applied ? "მარაგი დაბრუნდება. " : ""}${n.status === "refunded" ? "თანხას დააბრუნებ Flitt-ის კაბინეტიდან." : ""}`}
                      >
                        {n.label}
                      </ConfirmButton>
                    ) : (
                      <button type="submit" className={n.primary ? "a-btn-primary" : "a-btn-ghost"}>
                        {n.label}
                      </button>
                    )}
                  </form>
                ))}
              </div>
              <p className="a-hint mt-3">
                გაყიდულად ითვლება სტატუსები „გადახდილი“, „გაგზავნილი“ და „დასრულებული“ — მარაგი ამ დროს აკლდება. გაუქმებისას ან დაბრუნებისას მარაგში ავტომატურად ბრუნდება.
              </p>
            </Card>
          </div>
        </div>

        <div className="space-y-3">
          <Card title="მომხმარებელი">
            {o.customer_name || o.phone ? (
              <div className="space-y-3 text-[14px]">
                <p className="text-[15px] font-bold">{o.customer_name || "—"}</p>
                {o.phone && (
                  <div className="no-print flex flex-wrap gap-2">
                    <a href={`tel:${o.phone}`} className="a-btn-ghost min-h-9 px-3 text-[13px]">
                      <Phone className="size-4" />
                      {o.phone}
                    </a>
                    {wa && (
                      <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="a-btn-ghost min-h-9 px-3 text-[13px]">
                        <MessageCircle className="size-4" />
                        WhatsApp
                      </a>
                    )}
                  </div>
                )}
                <p className="hidden print:block">{o.phone}</p>
                {o.email && <p className="text-muted">{o.email}</p>}
                {(o.address || o.city) && (
                  <p className="flex gap-2">
                    <Truck className="mt-0.5 size-4 shrink-0 text-muted" />
                    <span>
                      {o.delivery ? `${DELIVERY_LABEL[o.delivery] ?? o.delivery}: ` : ""}
                      {[o.city, o.address].filter(Boolean).join(", ")}
                    </span>
                  </p>
                )}
                {o.note && <p className="rounded-xl bg-canvas px-3 py-2 text-[13.5px]">💬 {o.note}</p>}
              </div>
            ) : (
              <p className="text-[14px] text-muted">მაღაზიის გაყიდვა, მომხმარებლის მონაცემების გარეშე.</p>
            )}
          </Card>

          <Card title="გადახდა">
            <dl className="nums space-y-2 text-[13.5px]">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">მეთოდი</dt>
                <dd className="flex items-center gap-1.5 font-semibold">
                  <CreditCard className="size-4 text-muted" />
                  {paymentLabel(o.payment_method, o.channel)}
                </dd>
              </div>
              {o.masked_card && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">ბარათი</dt>
                  <dd className="font-semibold">{o.masked_card}</dd>
                </div>
              )}
              {o.payment_ref && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Flitt ID</dt>
                  <dd className="font-semibold">{o.payment_ref}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-muted">გადახდის დრო</dt>
                <dd className="font-semibold">{fmtDateTime(o.paid_at)}</dd>
              </div>
            </dl>
          </Card>

          <div className="no-print">
            <Card title="შენიშვნა (მხოლოდ შენთვის)">
              <NoteForm kind="order" id={o.id} note={o.admin_note ?? ""} />
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}

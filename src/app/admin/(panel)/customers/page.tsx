import type { Metadata } from "next";
import { Download, MessageCircle, Phone, Users } from "lucide-react";
import { fmtDate, gel, intlPhone } from "@/lib/admin/format";
import { customers } from "@/lib/server/sales";
import { Empty, PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "მომხმარებლები" };

export default async function CustomersPage() {
  const rows = customers(300);
  return (
    <>
      <PageHeader
        title="მომხმარებლები"
        subtitle="ვინ ყიდულობს და რამდენს ხარჯავს — ტელეფონის ნომრის მიხედვით"
        actions={
          <a href="/admin/export/customers" className="a-btn-ghost">
            <Download className="size-4" />
            CSV
          </a>
        }
      />
      <div className="a-card overflow-hidden">
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((c) => {
              const wa = intlPhone(c.phone);
              return (
                <li key={c.phone} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-[14px] font-bold text-brand-ink">{(c.name || "?").slice(0, 1)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-bold">{c.name || "—"}</span>
                    <span className="nums block text-[12.5px] text-muted">
                      {c.phone}
                      {c.email ? ` · ${c.email}` : ""} · ბოლო {fmtDate(c.last)}
                    </span>
                  </span>
                  <span className="nums text-right">
                    <span className="block text-[14px] font-bold">{gel(c.spent)}</span>
                    <span className="block text-[12px] text-muted">{c.orders} შეკვეთა</span>
                  </span>
                  <span className="flex gap-1.5">
                    <a href={`tel:${c.phone}`} className="grid size-9 place-items-center rounded-lg ring-1 ring-line hover:bg-canvas" aria-label="დარეკვა">
                      <Phone className="size-4" />
                    </a>
                    {wa && (
                      <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="grid size-9 place-items-center rounded-lg ring-1 ring-line hover:bg-canvas" aria-label="WhatsApp">
                        <MessageCircle className="size-4" />
                      </a>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty icon={<Users className="size-5" />} title="მომხმარებლები ჯერ არ არის" text="პირველი გადახდილი შეკვეთის შემდეგ აქ გამოჩნდებიან." />
        )}
      </div>
    </>
  );
}

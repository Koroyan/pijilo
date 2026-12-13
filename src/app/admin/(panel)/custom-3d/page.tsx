import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth";
import { fmtDateTime, REQUEST_STATUS_LABEL, REQUEST_STATUS_TONE } from "@/lib/admin/format";
import { dailyLimit, enabled, usage } from "@/lib/bust/jobs";
import { all, one } from "@/lib/server/db";
import { PageHeader, Card, Stat, Badge } from "@/components/admin/ui";

export const metadata = { title: "Custom 3D" };
type Entry = { id: string; name: string; created_at: string; status: string; stage: string };
export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireAdmin();
  const limit = 20;
  const total = one<{ n: number }>("SELECT count(*) AS n FROM bust_jobs WHERE reference IS NOT NULL")?.n ?? 0;
  const page = Math.max(1, Math.min(Math.ceil(total / limit), Math.floor(Number((await searchParams).page)) || 1));
  const rows = all<Entry>(
    `SELECT r.id,r.name,r.created_at,r.status,b.stage FROM bust_jobs b JOIN requests r ON b.reference=r.id ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
    limit,
    (page - 1) * limit,
  );
  const today = usage();
  return (
    <>
      <PageHeader
        title="Custom 3D"
        subtitle="პერსონალური ბიუსტები"
        actions={
          <Link href="/ka/custom-3d/bust" className="a-btn-ghost">
            სტუდიის ნახვა ↗
          </Link>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="შეკვეთები" value={total} hint="ფოტოები და ფაილები შეკვეთაშია" />
        <Stat
          label="გენერაცია"
          value={enabled() ? "ავტომატური" : "ხელით"}
          tone={enabled() ? "good" : "warn"}
          hint={enabled() ? "OpenAI + Tripo" : "ავტომატური გენერაცია გამორთულია"}
        />
        <Stat
          label="დღევანდელი პორტრეტები"
          value={today.used + " / " + dailyLimit()}
          hint="წყვილი ითვლება ორად · განახლება 00:00 UTC"
        />
      </div>
      <Card title="შეკვეთები და საბეჭდი ფაილები">
        {rows.length === 0 ? (
          <p className="text-sm text-muted">ჯერ არ არის შეკვეთები.</p>
        ) : (
          rows.map((r) => (
            <Link
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3 text-sm hover:text-brand"
              href={"/admin/requests/" + r.id}
            >
              <span>
                <b>{r.name}</b>
                <small className="block text-muted">
                  {r.id} · {fmtDateTime(r.created_at)}
                </small>
              </span>
              <span className="flex flex-wrap gap-2">
                <Badge tone={r.stage === "ready" ? "green" : "amber"}>
                  {r.stage === "ready" ? "STL მზადაა" : "ხელით დასამუშავებელი"}
                </Badge>
                <Badge tone={REQUEST_STATUS_TONE[r.status]}>{REQUEST_STATUS_LABEL[r.status]}</Badge>
              </span>
            </Link>
          ))
        )}
        {total > limit && (
          <div className="mt-4 flex justify-between">
            {page > 1 && <Link href={"?page=" + (page - 1)}>← წინა</Link>}
            {page * limit < total && <Link href={"?page=" + (page + 1)}>შემდეგი →</Link>}
          </div>
        )}
      </Card>
      <p className="mt-4 text-xs text-muted">
        სარეზერვო ასლისთვის ცალკე შეინახე DATA_DIR/uploads/busts დირექტორიაც. მოდელები ადმინის ZIP-ში არ შედის.
      </p>
    </>
  );
}

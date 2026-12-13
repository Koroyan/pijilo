import { Download } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { one } from "@/lib/server/db";
import { toJob, type Row } from "@/lib/bust/jobs";
import { views } from "@/lib/bust/shared";
import { Card } from "./ui";

const labels = { front: "წინ", left: "მარცხნივ", back: "უკან", right: "მარჯვნივ" };
export async function BustFiles({ reference }: { reference: string }) {
  await requireAdmin();
  const row = one<Row>("SELECT * FROM bust_jobs WHERE reference=?", reference);
  if (!row) return null;
  const job = toJob(row);
  const url = (file: string) => "/api/bust?id=" + job.id + "&file=" + file;
  return (
    <Card title="Custom 3D · სახელოსნო">
      <div className="space-y-4 text-sm">
        <p className="text-xs text-muted">
          {job.spec.automatic ? "AI" : "ხელით"} · თანხმობა{" "}
          {new Date(job.spec.consentAt).toLocaleString("ka-GE", { timeZone: "Asia/Tbilisi" })}
          {row.approved && " · ხედები დამტკიცებულია"}
        </p>
        {Array.from({ length: job.spec.photos.length }, (_, i) => (
          <div key={i}>
            <h3 className="mb-2 font-bold">
              {job.spec.count === 2 && job.spec.photos.length === 1 ? "წყვილის საერთო ბიუსტი" : "პორტრეტი " + (i + 1)} ·{" "}
              {job.spec.photos[i]} ფოტო
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {views.map(
                (v, k) =>
                  job.completed > 4 * i + k && (
                    <a
                      key={v}
                      className="rounded-xl border border-line p-1 text-center text-xs hover:border-brand"
                      href={url(i + "-" + v + ".png")}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <img
                        src={url(i + "-" + v + ".png")}
                        className="mb-1 aspect-square w-full rounded-lg object-contain"
                        alt={labels[v]}
                      />
                      {labels[v]}
                    </a>
                  ),
              )}
            </div>
            {job.models > i && (
              <a className="a-btn-ghost mt-2" href={url(i + ".glb")} download>
                <Download size={15} />
                GLB · {i + 1}
              </a>
            )}
          </div>
        ))}
        {job.stage === "ready" ? (
          <>
            <a className="a-btn-ghost" href={url("print.stl")} download>
              <Download size={16} />
              ჩამოტვირთე STL · {job.mm?.join(" × ")} მმ
            </a>
            <p className="rounded-lg bg-sun/15 p-3">
              ბეჭდვამდე Bambu Studio-ში გადაამოწმე ზომა, პროფილები, საყრდენები, წარწერა და სადგამთან შეერთება.
            </p>
          </>
        ) : (
          <p className="rounded-lg bg-sun/15 p-3">მოდელი ხელით მოსამზადებელია. {job.problem && <code>{job.problem}</code>}</p>
        )}
      </div>
    </Card>
  );
}

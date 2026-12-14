import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { one } from "@/lib/server/db";
import { drainStringArt, retryStringArt } from "@/lib/string-art/jobs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Download } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { folder } from "@/lib/string-art/server";
import { Card } from "./ui";

type Summary = {
  printRotation?: number;
  lines: number;
  metres: number;
  style?: "printed" | "nail";
  grams?: number;
  minutes?: number;
  parts: number;
  files: string[];
  mm: number[];
};
const SHAPE: Record<string, string> = { circle: "წრე", square: "კვადრატი", heart: "გული" };

/** Admin → request: the String Art preview, the frame to print and the winding instructions. */
export async function StringArtFiles({ reference }: { reference: string }) {
  await requireAdmin();
  const job = one<{ state: string }>("SELECT state FROM string_art_jobs WHERE reference=?", reference);
  async function retry() {
    "use server";
    await requireAdmin();
    retryStringArt(reference);
    after(drainStringArt);
    revalidatePath("/admin/requests/" + reference);
  }
  const dir = folder(reference);
  const read = (f: string) => readFile(join(dir, f), "utf8").then(JSON.parse, () => null);
  const [params, summary, problem] = await Promise.all([
    read("params.json") as Promise<Record<string, unknown> | null>,
    read("summary.json") as Promise<Summary | null>,
    readFile(join(dir, "problem.txt"), "utf8").catch(() => ""),
  ]);
  if (!params) return null;
  const url = (file: string) => `/api/string-art?ref=${reference}&file=${file}`;
  const print = params.kind === "print";
  return (
    <Card title={print ? "ბეჭდვადი String Art · სახელოსნო" : "String Art · სახელოსნო"}>
      <div className="space-y-4 text-sm">
        <p className="text-xs text-muted">
          {SHAPE[String(params.shape)] ?? String(params.shape)} · {Number(params.size) / 10} სმ ·{" "}
          {print
            ? `${String(params.pins)} ქინძისთავი · ${params.threadColor === "white" ? "თეთრი" : "შავი"} PLA · P2S, 0.4 მმ`
            : `${String(params.pins)} ლურსმანი · ${params.threadColor === "white" ? "თეთრი" : "შავი"} ძაფი · ჩარჩო ${String(params.frameColor)}`}
        </p>
        {summary ? (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <a
                href={url("preview.png")}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-line p-1 text-center text-xs hover:border-brand"
              >
                <img src={url("preview.png")} alt="String Art" className="mb-1 aspect-square w-full rounded-lg object-contain" />
                ესკიზი
              </a>
              <a
                href={url("photo.jpg")}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-line p-1 text-center text-xs hover:border-brand"
              >
                <img src={url("photo.jpg")} alt="ფოტო" className="mb-1 aspect-square w-full rounded-lg object-cover" />
                მყიდველის ფოტო
              </a>
            </div>
            <p>
              {print ? (
                <>
                  <b>{summary.lines}</b> ძაფი · ≈ <b>{summary.grams} გ</b> PLA · ბეჭდვა ≈ {Math.floor((summary.minutes ?? 0) / 60)} სთ{" "}
                  {(summary.minutes ?? 0) % 60} წთ · {summary.mm.slice(0, 2).join(" × ")} მმ
                </>
              ) : (
                <>
                  <b>{summary.lines}</b> ხაზი · ≈ <b>{summary.metres} მ</b> ძაფი · {summary.mm.slice(0, 2).join(" × ")} მმ ·{" "}
                  {summary.parts > 1 ? `${summary.parts} ნაწილი` : "ერთიანი ჩარჩო"}
                </>
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {summary.files.map((f) => (
                <a key={f} className="a-btn-ghost" href={url(f)} download>
                  <Download size={15} />
                  {f}
                </a>
              ))}
              <a className="a-btn-ghost" href={url(print ? "print.txt" : "instructions.txt")} download>
                <Download size={15} />
                ინსტრუქცია (.txt)
              </a>
            </div>
            {print && (
              <div className="rounded-lg bg-canvas p-3">
                {summary.printRotation !== 180 && (
                  <a className="a-btn-ghost mb-2" href={url("string-art.gcode.3mf") + "&finish=bottom"} download>
                    <Download size={15} /> ახალი ვერსია · ნაკერი ქვემოთ
                  </a>
                )}
                <p>
                  {summary.printRotation === 180 ? "საბეჭდი მოდელი" : "ახალი ვერსია"} ფირფიტაზე განზრახ 180°-ითაა მობრუნებული. მოხსნის შემდეგ
                  სურათი გაასწორე. ნაკერი ქვედა ცენტრში იქნება.
                </p>
              </div>
            )}
            {print ? (
              <p className="rounded-lg bg-sun/15 p-3">
                ფაილი მომზადებულია Bambu Lab P2S-ისთვის (0.4 მმ საქშენი, PLA, Textured PEI). ბეჭდვამდე Bambu Studio-ში გადაამოწმე პრინტერის
                პროფილი და ტრაექტორია. პირველ ნიმუშზე შეამოწმე ხაზების დაჭიმულობა და სამაგრები.
              </p>
            ) : (
              <p className="rounded-lg bg-sun/15 p-3">
                ბეჭდე PLA-თი, საყრდენების გარეშე, ზედა მხარე ზემოთ. {summary.parts > 1 && "ნაწილები საკეტებით შეაერთე და CA წებოთი დააწებე. "}
                {summary.style === "nail"
                  ? `ლურსმნები: ${String(params.pins)} ც. ლითონის 1.2 × 20 მმ, თითოეული ჩაარჭე ხვრელში (ლუსკუმა ან რეზინის ჩაქუჩი). `
                  : "ლურსმნები ჩარჩოსთან ერთად იბეჭდება. "}
                ძაფი: 0.18 მმ პოლიესტერი, ლურსმანი 0 ზემოთაა, ნომრები საათის ისრით.
              </p>
            )}
          </>
        ) : (
          <div className="rounded-lg bg-sun/15 p-3">
            {job?.state === "failed" ? (
              <form action={retry}>
                <p>შეკვეთა შენახულია. ფაილები ვერ მომზადდა.</p>
                <button type="submit" className="a-btn-ghost">
                  ფაილების ხელახლა მომზადება
                </button>
              </form>
            ) : (
              <p>
                {job?.state === "pending"
                  ? "ფაილები მზადდება. რამდენიმე წამში განაახლე გვერდი."
                  : problem
                    ? "ფაილები ვერ მომზადდა."
                    : "ფაილები ჯერ არ არის მზად."}
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

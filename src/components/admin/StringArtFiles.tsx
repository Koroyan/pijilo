import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Download } from "lucide-react";
import { requireAdmin } from "@/lib/admin/auth";
import { folder } from "@/lib/string-art/server";
import { Card } from "./ui";

type Summary = { lines: number; metres: number; style?: "printed" | "nail"; grams?: number; minutes?: number; parts: number; files: string[]; mm: number[] };
const SHAPE: Record<string, string> = { circle: "წრე", square: "კვადრატი", heart: "გული" };

/** Admin → request: the String Art preview, the frame to print and the winding instructions. */
export async function StringArtFiles({ reference }: { reference: string }) {
  await requireAdmin();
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
              <a href={url("photo.jpg")} target="_blank" rel="noreferrer" className="rounded-xl border border-line p-1 text-center text-xs hover:border-brand">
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
            {print ? (
              <p className="rounded-lg bg-sun/15 p-3">
                string-art.gcode.3mf მზა ბეჭდვის ფაილია Bambu Lab P2S-ისთვის (0.4 მმ საქშენი, PLA, Textured PEI): გახსენი Bambu Studio-ში და დააჭირე Print
                plate. პარამეტრებს ნუ შეცვლი. ძაფები 200°C-ზე, სრული ვენტილატორით იჭიმება. გაციების შემდეგ აიღე ჩარჩოთი.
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
          <p className="rounded-lg bg-sun/15 p-3">
            ფაილები ჯერ მზადდება ან ვერ მომზადდა. {problem && <code className="block break-all text-xs">{problem.slice(0, 300)}</code>}
          </p>
        )}
      </div>
    </Card>
  );
}

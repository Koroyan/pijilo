import type { Metadata } from "next";
import { findMemory } from "@/lib/maker/memory";
import { one } from "@/lib/server/db";
import { readMaker } from "@/lib/maker/spec";
import { site } from "@/config/site";
import { MemoryPlayer } from "./MemoryPlayer";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** The page a voice plaque's QR opens: the recording with the plaque's own soundwave. */
export default async function MemoryPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const memory = findMemory(token);
  if (!memory)
    return (
      <main className="m-card m-missing">
        <p className="m-kicker">PIJILO</p>
        <h1 className="m-title">ჩანაწერი ვერ მოიძებნა</h1>
        <p className="m-sub">შეამოწმე ბმული ან დაგვიკავშირდი.</p>
        <p className="m-foot">
          <a href={site.url}>pijilo</a>
        </p>
      </main>
    );
  const row = one<{ spec: string }>("SELECT spec FROM maker_orders WHERE reference=?", memory.reference);
  const spec = row ? readMaker((JSON.parse(row.spec) as { spec: unknown }).spec) : null;
  const bars = spec?.product === "voice" ? spec.bars : Array.from({ length: 128 }, () => 40);
  return (
    <main className="m-card">
      <p className="m-kicker">PIJILO · ხმოვანი მოგონება</p>
      {memory.title && <h1 className="m-title">{memory.title}</h1>}
      {memory.subtitle && <p className="m-sub">{memory.subtitle}</p>}
      <MemoryPlayer src={"/api/memory/" + memory.token} bars={bars} />
      <p className="m-foot">
        შექმნილია <a href={site.url}>PIJILO</a>-ში · 3D ბეჭდვა საქართველოში
      </p>
    </main>
  );
}

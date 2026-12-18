import { albumPreset } from "@/lib/maker/spec";
import { makerMetadata, MakerPage } from "../_maker/page-kit";
import "../studio.css";
import "../lithophane/lithophane.css";
import "../print-lab.css";
import "../_maker/maker.css";
import "./album.css";

export const dynamic = "force-dynamic";
export const generateMetadata = ({ params }: { params: Promise<{ locale: string }> }) => makerMetadata("album", params);
export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return <MakerPage product="album" params={params} preset={albumPreset(query)} showOpen={query.view === "open"} />;
}

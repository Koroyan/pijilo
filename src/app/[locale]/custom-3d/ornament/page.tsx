import { makerMetadata, MakerPage } from "../_maker/page-kit";
import "../studio.css";
import "../lithophane/lithophane.css";
import "../print-lab.css";
import "../_maker/maker.css";

export const dynamic = "force-dynamic";
export const generateMetadata = ({ params }: { params: Promise<{ locale: string }> }) => makerMetadata("ornament", params);
export default function Page({ params }: { params: Promise<{ locale: string }> }) {
  return <MakerPage product="ornament" params={params} photoLink="/custom-3d/ornament-photo" />;
}

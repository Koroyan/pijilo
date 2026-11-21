import type { Metadata } from "next";
import { ScanStation } from "@/components/admin/ScanStation";
import { PageHeader } from "@/components/admin/ui";

export const metadata: Metadata = { title: "სკანერი" };

export default async function ScanPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const mode = sp.mode === "sell" || sp.mode === "check" ? sp.mode : "receive";
  return (
    <>
      <PageHeader title="სკანერი" subtitle="კამერა, USB სკანერი ან ხელით შეყვანა — Vallejo-ს ყველა პროდუქტს შტრიხკოდი უკვე აქვს" />
      <ScanStation initialMode={mode} />
    </>
  );
}

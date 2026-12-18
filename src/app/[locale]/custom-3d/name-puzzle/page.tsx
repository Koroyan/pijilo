import { redirect } from "next/navigation";
import { isLocale } from "@/i18n/config";

// No longer offered: old links land on the gift gallery.
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect("/" + (isLocale(locale) ? locale : "ka") + "/custom-3d");
}

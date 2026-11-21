import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { adminConfigured, isAdmin } from "@/lib/admin/auth";
import { LoginForm } from "@/components/admin/LoginForm";

export const metadata: Metadata = { title: "შესვლა" };

export default async function LoginPage() {
  if (await isAdmin()) redirect("/admin");
  const ready = adminConfigured();

  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/wordmark.svg" alt="PIJILO" width={356} height={104} className="h-8 w-auto" />
          <p className="mt-3 text-[14px] font-semibold text-muted">მართვის პანელი</p>
        </div>
        <div className="a-card p-6 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.25)]">
          {ready ? (
            <LoginForm />
          ) : (
            <div className="space-y-3 text-[14px] leading-relaxed text-ink">
              <p className="font-bold">ადმინ-პანელი ჯერ არ არის ჩართული.</p>
              <p className="text-muted">
                ფაილში <code className="rounded bg-canvas px-1.5 py-0.5 text-ink">.env.local</code> დაამატე ხაზი
                <code className="mt-2 block rounded-lg bg-canvas px-3 py-2 text-ink">ADMIN_PASSWORD=შენი-პაროლი</code>
                (მინიმუმ 8 სიმბოლო) და გადატვირთე სერვერი.
              </p>
            </div>
          )}
        </div>
        <p className="mt-6 text-center text-[12.5px] text-muted">
          <a href="/ka" className="font-semibold hover:text-ink">
            ← საიტზე დაბრუნება
          </a>
        </p>
      </div>
    </main>
  );
}

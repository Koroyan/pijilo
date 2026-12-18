"use client";

import {
  Box,
  ChartColumn,
  ExternalLink,
  Gift,
  Images,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  Package,
  Receipt,
  ScanBarcode,
  Settings,
  Store,
  Truck,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { logoutAction } from "@/app/admin/actions";

type Counts = { orders: number; requests: number; low: number; owed: number };

const NAV = [
  { href: "/admin", label: "მთავარი", Icon: LayoutDashboard, exact: true },
  { href: "/admin/requests", label: "პერსონალური შეკვეთები", short: "პერსონალური", Icon: Gift, count: "requests" as const },
  { href: "/admin/orders", label: "Vallejo შეკვეთები", short: "მარკეტი", Icon: Receipt, count: "orders" as const },
  { href: "/admin/custom-3d", label: "Custom 3D", Icon: Box },
  { href: "/admin/products", label: "პროდუქტები", Icon: Package, count: "low" as const },
  { href: "/admin/photos", label: "საიტის ფოტოები", short: "ფოტოები", Icon: Images },
  { href: "/admin/scan", label: "სკანერი და გაყიდვა", short: "სკანერი", Icon: ScanBarcode },
  { href: "/admin/purchase", label: "შესაკვეთი", Icon: Truck, count: "owed" as const },
  { href: "/admin/stats", label: "სტატისტიკა", Icon: ChartColumn },
  { href: "/admin/insights", label: "ანალიტიკა — მოთხოვნა", short: "ანალიტიკა", Icon: Lightbulb },
  { href: "/admin/customers", label: "მომხმარებლები", Icon: Users },
  { href: "/admin/settings", label: "პარამეტრები", Icon: Settings },
];

export function AdminShell({ counts, testMode, children }: { counts: Counts; testMode: boolean; children: ReactNode }) {
  const path = usePathname();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [path]);
  const active = (href: string, exact?: boolean) => (exact ? path === href : path === href || path.startsWith(`${href}/`));

  const badge = (key?: keyof Counts, dark = false) =>
    key && counts[key] > 0 ? (
      <span
        className={`nums ml-auto grid min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold leading-5 ${
          key === "low" || key === "owed" ? "bg-sun/30 text-[#8a5a00]" : dark ? "bg-white text-ink" : "bg-brand text-white"
        }`}
      >
        {counts[key]}
      </span>
    ) : null;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_1fr]">
      {/* ── desktop sidebar ── */}
      <aside className="no-print sticky top-0 hidden h-dvh flex-col border-r border-line bg-white px-3 py-5 lg:flex">
        <Link href="/admin" className="mb-6 flex items-center gap-2.5 px-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/wordmark.svg" alt="PIJILO" width={356} height={104} className="h-6 w-auto" />
          <span className="rounded-md bg-canvas px-1.5 py-0.5 text-[11px] font-bold text-muted">ადმინი</span>
        </Link>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
          {NAV.map(({ href, label, Icon, exact, count }) => {
            const on = active(href, exact);
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-semibold transition-colors ${
                  on ? "bg-ink text-white" : "text-ink/80 hover:bg-canvas hover:text-ink"
                }`}
              >
                <Icon className="size-[18px] shrink-0" strokeWidth={1.9} />
                <span className="truncate">{label}</span>
                {badge(count, on)}
              </Link>
            );
          })}
        </nav>
        <div className="mt-4 space-y-0.5 border-t border-line pt-4">
          <a href="/ka" target="_blank" rel="noreferrer" className="flex min-h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-semibold text-ink/80 hover:bg-canvas">
            <Store className="size-[18px]" strokeWidth={1.9} />
            საიტის ნახვა
            <ExternalLink className="ml-auto size-3.5 text-muted" />
          </a>
          <form action={logoutAction}>
            <button type="submit" className="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-[14px] font-semibold text-ink/80 hover:bg-canvas">
              <LogOut className="size-[18px]" strokeWidth={1.9} />
              გასვლა
            </button>
          </form>
        </div>
      </aside>

      <div className="min-w-0">
        {/* ── mobile top bar ── */}
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-white/90 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl lg:hidden">
          <Link href="/admin" className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/wordmark.svg" alt="PIJILO" width={356} height={104} className="h-5 w-auto" />
            <span className="rounded-md bg-canvas px-1.5 py-0.5 text-[10.5px] font-bold text-muted">ადმინი</span>
          </Link>
          <a href="/ka" target="_blank" rel="noreferrer" className="grid size-10 place-items-center rounded-full text-ink hover:bg-canvas" aria-label="საიტის ნახვა">
            <Store className="size-5" strokeWidth={1.9} />
          </a>
        </header>

        {testMode && (
          <div className="no-print border-b border-sun/40 bg-sun/15 px-4 py-2 text-center text-[12.5px] font-semibold text-[#7a5200]">
            ონლაინ გადახდა სატესტო რეჟიმშია — რეალური თანხა არ ჩამოიჭრება.
          </div>
        )}

        <main className="mx-auto max-w-[1180px] px-4 pb-28 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:pb-12">{children}</main>
      </div>

      {/* ── mobile bottom navigation ── */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
          {[NAV[0], NAV[1]].map(({ href, label, Icon, exact, count }) => (
            <Tab key={href} href={href} label={label} on={active(href, exact)} badge={count ? counts[count] : 0}>
              <Icon className="size-[22px]" strokeWidth={1.8} />
            </Tab>
          ))}
          <Link href="/admin/scan" className="-mt-7 flex flex-col items-center" aria-label="სკანერი">
            <span className={`grid size-14 place-items-center rounded-full text-white shadow-[0_10px_24px_-8px_rgba(59,111,224,0.7)] ring-4 ring-white ${active("/admin/scan") ? "bg-ink" : "bg-brand"}`}>
              <ScanBarcode className="size-6" strokeWidth={2} />
            </span>
            <span className="mt-0.5 text-[10.5px] font-semibold text-ink">სკანერი</span>
          </Link>
          <Tab href="/admin/products" label="პროდუქტები" on={active("/admin/products")} badge={0}>
            <Package className="size-[22px]" strokeWidth={1.8} />
          </Tab>
          <button type="button" onClick={() => setMore(true)} className="flex flex-col items-center gap-0.5 text-muted">
            <span className="relative">
              <Menu className="size-[22px]" strokeWidth={1.8} />
              {counts.requests > 0 && <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-brand ring-2 ring-white" />}
            </span>
            <span className="text-[10.5px] font-semibold">მეტი</span>
          </button>
        </div>
      </nav>

      {/* ── "more" sheet ── */}
      {more && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="მენიუ">
          <button type="button" aria-label="დახურვა" className="absolute inset-0 bg-black/40" onClick={() => setMore(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[90dvh] overflow-y-auto rounded-t-3xl bg-white px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="mx-auto h-1 w-10 rounded-full bg-line" />
              <button type="button" onClick={() => setMore(false)} className="absolute right-3 top-3 grid size-10 place-items-center rounded-full hover:bg-canvas" aria-label="დახურვა">
                <X className="size-5" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {NAV.map(({ href, label, short, Icon, exact, count }) => (
                <Link
                  key={href}
                  href={href}
                  className={`relative flex flex-col items-center gap-2 rounded-2xl px-2 py-4 text-center text-[12.5px] font-semibold ${
                    active(href, exact) ? "bg-ink text-white" : "bg-canvas text-ink"
                  }`}
                >
                  <Icon className="size-6" strokeWidth={1.8} />
                  {short ?? label}
                  {count && counts[count] > 0 && (
                    <span className={`nums absolute right-2 top-2 grid min-w-5 place-items-center rounded-full px-1 text-[10.5px] font-bold leading-5 ${count === "low" ? "bg-sun text-ink" : "bg-brand text-white"}`}>
                      {counts[count]}
                    </span>
                  )}
                </Link>
              ))}
            </div>
            <form action={logoutAction} className="mt-3">
              <button type="submit" className="a-btn-ghost w-full min-h-12">
                <LogOut className="size-4" />
                გასვლა
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Tab({ href, label, on, badge, children }: { href: string; label: string; on: boolean; badge: number; children: ReactNode }) {
  return (
    <Link href={href} aria-current={on ? "page" : undefined} className={`flex flex-col items-center gap-0.5 ${on ? "text-ink" : "text-muted"}`}>
      <span className="relative">
        {children}
        {badge > 0 && (
          <span className="nums absolute -right-2.5 -top-1.5 grid min-w-[18px] place-items-center rounded-full bg-brand px-1 text-[10px] font-bold leading-[18px] text-white ring-2 ring-white">
            {badge}
          </span>
        )}
      </span>
      <span className="text-[10.5px] font-semibold">{label}</span>
    </Link>
  );
}

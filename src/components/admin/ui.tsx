import Link from "next/link";
import type { ReactNode } from "react";

/** Small presentational pieces shared by the admin pages (server-safe). */

export function PageHeader({ title, subtitle, actions, back }: { title: string; subtitle?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-7">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="no-print mb-2 inline-flex items-center gap-1 text-[13px] font-semibold text-muted hover:text-ink">
            ← {back.label}
          </Link>
        )}
        <h1 className="text-[24px] font-bold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-[14px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ title, action, children, className = "", pad = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`a-card ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <h2 className="text-[15px] font-bold text-ink">{title}</h2>
          {action}
        </div>
      )}
      <div className={pad ? "p-4 sm:p-5" : ""}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone = "default", icon }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "brand" | "good" | "warn"; icon?: ReactNode }) {
  const ring = { default: "", brand: "ring-brand/25 bg-brand-soft/60", good: "ring-good/20", warn: "ring-sun/40 bg-sun/10" }[tone];
  return (
    <div className={`a-card p-4 sm:p-5 ${ring}`}>
      <p className="flex items-center gap-2 text-[12.5px] font-semibold text-muted">
        {icon}
        {label}
      </p>
      <p className="nums mt-2 text-[22px] font-bold leading-none tracking-tight text-ink sm:text-[26px]">{value}</p>
      {hint && <p className="nums mt-2 text-[12.5px] text-muted">{hint}</p>}
    </div>
  );
}

const TONES = {
  blue: "bg-brand-soft text-brand-ink",
  amber: "bg-sun/20 text-[#8a5a00]",
  green: "bg-good/10 text-good",
  gray: "bg-black/5 text-muted",
  red: "bg-bad/10 text-bad",
  violet: "bg-[#efe9fd] text-[#5b3cc4]",
};

export function Badge({ tone = "gray", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {icon && <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-canvas text-muted">{icon}</span>}
      <p className="text-[15px] font-bold text-ink">{title}</p>
      {text && <p className="mt-1 max-w-sm text-[13.5px] text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Pill links used as filters (?status=…). */
export function FilterTabs({ items, active }: { items: { key: string; label: string; href: string; count?: number }[]; active: string }) {
  return (
    <nav className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
      {items.map((it) => {
        const on = it.key === active;
        return (
          <Link
            key={it.key}
            href={it.href}
            className={`a-chip ${on ? "bg-ink text-white ring-ink" : "bg-white text-ink hover:bg-canvas"}`}
            aria-current={on ? "page" : undefined}
          >
            {it.label}
            {typeof it.count === "number" && it.count > 0 && (
              <span className={`nums rounded-full px-1.5 text-[11px] ${on ? "bg-white/20" : "bg-canvas text-muted"}`}>{it.count}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function Pager({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  return (
    <div className="no-print mt-4 flex items-center justify-between gap-3">
      <Link aria-disabled={page <= 1} href={href(Math.max(1, page - 1))} className={`a-btn-ghost ${page <= 1 ? "pointer-events-none opacity-40" : ""}`}>
        ← წინა
      </Link>
      <span className="nums text-[13px] text-muted">
        {page} / {pages}
      </span>
      <Link aria-disabled={page >= pages} href={href(Math.min(pages, page + 1))} className={`a-btn-ghost ${page >= pages ? "pointer-events-none opacity-40" : ""}`}>
        შემდეგი →
      </Link>
    </div>
  );
}

/** Simple bar chart (SVG, no library). Stacked: online + store. */
export function BarChart({ data, height = 180 }: { data: { label: string; a: number; b?: number; title?: string }[]; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.a + (d.b ?? 0)));
  const w = 100 / Math.max(1, data.length);
  const gap = data.length > 40 ? 0.15 : data.length > 14 ? 0.25 : 0.35;
  const every = Math.ceil(data.length / 8);
  return (
    <div>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="block h-[180px] w-full" role="img" aria-label="შემოსავალი დღეების მიხედვით">
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2="100" y1={height * f} y2={height * f} stroke="#ececee" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
        ))}
        {data.map((d, i) => {
          const ha = (d.a / max) * (height - 4);
          const hb = ((d.b ?? 0) / max) * (height - 4);
          const x = i * w + (w * gap) / 2;
          const bw = w * (1 - gap);
          return (
            <g key={i}>
              <title>{d.title ?? d.label}</title>
              {hb > 0 && <rect x={x} y={height - ha - hb} width={bw} height={hb} rx="0.6" fill="#f6b62b" />}
              {ha > 0 && <rect x={x} y={height - ha} width={bw} height={ha} rx="0.6" fill="#3b6fe0" />}
              {ha + hb === 0 && <rect x={x} y={height - 1.5} width={bw} height={1.5} fill="#e4e4e7" />}
            </g>
          );
        })}
      </svg>
      <div className="relative mt-2 h-4">
        {data.map((d, i) =>
          i % every === 0 ? (
            <span key={i} className="absolute -translate-x-1/2 text-[10.5px] whitespace-nowrap text-muted" style={{ left: `${(i + 0.5) * w}%` }}>
              {d.label}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}

/** Horizontal bars for breakdowns. */
export function Bars({ rows }: { rows: { label: string; value: number; display: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
            <span className="truncate font-medium text-ink">{r.label}</span>
            <span className="nums shrink-0 font-semibold text-ink">{r.display}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-canvas">
            <div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

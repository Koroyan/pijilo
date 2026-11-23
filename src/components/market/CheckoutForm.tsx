"use client";

import { ChevronDown, Loader2, Lock, ShoppingBag, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Locale } from "@/i18n/config";
import { fill, formatPrice } from "@/lib/format";
import { maxOrderQty } from "@/lib/market/catalog";
import { track } from "@/lib/market/track";
import { useMarketCart } from "./MarketCart";
import { Stepper } from "./MarketCartDrawer";
import { ProductVisual } from "./ProductVisual";
import { LineAvailability, PreorderNotice } from "./StockLine";

export type CheckoutLabels = {
  contact: string;
  name: string;
  phone: string;
  email: string;
  delivery: string;
  tbilisi: string;
  regions: string;
  city: string;
  address: string;
  note: string;
  optional: string;
  summary: string;
  subtotal: string;
  shipping: string;
  total: string;
  pay: string;
  paying: string;
  required: string;
  error: string;
  stockError: string;
  agree: { lead: string; terms: string; returns: string };
  test: string;
  secure: string;
  emptyCart: string;
  back: string;
  items: string;
  remove: string;
  decrease: string;
  increase: string;
};

type Field = "name" | "phone" | "email" | "city" | "address";
type Delivery = "tbilisi" | "regions";

export function CheckoutForm({
  locale,
  t,
  fees,
  testMode,
}: {
  locale: Locale;
  t: CheckoutLabels;
  fees: Record<Delivery, number>;
  testMode: boolean;
}) {
  const { lines, count, subtotal, ready, setQty, remove } = useMarketCart();
  const [values, setValues] = useState({ name: "", phone: "", email: "", city: "", address: "", note: "" });
  const [delivery, setDelivery] = useState<Delivery>("tbilisi");
  const [errors, setErrors] = useState<Partial<Record<Field, boolean>>>({});
  const [state, setState] = useState<"idle" | "sending" | "error" | "stock">("idle");
  const [summaryOpen, setSummaryOpen] = useState(false);

  const shipping = fees[delivery];
  const total = subtotal + shipping;

  // Anonymous statistics for the owner: someone reached the checkout (lib/market/track.ts).
  useEffect(() => track({ e: "page", p: "checkout" }), []);

  const set = (k: keyof typeof values) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    if (errors[k as Field]) setErrors((x) => ({ ...x, [k]: false }));
  };

  const validate = () => {
    const e: Partial<Record<Field, boolean>> = {};
    if (values.name.trim().length < 2) e.name = true;
    if (values.phone.replace(/\D/g, "").length < 9) e.phone = true;
    if (values.email.trim() && !/^\S+@\S+\.\S+$/.test(values.email.trim())) e.email = true;
    if (delivery === "regions" && !values.city.trim()) e.city = true;
    if (values.address.trim().length < 4) e.address = true;
    setErrors(e);
    const first = (["name", "phone", "email", "city", "address"] as Field[]).find((k) => e[k]);
    if (first) document.getElementById(`co-${first}`)?.focus();
    return !first;
  };

  const onSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (state === "sending" || !lines.length || !validate()) return;
    setState("sending");
    try {
      const res = await fetch("/api/market/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          locale,
          items: lines.map((l) => ({ id: l.product.id, qty: l.qty })),
          customer: { ...values, delivery },
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; url?: string; fields?: Field[]; error?: string; available?: Record<string, number> } | null;
      if (data?.ok && data.url) {
        window.location.assign(data.url);
        return;
      }
      if (data?.error === "stock" && data.available) {
        for (const [id, n] of Object.entries(data.available)) setQty(id, n);
        setState("stock");
        return;
      }
      if (data?.fields?.length) setErrors(Object.fromEntries(data.fields.map((f) => [f, true])));
      setState("error");
    } catch {
      setState("error");
    }
  };

  if (ready && lines.length === 0 && state !== "sending") {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center py-20 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-cream text-cocoa">
          <ShoppingBag className="size-7" strokeWidth={1.5} />
        </span>
        <p className="mt-4 text-[18px] font-semibold text-espresso">{t.emptyCart}</p>
        <Link href={`/${locale}/market`} className="btn btn-primary mt-6 px-7">
          {t.back}
        </Link>
      </div>
    );
  }

  const summary = (
    <div>
      <ul className="divide-y divide-cocoa/10">
        {lines.map(({ product: p, qty, total: lineTotal }) => (
          <li key={p.id} className="flex gap-3 py-3.5 first:pt-0">
            <Link href={`/${locale}/market/${p.slug}`} className="relative size-[60px] shrink-0 rounded-xl bg-plate p-1.5">
              <ProductVisual product={p} size="thumb" />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-espresso">{p.name}</p>
                  <p className="nums text-[12px] text-cocoa/65">
                    {p.ref}
                    {p.vol ? ` · ${p.vol}` : ""}
                  </p>
                  <LineAvailability product={p} qty={qty} locale={locale} />
                </div>
                <p className="nums shrink-0 text-[14px] font-semibold text-espresso">{formatPrice(lineTotal)}</p>
              </div>
              <div className="mt-1.5 flex items-center justify-between">
                <Stepper qty={qty} onChange={(n) => setQty(p.id, n)} t={t} max={maxOrderQty(p)} />
                <button
                  type="button"
                  onClick={() => remove(p.id)}
                  aria-label={`${t.remove}: ${p.name}`}
                  className="grid size-9 place-items-center rounded-full text-cocoa/55 hover:bg-blush/60 hover:text-rose-deep"
                >
                  <Trash2 className="size-4" strokeWidth={1.8} />
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3">
        <PreorderNotice lines={lines} locale={locale} />
      </div>
      <dl className="nums mt-4 space-y-2 border-t border-cocoa/10 pt-4 text-[14px]">
        <div className="flex justify-between text-cocoa">
          <dt>{t.subtotal}</dt>
          <dd className="text-espresso">{formatPrice(subtotal)}</dd>
        </div>
        <div className="flex justify-between text-cocoa">
          <dt>
            {t.shipping} · {delivery === "regions" ? t.regions : t.tbilisi}
          </dt>
          <dd className="text-espresso">{formatPrice(shipping)}</dd>
        </div>
        <div className="flex items-baseline justify-between border-t border-cocoa/10 pt-3">
          <dt className="text-[15px] font-semibold text-espresso">{t.total}</dt>
          <dd className="text-[22px] font-bold text-espresso">{formatPrice(total)}</dd>
        </div>
      </dl>
    </div>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-14">
      {/* phones: collapsible summary first (as on the best stores) */}
      <div className="rounded-2xl border border-cocoa/10 bg-paper lg:hidden">
        <button
          type="button"
          onClick={() => setSummaryOpen((o) => !o)}
          aria-expanded={summaryOpen}
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
        >
          <span className="flex items-center gap-2 text-[14px] font-semibold text-espresso">
            <ShoppingBag className="size-4" strokeWidth={1.9} />
            {t.summary}
            <span className="nums font-normal text-cocoa/70">· {fill(t.items, { count })}</span>
            <ChevronDown className={`size-4 transition-transform ${summaryOpen ? "rotate-180" : ""}`} strokeWidth={2} />
          </span>
          <span className="nums text-[16px] font-bold text-espresso">{ready ? formatPrice(total) : ""}</span>
        </button>
        {summaryOpen && <div className="border-t border-cocoa/10 px-4 pb-4 pt-4">{summary}</div>}
      </div>

      <div className="min-w-0 space-y-9">
        <Section title={t.contact}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input id="name" label={t.name} value={values.name} onChange={set("name")} error={errors.name} msg={t.required} autoComplete="name" className="sm:col-span-2" />
            <Input id="phone" label={t.phone} value={values.phone} onChange={set("phone")} error={errors.phone} msg={t.required} type="tel" inputMode="tel" autoComplete="tel" placeholder="5XX XX XX XX" />
            <Input id="email" label={t.email} hint={t.optional} value={values.email} onChange={set("email")} error={errors.email} msg={t.required} type="email" inputMode="email" autoComplete="email" />
          </div>
        </Section>

        <Section title={t.delivery}>
          <div role="radiogroup" aria-label={t.delivery} className="grid grid-cols-2 gap-3">
            {(["tbilisi", "regions"] as const).map((d) => {
              const active = delivery === d;
              return (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setDelivery(d)}
                  className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3.5 text-left transition-colors ${
                    active ? "border-espresso bg-paper ring-1 ring-espresso" : "border-cocoa/15 bg-paper/60 hover:border-cocoa/40"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className={`grid size-[18px] shrink-0 place-items-center rounded-full border ${active ? "border-espresso" : "border-cocoa/35"}`}>
                      {active && <span className="size-2.5 rounded-full bg-espresso" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14.5px] font-semibold text-espresso">{d === "tbilisi" ? t.tbilisi : t.regions}</span>
                      <span className="nums block text-[13px] text-cocoa sm:hidden">{formatPrice(fees[d])}</span>
                    </span>
                  </span>
                  <span className="nums hidden whitespace-nowrap text-[14px] text-cocoa sm:inline">{formatPrice(fees[d])}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {delivery === "regions" && (
              <Input id="city" label={t.city} value={values.city} onChange={set("city")} error={errors.city} msg={t.required} autoComplete="address-level2" />
            )}
            <Input
              id="address"
              label={t.address}
              value={values.address}
              onChange={set("address")}
              error={errors.address}
              msg={t.required}
              autoComplete="street-address"
              className={delivery === "regions" ? "sm:col-span-2" : "sm:col-span-3"}
            />
          </div>
          <label htmlFor="co-note" className="mt-3 block">
            <span className="mb-1.5 flex justify-between text-[13px] font-semibold text-cocoa">
              {t.note}
              <span className="font-normal text-cocoa/55">{t.optional}</span>
            </span>
            <textarea id="co-note" rows={2} value={values.note} onChange={set("note")} maxLength={400} className="field resize-y" />
          </label>
        </Section>

        <div className="lg:hidden">
          <PayButton state={state} total={total} t={t} disabled={!ready} />
          <PayFoot t={t} testMode={testMode} state={state} locale={locale} />
        </div>
      </div>

      <aside className="hidden lg:block">
        <div className="sticky top-[100px] rounded-[28px] border border-cocoa/10 bg-paper p-6 shadow-soft">
          <h2 className="mb-5 flex items-baseline justify-between text-[17px] font-semibold text-espresso">
            {t.summary}
            <span className="nums text-[13px] font-normal text-cocoa/65">{fill(t.items, { count })}</span>
          </h2>
          {summary}
          <div className="mt-5">
            <PayButton state={state} total={total} t={t} disabled={!ready} />
            <PayFoot t={t} testMode={testMode} state={state} locale={locale} />
          </div>
        </div>
      </aside>
    </form>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 text-[17px] font-semibold text-espresso">{title}</h2>
      {children}
    </section>
  );
}

function Input({
  id,
  label,
  hint,
  error,
  msg,
  className = "",
  ...rest
}: {
  id: Field;
  label: string;
  hint?: string;
  error?: boolean;
  msg: string;
  className?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label htmlFor={`co-${id}`} className={`block ${className}`}>
      <span className="mb-1.5 flex justify-between text-[13px] font-semibold text-cocoa">
        {label}
        {hint && <span className="font-normal text-cocoa/55">{hint}</span>}
      </span>
      <input
        id={`co-${id}`}
        name={id}
        aria-invalid={error || undefined}
        aria-describedby={error ? `co-${id}-err` : undefined}
        className={`field ${error ? "field-error" : ""}`}
        {...rest}
      />
      {error && (
        <span id={`co-${id}-err`} className="mt-1 block text-[12.5px] text-rose-deep">
          {msg}
        </span>
      )}
    </label>
  );
}

function PayButton({ state, total, t, disabled }: { state: string; total: number; t: CheckoutLabels; disabled: boolean }) {
  const sending = state === "sending";
  return (
    <button
      type="submit"
      disabled={sending || disabled}
      className="inline-flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-full bg-espresso px-6 text-[16px] font-semibold text-ivory transition-colors hover:bg-cocoa disabled:opacity-70"
    >
      {sending ? <Loader2 className="size-[18px] animate-spin" strokeWidth={2} /> : <Lock className="size-[17px]" strokeWidth={2} />}
      <span className="nums">{sending ? t.paying : fill(t.pay, { total: formatPrice(total) })}</span>
    </button>
  );
}

function PayFoot({ t, testMode, state, locale }: { t: CheckoutLabels; testMode: boolean; state: string; locale: Locale }) {
  return (
    <div className="mt-3 space-y-2 text-center">
      {(state === "error" || state === "stock") && (
        <p role="alert" className="text-[13px] font-medium text-rose-deep">
          {state === "stock" ? t.stockError : t.error}
        </p>
      )}
      <p className="text-[12px] leading-relaxed text-cocoa/70">
        {t.agree.lead}{" "}
        <Link href={`/${locale}/info/terms`} target="_blank" className="underline underline-offset-2 hover:text-espresso">
          {t.agree.terms}
        </Link>{" "}
        ·{" "}
        <Link href={`/${locale}/info/returns`} target="_blank" className="underline underline-offset-2 hover:text-espresso">
          {t.agree.returns}
        </Link>
      </p>
      <p className="flex items-center justify-center gap-1.5 text-[12.5px] text-cocoa/70">
        <Lock className="size-3.5" strokeWidth={2} />
        {t.secure}
      </p>
      <PaymentMarks />
      {testMode && <p className="nums rounded-xl bg-pj-sun/20 px-3 py-2 text-[12px] leading-snug text-cocoa">{t.test}</p>}
    </div>
  );
}

/** Neutral card-scheme marks (text only — no third-party logos bundled). */
function PaymentMarks() {
  return (
    <div className="flex items-center justify-center gap-1.5" aria-hidden>
      {["VISA", "Mastercard"].map((m) => (
        <span key={m} className="rounded-md border border-cocoa/15 bg-ivory px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-cocoa/70">
          {m}
        </span>
      ))}
    </div>
  );
}

"use client";

import {
  Camera,
  CircleCheck,
  ClipboardCheck,
  Keyboard,
  Loader2,
  Minus,
  PackagePlus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition, type Dispatch, type SetStateAction } from "react";
import {
  barcodeHintAction,
  lookupBarcodeAction,
  receiveStockAction,
  searchProductsAction,
  stockDeltaAction,
  storeSaleAction,
  type ScanResult,
} from "@/app/admin/actions";
import { BarcodeScanner, beep } from "./BarcodeScanner";

type Mode = "receive" | "sell" | "check";
type Line = { product: ScanResult; qty: number };
type Hint = Awaited<ReturnType<typeof barcodeHintAction>>;

const gel = (n: number) => `${Math.round(n * 100) / 100} ₾`;
const shelf = (p: ScanResult) => Math.max(0, p.stock ?? 0);
const owed = (p: ScanResult) => (p.stock !== null && p.stock < 0 ? -p.stock : 0);
const MAX_QTY = 9999;

/** A draft (goods receipt / sale cart) kept in this browser, so a refresh or a phone lock doesn't lose it. */
function useDraft(key: string): [Line[], Dispatch<SetStateAction<Line[]>>] {
  const [lines, setLines] = useState<Line[]>([]);
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) setLines(JSON.parse(raw));
    } catch {
      /* private mode */
    }
    loaded.current = true;
  }, [key]);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      if (lines.length) localStorage.setItem(key, JSON.stringify(lines));
      else localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }, [key, lines]);
  return [lines, setLines];
}

/** Adds qty of a product to a list (existing line → moves to the top). */
const addLine = (list: Line[], p: ScanResult, qty: number): Line[] => {
  const cur = list.find((l) => l.product.id === p.id);
  const next = { product: p, qty: Math.min(MAX_QTY, (cur?.qty ?? 0) + qty) };
  return [next, ...list.filter((l) => l.product.id !== p.id)];
};
const setLineQty = (list: Line[], id: string, qty: number): Line[] =>
  qty <= 0 ? list.filter((l) => l.product.id !== id) : list.map((l) => (l.product.id === id ? { ...l, qty: Math.min(MAX_QTY, qty) } : l));

export function ScanStation({ initialMode }: { initialMode: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [camera, setCamera] = useState(false);
  const [code, setCode] = useState("");
  const [busy, startBusy] = useTransition();
  const [missing, setMissing] = useState<{ code: string; hint: Hint } | null>(null);
  const [checked, setChecked] = useState<ScanResult | null>(null);
  const [results, setResults] = useState<ScanResult[]>([]);
  const [receipt, setReceipt] = useDraft("pj-admin-receipt");
  const [cart, setCart] = useDraft("pj-admin-sale");
  const [flash, setFlash] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const u = new URL(window.location.href);
    u.searchParams.set("mode", mode);
    window.history.replaceState(null, "", u);
    setMissing(null);
    setChecked(null);
    setResults([]);
    inputRef.current?.focus();
  }, [mode]);

  // A USB scanner "types" the code: whatever has focus, send keystrokes to the scan field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable) return;
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) inputRef.current?.focus();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);

  const highlight = (id: string) => {
    setFlash(id);
    window.setTimeout(() => setFlash((f) => (f === id ? null : f)), 900);
  };

  const apply = useCallback(
    (p: ScanResult) => {
      setMissing(null);
      setResults([]);
      beep();
      if (mode === "check") return setChecked(p);
      if (mode === "sell") setCart((c) => addLine(c, p, 1));
      else setReceipt((r) => addLine(r, p, 1));
      highlight(p.id);
    },
    [mode, setCart, setReceipt],
  );

  const handleCode = (raw: string) => {
    const c = raw.trim();
    if (!c) return;
    setCode("");
    startBusy(async () => {
      const p = await lookupBarcodeAction(c);
      if (p) return apply(p);
      // Letters → a name was typed: search the catalog.
      const found = /[^\d\s.]/.test(c) ? await searchProductsAction(c) : [];
      if (found.length) {
        setResults(found);
        setMissing(null);
        return;
      }
      beep(false);
      setChecked(null);
      setMissing({ code: c, hint: /^\d{12,14}$/.test(c) ? await barcodeHintAction(c) : null });
    });
  };

  const newProductHref = (m: { code: string; hint: Hint }) => {
    const q = new URLSearchParams();
    if (/^\d{6,14}$/.test(m.code)) q.set("barcode", m.code);
    if (m.hint) {
      q.set("brand", m.hint.brand);
      q.set("ref", m.hint.ref);
      if (m.hint.category) q.set("category", m.hint.category);
    }
    return `/admin/products/new?${q}`;
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-3">
        {/* mode switch */}
        <div className="a-card grid grid-cols-3 gap-1 p-1">
          {(
            [
              ["receive", "მიღება", PackagePlus],
              ["sell", "გაყიდვა", ShoppingCart],
              ["check", "შემოწმება", Search],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`relative flex min-h-11 items-center justify-center gap-2 rounded-xl text-[14px] font-bold transition-colors ${mode === m ? "bg-ink text-white" : "text-ink hover:bg-canvas"}`}
            >
              <Icon className="size-4" />
              {label}
              {m === "receive" && receipt.length > 0 && mode !== "receive" && <span className="absolute right-2 top-2 size-2 rounded-full bg-brand" />}
              {m === "sell" && cart.length > 0 && mode !== "sell" && <span className="absolute right-2 top-2 size-2 rounded-full bg-brand" />}
            </button>
          ))}
        </div>

        <p className="px-1 text-[13px] leading-relaxed text-muted">
          {mode === "receive" && "ახალი ამანათი? დაასკანერე თითო ბოთლი ან ერთი და რაოდენობა ჩაწერე — ბოლოს დააჭირე „მიღების დადასტურებას“. მარაგი მხოლოდ მაშინ შეიცვლება."}
          {mode === "sell" && "დაასკანერე პროდუქტები, აირჩიე გადახდის ტიპი და დაასრულე — მარაგი ავტომატურად დააკლდება."}
          {mode === "check" && "დაასკანერე — ნახე ფასი, მარაგი და გადადი რედაქტირებაზე."}
        </p>

        {/* scanner */}
        {camera ? (
          <BarcodeScanner onDetect={handleCode} onClose={() => setCamera(false)} repeatAfterMs={mode === "receive" ? 1600 : 1200} />
        ) : (
          <button type="button" onClick={() => setCamera(true)} className="a-card flex w-full items-center gap-4 p-5 text-left transition-colors hover:bg-canvas">
            <span className="grid size-14 place-items-center rounded-2xl bg-brand text-white">
              <Camera className="size-7" />
            </span>
            <span>
              <span className="block text-[16px] font-bold">კამერით სკანირება</span>
              <span className="block text-[13px] text-muted">ტელეფონის კამერა შტრიხკოდზე მიმართე (საჭიროა https)</span>
            </span>
          </button>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleCode(code);
          }}
          className="a-card flex items-center gap-2 p-2"
        >
          <Keyboard className="ml-2 size-5 shrink-0 text-muted" />
          <input
            ref={inputRef}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="USB სკანერი, კოდი (70.950) ან სახელი…"
            className="min-h-11 w-full min-w-0 bg-transparent px-1 outline-none"
            autoFocus
            enterKeyHint="search"
            autoComplete="off"
          />
          <button type="submit" className="a-btn-dark shrink-0" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : "OK"}
          </button>
        </form>

        {missing && (
          <div className="a-card border-2 border-dashed border-sun/60 p-4">
            {missing.hint ? (
              <>
                <p className="text-[14px] font-bold">
                  Vallejo {missing.hint.ref}
                  {missing.hint.line ? ` · ${missing.hint.line}` : ""} — ჯერ არ გვაქვს კატალოგში
                </p>
                <p className="mt-0.5 text-[13px] text-muted">
                  შტრიხკოდი <span className="nums">{missing.code}</span> Vallejo-სია (8429551…), მაგრამ ეს კოდი ფასების სიაში არ არის — ალბათ ახალი პროდუქტია. დაამატე და ფასი მიუთითე.
                </p>
              </>
            ) : (
              <>
                <p className="text-[14px] font-bold">ეს კოდი ჯერ არ გვაქვს</p>
                <p className="nums mt-0.5 text-[13px] text-muted">{missing.code}</p>
              </>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={newProductHref(missing)} className="a-btn-primary">
                <PackagePlus className="size-4" />
                ახალი პროდუქტის დამატება
              </Link>
              <Link href={`/admin/products?q=${encodeURIComponent(missing.hint?.ref ?? missing.code)}`} className="a-btn-ghost">
                კატალოგში ძებნა
              </Link>
            </div>
          </div>
        )}

        {results.length > 0 && (
          <div className="a-card overflow-hidden">
            <p className="border-b border-line px-4 py-2.5 text-[13px] font-semibold text-muted">აირჩიე პროდუქტი</p>
            <ul className="max-h-80 divide-y divide-line overflow-y-auto">
              {results.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => apply(p)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-canvas">
                    <Thumb p={p} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold">{p.name}</span>
                      <span className="nums block text-[12px] text-muted">
                        {p.ref}
                        {p.vol ? ` · ${p.vol}` : ""} · მარაგი {shelf(p)}
                        {owed(p) ? ` · შესაკვეთი ${owed(p)}` : ""}
                      </span>
                    </span>
                    <span className="nums text-[13.5px] font-bold">{gel(p.price)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="space-y-3">
        {mode === "receive" && <Receipt lines={receipt} setLines={setReceipt} flash={flash} />}
        {mode === "sell" && <SaleCart cart={cart} setCart={setCart} flash={flash} />}
        {mode === "check" && checked && <CheckCard p={checked} />}
        {mode === "check" && !checked && (
          <div className="a-card grid min-h-48 place-items-center p-6 text-center text-[14px] text-muted">დაასკანერე პროდუქტი — აქ გამოჩნდება მისი ინფორმაცია.</div>
        )}
      </div>
    </div>
  );
}

function Thumb({ p, size = "size-11" }: { p: ScanResult; size?: string }) {
  const src = p.image ?? p.photo;
  return (
    <span className={`relative grid ${size} shrink-0 place-items-center overflow-hidden rounded-lg bg-[#f4f0eb]`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="size-full object-contain mix-blend-multiply" />
      ) : p.color ? (
        <span className="size-[62%] rounded-full ring-1 ring-black/10" style={{ background: p.color, boxShadow: "inset 0 -3px 6px rgb(0 0 0 / .2)" }} />
      ) : (
        <PackagePlus className="size-4 text-muted" />
      )}
      {src && p.color && <span className="absolute bottom-1 right-1 size-3 rounded-full ring-1 ring-white" style={{ background: p.color }} />}
    </span>
  );
}

/** −  [qty]  + — the number can also be typed. */
function Qty({ value, onChange, big = false }: { value: number; onChange: (n: number) => void; big?: boolean }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const btn = big ? "size-11" : "size-8";
  return (
    <span className="flex items-center gap-0.5 rounded-xl bg-canvas p-0.5">
      <button type="button" onClick={() => onChange(value - 1)} className={`grid ${btn} place-items-center rounded-lg hover:bg-white`} aria-label="ნაკლები">
        {value > 1 ? <Minus className="size-3.5" /> : <Trash2 className="size-3.5 text-bad" />}
      </button>
      <input
        value={text}
        onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 4))}
        onBlur={() => onChange(Math.max(0, Number(text) || 0))}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          }
        }}
        onFocus={(e) => e.target.select()}
        inputMode="numeric"
        aria-label="რაოდენობა"
        className={`nums bg-transparent text-center font-bold outline-none ${big ? "w-14 text-[20px]" : "w-9 text-[14px]"}`}
      />
      <button type="button" onClick={() => onChange(value + 1)} className={`grid ${btn} place-items-center rounded-lg hover:bg-white`} aria-label="მეტი">
        <Plus className="size-3.5" />
      </button>
    </span>
  );
}

/* ───────────────────────── goods receipt ───────────────────────── */

function Receipt({ lines, setLines, flash }: { lines: Line[]; setLines: Dispatch<SetStateAction<Line[]>>; flash: string | null }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const [done, setDone] = useState<{ lines: Line[]; stocks: Record<string, number>; waiting: Awaited<ReturnType<typeof receiveStockAction>>["waiting"] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const units = lines.reduce((s, l) => s + l.qty, 0);
  const last = lines[0];

  if (done) {
    const total = done.lines.reduce((s, l) => s + l.qty, 0);
    return (
      <div className="a-card overflow-hidden">
        <div className="p-6 text-center">
          <CircleCheck className="mx-auto size-12 text-good" />
          <p className="mt-3 text-[18px] font-bold">მარაგი განახლდა</p>
          <p className="nums mt-1 text-[14px] text-muted">
            +{total} ც. · {done.lines.length} პროდუქტი
          </p>
        </div>
        {done.waiting.length > 0 && (
          <div className="mx-4 mb-4 rounded-xl bg-[#fff4d6] p-3.5 text-[13.5px] text-[#7a5300]">
            <p className="flex items-center gap-2 font-bold">
              <Truck className="size-4" />
              ეს შეკვეთები ამ პროდუქტს ელოდა — შეგიძლია გააგზავნო:
            </p>
            <ul className="mt-1.5 space-y-1">
              {[...new Set(done.waiting.map((w) => w.order_id))].map((id) => (
                <li key={id}>
                  <Link href={`/admin/orders/${encodeURIComponent(id)}`} className="nums font-semibold underline">
                    {id}
                  </Link>
                  {done.waiting.find((w) => w.order_id === id)?.customer_name ? ` · ${done.waiting.find((w) => w.order_id === id)!.customer_name}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
        <ul className="max-h-[40vh] divide-y divide-line overflow-y-auto border-t border-line">
          {done.lines.map((l) => (
            <li key={l.product.id} className="flex items-center gap-3 px-4 py-2.5">
              <Thumb p={l.product} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold">{l.product.name}</span>
                <span className="nums block text-[12px] text-muted">
                  {l.product.ref} · ახლა მარაგში {Math.max(0, done.stocks[l.product.id] ?? 0)} ც.
                  {(done.stocks[l.product.id] ?? 0) < 0 ? ` · კიდევ ${-(done.stocks[l.product.id] ?? 0)} ც. შესაკვეთი` : ""}
                </span>
              </span>
              <span className="nums font-bold text-good">+{l.qty}</span>
            </li>
          ))}
        </ul>
        <div className="border-t border-line p-4">
          <button type="button" onClick={() => setDone(null)} className="a-btn-primary w-full">
            ახალი მიღება
          </button>
        </div>
      </div>
    );
  }

  const confirm = () =>
    start(async () => {
      setError(null);
      const r = await receiveStockAction(
        lines.map((l) => ({ id: l.product.id, qty: l.qty })),
        note.trim() || undefined,
      );
      if (!r.ok) {
        beep(false);
        setError("ვერ შეინახა — სცადე თავიდან.");
        return;
      }
      beep();
      setDone({ lines, stocks: r.stocks, waiting: r.waiting });
      setLines([]);
      setNote("");
    });

  return (
    <div className="a-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-2 text-[15px] font-bold">
          <ClipboardCheck className="size-4 text-brand" />
          მიღების სია
        </h2>
        {lines.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm("გავასუფთავო მიღების სია? მარაგი არ შეიცვლება.")) setLines([]);
            }}
            className="text-[13px] font-semibold text-muted hover:text-bad"
          >
            გასუფთავება
          </button>
        )}
      </div>

      {lines.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <PackagePlus className="mx-auto size-9 text-muted/60" strokeWidth={1.5} />
          <p className="mt-3 text-[14px] font-semibold">დაასკანერე პირველი პროდუქტი</p>
          <p className="mt-1 text-[13px] text-muted">ყოველი სკანირება სიაში +1-ს ამატებს. რაოდენობა შეგიძლია ხელითაც ჩაწერო.</p>
        </div>
      ) : (
        <>
          {/* last scanned — big quantity control */}
          {last && (
            <div className={`flex items-center gap-3 border-b border-line p-4 transition-colors ${flash === last.product.id ? "bg-good/10" : "bg-brand-soft/30"}`}>
              <Thumb p={last.product} size="size-16" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-bold">{last.product.name}</p>
                <p className="nums text-[12.5px] text-muted">
                  {last.product.ref}
                  {last.product.vol ? ` · ${last.product.vol}` : ""} · ახლა {shelf(last.product)} ც.
                </p>
                {owed(last.product) > 0 && (
                  <p className="nums mt-0.5 text-[12.5px] font-semibold text-[#a16a00]">{owed(last.product)} ც. ელოდება შეკვეთას</p>
                )}
                <div className="mt-2 flex flex-wrap gap-1">
                  {[5, 10, 12].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setLines((l) => addLine(l, last.product, n))}
                      className="nums min-h-8 rounded-lg bg-white px-2.5 text-[12.5px] font-bold ring-1 ring-line hover:bg-canvas"
                    >
                      +{n}
                    </button>
                  ))}
                </div>
              </div>
              <Qty big value={last.qty} onChange={(n) => setLines((l) => setLineQty(l, last.product.id, n))} />
            </div>
          )}

          <ul className="max-h-[38vh] divide-y divide-line overflow-y-auto">
            {lines.slice(1).map((l) => (
              <li key={l.product.id} className={`flex items-center gap-3 px-4 py-2.5 transition-colors ${flash === l.product.id ? "bg-good/10" : ""}`}>
                <Thumb p={l.product} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold">{l.product.name}</span>
                  <span className="nums block text-[12px] text-muted">
                    {l.product.ref}
                    {l.product.vol ? ` · ${l.product.vol}` : ""} · ახლა {shelf(l.product)}
                    {owed(l.product) ? ` · ელოდება ${owed(l.product)}` : ""}
                  </span>
                </span>
                <Qty value={l.qty} onChange={(n) => setLines((x) => setLineQty(x, l.product.id, n))} />
              </li>
            ))}
          </ul>

          <div className="space-y-3 border-t border-line p-4">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="შენიშვნა (მაგ. Vallejo ინვოისი №…) — არასავ." className="a-input" />
            {error && <p className="text-[13px] font-semibold text-bad">{error}</p>}
            <button type="button" onClick={confirm} disabled={pending} className="a-btn-primary min-h-12 w-full text-[15px]">
              {pending ? <Loader2 className="size-4 animate-spin" /> : <CircleCheck className="size-5" />}
              მიღების დადასტურება · {lines.length} პროდ. · +{units} ც.
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/* ───────────────────────── in-store sale ───────────────────────── */

function SaleCart({ cart, setCart, flash }: { cart: Line[]; setCart: Dispatch<SetStateAction<Line[]>>; flash: string | null }) {
  const [method, setMethod] = useState<"cash" | "card" | "transfer">("cash");
  const [discount, setDiscount] = useState("");
  const [given, setGiven] = useState("");
  const [phone, setPhone] = useState("");
  const [done, setDone] = useState<{ id: string; total: number; change: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const subtotal = cart.reduce((s, l) => s + l.product.price * l.qty, 0);
  const disc = Math.min(subtotal, Number(discount.replace(",", ".")) || 0);
  const total = subtotal - disc;
  const paid = Number(given.replace(",", ".")) || 0;
  const change = method === "cash" && paid > 0 ? paid - total : null;

  if (done) {
    return (
      <div className="a-card p-6 text-center">
        <CircleCheck className="mx-auto size-12 text-good" />
        <p className="mt-3 text-[18px] font-bold">გაყიდვა შენახულია</p>
        <p className="nums mt-1 text-[14px] text-muted">
          № {done.id} · {gel(done.total)}
        </p>
        {done.change !== null && done.change > 0 && <p className="nums mt-2 text-[16px] font-bold">ხურდა: {gel(done.change)}</p>}
        <div className="mt-5 flex justify-center gap-2">
          <Link href={`/admin/orders/${encodeURIComponent(done.id)}`} className="a-btn-ghost">
            ქვითარი
          </Link>
          <button type="button" onClick={() => setDone(null)} className="a-btn-primary">
            ახალი გაყიდვა
          </button>
        </div>
      </div>
    );
  }

  const finish = () =>
    start(async () => {
      setError(null);
      const r = await storeSaleAction({
        items: cart.map((l) => ({ id: l.product.id, qty: l.qty })),
        discount: disc,
        paymentMethod: method,
        phone,
      });
      if (r.ok && r.id) {
        beep();
        setDone({ id: r.id, total, change });
        setCart([]);
        setDiscount("");
        setGiven("");
        setPhone("");
      } else setError(r.error ?? "შეცდომა");
    });

  return (
    <div className="a-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="flex items-center gap-2 text-[15px] font-bold">
          <ShoppingCart className="size-4 text-brand" />
          კალათა
        </h2>
        {cart.length > 0 && (
          <button type="button" onClick={() => setCart([])} className="text-[13px] font-semibold text-muted hover:text-bad">
            გასუფთავება
          </button>
        )}
      </div>
      {cart.length ? (
        <>
          <ul className="max-h-[42vh] divide-y divide-line overflow-y-auto">
            {cart.map((l) => {
              const short = l.qty > shelf(l.product);
              return (
                <li key={l.product.id} className={`flex items-center gap-3 px-4 py-2.5 transition-colors ${flash === l.product.id ? "bg-good/10" : ""}`}>
                  <Thumb p={l.product} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold">{l.product.name}</span>
                    <span className={`nums block text-[12px] ${short ? "font-semibold text-[#a16a00]" : "text-muted"}`}>
                      {gel(l.product.price)} · მარაგში {shelf(l.product)}
                      {short ? " — აღრიცხვაში ნაკლებია, შეამოწმე" : ""}
                    </span>
                  </span>
                  <Qty value={l.qty} onChange={(n) => setCart((c) => setLineQty(c, l.product.id, n))} />
                </li>
              );
            })}
          </ul>
          <div className="space-y-3 border-t border-line p-4">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1">
              {(
                [
                  ["cash", "ნაღდი"],
                  ["card", "ბარათი"],
                  ["transfer", "გადმორიცხვა"],
                ] as const
              ).map(([m, label]) => (
                <button key={m} type="button" onClick={() => setMethod(m)} className={`min-h-9 rounded-lg text-[13px] font-bold ${method === m ? "bg-white shadow-sm" : "text-muted"}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" placeholder="ფასდაკლება ₾" className="a-input nums" />
              {method === "cash" ? (
                <input value={given} onChange={(e) => setGiven(e.target.value)} inputMode="decimal" placeholder="მომცა ₾ (ხურდისთვის)" className="a-input nums" />
              ) : (
                <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="ტელეფონი (არასავ.)" className="a-input nums" />
              )}
            </div>
            <dl className="nums space-y-1 text-[14px]">
              {disc > 0 && (
                <div className="flex justify-between text-muted">
                  <dt>ჯამი / ფასდაკლება</dt>
                  <dd>
                    {gel(subtotal)} / −{gel(disc)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between text-[20px] font-bold">
                <dt>სულ</dt>
                <dd>{gel(total)}</dd>
              </div>
              {change !== null && (
                <div className={`flex justify-between font-semibold ${change < 0 ? "text-bad" : "text-good"}`}>
                  <dt>{change < 0 ? "აკლია" : "ხურდა"}</dt>
                  <dd>{gel(Math.abs(change))}</dd>
                </div>
              )}
            </dl>
            {error && <p className="text-[13px] font-semibold text-bad">{error}</p>}
            <button type="button" onClick={finish} disabled={pending || (change !== null && change < 0)} className="a-btn-primary min-h-12 w-full text-[15px]">
              {pending ? <Loader2 className="size-4 animate-spin" /> : <CircleCheck className="size-5" />}
              გაყიდვის დასრულება · {gel(total)}
            </button>
          </div>
        </>
      ) : (
        <p className="px-4 py-10 text-center text-[14px] text-muted">დაასკანერე ან მოძებნე პროდუქტი.</p>
      )}
    </div>
  );
}

/* ───────────────────────── price / stock check ───────────────────────── */

function CheckCard({ p }: { p: ScanResult }) {
  const [stock, setStock] = useState(p.stock);
  const [pending, start] = useTransition();
  useEffect(() => setStock(p.stock), [p]);
  const n = stock ?? 0;
  const change = (d: number) =>
    start(async () => {
      const next = await stockDeltaAction(p.id, d, d > 0 ? "receive" : "adjust");
      if (next !== null) setStock(next);
    });
  const site = n > 0 ? "საიტზე: მარაგშია" : p.preorder ? "საიტზე: შეკვეთით" : "საიტზე: ამოიწურა";
  return (
    <div className="a-card p-5">
      <div className="flex gap-4">
        <Thumb p={p} size="size-24" />
        <div className="min-w-0">
          <p className="text-[17px] font-bold leading-snug">{p.name}</p>
          <p className="nums mt-0.5 text-[13px] text-muted">
            {p.brand} · {p.ref}
            {p.vol ? ` · ${p.vol}` : ""}
          </p>
          <p className="nums text-[13px] text-muted">{p.barcode}</p>
          {p.hidden && <p className="mt-1 text-[12.5px] font-semibold text-bad">საიტზე დამალულია</p>}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-canvas p-3">
          <p className="text-[12px] text-muted">ფასი</p>
          <p className="nums text-[22px] font-bold">{gel(p.price)}</p>
          <p className="nums text-[12px] text-muted">თვითღ. {gel(p.cost)}</p>
        </div>
        <div className="rounded-xl bg-canvas p-3">
          <p className="text-[12px] text-muted">მარაგი</p>
          <div className="mt-1 flex items-center gap-2">
            <button type="button" onClick={() => change(-1)} disabled={pending || n <= 0} className="grid size-8 place-items-center rounded-lg bg-white disabled:opacity-30" aria-label="ნაკლები">
              <Minus className="size-3.5" />
            </button>
            <span className="nums text-[22px] font-bold">{Math.max(0, n)}</span>
            <button type="button" onClick={() => change(1)} disabled={pending} className="grid size-8 place-items-center rounded-lg bg-white" aria-label="მეტი">
              <Plus className="size-3.5" />
            </button>
          </div>
          <p className={`nums text-[12px] ${n < 0 ? "font-semibold text-[#a16a00]" : "text-muted"}`}>{n < 0 ? `შესაკვეთი ${-n} ც.` : site}</p>
        </div>
      </div>
      <Link href={`/admin/products/${encodeURIComponent(p.id)}`} className="a-btn-ghost mt-3 w-full">
        რედაქტირება (ფასი, ფოტო, ფასდაკლება)
      </Link>
    </div>
  );
}

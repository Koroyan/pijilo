"use client";

import { Camera, CircleCheck, Keyboard, Loader2, Minus, PackagePlus, Plus, Search, ShoppingCart, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { lookupBarcodeAction, searchProductsAction, stockDeltaAction, storeSaleAction, type ScanResult } from "@/app/admin/actions";
import { BarcodeScanner, beep } from "./BarcodeScanner";

type Mode = "receive" | "sell" | "check";
type LogEntry = { key: number; product: ScanResult; qty: number; stock: number | null; undone?: boolean };
type CartLine = { product: ScanResult; qty: number };

const gel = (n: number) => `${Math.round(n * 100) / 100} ₾`;

export function ScanStation({ initialMode }: { initialMode: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [camera, setCamera] = useState(false);
  const [code, setCode] = useState("");
  const [busy, startBusy] = useTransition();
  const [missing, setMissing] = useState<string | null>(null);
  const [checked, setChecked] = useState<ScanResult | null>(null);
  const [qty, setQty] = useState(1);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [results, setResults] = useState<ScanResult[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const keyRef = useRef(0);

  useEffect(() => {
    const u = new URL(window.location.href);
    u.searchParams.set("mode", mode);
    window.history.replaceState(null, "", u);
    setMissing(null);
    setChecked(null);
    setResults([]);
    inputRef.current?.focus();
  }, [mode]);

  const apply = (p: ScanResult) => {
    setMissing(null);
    setResults([]);
    if (mode === "check") {
      setChecked(p);
      beep();
      return;
    }
    if (mode === "sell") {
      setCart((c) => {
        const i = c.findIndex((l) => l.product.id === p.id);
        if (i >= 0) return c.map((l, n) => (n === i ? { ...l, qty: l.qty + qty } : l));
        return [{ product: p, qty }, ...c];
      });
      beep();
      return;
    }
    // receive
    startBusy(async () => {
      const next = await stockDeltaAction(p.id, qty, "receive");
      if (next === null) {
        beep(false);
        return;
      }
      beep();
      setLog((l) => [{ key: ++keyRef.current, product: p, qty, stock: next }, ...l].slice(0, 50));
    });
  };

  const handleCode = (raw: string) => {
    const c = raw.trim();
    if (!c) return;
    setCode("");
    startBusy(async () => {
      const p = await lookupBarcodeAction(c);
      if (p) apply(p);
      else {
        // Maybe a name was typed: search.
        const found = /\D/.test(c) ? await searchProductsAction(c) : [];
        if (found.length) {
          setResults(found);
          setMissing(null);
        } else {
          beep(false);
          setMissing(c);
          setChecked(null);
        }
      }
    });
  };

  const undo = (entry: LogEntry) =>
    startBusy(async () => {
      const next = await stockDeltaAction(entry.product.id, -entry.qty, "adjust", "სკანერის გაუქმება");
      setLog((l) => l.map((e) => (e.key === entry.key ? { ...e, undone: true, stock: next ?? e.stock } : e)));
    });

  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_1fr]">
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
              className={`flex min-h-11 items-center justify-center gap-2 rounded-xl text-[14px] font-bold transition-colors ${mode === m ? "bg-ink text-white" : "text-ink hover:bg-canvas"}`}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>

        <p className="px-1 text-[13px] text-muted">
          {mode === "receive" && "ყოველი სკანირება მარაგს ზრდის. ერთნაირი ყუთები — დააყენე რაოდენობა და ერთხელ დაასკანერე."}
          {mode === "sell" && "დაასკანერე პროდუქტები, აირჩიე გადახდის ტიპი და დაასრულე — მარაგი ავტომატურად დააკლდება."}
          {mode === "check" && "დაასკანერე — ნახე ფასი, მარაგი და გადადი რედაქტირებაზე."}
        </p>

        {/* scanner */}
        {camera ? (
          <BarcodeScanner onDetect={handleCode} onClose={() => setCamera(false)} repeatAfterMs={mode === "receive" ? 1800 : 1200} />
        ) : (
          <button type="button" onClick={() => setCamera(true)} className="a-card flex w-full items-center gap-4 p-5 text-left transition-colors hover:bg-canvas">
            <span className="grid size-14 place-items-center rounded-2xl bg-brand text-white">
              <Camera className="size-7" />
            </span>
            <span>
              <span className="block text-[16px] font-bold">კამერით სკანირება</span>
              <span className="block text-[13px] text-muted">ტელეფონის კამერა შტრიხკოდზე მიმართე</span>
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
            placeholder="USB სკანერი, კოდი ან სახელი…"
            className="min-h-11 w-full min-w-0 bg-transparent px-1 outline-none"
            autoFocus
            enterKeyHint="search"
          />
          <button type="submit" className="a-btn-dark shrink-0" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : "OK"}
          </button>
        </form>

        {mode !== "check" && (
          <div className="a-card flex items-center justify-between gap-3 p-3 pl-4">
            <span className="text-[14px] font-semibold">რაოდენობა ერთ სკანზე</span>
            <span className="flex items-center gap-1 rounded-xl bg-canvas p-1">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} className="grid size-9 place-items-center rounded-lg hover:bg-white" aria-label="ნაკლები">
                <Minus className="size-4" />
              </button>
              <input value={qty} onChange={(e) => setQty(Math.max(1, Math.min(999, Number(e.target.value.replace(/\D/g, "")) || 1)))} inputMode="numeric" className="nums w-12 bg-transparent text-center text-[16px] font-bold outline-none" />
              <button type="button" onClick={() => setQty((q) => Math.min(999, q + 1))} className="grid size-9 place-items-center rounded-lg hover:bg-white" aria-label="მეტი">
                <Plus className="size-4" />
              </button>
            </span>
          </div>
        )}

        {missing && (
          <div className="a-card border-2 border-dashed border-sun/60 p-4">
            <p className="text-[14px] font-bold">ეს კოდი ჯერ არ გვაქვს</p>
            <p className="nums mt-0.5 text-[13px] text-muted">{missing}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={`/admin/products/new?barcode=${encodeURIComponent(missing)}`} className="a-btn-primary">
                <PackagePlus className="size-4" />
                ახალი პროდუქტის დამატება
              </Link>
              <Link href={`/admin/products?q=${encodeURIComponent(missing)}`} className="a-btn-ghost">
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
                        {p.vol ? ` · ${p.vol}` : ""} · მარაგი {p.stock ?? "∞"}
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
        {mode === "receive" && <ReceiveLog log={log} onUndo={undo} busy={busy} />}
        {mode === "sell" && <SaleCart cart={cart} setCart={setCart} />}
        {mode === "check" && checked && <CheckCard p={checked} />}
        {mode === "check" && !checked && (
          <div className="a-card grid min-h-48 place-items-center p-6 text-center text-[14px] text-muted">დაასკანერე პროდუქტი — აქ გამოჩნდება მისი ინფორმაცია.</div>
        )}
      </div>
    </div>
  );
}

function Thumb({ p }: { p: ScanResult }) {
  const src = p.image ?? p.photo;
  return (
    <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-[#f4f0eb]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" className="size-full object-contain mix-blend-multiply" /> : <PackagePlus className="size-4 text-muted" />}
    </span>
  );
}

function ReceiveLog({ log, onUndo, busy }: { log: LogEntry[]; onUndo: (e: LogEntry) => void; busy: boolean }) {
  const total = log.filter((e) => !e.undone).reduce((s, e) => s + e.qty, 0);
  return (
    <div className="a-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-bold">მიღებული</h2>
        <span className="nums text-[13px] font-semibold text-muted">სულ +{total} ც.</span>
      </div>
      {log.length ? (
        <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
          {log.map((e) => (
            <li key={e.key} className={`flex items-center gap-3 px-4 py-2.5 ${e.undone ? "opacity-40" : ""}`}>
              <Thumb p={e.product} />
              <Link href={`/admin/products/${encodeURIComponent(e.product.id)}`} className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-semibold">{e.product.name}</span>
                <span className="nums block text-[12px] text-muted">
                  {e.product.ref}
                  {e.product.vol ? ` · ${e.product.vol}` : ""} · ახლა {e.stock ?? "—"} ც.
                </span>
              </Link>
              <span className="nums font-bold text-good">+{e.qty}</span>
              {!e.undone && (
                <button type="button" onClick={() => onUndo(e)} disabled={busy} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-canvas" aria-label="გაუქმება">
                  <Undo2 className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-10 text-center text-[14px] text-muted">დაასკანერე პირველი პროდუქტი.</p>
      )}
    </div>
  );
}

function SaleCart({ cart, setCart }: { cart: CartLine[]; setCart: React.Dispatch<React.SetStateAction<CartLine[]>> }) {
  const [method, setMethod] = useState<"cash" | "card" | "transfer">("cash");
  const [discount, setDiscount] = useState("");
  const [phone, setPhone] = useState("");
  const [done, setDone] = useState<{ id: string; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const subtotal = cart.reduce((s, l) => s + l.product.price * l.qty, 0);
  const disc = Math.min(subtotal, Number(discount.replace(",", ".")) || 0);
  const total = subtotal - disc;

  if (done) {
    return (
      <div className="a-card p-6 text-center">
        <CircleCheck className="mx-auto size-12 text-good" />
        <p className="mt-3 text-[18px] font-bold">გაყიდვა შენახულია</p>
        <p className="nums mt-1 text-[14px] text-muted">
          № {done.id} · {gel(done.total)}
        </p>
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
        setDone({ id: r.id, total });
        setCart([]);
        setDiscount("");
        setPhone("");
      } else setError(r.error ?? "შეცდომა");
    });

  return (
    <div className="a-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-bold">კალათა</h2>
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
              const short = l.product.stock !== null && l.qty > l.product.stock;
              return (
                <li key={l.product.id} className="flex items-center gap-3 px-4 py-2.5">
                  <Thumb p={l.product} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold">{l.product.name}</span>
                    <span className={`nums block text-[12px] ${short ? "font-semibold text-bad" : "text-muted"}`}>
                      {gel(l.product.price)} · მარაგი {l.product.stock ?? "∞"}
                      {short ? " — არ ჰყოფნის!" : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-0.5 rounded-lg bg-canvas p-0.5">
                    <button type="button" onClick={() => setCart((c) => c.flatMap((x) => (x.product.id === l.product.id ? (x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : []) : [x])))} className="grid size-8 place-items-center rounded-md hover:bg-white" aria-label="ნაკლები">
                      {l.qty > 1 ? <Minus className="size-3.5" /> : <Trash2 className="size-3.5 text-bad" />}
                    </button>
                    <span className="nums w-7 text-center text-[14px] font-bold">{l.qty}</span>
                    <button type="button" onClick={() => setCart((c) => c.map((x) => (x.product.id === l.product.id ? { ...x, qty: x.qty + 1 } : x)))} className="grid size-8 place-items-center rounded-md hover:bg-white" aria-label="მეტი">
                      <Plus className="size-3.5" />
                    </button>
                  </span>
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
              <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="ტელეფონი (არასავ.)" className="a-input nums" />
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
            </dl>
            {error && <p className="text-[13px] font-semibold text-bad">{error}</p>}
            <button type="button" onClick={finish} disabled={pending} className="a-btn-primary min-h-12 w-full text-[15px]">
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

function CheckCard({ p }: { p: ScanResult }) {
  const [stock, setStock] = useState(p.stock);
  const [pending, start] = useTransition();
  useEffect(() => setStock(p.stock), [p]);
  const change = (d: number) =>
    start(async () => {
      const n = await stockDeltaAction(p.id, d, d > 0 ? "receive" : "adjust");
      if (n !== null) setStock(n);
    });
  return (
    <div className="a-card p-5">
      <div className="flex gap-4">
        <span className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[#f4f0eb] p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.image ?? p.photo ? <img src={(p.image ?? p.photo)!} alt="" className="size-full object-contain mix-blend-multiply" /> : <PackagePlus className="size-6 text-muted" />}
        </span>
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
            <button type="button" onClick={() => change(-1)} disabled={pending || !stock} className="grid size-8 place-items-center rounded-lg bg-white disabled:opacity-30" aria-label="ნაკლები">
              <Minus className="size-3.5" />
            </button>
            <span className="nums text-[22px] font-bold">{stock ?? "∞"}</span>
            <button type="button" onClick={() => change(1)} disabled={pending} className="grid size-8 place-items-center rounded-lg bg-white" aria-label="მეტი">
              <Plus className="size-3.5" />
            </button>
          </div>
        </div>
      </div>
      <Link href={`/admin/products/${encodeURIComponent(p.id)}`} className="a-btn-ghost mt-3 w-full">
        რედაქტირება (ფასი, ფოტო, ფასდაკლება)
      </Link>
    </div>
  );
}

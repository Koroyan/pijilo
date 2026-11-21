"use client";

import { Loader2, Minus, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { stockDeltaAction } from "@/app/admin/actions";

/** Stock count with quick −/+ buttons. Untracked products show "∞" and start tracking on the first +. */
export function StockStepper({ id, stock, low }: { id: string; stock: number | null; low: number }) {
  const [value, setValue] = useState(stock);
  const [pending, start] = useTransition();

  const change = (delta: number) =>
    start(async () => {
      const next = await stockDeltaAction(id, delta, delta > 0 ? "receive" : "adjust");
      if (typeof next === "number") setValue(next);
    });

  const tone = value === null ? "text-muted" : value <= 0 ? "text-bad" : value <= low ? "text-[#a16a00]" : "text-good";

  return (
    <div className="flex items-center gap-1 rounded-xl bg-canvas p-1" title={value === null ? "მარაგი არ აღირიცხება — ყოველთვის ხელმისაწვდომია" : "მარაგი"}>
      <button
        type="button"
        onClick={() => change(-1)}
        disabled={pending || value === null || value <= 0}
        aria-label="მარაგის შემცირება"
        className="grid size-8 place-items-center rounded-lg text-ink hover:bg-white disabled:opacity-30"
      >
        <Minus className="size-3.5" />
      </button>
      <span className={`nums w-9 text-center text-[14px] font-bold ${tone}`}>{pending ? <Loader2 className="mx-auto size-3.5 animate-spin" /> : value === null ? "∞" : value}</span>
      <button
        type="button"
        onClick={() => change(1)}
        disabled={pending}
        aria-label="მარაგის გაზრდა"
        className="grid size-8 place-items-center rounded-lg text-ink hover:bg-white disabled:opacity-30"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

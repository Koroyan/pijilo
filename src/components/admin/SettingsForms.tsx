"use client";

import { Loader2, Percent, RefreshCw } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import {
  deleteTestOrdersAction,
  fetchNbgRateAction,
  promotionAction,
  saveBusinessAction,
  saveDeliveryAction,
  saveNotifyAction,
  savePricingAction,
  saveStockSettingsAction,
  testTelegramAction,
  type FormState,
} from "@/app/admin/actions";

function Msg({ state }: { state: FormState }) {
  if (state?.error) return <p className="rounded-xl bg-bad/10 px-3 py-2 text-[13px] font-semibold text-bad">{state.error}</p>;
  if (state?.message) return <p className="rounded-xl bg-good/10 px-3 py-2 text-[13px] font-semibold text-good">{state.message}</p>;
  return null;
}

export function PricingForm({ pricing }: { pricing: { multiplier: number; eurToGel: number; priceBase: "unit" | "srp"; rateDate: string } }) {
  const [state, action, pending] = useActionState(savePricingAction, undefined);
  const [mult, setMult] = useState(String(pricing.multiplier));
  const [rate, setRate] = useState(String(pricing.eurToGel));
  const [date, setDate] = useState(pricing.rateDate);
  const [fetching, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);

  const m = Number(mult.replace(",", ".")) || 0;
  const r = Number(rate.replace(",", ".")) || 0;
  const example = (eur: number) => Math.ceil(eur * m * r - 1e-9);

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="a-label" htmlFor="multiplier">
            კოეფიციენტი (×)
          </label>
          <input id="multiplier" name="multiplier" value={mult} onChange={(e) => setMult(e.target.value)} inputMode="decimal" className="a-input nums" />
          <p className="a-hint">საიტის ფასი = Vallejo-ს ფასი × კოეფიციენტი × კურსი</p>
        </div>
        <div>
          <label className="a-label" htmlFor="eurToGel">
            ევროს კურსი (₾)
          </label>
          <div className="flex gap-2">
            <input id="eurToGel" name="eurToGel" value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" className="a-input nums" />
            <button
              type="button"
              disabled={fetching}
              onClick={() =>
                start(async () => {
                  const res = await fetchNbgRateAction();
                  if (res) {
                    setRate(String(res.rate));
                    setDate(res.date);
                    setNote(`ეროვნული ბანკის კურსი ${res.date}-დან: ${res.rate}`);
                  } else setNote("კურსი ვერ ჩამოიტვირთა — სცადე მოგვიანებით.");
                })
              }
              className="a-btn-ghost shrink-0 px-3"
              title="ეროვნული ბანკის კურსის ჩამოტვირთვა"
            >
              {fetching ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              NBG
            </button>
          </div>
          <p className="a-hint">{note ?? `ბოლო განახლება: ${pricing.rateDate}`}</p>
          <input type="hidden" name="rateDate" value={date} />
        </div>
      </div>
      <div>
        <label className="a-label" htmlFor="priceBase">
          საბაზისო ფასი
        </label>
        <select id="priceBase" name="priceBase" defaultValue={pricing.priceBase} className="a-input">
          <option value="unit">Vallejo-ს პარტნიორის ფასი (UNIT/PRICE)</option>
          <option value="srp">Vallejo-ს რეკომენდებული საცალო ფასი (SRP)</option>
        </select>
      </div>
      <div className="rounded-xl bg-canvas p-3 text-[13px]">
        <p className="font-semibold">მაგალითი ახალი ფასით:</p>
        <ul className="nums mt-1 space-y-0.5 text-muted">
          <li>Model Color 18 ml (€1.80) → {example(1.8)} ₾</li>
          <li>Model Air 17 ml (€1.80) → {example(1.8)} ₾</li>
          <li>Studio Acrylic Gold 58 ml (€3.93) → {example(3.93)} ₾</li>
        </ul>
        <p className="mt-1.5 text-[12px] text-muted">ხელით დაყენებული ფასები და შენი პროდუქტები არ იცვლება.</p>
      </div>
      <Msg state={state} />
      <button type="submit" disabled={pending} className="a-btn-primary">
        {pending && <Loader2 className="size-4 animate-spin" />}
        ფასების განახლება ყველგან
      </button>
    </form>
  );
}

export function DeliveryForm({ delivery }: { delivery: { tbilisi: number; regions: number } }) {
  const [state, action, pending] = useActionState(saveDeliveryAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="a-label" htmlFor="tbilisi">
            თბილისი ₾
          </label>
          <input id="tbilisi" name="tbilisi" defaultValue={delivery.tbilisi} inputMode="decimal" className="a-input nums" />
        </div>
        <div>
          <label className="a-label" htmlFor="regions">
            რეგიონები ₾
          </label>
          <input id="regions" name="regions" defaultValue={delivery.regions} inputMode="decimal" className="a-input nums" />
        </div>
      </div>
      <Msg state={state} />
      <button type="submit" disabled={pending} className="a-btn-primary">
        {pending && <Loader2 className="size-4 animate-spin" />}
        შენახვა
      </button>
    </form>
  );
}

// 0 = no delivery time is shown ("individual order"; agreed with the customer after the order).
const LEAD_OPTIONS: [number, string][] = [
  [0, "ინდივიდუალურად"],
  [7, "1 კვირა"],
  [14, "2 კვირა"],
  [21, "3 კვირა"],
  [30, "1 თვე"],
  [45, "45 დღე"],
  [60, "2 თვე"],
  [90, "3 თვე"],
];

/** Selling products that are not in stock ("to order") + the delivery time customers see. */
export function StockForm({ preorder, lowStock }: { preorder: { enabled: boolean; leadDays: number | null }; lowStock: number }) {
  const [state, action, pending] = useActionState(saveStockSettingsAction, undefined);
  const [on, setOn] = useState(preorder.enabled);
  const current = preorder.leadDays ?? 0;
  const options = LEAD_OPTIONS.some(([d]) => d === current) ? LEAD_OPTIONS : [...LEAD_OPTIONS, [current, `${current} დღე`] as [number, string]];
  return (
    <form action={action} className="space-y-4">
      <label className="flex items-start gap-3 text-[14px]">
        <input type="checkbox" name="preorder" checked={on} onChange={(e) => setOn(e.target.checked)} className="mt-0.5 size-4" />
        <span>
          <span className="font-semibold">იყიდებოდეს ის, რაც მარაგში არ არის (ინდივიდუალური შეკვეთით)</span>
          <span className="block text-[12.5px] text-muted">
            საიტზე ეწერება „მარაგში არ არის — ინდივიდუალური შეკვეთით“, მომხმარებელი მაინც ყიდულობს და ვადას შეკვეთის შემდეგ შეუთანხმებ. გაყიდულს ნახავ „შესაკვეთში“. გამორთულია = ასეთი პროდუქტი „ამოიწურა“.
          </span>
        </span>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="a-label" htmlFor="leadDays">
            მიწოდების ვადა საიტზე
          </label>
          <select id="leadDays" name="leadDays" defaultValue={current} disabled={!on} className="a-input disabled:opacity-50">
            {options.map(([d, label]) => (
              <option key={d} value={d}>
                {label}
              </option>
            ))}
          </select>
          {!on && <input type="hidden" name="leadDays" value={current} />}
        </div>
        <div>
          <label className="a-label" htmlFor="lowStock">
            „იწურება“ როცა დარჩა ≤
          </label>
          <input id="lowStock" name="lowStock" defaultValue={lowStock} inputMode="numeric" className="a-input nums" />
        </div>
      </div>
      <p className="a-hint">თითო პროდუქტზე სხვა წესიც შეგიძლია: პროდუქტის გვერდი → „როცა მარაგში არ არის“.</p>
      <Msg state={state} />
      <button type="submit" disabled={pending} className="a-btn-primary">
        {pending && <Loader2 className="size-4 animate-spin" />}
        შენახვა
      </button>
    </form>
  );
}

export function PromoForm({ lines, categories, active }: { lines: { id: string; name: string; count: number }[]; categories: { id: string; name: string; count: number }[]; active: { label: string; count: number }[] }) {
  const [state, action, pending] = useActionState(promotionAction, undefined);
  const [mode, setMode] = useState<"apply" | "remove">("apply");
  return (
    <form action={action} className="space-y-4">
      {active.length > 0 && (
        <div className="rounded-xl bg-bad/5 p-3 text-[13px]">
          <p className="font-semibold text-bad">მიმდინარე ფასდაკლებები</p>
          <ul className="mt-1 space-y-0.5 text-ink">
            {active.map((a) => (
              <li key={a.label}>
                {a.label} — {a.count} პროდუქტი
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <label className="a-label" htmlFor="scope">
          სად
        </label>
        <select id="scope" name="scope" className="a-input" defaultValue="">
          <option value="" disabled>
            აირჩიე სერია ან კატეგორია…
          </option>
          <optgroup label="კატეგორიები">
            {categories.map((c) => (
              <option key={c.id} value={`cat:${c.id}`}>
                {c.name} ({c.count})
              </option>
            ))}
          </optgroup>
          <optgroup label="სერიები">
            {lines.map((l) => (
              <option key={l.id} value={`line:${l.id}`}>
                {l.name} ({l.count})
              </option>
            ))}
          </optgroup>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1">
        {(
          [
            ["apply", "ფასდაკლების ჩართვა"],
            ["remove", "ფასდაკლების მოხსნა"],
          ] as const
        ).map(([m, label]) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={`min-h-9 rounded-lg text-[13px] font-bold ${mode === m ? "bg-white shadow-sm" : "text-muted"}`}>
            {label}
          </button>
        ))}
      </div>
      <input type="hidden" name="mode" value={mode} />
      {mode === "apply" && (
        <div>
          <label className="a-label" htmlFor="percent">
            ფასდაკლება %
          </label>
          <div className="relative w-32">
            <input id="percent" name="percent" defaultValue={10} inputMode="numeric" className="a-input nums pr-9" />
            <Percent className="absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          </div>
          <p className="a-hint">ახლანდელი ფასი გადახაზული გამოჩნდება, ახალი — უფრო დაბალი.</p>
        </div>
      )}
      <Msg state={state} />
      <button type="submit" disabled={pending} className={mode === "apply" ? "a-btn-primary" : "a-btn-danger"}>
        {pending && <Loader2 className="size-4 animate-spin" />}
        {mode === "apply" ? "ჩართვა" : "მოხსნა"}
      </button>
    </form>
  );
}

type Business = { companyName: string; idCode: string; address: string; email: string; phone: string };

/** Registered business details: shown on the legal pages and in the footer (Flitt and banks check them). */
export function BusinessForm({ business }: { business: Business }) {
  const [state, action, pending] = useActionState(saveBusinessAction, undefined);
  const field = (name: keyof Business, label: string, placeholder: string, extra: Record<string, string> = {}) => (
    <div>
      <label className="a-label" htmlFor={`biz-${name}`}>
        {label}
      </label>
      <input id={`biz-${name}`} name={name} defaultValue={business[name]} placeholder={placeholder} className="a-input" {...extra} />
    </div>
  );
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {field("companyName", "დასახელება", "მაგ. ი/მ გიორგი … ან შპს „პიჭილო“")}
        {field("idCode", "საიდენტიფიკაციო კოდი / პირადი №", "მაგ. 404…", { inputMode: "numeric" })}
      </div>
      {field("address", "იურიდიული მისამართი", "ქალაქი, ქუჩა, ნომერი")}
      <div className="grid gap-3 sm:grid-cols-2">
        {field("phone", "ტელეფონი", "+995 5…", { type: "tel", inputMode: "tel" })}
        {field("email", "ელფოსტა", "info@…", { type: "email", inputMode: "email" })}
      </div>
      <p className="a-hint">ჩანს საიტის ქვედა ნაწილში და გვერდებზე „მიწოდება“, „დაბრუნება“, „წესები“, „კონფიდენციალურობა“. ცარიელი ველი არ ჩანს.</p>
      <Msg state={state} />
      <button type="submit" disabled={pending} className="a-btn-primary">
        {pending && <Loader2 className="size-4 animate-spin" />}
        შენახვა
      </button>
    </form>
  );
}

type Notify = { webNew: boolean; webPaid: boolean; webFailed: boolean; store: boolean; daily: boolean; monthly: boolean };

/** Which orders reach the owner's Telegram, the bot's automatic summaries + a test message. */
export function NotifyForm({ notify, configured, live }: { notify: Notify; configured: boolean; live: boolean }) {
  const [state, action, pending] = useActionState(saveNotifyAction, undefined);
  const [testState, testAction, testing] = useActionState(testTelegramAction, undefined);
  const row = (name: keyof Notify | null, title: string, text: string) => (
    <label key={title} className={`flex items-start gap-3 text-[14px] ${name ? "cursor-pointer" : ""}`}>
      <input type="checkbox" name={name ?? undefined} defaultChecked={name ? notify[name] : true} disabled={!name} className="mt-0.5 size-4" />
      <span>
        <span className="font-semibold">{title}</span>
        <span className="block text-[12.5px] text-muted">{text}</span>
      </span>
    </label>
  );
  return (
    <div className="space-y-4">
      {!configured && (
        <p className="rounded-xl bg-sun/15 px-3 py-2 text-[13px] text-[#7a5200]">
          Telegram ჯერ არ არის დაყენებული: სერვერზე საჭიროა <code>TELEGRAM_BOT_TOKEN</code> და <code>TELEGRAM_CHAT_ID</code>.
        </p>
      )}
      <form action={action} className="space-y-3">
        {row(null, "ფიგურის ახალი შეკვეთა", "ყოველთვის — ფოტოებით, სახელით და ტელეფონით.")}
        {row("webNew", "Vallejo მარკეტი: ახალი შეკვეთა", "როცა მყიდველი გადახდის გვერდზე გადადის (ჯერ არ გადაუხდია).")}
        {row("webPaid", "Vallejo მარკეტი: გადახდილი შეკვეთა", "სრული ინფორმაცია: პროდუქტები, მყიდველი, მისამართი, რა ჩამოიტანო მომწოდებლისგან.")}
        {row("webFailed", "Vallejo მარკეტი: გადახდა ვერ შედგა", "მყიდველი, რომელსაც შეგიძლია დაურეკო და დაეხმარო.")}
        {row("store", "მაღაზიაში გაყიდვა (სკანერი)", "ყოველი გაყიდვა — პროდუქტები, თანხა, გადახდის ხერხი.")}
        {row("daily", "დღის შეჯამება — ყოველ საღამოს 21:00-ზე", `შემოსავალი, მოგება, რა გასაგზავნი. მშვიდ დღეს (გაყიდვა და მოსალოდნელი საქმე არ არის) არ მოვა.${live ? "" : " იმუშავებს, როცა საიტი ინტერნეტში გაეშვება."}`)}
        {row("monthly", "თვის შეჯამება — ყოველი თვის 1-ში", `წინა თვის შემოსავალი, მოგება და ტოპ პროდუქტები.${live ? "" : " იმუშავებს, როცა საიტი ინტერნეტში გაეშვება."}`)}
        <Msg state={state} />
        <button type="submit" disabled={pending} className="a-btn-primary">
          {pending && <Loader2 className="size-4 animate-spin" />}
          შენახვა
        </button>
      </form>
      <form action={testAction} className="space-y-2 border-t border-line pt-4">
        <Msg state={testState} />
        <button type="submit" disabled={testing || !configured} className="a-btn-ghost">
          {testing && <Loader2 className="size-4 animate-spin" />}
          სატესტო შეტყობინების გაგზავნა
        </button>
      </form>
    </div>
  );
}

/** Before going live: remove the orders paid with the Flitt test card. */
export function TestOrdersForm({ count }: { count: number }) {
  const [state, action, pending] = useActionState(deleteTestOrdersAction, undefined);
  if (count === 0) {
    return state?.message ? <Msg state={state} /> : <p className="text-[13.5px] text-muted">სატესტო შეკვეთები არ არის — სტატისტიკა და მარაგი სუფთაა ✓</p>;
  }
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`წაიშალოს ${count} სატესტო შეკვეთა? მათი მარაგი დაბრუნდება. ამის გაუქმება შეუძლებელია.`)) e.preventDefault();
      }}
      className="space-y-3"
    >
      <p className="text-[13.5px] text-muted">
        ბაზაში არის <b className="nums text-ink">{count}</b> შეკვეთა, რომელიც სატესტო ბარათით „გადაიხადეს“. საიტის გაშვებამდე წაშალე — სტატისტიკა და მარაგი სუფთა იქნება.
      </p>
      <Msg state={state} />
      <button type="submit" disabled={pending} className="a-btn-danger">
        {pending && <Loader2 className="size-4 animate-spin" />}
        სატესტო შეკვეთების წაშლა
      </button>
    </form>
  );
}

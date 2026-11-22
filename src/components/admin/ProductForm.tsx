"use client";

import { Camera, Globe, ImagePlus, Loader2, ScanBarcode } from "lucide-react";
import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { createProductAction, onlineLookupAction, saveProductAction, type FormState } from "@/app/admin/actions";
import { leadLabel } from "@/lib/admin/format";
import { BarcodeScanner, beep } from "./BarcodeScanner";

export type FormProduct = {
  id: string;
  custom: boolean;
  name: string;
  brand: string;
  category: string;
  vol: string | null;
  ref: string;
  barcode: string | null;
  description: string | null;
  image: string | null;
  cost: number;
  price: number;
  autoPrice: number | null;
  manualPrice: boolean;
  compareAt: number | null;
  stock: number | null;
  backorder: 0 | 1 | null;
  hidden: boolean;
  unitEur: number;
  lineName: string | null;
  slug: string;
};

type Option = { id: string; name: string };

/** Downscales a phone photo before upload (max 1600 px, JPEG) — faster and within limits. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size < 900_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.86));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export function ProductForm({
  product,
  categories,
  multiplier,
  shopPreorder,
  initialBarcode = "",
  initial,
}: {
  product?: FormProduct;
  categories: Option[];
  multiplier: number;
  /** The shop-wide rule for products that are not in stock (admin → Settings). */
  shopPreorder: { enabled: boolean; leadDays: number | null };
  initialBarcode?: string;
  /** Pre-fill for a new product (e.g. from a Vallejo barcode: brand, code, category). */
  initial?: { brand?: string; ref?: string; category?: string };
}) {
  const isNew = !product;
  const custom = isNew || product.custom;
  const [state, action, pending] = useActionState<FormState, FormData>(isNew ? createProductAction : saveProductAction, undefined);

  const [barcode, setBarcode] = useState(product?.barcode ?? initialBarcode);
  const [scanning, setScanning] = useState(false);
  const [name, setName] = useState(product?.name ?? "");
  const [brand, setBrand] = useState(product?.brand && product.brand !== "PIJILO" ? product.brand : (initial?.brand ?? ""));
  const [description, setDescription] = useState(product?.description ?? "");
  const [cost, setCost] = useState(product?.custom && product.cost ? String(product.cost) : "");
  const [price, setPrice] = useState(product ? (product.manualPrice || product.custom ? String(product.price) : "") : "");
  const [priceMode, setPriceMode] = useState<"auto" | "manual">(product && !product.custom && product.manualPrice ? "manual" : "auto");
  const leadText = leadLabel(shopPreorder.leadDays);
  const [preview, setPreview] = useState<string | null>(product?.image ?? null);
  const [removeImage, setRemoveImage] = useState(false);
  const [lookup, setLookup] = useState<"idle" | "busy" | "none">("idle");
  const fileRef = useRef<HTMLInputElement>(null);

  const suggested = cost ? Math.ceil(Number(cost.replace(",", ".")) * multiplier) : null;

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const small = await shrink(f);
    if (small !== f && fileRef.current) {
      const dt = new DataTransfer();
      dt.items.add(small);
      fileRef.current.files = dt.files;
    }
    setPreview(URL.createObjectURL(small));
    setRemoveImage(false);
  };

  const findOnline = async () => {
    if (!barcode) return;
    setLookup("busy");
    const r = await onlineLookupAction(barcode);
    if (!r) {
      setLookup("none");
      return;
    }
    if (!name) setName(r.name);
    if (!brand && r.brand) setBrand(r.brand);
    if (!description && r.description) setDescription(r.description);
    setLookup("idle");
  };

  return (
    <form action={action} className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
      {product && <input type="hidden" name="id" value={product.id} />}

      <div className="space-y-3">
        {/* identity */}
        <section className="a-card space-y-4 p-4 sm:p-5">
          <h2 className="text-[15px] font-bold">ძირითადი</h2>

          <div>
            <label className="a-label" htmlFor="barcode">
              შტრიხკოდი
            </label>
            <div className="flex gap-2">
              <input
                id="barcode"
                name="barcode"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value.replace(/\s/g, ""))}
                inputMode="numeric"
                placeholder="დაასკანერე ან ჩაწერე"
                className="a-input nums"
                autoFocus={isNew && !initialBarcode}
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
              />
              <button type="button" onClick={() => setScanning((s) => !s)} className="a-btn-ghost shrink-0 px-3" aria-label="კამერით სკანირება">
                <ScanBarcode className="size-[18px]" />
              </button>
            </div>
            {custom && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" onClick={findOnline} disabled={!barcode || lookup === "busy"} className="a-btn-ghost min-h-8 px-3 text-[12.5px]">
                  {lookup === "busy" ? <Loader2 className="size-3.5 animate-spin" /> : <Globe className="size-3.5" />}
                  სახელის მოძებნა ინტერნეტში
                </button>
                {lookup === "none" && <span className="text-[12.5px] text-muted">ვერ მოიძებნა — ჩაწერე ხელით.</span>}
              </div>
            )}
            {scanning && (
              <div className="mt-3">
                <BarcodeScanner
                  onDetect={(code) => {
                    beep();
                    setBarcode(code);
                    setScanning(false);
                  }}
                  onClose={() => setScanning(false)}
                />
              </div>
            )}
          </div>

          {custom ? (
            <>
              <div>
                <label className="a-label" htmlFor="name">
                  სახელი *
                </label>
                <input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={140} className="a-input" placeholder="მაგ. Tamiya X-1 Black 10ml" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="a-label" htmlFor="brand">
                    ბრენდი
                  </label>
                  <input id="brand" name="brand" value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={60} className="a-input" placeholder="მაგ. Tamiya" />
                </div>
                <div>
                  <label className="a-label" htmlFor="category">
                    კატეგორია
                  </label>
                  <select id="category" name="category" defaultValue={product?.category ?? initial?.category ?? "other"} className="a-input">
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="a-label" htmlFor="vol">
                    მოცულობა / ზომა
                  </label>
                  <input id="vol" name="vol" defaultValue={product?.vol ?? ""} maxLength={40} className="a-input" placeholder="მაგ. 17 ml" />
                </div>
                <div>
                  <label className="a-label" htmlFor="ref">
                    კოდი (SKU)
                  </label>
                  <input id="ref" name="ref" defaultValue={product?.custom ? product.ref : (initial?.ref ?? "")} maxLength={40} className="a-input nums" placeholder="არასავალდებულო" />
                </div>
              </div>
              <div>
                <label className="a-label" htmlFor="description">
                  აღწერა
                </label>
                <textarea id="description" name="description" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={2000} className="a-input min-h-28 py-2.5" placeholder="რამდენიმე წინადადება — რისთვისაა, რით გამოირჩევა." />
              </div>
            </>
          ) : (
            <div className="rounded-xl bg-canvas px-3.5 py-3 text-[13.5px]">
              <p className="font-bold">{product!.name}</p>
              <p className="nums text-muted">
                Vallejo {product!.lineName ? `· ${product!.lineName}` : ""} · {product!.ref}
                {product!.vol ? ` · ${product!.vol}` : ""}
              </p>
            </div>
          )}
        </section>

        {/* photo (own products) */}
        {custom && (
          <section className="a-card p-4 sm:p-5">
            <h2 className="mb-3 text-[15px] font-bold">ფოტო</h2>
            <div className="flex items-start gap-4">
              <div className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-2xl bg-canvas">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {preview && !removeImage ? <img src={preview} alt="" className="size-full object-cover" /> : <ImagePlus className="size-7 text-muted" />}
              </div>
              <div className="space-y-2">
                <label className="a-btn-ghost cursor-pointer">
                  <Camera className="size-4" />
                  {preview ? "შეცვლა" : "ფოტოს ატვირთვა"}
                  <input ref={fileRef} type="file" name="image" accept="image/*" onChange={onFile} className="sr-only" />
                </label>
                {product?.image && (
                  <label className="flex items-center gap-2 text-[13px] text-muted">
                    <input type="checkbox" name="removeImage" checked={removeImage} onChange={(e) => setRemoveImage(e.target.checked)} />
                    ფოტოს წაშლა
                  </label>
                )}
                <p className="a-hint">ტელეფონით გადაღებული ფოტოც კარგია — თეთრ ფონზე, კარგ სინათლეზე.</p>
              </div>
            </div>
          </section>
        )}
      </div>

      <div className="space-y-3">
        {/* price */}
        <section className="a-card space-y-4 p-4 sm:p-5">
          <h2 className="text-[15px] font-bold">ფასი</h2>
          {custom ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="a-label" htmlFor="cost">
                    თვითღირებულება ₾
                  </label>
                  <input id="cost" name="cost" value={cost} onChange={(e) => setCost(e.target.value)} inputMode="decimal" className="a-input nums" placeholder="0.00" />
                </div>
                <div>
                  <label className="a-label" htmlFor="price">
                    გასაყიდი ფასი ₾ *
                  </label>
                  <input id="price" name="price" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" required className="a-input nums" placeholder="0" />
                </div>
              </div>
              {suggested !== null && suggested > 0 && (
                <button type="button" onClick={() => setPrice(String(suggested))} className="a-chip bg-brand-soft text-brand-ink ring-brand/20">
                  თვითღირებულება × {multiplier} = {suggested} ₾ — დაყენება
                </button>
              )}
            </>
          ) : (
            <div className="space-y-2.5">
              <p className="nums text-[13px] text-muted">
                Vallejo პარტნიორის ფასი €{product!.unitEur.toFixed(2)} → თვითღირებულება {product!.cost.toFixed(2)} ₾
              </p>
              <label className={`flex cursor-pointer items-center gap-3 rounded-xl p-3 ring-1 ${priceMode === "auto" ? "bg-brand-soft/60 ring-brand/30" : "ring-line"}`}>
                <input type="radio" name="priceMode" value="auto" checked={priceMode === "auto"} onChange={() => setPriceMode("auto")} />
                <span className="flex-1 text-[14px]">
                  <span className="font-semibold">ავტომატური</span>
                  <span className="block text-[12.5px] text-muted">ფორმულით (კოეფიციენტი × კურსი)</span>
                </span>
                <span className="nums text-[16px] font-bold">{product!.autoPrice} ₾</span>
              </label>
              <label className={`flex cursor-pointer items-center gap-3 rounded-xl p-3 ring-1 ${priceMode === "manual" ? "bg-brand-soft/60 ring-brand/30" : "ring-line"}`}>
                <input type="radio" name="priceMode" value="manual" checked={priceMode === "manual"} onChange={() => setPriceMode("manual")} />
                <span className="flex-1 text-[14px] font-semibold">ხელით</span>
                <input
                  name="price"
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    setPriceMode("manual");
                  }}
                  inputMode="decimal"
                  placeholder={String(product!.autoPrice ?? "")}
                  className="a-input nums w-28 text-right"
                />
              </label>
            </div>
          )}
          <div>
            <label className="a-label" htmlFor="compareAt">
              ძველი ფასი (ფასდაკლებისთვის) ₾
            </label>
            <input id="compareAt" name="compareAt" defaultValue={product?.compareAt ?? ""} inputMode="decimal" className="a-input nums" placeholder="ცარიელი = ფასდაკლება არ არის" />
            <p className="a-hint">საიტზე გადახაზული ჩანს, „−X%“ ნიშნით.</p>
          </div>
        </section>

        {/* stock */}
        <section className="a-card space-y-3 p-4 sm:p-5">
          <h2 className="text-[15px] font-bold">მარაგი</h2>
          <div className="space-y-3">
            <div>
              <label className="a-label" htmlFor="stock">
                რაოდენობა (ც.)
              </label>
              <input id="stock" name="stock" defaultValue={product ? (product.stock ?? "") : 1} inputMode="numeric" placeholder="0" className="a-input nums w-36" />
            </div>
            <div>
              <label className="a-label" htmlFor="backorder">
                როცა მარაგში არ არის
              </label>
              <select id="backorder" name="backorder" defaultValue={product?.backorder === null || product?.backorder === undefined ? "" : String(product.backorder)} className="a-input">
                <option value="">საერთო წესით ({shopPreorder.enabled ? (shopPreorder.leadDays ? `შეკვეთით, ${leadText}` : "ინდივიდუალური შეკვეთით") : "არ იყიდება"})</option>
                <option value="1">{shopPreorder.leadDays ? `იყიდება შეკვეთით — მიწოდება ${leadText}` : "იყიდება ინდივიდუალური შეკვეთით"}</option>
                <option value="0">არ იყიდება — „ამოიწურა“</option>
              </select>
            </div>
          </div>
          {product && product.stock !== null && product.stock < 0 ? (
            <p className="rounded-xl bg-[#fff4d6] px-3 py-2 text-[13px] text-[#7a5300]">
              <b className="nums">{-product.stock} ც.</b> უკვე გაყიდულია შეკვეთით და ჯერ არ ჩამოსულა — იხ.{" "}
              <a href="/admin/purchase" className="font-semibold underline">
                შესაკვეთი
              </a>
              . მიღებისას მარაგს სკანერით დაამატე, ეს რიცხვი თავისით გასწორდება.
            </p>
          ) : (
            <p className="a-hint">ცარიელი ან 0 = მარაგში არ არის. მარაგს ზრდის სკანერის „მიღება“, აკლებს გაყიდვა.</p>
          )}
        </section>

        {/* visibility + save */}
        <section className="a-card space-y-4 p-4 sm:p-5">
          {product && (
            <label className="flex items-center gap-3 text-[14px]">
              <input type="checkbox" name="hidden" defaultChecked={product.hidden} className="size-4" />
              <span>
                <span className="font-semibold">საიტზე დამალვა</span>
                <span className="block text-[12.5px] text-muted">პროდუქტი არ გამოჩნდება მარკეტში</span>
              </span>
            </label>
          )}
          {state?.error && (
            <p role="alert" className="rounded-xl bg-bad/10 px-3 py-2 text-[13px] font-semibold text-bad">
              {state.error}
              {state.id && (
                <>
                  {" "}
                  <Link href={`/admin/products/${encodeURIComponent(state.id)}`} className="underline">
                    გახსნა →
                  </Link>
                </>
              )}
            </p>
          )}
          {state?.message && <p className="rounded-xl bg-good/10 px-3 py-2 text-[13px] font-semibold text-good">{state.message}</p>}
          <button type="submit" disabled={pending} className="a-btn-primary min-h-12 w-full">
            {pending && <Loader2 className="size-4 animate-spin" />}
            {isNew ? "პროდუქტის დამატება" : "შენახვა"}
          </button>
          {product && (
            <a href={`/ka/market/${product.slug}`} target="_blank" rel="noreferrer" className="block text-center text-[13px] font-semibold text-brand">
              საიტზე ნახვა ↗
            </a>
          )}
        </section>
      </div>

    </form>
  );
}

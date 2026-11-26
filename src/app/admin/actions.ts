"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { lines as lineTaxonomy } from "@/config/market-taxonomy";
import { clientIp, endSession, loginFailed, loginLocked, loginSucceeded, passwordMatches, requireAdmin, startSession } from "@/lib/admin/auth";
import { catalogChanged } from "@/lib/server/catalog";
import {
  adjustStock,
  adminCatalog,
  adminProduct,
  createCustomProduct,
  deleteCustomProduct,
  digitsOfRef,
  findByBarcode,
  receiveStock,
  searchText,
  setStock,
  updateProduct,
  vallejoCodeFromBarcode,
  waitingOrders,
  type AdminProduct,
  type WaitingOrder,
} from "@/lib/server/products";
import { REQUEST_STATUSES, updateRequest, type RequestStatus } from "@/lib/server/requests";
import { deleteTestOrders, ORDER_STATUSES, recordStoreSale, saveOrderNote, setOrderStatus, type OrderStatus } from "@/lib/server/sales";
import { getSettings, saveSetting } from "@/lib/server/settings";
import { notifyStoreSale, sendTestMessage } from "@/lib/server/notify";
import { removeSitePhoto, saveSitePhoto } from "@/lib/server/site-photos";
import { productImageUrl, saveImage, isImageFile } from "@/lib/server/uploads";

// ───────────────────────────── helpers ─────────────────────────────

const str = (f: FormData, k: string, max = 300) => String(f.get(k) ?? "").trim().slice(0, max);
const optStr = (f: FormData, k: string, max = 300) => str(f, k, max) || null;
function money(f: FormData, k: string): number | null {
  const raw = str(f, k, 20).replace(",", ".").replace(/[^\d.]/g, "");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}
/** "" = shop default, "1" = sell when not in stock, "0" = only from stock. */
function backorderField(f: FormData): 0 | 1 | null {
  const v = str(f, "backorder", 2);
  return v === "1" ? 1 : v === "0" ? 0 : null;
}
function int(f: FormData, k: string): number | null {
  const raw = str(f, k, 12).replace(/[^\d-]/g, "");
  if (!raw || raw === "-") return null;
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) ? n : null;
}
const cleanBarcode = (s: string | null) => (s ? s.replace(/\s+/g, "").slice(0, 64) || null : null);

function refreshAdmin() {
  revalidatePath("/admin", "layout");
}

export type FormState = { ok?: boolean; error?: string; message?: string; id?: string } | undefined;

// ───────────────────────────── auth ─────────────────────────────

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const ip = await clientIp();
  if (loginLocked(ip)) return { error: "ძალიან ბევრი არასწორი მცდელობა. სცადე 15 წუთში." };
  const password = String(form.get("password") ?? "");
  if (!passwordMatches(password)) {
    loginFailed(ip);
    return { error: "პაროლი არასწორია." };
  }
  loginSucceeded(ip);
  if (!(await startSession())) return { error: "ადმინ-პანელი არ არის გამართული (ADMIN_PASSWORD)." };
  redirect("/admin");
}

export async function logoutAction() {
  await endSession();
  redirect("/admin/login");
}

// ───────────────────────────── products ─────────────────────────────

/** Saves the product edit form (Vallejo products: overrides; own products: everything). */
export async function saveProductAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const id = str(form, "id", 120);
  const p = adminProduct(id);
  if (!p) return { error: "პროდუქტი ვერ მოიძებნა." };

  const priceMode = str(form, "priceMode", 10); // "auto" | "manual"
  const price = money(form, "price");
  const compareAt = money(form, "compareAt");
  const hidden = form.get("hidden") === "on";
  const barcode = cleanBarcode(optStr(form, "barcode", 64));

  if (barcode) {
    const other = findByBarcode(barcode);
    if (other && other.id !== id && other.barcode === barcode) return { error: `ეს შტრიხკოდი უკვე აქვს: ${other.name}` };
  }

  if (p.custom) {
    const name = str(form, "name", 140);
    if (!name) return { error: "შეიყვანე სახელი." };
    if (price === null || price <= 0) return { error: "შეიყვანე ფასი." };
    let image = p.image ? p.image.replace(/^\/media\//, "") : null;
    const file = form.get("image");
    if (isImageFile(file)) image = await saveImage(file, "products", { optimize: true });
    if (form.get("removeImage") === "on") image = null;
    updateProduct(id, {
      name,
      brand: str(form, "brand", 60) || "PIJILO",
      category: str(form, "category", 40) || "other",
      vol: optStr(form, "vol", 40),
      ref: optStr(form, "ref", 40),
      barcode,
      description: optStr(form, "description", 2000),
      image: image ? productImageUrl(image) : null,
      cost: money(form, "cost"),
      price,
      compareAt: compareAt && compareAt > price ? compareAt : null,
      hidden,
      backorder: backorderField(form),
    });
  } else {
    const manual = priceMode === "manual" && price !== null && price > 0;
    const effective = manual ? price! : (p.autoPrice ?? p.price);
    updateProduct(id, {
      barcode: barcode !== p.barcode ? barcode : undefined,
      price: manual ? price : null,
      compareAt: compareAt && compareAt > effective ? compareAt : null,
      hidden,
      backorder: backorderField(form),
    });
  }

  // Stock count (stocktake). Empty = leave as it is. Below zero = units sold "to order" and still owed.
  const stockVal = int(form, "stock");
  if (stockVal !== null && stockVal !== (p.stock ?? 0)) setStock(id, Math.max(-9999, Math.min(99999, stockVal)), "ხელით შეცვლა");

  catalogChanged();
  refreshAdmin();
  return { ok: true, message: "შენახულია ✓" };
}

export async function createProductAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const name = str(form, "name", 140);
  const price = money(form, "price");
  if (!name) return { error: "შეიყვანე სახელი." };
  if (price === null || price <= 0) return { error: "შეიყვანე გასაყიდი ფასი." };
  const barcode = cleanBarcode(optStr(form, "barcode", 64));
  if (barcode) {
    const other = findByBarcode(barcode);
    if (other && other.barcode === barcode) return { error: `ეს შტრიხკოდი უკვე აქვს: ${other.name}`, id: other.id };
  }
  let image: string | null = null;
  const file = form.get("image");
  if (isImageFile(file)) image = productImageUrl(await saveImage(file, "products", { optimize: true }));
  const compareAt = money(form, "compareAt");
  const stockIn = int(form, "stock");
  const stock = stockIn === null ? null : Math.max(0, Math.min(99999, stockIn));
  const id = createCustomProduct({
    name,
    brand: str(form, "brand", 60) || "PIJILO",
    category: str(form, "category", 40) || "other",
    vol: optStr(form, "vol", 40),
    ref: optStr(form, "ref", 40),
    barcode,
    description: optStr(form, "description", 2000),
    image,
    cost: money(form, "cost"),
    price,
    compareAt: compareAt && compareAt > price ? compareAt : null,
    stock,
    backorder: backorderField(form),
  });
  catalogChanged();
  refreshAdmin();
  redirect(`/admin/products/${encodeURIComponent(id)}?created=1`);
}

export async function deleteProductAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id", 120);
  deleteCustomProduct(id);
  catalogChanged();
  refreshAdmin();
  redirect("/admin/products?filter=custom");
}

/** +/− stock from lists and the scanner. Returns the new count. */
export async function stockDeltaAction(id: string, delta: number, reason: "receive" | "adjust" | "return" = "adjust", note?: string) {
  await requireAdmin();
  if (!adminProduct(id) || !Number.isFinite(delta) || delta === 0) return null;
  const next = adjustStock(id, Math.trunc(delta), reason, { note });
  catalogChanged();
  refreshAdmin();
  return next;
}

/** Goods receipt from the scanner: all lines at once. Returns the new counts + paid orders that were waiting for these products. */
export async function receiveStockAction(
  items: { id: string; qty: number }[],
  note?: string,
): Promise<{ ok: boolean; stocks: Record<string, number>; waiting: WaitingOrder[] }> {
  await requireAdmin();
  const list = (Array.isArray(items) ? items : []).slice(0, 500).map((it) => ({ id: String(it.id).slice(0, 120), qty: Math.trunc(Number(it.qty)) }));
  const known = new Set(adminCatalog().map((p) => p.id));
  const valid = list.filter((it) => known.has(it.id) && it.qty > 0);
  if (!valid.length) return { ok: false, stocks: {}, waiting: [] };
  const done = receiveStock(valid, note ? String(note).slice(0, 200) : undefined);
  catalogChanged();
  refreshAdmin();
  return { ok: true, stocks: Object.fromEntries(done.map((d) => [d.id, d.stock])), waiting: waitingOrders(valid.map((v) => v.id)) };
}

export type ScanResult = {
  id: string;
  name: string;
  brand: string;
  ref: string;
  vol: string | null;
  barcode: string | null;
  price: number;
  cost: number;
  stock: number | null;
  /** Can be sold online when not in stock. */
  preorder: boolean;
  hidden: boolean;
  custom: boolean;
  image: string | null;
  photo: string | null;
  /** Exact paint color (hex) — shown as a swatch when there is no photo. */
  color: string | null;
};

const toScan = (p: AdminProduct): ScanResult => ({
  id: p.id,
  name: p.name,
  brand: p.brand,
  ref: p.ref,
  vol: p.vol,
  barcode: p.barcode,
  price: p.price,
  cost: p.cost,
  stock: p.stock,
  preorder: p.preorder,
  hidden: p.hidden,
  custom: p.custom,
  image: p.image,
  photo: p.photo ? `/market/img/${p.photo}` : p.example ? `/market/${p.example}` : null,
  color: p.color,
});

export async function lookupBarcodeAction(code: string): Promise<ScanResult | null> {
  await requireAdmin();
  const p = findByBarcode(String(code).slice(0, 64));
  return p ? toScan(p) : null;
}

/**
 * An unknown barcode: if it is a Vallejo barcode (8429551…), tell which product code and series it
 * encodes so the new product can be pre-filled.
 */
export async function barcodeHintAction(code: string): Promise<{ brand: string; ref: string; line: string | null; category: string | null } | null> {
  await requireAdmin();
  const v = vallejoCodeFromBarcode(String(code).replace(/\s/g, "").slice(0, 14));
  if (!v) return null;
  // The series = the one most products with the same code prefix (70… = Model Color, 72… = Game Color …) belong to.
  const votes = new Map<string, { n: number; category: string }>();
  for (const p of adminCatalog()) {
    if (p.custom || !p.line) continue;
    const d = digitsOfRef(p.ref);
    if (d.length !== 5 || d.slice(0, 2) !== v.slice(0, 2)) continue;
    const cur = votes.get(p.line) ?? { n: 0, category: p.category };
    votes.set(p.line, { n: cur.n + 1, category: p.category });
  }
  const best = [...votes.entries()].sort((a, b) => b[1].n - a[1].n)[0];
  return {
    brand: "Vallejo",
    ref: `${v.slice(0, 2)}.${v.slice(2)}`,
    line: best ? (lineTaxonomy[best[0]]?.name.ka ?? best[0]) : null,
    category: best?.[1].category ?? null,
  };
}

/** Quick product search for the in-store sale screen (name, code or barcode). */
export async function searchProductsAction(q: string): Promise<ScanResult[]> {
  await requireAdmin();
  const words = String(q).toLowerCase().trim().split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return [];
  const out: ScanResult[] = [];
  for (const p of adminCatalog()) {
    const hay = searchText(p);
    if (words.every((w) => hay.includes(w))) out.push(toScan(p));
    if (out.length >= 12) break;
  }
  return out;
}

/**
 * Online barcode lookup to pre-fill a new product (name/brand only).
 * Uses the free UPCitemdb trial API (limited per day); the owner always checks the result.
 */
export async function onlineLookupAction(code: string): Promise<{ name: string; brand: string; description: string } | null> {
  await requireAdmin();
  const c = String(code).replace(/\D/g, "").slice(0, 14);
  if (c.length < 8) return null;
  try {
    const res = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${c}`, {
      headers: { accept: "application/json", "user-agent": "pijilo-admin/1.0" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { items?: { title?: string; brand?: string; description?: string }[] };
    const it = data.items?.[0];
    if (!it?.title) return null;
    return { name: it.title.slice(0, 140), brand: (it.brand ?? "").slice(0, 60), description: (it.description ?? "").slice(0, 600) };
  } catch {
    return null;
  }
}

// ───────────────────────────── in-store sale ─────────────────────────────

export async function storeSaleAction(input: {
  items: { id: string; qty: number; price?: number }[];
  discount: number;
  paymentMethod: "cash" | "card" | "transfer";
  note?: string;
  customer?: string;
  phone?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  await requireAdmin();
  try {
    const id = recordStoreSale({
      items: (input.items ?? []).slice(0, 100),
      discount: Number(input.discount) || 0,
      paymentMethod: ["cash", "card", "transfer"].includes(input.paymentMethod) ? input.paymentMethod : "cash",
      note: String(input.note ?? "").slice(0, 300),
      customer: String(input.customer ?? "").slice(0, 80),
      phone: String(input.phone ?? "").slice(0, 30),
    });
    refreshAdmin();
    // Owner's Telegram (Settings → Telegram can switch it off) — after the answer, so the till never waits.
    after(() => notifyStoreSale(id));
    return { ok: true, id };
  } catch {
    return { ok: false, error: "გაყიდვა ვერ შეინახა." };
  }
}

// ───────────────────────────── orders & requests ─────────────────────────────

export async function orderStatusAction(form: FormData) {
  await requireAdmin();
  const id = str(form, "id", 80);
  const status = str(form, "status", 20) as OrderStatus;
  if (!ORDER_STATUSES.includes(status)) return;
  setOrderStatus(id, status);
  refreshAdmin();
}

export async function orderNoteAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  saveOrderNote(str(form, "id", 80), str(form, "note", 2000));
  refreshAdmin();
  return { ok: true, message: "შენახულია ✓" };
}

export async function requestStatusAction(form: FormData) {
  await requireAdmin();
  const status = str(form, "status", 20) as RequestStatus;
  if (!REQUEST_STATUSES.includes(status)) return;
  updateRequest(str(form, "id", 80), { status });
  refreshAdmin();
}

export async function requestNoteAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  updateRequest(str(form, "id", 80), { adminNote: str(form, "note", 2000) || null });
  refreshAdmin();
  return { ok: true, message: "შენახულია ✓" };
}

// ───────────────────────────── settings ─────────────────────────────

export async function savePricingAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const multiplier = Number(str(form, "multiplier", 10).replace(",", "."));
  const eurToGel = Number(str(form, "eurToGel", 10).replace(",", "."));
  const priceBase = str(form, "priceBase", 5) === "srp" ? "srp" : "unit";
  if (!(multiplier >= 1 && multiplier <= 20)) return { error: "კოეფიციენტი უნდა იყოს 1-დან 20-მდე." };
  if (!(eurToGel > 1 && eurToGel < 10)) return { error: "კურსი არასწორია." };
  const cur = getSettings().pricing;
  saveSetting("pricing", {
    multiplier,
    eurToGel,
    priceBase,
    rateDate: eurToGel !== cur.eurToGel ? str(form, "rateDate", 10) || new Date().toISOString().slice(0, 10) : cur.rateDate,
  });
  catalogChanged();
  refreshAdmin();
  return { ok: true, message: "ფასები განახლდა ✓" };
}

/** Today's official EUR rate from the National Bank of Georgia. */
export async function fetchNbgRateAction(): Promise<{ rate: number; date: string } | null> {
  await requireAdmin();
  try {
    const res = await fetch("https://nbg.gov.ge/gw/api/ct/monetarypolicy/currencies/en/json/?currencies=EUR", {
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    const data = (await res.json()) as { currencies?: { rate?: number; validFromDate?: string }[] }[];
    const c = data?.[0]?.currencies?.[0];
    if (!c?.rate) return null;
    return { rate: c.rate, date: (c.validFromDate ?? new Date().toISOString()).slice(0, 10) };
  } catch {
    return null;
  }
}

export async function saveDeliveryAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const tbilisi = money(form, "tbilisi");
  const regions = money(form, "regions");
  if (tbilisi === null || regions === null) return { error: "შეიყვანე ორივე ფასი." };
  saveSetting("delivery", { tbilisi, regions });
  catalogChanged();
  refreshAdmin();
  return { ok: true, message: "შენახულია ✓" };
}

/** Stock settings: selling products that are not in stock ("to order"), delivery time, low-stock level. */
export async function saveStockSettingsAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  // 0 / empty = no delivery time on the site ("individual order").
  const days = int(form, "leadDays") ?? 0;
  if (days < 0 || days > 365) return { error: "მიწოდების ვადა 0–365 დღე უნდა იყოს." };
  saveSetting("preorder", { enabled: form.get("preorder") === "on", leadDays: days || null });
  saveSetting("lowStock", Math.max(0, Math.min(999, int(form, "lowStock") ?? 3)));
  catalogChanged();
  refreshAdmin();
  return { ok: true, message: "შენახულია ✓" };
}

/**
 * Sale on a whole range or category: the current price becomes the crossed-out "old" price
 * and the new price is lower by the given percent (rounded up to a whole lari).
 */
export async function promotionAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const scope = str(form, "scope", 60); // "line:model-color" | "cat:brushes"
  const mode = str(form, "mode", 10); // "apply" | "remove"
  const percent = Number(str(form, "percent", 3));
  const [kind, key] = scope.split(":");
  if (!key || !["line", "cat"].includes(kind)) return { error: "აირჩიე სერია ან კატეგორია." };
  if (kind === "line" && !lineTaxonomy[key]) return { error: "სერია ვერ მოიძებნა." };
  const list = adminCatalog().filter((p) => (kind === "line" ? p.line === key : p.category === key));
  if (!list.length) return { error: "ამ არჩევანში პროდუქტი არ არის." };

  if (mode === "remove") {
    for (const p of list) if (p.compareAt) updateProduct(p.id, { compareAt: null, price: p.custom ? p.compareAt : null });
    catalogChanged();
    refreshAdmin();
    return { ok: true, message: `ფასდაკლება მოიხსნა (${list.length} პროდუქტი) ✓` };
  }

  if (!(percent >= 1 && percent <= 90)) return { error: "ფასდაკლება 1-დან 90%-მდე." };
  for (const p of list) {
    const base = p.compareAt ?? p.price;
    const next = Math.max(1, Math.ceil(base * (1 - percent / 100)));
    updateProduct(p.id, { compareAt: base, price: next });
  }
  catalogChanged();
  refreshAdmin();
  return { ok: true, message: `−${percent}% ჩაირთო ${list.length} პროდუქტზე ✓` };
}

/** Refreshes every public page (business details and photos appear on all of them). */
function refreshSite() {
  try {
    revalidatePath("/[locale]", "layout");
  } catch {
    /* next request refreshes within a minute anyway (revalidate = 60) */
  }
}

/** Business details for the legal pages and the footer. */
export async function saveBusinessAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const email = str(form, "email", 120);
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return { error: "ელფოსტა არასწორია." };
  saveSetting("business", {
    companyName: str(form, "companyName", 120),
    idCode: str(form, "idCode", 40),
    address: str(form, "address", 200),
    email,
    phone: str(form, "phone", 40),
  });
  refreshSite();
  refreshAdmin();
  return { ok: true, message: "რეკვიზიტები შენახულია და საიტზე გამოჩნდა ✓" };
}

/** Site photos (hero, gallery…): upload a photo for a slot. */
export async function uploadSitePhotoAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const key = str(form, "key", 200);
  const file = form.get("file");
  if (!isImageFile(file)) return { error: "აირჩიე ფოტო (JPG, PNG, WEBP, HEIC — 10 MB-მდე)." };
  try {
    await saveSitePhoto(key, file);
  } catch (error) {
    return { error: (error as Error).message === "unknown_slot" ? "ფოტოს ადგილი ვერ მოიძებნა." : "ფოტო ვერ დამუშავდა — სცადე სხვა ფაილი." };
  }
  refreshSite();
  refreshAdmin();
  return { ok: true, message: "ფოტო საიტზეა ✓" };
}

export async function removeSitePhotoAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  await removeSitePhoto(str(form, "key", 200));
  refreshSite();
  refreshAdmin();
  return { ok: true, message: "ფოტო წაიშალა" };
}

/** Which orders are sent to Telegram. */
export async function saveNotifyAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const on = (k: string) => form.get(k) === "on";
  saveSetting("notify", {
    webNew: on("webNew"),
    webPaid: on("webPaid"),
    webFailed: on("webFailed"),
    store: on("store"),
    daily: on("daily"),
    monthly: on("monthly"),
  });
  refreshAdmin();
  return { ok: true, message: "შენახულია ✓" };
}

/** Sends a test message, so the owner sees at once whether Telegram works. */
export async function testTelegramAction(_prev: FormState, _form: FormData): Promise<FormState> {
  await requireAdmin();
  const res = await sendTestMessage();
  return res.ok ? { ok: true, message: "გაიგზავნა ✓ — შეამოწმე Telegram." } : { error: `ვერ გაიგზავნა: ${res.error}` };
}

/** Before going live: removes orders paid with the Flitt test merchant (stock they took comes back). */
export async function deleteTestOrdersAction(_prev: FormState, _form: FormData): Promise<FormState> {
  await requireAdmin();
  const n = deleteTestOrders();
  refreshAdmin();
  return { ok: true, message: n ? `წაიშალა ${n} სატესტო შეკვეთა ✓` : "სატესტო შეკვეთები არ არის." };
}

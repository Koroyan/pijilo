"use client";

import { AnimatePresence, m } from "motion/react";
import { ArrowUpRight, ImagePlus, Loader2, Lock, Phone, Send, X } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import { MAX_PHOTOS, PHOTO_BYTES, validPhone } from "@/lib/order-input";
import { site } from "@/config/site";
import type { Locale } from "@/i18n/config";
import { fill, formatPrice } from "@/lib/format";
import { Heart, Sparkle } from "./art";
import { useCart } from "./CartContext";
import { CartLines, cartTotalText, type CartLineLabels } from "./CartLines";
import { burstHearts } from "./Delight";
import { useOrder } from "./OrderContext";

export type BuilderLabels = CartLineLabels & {
  sizeLabel: string;
  unit: string;
  addMore: string;
  orShop: string;
  total: string;
  plusQuote: string;
  photosLabel: string;
  addPhotos: string;
  photoError: string;
  reference: string;
  photosHint: string;
  photosRequired: string;
  privacy: string;
  removePhoto: string;
  preparing: string;
  nameLabel: string;
  namePlaceholder: string;
  nameRequired: string;
  phoneLabel: string;
  phonePlaceholder: string;
  phoneRequired: string;
  addressLabel: string;
  addressPlaceholder: string;
  optional: string;
  channelLabel: string;
  channels: Record<Channel, string>;
  facebookLabel: string;
  facebookPlaceholder: string;
  notesLabel: string;
  notesPlaceholder: string;
  summaryTitle: string;
  priceLine: string;
  photosCount: string;
  sendCta: string;
  sendHint: string;
  sending: string;
  successTitle: string;
  successText: string;
  successAgain: string;
  error: string;
  fallbackNote: string;
  messengerCta: string;
};

type Channel = "whatsapp" | "telegram" | "messenger";
type Photo = { id: string; file: File; url: string };
type Status = "idle" | "sending" | "sent" | "error";
type Errors = Partial<Record<"photos" | "name" | "phone", true>>;


const CHANNELS: Channel[] = ["whatsapp", "telegram", "messenger"];

/** Re-encodes photos to ≤1400px JPEG (~200–400 KB) so sending is quick even on mobile data. */
async function preparePhoto(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function OrderBuilder({
  labels,
  heading,
  logo,
  locale,
  direct,
  images,
}: {
  labels: BuilderLabels;
  heading: ReactNode;
  logo: string | null;
  locale: Locale;
  /** True when orders can be sent straight to the owner's Telegram. */
  direct: boolean;
  /** Product id → photo path, for cart thumbnails. */
  images: Record<string, string | null>;
}) {
  const { size, setSize } = useOrder();
  const cart = useCart();
  const hasCart = cart.ready && cart.lines.length > 0;
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoError, setPhotoError] = useState(false);
  const [reference, setReference] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [facebook, setFacebook] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>("idle");
  const input = useRef<HTMLInputElement>(null);
  const photosBox = useRef<HTMLDivElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const phoneInput = useRef<HTMLInputElement>(null);
  const honeypot = useRef<HTMLInputElement>(null);
  const photosRef = useRef<Photo[]>([]);
  photosRef.current = photos;

  const sizeOption = site.sizes.find((s) => s.id === size) ?? site.sizes[0];

  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const clearError = (key: keyof Errors) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

  const addFiles = async (list: FileList | File[] | null) => {
    if (!list?.length || preparing || status === "sending" || status === "sent") return;
    const files = Array.from(list);
    if (files.length + photosRef.current.length > MAX_PHOTOS || files.some(f => !f.type.startsWith("image/") || !f.size || f.size > 32 * 1024 * 1024)) {
      setPhotoError(true);
      return;
    }
    setPreparing(true);
    setPhotoError(false);
    try {
      // Decode one camera photo at a time to avoid large memory spikes on phones.
      const prepared: File[] = [];
      for (const file of files) {
        const result = await preparePhoto(file);
        if (result.size > PHOTO_BYTES) throw new Error("oversize");
        prepared.push(result);
      }
      const added = prepared.map(file => ({ id: Math.random().toString(36).slice(2), file, url: URL.createObjectURL(file) }));
      setPhotos(prev => [...prev, ...added]);
      clearError("photos");
    } catch {
      setPhotoError(true);
    } finally {
      setPreparing(false);
    }
  };

  const removePhoto = (id: string) =>
    setPhotos((prev) => {
      const gone = prev.find((p) => p.id === id);
      if (gone) URL.revokeObjectURL(gone.url);
      return prev.filter((p) => p.id !== id);
    });

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void addFiles(e.dataTransfer.files);
  };

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!direct || preparing || status === "sent" || status === "sending") return;

    const next: Errors = {};
    if (photos.length === 0) next.photos = true;
    if (!name.trim()) next.name = true;
    if (!validPhone(phone)) next.phone = true;
    setErrors(next);
    if (next.photos) return photosBox.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (next.name) return nameInput.current?.focus();
    if (next.phone) return phoneInput.current?.focus();

    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    setStatus("sending");
    const body = new FormData();
    const items = hasCart
      ? cart.lines.map((l) => l.item)
      : [{ productId: "individual", variantId: size, qty: 1 }];
    body.set("items", JSON.stringify(items));
    body.set("name", name);
    body.set("phone", phone);
    body.set("address", address);
    body.set("channel", channel);
    if (channel === "messenger") body.set("facebook", facebook);
    body.set("notes", notes);
    body.set("locale", locale);
    body.set("company", honeypot.current?.value ?? "");
    photos.forEach((p, i) => body.append("photos", p.file, `photo-${i + 1}.jpg`));
    try {
      const res = await fetch("/api/order", { method: "POST", body });
      const result = await res.json();
      if (result.error === "invalid_photos") {
        setPhotoError(true);
        setStatus("idle");
        photosBox.current?.scrollIntoView({ block: "center" });
        return;
      }
      if (!res.ok || !result.ok) throw new Error(String(res.status));
      setReference(result.reference ?? "");
      setStatus("sent");
      cart.clear();
      if (submitter) {
        const r = submitter.getBoundingClientRect();
        burstHearts(r.left + r.width / 2, r.top + r.height / 2);
      }
    } catch {
      setStatus("error");
    }
  };

  useEffect(() => {
    if (status === "sent") document.getElementById("order-confirmation")?.focus();
  }, [status]);

  const reset = () => {
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]);
    setName("");
    setPhone("");
    setFacebook("");
    setAddress("");
    setReference("");
    setPhotoError(false);
    setNotes("");
    setStatus("idle");
  };

  return (
    <form onSubmit={onSubmit} noValidate className="grid items-start gap-10 lg:grid-cols-12 lg:gap-14">
      {/* spam trap — hidden from people */}
      <input ref={honeypot} type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />

      <div className="min-w-0 lg:col-span-7">
        {heading}

        <div hidden={status === "sent"} inert={status === "sending"} className="mt-8 space-y-7 sm:mt-10">
          {hasCart ? (
            /* items from the cart */
            <div>
              <p className="mb-1 text-[13px] font-semibold text-espresso">{labels.summaryTitle}</p>
              <div className="rounded-[1.5rem] bg-paper/70 px-4 ring-1 ring-cocoa/[0.07]">
                <CartLines lines={cart.lines} locale={locale} images={images} labels={labels} compact />
              </div>
              <a href={`/${locale}/shop`} className="link-quiet mt-1 text-[13.5px]">
                {labels.addMore}
              </a>
            </div>
          ) : (
            /* quick order: one figurine, choose the size */
            <fieldset className="min-w-0">
              <legend className="mb-3 text-[13px] font-semibold text-espresso">{labels.sizeLabel}</legend>
              <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
                {site.sizes.map((s) => (
                  <Chip key={s.id} name="size" checked={size === s.id} onChange={() => setSize(s.id)} block>
                    <span className="font-semibold">
                      {s.cm} {labels.unit}
                    </span>
                    <span className="nums text-[12.5px] opacity-70 sm:ml-1.5 sm:text-[14px]">{formatPrice(s.price)}</span>
                  </Chip>
                ))}
              </div>
              <a href={`/${locale}/shop`} className="link-quiet mt-1 text-[13.5px]">
                {labels.orShop}
              </a>
            </fieldset>
          )}

          {/* photos */}
          <div ref={photosBox}>
            <p className="mb-3 flex items-baseline justify-between gap-3 text-[13px] font-semibold text-espresso">
              {labels.photosLabel} *
              <span className="nums text-[12px] font-medium text-cocoa/70">
                {photos.length} / {MAX_PHOTOS}
              </span>
            </p>
            <input
              ref={input}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                void addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`rounded-[1.5rem] border-2 border-dashed p-3 transition-colors duration-300 ${
                dragging ? "border-rose-deep bg-blush/60" : errors.photos ? "border-rose-deep bg-blush/30" : "border-cocoa/20 bg-paper/50"
              }`}
            >
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                <AnimatePresence initial={false}>
                  {photos.map((p) => (
                    <m.li
                      key={p.id}
                      layout
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.85 }}
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      className="relative aspect-square overflow-hidden rounded-xl bg-cream shadow-soft"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt="" className="size-full object-cover" />
                      <button
                        type="button"
                        onClick={() => { removePhoto(p.id); setPhotoError(false); }}
                        aria-label={labels.removePhoto}
                        className="absolute right-1 top-1 grid size-8 place-items-center rounded-full bg-espresso/75 text-ivory backdrop-blur-sm transition-colors hover:bg-espresso"
                      >
                        <X className="size-3.5" strokeWidth={2.4} />
                      </button>
                    </m.li>
                  ))}
                </AnimatePresence>
                {photos.length < MAX_PHOTOS && (
                  <li className={photos.length === 0 ? "col-span-3 sm:col-span-4" : ""}>
                    <button
                      type="button"
                      onClick={() => input.current?.click()}
                      className={`flex size-full flex-col items-center justify-center gap-1.5 rounded-xl text-cocoa transition-colors hover:bg-blush/50 ${
                        photos.length === 0 ? "min-h-28 py-5" : "aspect-square"
                      }`}
                    >
                      {preparing ? (
                        <Loader2 className="size-6 animate-spin" strokeWidth={1.6} />
                      ) : (
                        <span className="grid size-10 place-items-center rounded-full bg-blush text-rose-deep">
                          <ImagePlus className="size-5" strokeWidth={1.7} />
                        </span>
                      )}
                      <span className="text-center text-[13px] font-semibold">{preparing ? labels.preparing : labels.addPhotos}</span>
                      {photos.length === 0 && !preparing && (
                        <span className="px-4 text-center text-[11.5px] text-cocoa/70">{fill(labels.photosHint, { max: MAX_PHOTOS })}</span>
                      )}
                    </button>
                  </li>
                )}
              </ul>
            </div>
            {errors.photos || photoError ? (
              <p role="alert" className="mt-2 text-[12px] font-semibold text-rose-deep">
                {photoError ? labels.photoError : labels.photosRequired}
              </p>
            ) : (
              <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-cocoa/70">
                <Lock className="size-3 shrink-0" strokeWidth={2} />
                {labels.privacy}
              </p>
            )}
          </div>

          {direct && (
            <>
              {/* contact details */}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={`${labels.nameLabel} *`} htmlFor="order-name" error={errors.name ? labels.nameRequired : undefined}>
                  <input
                    ref={nameInput}
                    id="order-name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      clearError("name");
                    }}
                    autoComplete="name"
                    maxLength={60}
                    required
                    aria-invalid={errors.name || undefined}
                    placeholder={labels.namePlaceholder}
                    className={`field ${errors.name ? "field-error" : ""}`}
                  />
                </Field>
                <Field label={`${labels.phoneLabel} *`} htmlFor="order-phone" error={errors.phone ? labels.phoneRequired : undefined}>
                  <input
                    ref={phoneInput}
                    id="order-phone"
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      clearError("phone");
                    }}
                    autoComplete="tel"
                    maxLength={30}
                    required
                    aria-invalid={errors.phone || undefined}
                    placeholder={labels.phonePlaceholder}
                    className={`field nums ${errors.phone ? "field-error" : ""}`}
                  />
                </Field>
              </div>

              <Field label={labels.addressLabel} hint={labels.optional} htmlFor="order-address">
                <input
                  id="order-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  autoComplete="street-address"
                  maxLength={150}
                  placeholder={labels.addressPlaceholder}
                  className="field"
                />
              </Field>

              {/* preferred contact channel */}
              <fieldset className="min-w-0">
                <legend className="mb-3 text-[13px] font-semibold text-espresso">{labels.channelLabel}</legend>
                <div className="grid grid-cols-3 gap-2">
                  {CHANNELS.map((c) => (
                    <Chip key={c} name="channel" checked={channel === c} onChange={() => setChannel(c)} block>
                      <ChannelIcon channel={c} className="mb-0.5 size-4 sm:mb-0 sm:mr-1.5" />
                      <span className="font-semibold">{labels.channels[c]}</span>
                    </Chip>
                  ))}
                </div>
              </fieldset>

              <AnimatePresence initial={false}>
                {channel === "messenger" && (
                  <m.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden"
                  >
                    <Field label={labels.facebookLabel} hint={labels.optional} htmlFor="order-facebook">
                      <input
                        id="order-facebook"
                        value={facebook}
                        onChange={(e) => setFacebook(e.target.value)}
                        maxLength={100}
                        placeholder={labels.facebookPlaceholder}
                        className="field"
                      />
                    </Field>
                  </m.div>
                )}
              </AnimatePresence>

              <Field label={labels.notesLabel} hint={labels.optional} htmlFor="order-notes">
                <textarea
                  id="order-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder={labels.notesPlaceholder}
                  className="field min-h-24 resize-y leading-relaxed"
                />
              </Field>
            </>
          )}
        </div>
      </div>

      {/* order summary + send */}
      <div className="min-w-0 lg:sticky lg:top-28 lg:col-span-5 lg:pt-6">
        <div className="relative mx-auto max-w-md">
          <Sparkle aria-hidden="true" className="animate-float absolute -left-3 -top-4 size-6 text-apricot" />
          <div className="grain overflow-hidden rounded-[2rem] bg-paper shadow-lift ring-1 ring-cocoa/[0.07]">
            <div className="flex items-center gap-3 border-b border-cocoa/10 px-5 py-3.5">
              <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-blush">
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo} alt="" className="w-[88%]" />
                ) : (
                  <span className="font-display text-sm font-semibold">P</span>
                )}
              </span>
              <p className="text-sm font-semibold text-espresso">{labels.summaryTitle}</p>
            </div>

            {status === "sent" ? (
              <m.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="px-6 py-8 text-center" id="order-confirmation" tabIndex={-1} role="status">
                <span className="mx-auto grid size-14 place-items-center rounded-full bg-blush text-rose-deep">
                  <Heart className="size-6" />
                </span>
                <p className="mt-3 font-display text-2xl font-semibold text-espresso [:lang(ka)_&]:text-xl">{labels.successTitle}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-cocoa">{labels.successText}</p>
                {reference && <p className="mt-4 rounded-xl bg-cream p-3 text-sm text-espresso">{labels.reference}<br /><strong className="select-all font-mono">{reference}</strong></p>}
                <button type="button" onClick={reset} className="link-quiet mt-2 text-[14px]">
                  {labels.successAgain}
                </button>
              </m.div>
            ) : (
              <div className="px-4 pb-5 pt-5 min-[380px]:px-5">
                {hasCart ? (
                  <>
                    <ul className="space-y-1.5">
                      {cart.lines.map(({ item, product, variant }) => (
                        <li key={`${item.productId}-${item.variantId}`} className="flex justify-between gap-3 text-[13.5px] text-espresso">
                          <span className="min-w-0 truncate">
                            {product.title[locale]} · {variant.label[locale]}
                          </span>
                          <span className="nums shrink-0 text-cocoa">×{item.qty}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-cocoa/10 pt-3">
                      <span className="text-[13px] font-semibold text-cocoa">{labels.total}</span>
                      <span className="nums font-display text-[1.6rem] font-semibold leading-none text-espresso">
                        {cartTotalText(cart.total, cart.hasQuote, labels.plusQuote, labels.priceOnRequest)}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="nums whitespace-nowrap font-display text-[2rem] font-semibold leading-none text-espresso">
                      {sizeOption.cm} <span className="font-sans text-sm font-semibold text-cocoa">{labels.unit}</span>
                    </p>
                    <p className="nums mt-1.5 text-[14px] font-semibold text-cocoa">
                      {fill(labels.priceLine, { price: formatPrice(sizeOption.price) })}
                    </p>
                  </>
                )}

                <div className="mt-4">
                  {photos.length > 0 ? (
                    <>
                      <ul className="flex flex-wrap gap-1.5">
                        {photos.map((p) => (
                          <li key={p.id}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={p.url} alt="" className="size-12 rounded-lg object-cover shadow-soft" />
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1.5 text-[12px] text-cocoa/75">{fill(labels.photosCount, { count: photos.length })}</p>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => input.current?.click()}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-cocoa/30 py-3 text-[13px] font-semibold text-cocoa transition-colors hover:border-rose-deep hover:text-espresso"
                    >
                      <ImagePlus className="size-4" strokeWidth={1.7} />
                      {labels.addPhotos}
                    </button>
                  )}
                </div>

                <div className="mt-5">
                  {direct ? (
                    <>
                      <button
                        type="submit"
                        disabled={status === "sending" || preparing}
                        className="btn btn-primary min-h-14 w-full justify-between gap-2 pl-4 text-left text-[14px] disabled:opacity-70 min-[380px]:pl-5 min-[380px]:text-[15px] sm:pl-6 sm:text-base"
                      >
                        {status === "sending" ? labels.sending : labels.sendCta}
                        <span className="btn-dot">
                          {status === "sending" ? <Loader2 className="size-4 animate-spin" strokeWidth={2} /> : <Send className="size-4" strokeWidth={2} />}
                        </span>
                      </button>
                      {status === "error" ? (
                        <p role="alert" className="mt-2.5 text-center text-[12.5px] font-semibold text-rose-deep">
                          {labels.error}{" "}
                          <a href={site.orderUrl} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap underline underline-offset-2">
                            {labels.messengerCta}
                          </a>
                        </p>
                      ) : (
                        <p className="mt-2.5 text-center text-[12px] leading-snug text-cocoa/75">{labels.sendHint}</p>
                      )}
                    </>
                  ) : (
                    <>
                      <a
                        href={site.orderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-burst
                        className="btn btn-primary min-h-14 w-full justify-between gap-2 pl-4 text-left text-[14px] min-[380px]:pl-5 min-[380px]:text-[15px] sm:pl-6 sm:text-base"
                      >
                        {labels.messengerCta}
                        <span className="btn-dot">
                          <ArrowUpRight className="size-4" strokeWidth={2} />
                        </span>
                      </a>
                      <p className="mt-2.5 text-center text-[12px] leading-snug text-cocoa/75">{labels.fallbackNote}</p>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}

function ChannelIcon({ channel, className }: { channel: Channel; className?: string }) {
  if (channel === "telegram") return <Send className={className} strokeWidth={2} />;
  if (channel === "whatsapp") return <Phone className={className} strokeWidth={2} />;
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.14.26.35.27.57l.05 1.78c.02.57.6.94 1.12.71l1.98-.87c.17-.08.36-.09.53-.04.91.25 1.88.38 2.91.38 5.64 0 10-4.13 10-9.7S17.64 2 12 2Zm6 7.46-2.94 4.66a1.5 1.5 0 0 1-2.17.4l-2.34-1.75a.6.6 0 0 0-.72 0l-3.16 2.4c-.42.32-.97-.18-.69-.63l2.94-4.66a1.5 1.5 0 0 1 2.17-.4l2.34 1.75a.6.6 0 0 0 .72 0l3.16-2.4c.42-.32.97.18.69.63Z" />
    </svg>
  );
}

function Field({
  label,
  hint,
  htmlFor,
  error,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="mb-2 flex items-baseline justify-between gap-2 text-[13px] font-semibold text-espresso">
        {label}
        {hint && <span className="text-[11.5px] font-medium text-cocoa/60">{hint}</span>}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1.5 text-[12px] font-semibold text-rose-deep">
          {error}
        </p>
      )}
    </div>
  );
}

function Chip({
  name,
  checked,
  onChange,
  children,
  block = false,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
  block?: boolean;
}) {
  return (
    <label className="relative min-w-0 cursor-pointer">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        className={`min-h-11 items-center border text-[14px] transition-all duration-300 ease-soft peer-focus-visible:ring-2 peer-focus-visible:ring-cocoa peer-focus-visible:ring-offset-2 ${
          block
            ? "flex min-w-0 flex-col justify-center rounded-2xl px-1.5 py-2 text-center leading-tight sm:flex-row sm:rounded-full sm:px-4 sm:py-0"
            : "inline-flex rounded-full px-4"
        } ${
          checked
            ? "border-espresso bg-espresso text-ivory shadow-soft"
            : "border-cocoa/20 bg-paper/70 text-espresso hover:border-cocoa/45 hover:bg-paper"
        }`}
      >
        {children}
      </span>
    </label>
  );
}

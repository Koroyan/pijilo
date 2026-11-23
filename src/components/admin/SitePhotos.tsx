"use client";

import { CircleCheck, ImagePlus, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { removeSitePhotoAction, uploadSitePhotoAction } from "@/app/admin/actions";

export type SlotView = { key: string; label: string; ratio: string; hint: string; src: string | null; source: "upload" | "file" | null };

/** Phone photos are often 5–12 MB: send at most 2400 px (JPEG) — the server makes the final WebP. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 2_500_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file; // e.g. HEIC on some browsers — the server tries
  }
}

/** One photo place on the site: current photo, upload / replace, remove. */
export function PhotoSlotCard({ slot }: { slot: SlotView }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // A fresh server render brings the new photo: drop the local preview then.
  useEffect(() => setPreview(null), [slot.src]);

  const upload = (file: File) =>
    start(async () => {
      setMsg(null);
      setPreview(URL.createObjectURL(file));
      const fd = new FormData();
      fd.set("key", slot.key);
      fd.set("file", await shrink(file));
      const res = await uploadSitePhotoAction(undefined, fd);
      if (res?.error) {
        setPreview(null);
        setMsg({ ok: false, text: res.error });
      } else setMsg({ ok: true, text: res?.message ?? "✓" });
    });

  const remove = () => {
    if (!window.confirm("წაიშალოს ეს ფოტო საიტიდან?")) return;
    start(async () => {
      const fd = new FormData();
      fd.set("key", slot.key);
      const res = await removeSitePhotoAction(undefined, fd);
      setPreview(null);
      setMsg(res?.error ? { ok: false, text: res.error } : { ok: true, text: res?.message ?? "✓" });
    });
  };

  const shown = preview ?? slot.src;
  return (
    <div className="a-card overflow-hidden">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={pending}
        className="group relative block w-full overflow-hidden bg-canvas"
        style={{ aspectRatio: slot.ratio }}
        aria-label={`${slot.label} — ფოტოს ატვირთვა`}
      >
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-muted transition-colors group-hover:text-ink">
            <ImagePlus className="size-7" strokeWidth={1.6} />
            <span className="text-[12.5px] font-semibold">ფოტოს დამატება</span>
          </span>
        )}
        {pending && (
          <span className="absolute inset-0 grid place-items-center bg-white/60 backdrop-blur-[1px]">
            <Loader2 className="size-6 animate-spin text-ink" />
          </span>
        )}
        {slot.source && !pending && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold text-good shadow-sm">
            <CircleCheck className="size-3.5" />
            {slot.source === "upload" ? "საიტზეა" : "ფაილიდან"}
          </span>
        )}
      </button>
      <div className="p-3">
        <p className="text-[13.5px] font-bold leading-snug text-ink">{slot.label}</p>
        <p className="mt-0.5 text-[12px] text-muted">{slot.hint}</p>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button type="button" onClick={() => input.current?.click()} disabled={pending} className="a-btn-ghost min-h-9 px-3 text-[13px]">
            {shown ? <RefreshCw className="size-3.5" /> : <ImagePlus className="size-3.5" />}
            {shown ? "შეცვლა" : "ატვირთვა"}
          </button>
          {slot.source === "upload" && (
            <button type="button" onClick={remove} disabled={pending} className="a-btn-ghost min-h-9 px-3 text-[13px] text-bad" aria-label="ფოტოს წაშლა">
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
        {msg && <p className={`mt-2 text-[12.5px] font-semibold ${msg.ok ? "text-good" : "text-bad"}`}>{msg.text}</p>}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) upload(f);
        }}
      />
    </div>
  );
}

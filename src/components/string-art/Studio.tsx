"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Circle,
  Download,
  Maximize2,
  X,
  Heart,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  RotateCcw,
  Square,
} from "lucide-react";
import {
  RES,
  budget,
  defaultAdjust,
  frame,
  nail,
  printFits,
  printPreview,
  physicalPins,
  printPins,
  printSizes,
  type Kind,
  outline,
  pinCounts,
  pinStyle,
  pinSpan,
  pins as pinsOf,
  shapes,
  sizes,
  threadMetres,
  type Adjust,
  type Shape,
} from "@/lib/string-art/engine";
import { AiPhoto } from "./AiPhoto";
import { generate, type Update } from "./generate";
import { validPhone } from "@/lib/order-input";
import { defaultCrop, findCrop, focusPoints, type Box, type Crop } from "./framing";

type Locale = "ka" | "en" | "ru";
export type StringConfig = {
  prices: Record<string, number | null>;
  printPrices: Record<string, number | null>;
  delivery: { tbilisi: number; regions: number };
};
const frameColors = {
  ivory: "#e6d7bd",
  white: "#f4f4f2",
  black: "#2f2f31",
  wood: "#b88a5a",
  silver: "#a3a8ab",
  gold: "#cb9e46",
} as const;
type FrameColor = keyof typeof frameColors;
type Walk = { job: object; target: Uint8Array; sequence: number[]; shape: Shape; pins: number; size: number };
const accepted = ["image/jpeg", "image/png", "image/webp"];

/** Luminance (RES×RES, 0..1) of the square crop of the photo. */
function luminance(img: HTMLImageElement, crop: Crop): Float32Array {
  const c = document.createElement("canvas");
  c.width = c.height = RES;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const side = Math.min(img.naturalWidth, img.naturalHeight) / crop.zoom;
  const sx = Math.min(img.naturalWidth - side, Math.max(0, crop.x * img.naturalWidth - side / 2));
  const sy = Math.min(img.naturalHeight - side, Math.max(0, crop.y * img.naturalHeight - side / 2));
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, RES, RES);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, RES, RES);
  const d = ctx.getImageData(0, 0, RES, RES).data;
  const lum = new Float32Array(RES * RES);
  for (let i = 0; i < RES * RES; i++) lum[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
  return lum;
}
/** The square crop in colour, for the studio's records. */
function cropJpeg(img: HTMLImageElement, crop: Crop): Promise<Blob | null> {
  const c = document.createElement("canvas");
  c.width = c.height = 1200;
  const ctx = c.getContext("2d")!;
  const side = Math.min(img.naturalWidth, img.naturalHeight) / crop.zoom;
  const sx = Math.min(img.naturalWidth - side, Math.max(0, crop.x * img.naturalWidth - side / 2));
  const sy = Math.min(img.naturalHeight - side, Math.max(0, crop.y * img.naturalHeight - side / 2));
  ctx.drawImage(img, sx, sy, side, side, 0, 0, 1200, 1200);
  return new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
}
function pngOf(target: Uint8Array): Promise<Blob | null> {
  const c = document.createElement("canvas");
  c.width = c.height = RES;
  const ctx = c.getContext("2d")!;
  const im = ctx.createImageData(RES, RES);
  for (let i = 0; i < RES * RES; i++) {
    im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = target[i];
    im.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  return new Promise((r) => c.toBlob(r, "image/png"));
}

export function StringArtStudio({
  locale,
  config,
  open,
  kind = "thread",
  admin = false,
}: {
  locale: Locale;
  config: StringConfig;
  open: boolean;
  kind?: Kind;
  admin?: boolean;
}) {
  const t = (ka: string, en: string, ru: string) => (locale === "ka" ? ka : locale === "en" ? en : ru);
  // Thread String Art (a printed frame, wound by hand) or printed String Art (the lines printed).
  const print = kind === "print";
  const product = print ? "String Art 3D" : "String Art";
  const sizeList = print ? printSizes : sizes;
  const pinList = print ? printPins : pinCounts;
  const fits = (s: Shape, sz: number, p: number) => (print ? printFits(s, sz, p) : !!pinStyle(s, sz, p));
  const [step, setStep] = useState(0);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Crop>(defaultCrop);
  // Finding the face: the crop starts there; the customer's own drag or zoom always wins.
  const [framing, setFraming] = useState<"idle" | "searching" | "found">("idle");
  const [faces, setFaces] = useState<Box[]>([]);
  const touched = useRef(false);
  const [plain, setPlain] = useState(false);
  const [adj, setAdj] = useState<Adjust>(defaultAdjust);
  const [shape, setShape] = useState<Shape>("circle");
  const [size, setSize] = useState(print ? 250 : 400);
  const [pinCount, setPins] = useState(print ? 800 : 360);
  const [density, setDensity] = useState(print ? 5 : 3);
  const [frameColor, setFrameColor] = useState<FrameColor>("white");
  const [view, setView] = useState<"photo" | "art">("photo");
  const [result, setResult] = useState<Walk | null>(null);
  const [progress, setProgress] = useState(0);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [area, setArea] = useState<"tbilisi" | "regions">("tbilisi");
  const [consent, setConsent] = useState(false);
  const [reference, setReference] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [target, setTarget] = useState<{ job: object; pixels: Uint8Array } | null>(null);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const objectUrl = useRef("");
  const latest = useRef<HTMLImageElement | null>(null);
  // Thread colour, separate from `adj.invert` (which puts thread on the photo's light parts).
  const [light, setLight] = useState(false);
  const white = light;
  const [sample, setSample] = useState(false);
  const [soft, setSoft] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [distance, setDistance] = useState(false);
  const [original, setOriginal] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [draft, setDraft] = useState({ name: "", phone: "", address: "", notes: "" });
  const dialog = useRef<HTMLDialogElement>(null);
  const requestKey = useRef("");
  const submitting = useRef(false);
  const presetPins = (p: number) => (print ? physicalPins(shape, size, p) : p);
  const actualPins = presetPins(pinCount);
  const detailLevels = pinList.filter((p, i) => fits(shape, size, p) &&
    (i === pinList.length - 1 || presetPins(p) !== presetPins(pinList[i + 1])));
  const detailIndex = detailLevels.findIndex((p) => presetPins(p) === actualPins);
  const steps = (s: number) => {
    setDistance(false);
    setStep(s);
    setView(s === 0 ? "photo" : "art");
    setOriginal(false);
    setErr("");
    requestAnimationFrame(() => document.querySelector(s === 2 ? ".b-form" : "#studio")?.scrollIntoView({ block: "start" }));
  };
  // The target and the sequence must both belong to the current immutable input.
  const job = useMemo(
    () => ({ img, crop, adj, faces, framing, shape, size, pins: pinCount, density, kind, retry }),
    [img, crop, adj, faces, framing, shape, size, pinCount, density, kind, retry],
  );
  const current = !!result && result.job === job;
  const running = !!img && !current && !failed;
  const metres = admin && !print && result && current ? threadMetres(result.shape, result.pins, result.sequence, result.size) : 0;
  const price = (print ? config.printPrices : config.prices)[String(size)] ?? null;
  const parts = !print && size > 250 ? 4 : 1;
  const style = print ? null : pinStyle(shape, size, pinCount);
  // A frame only takes as many pins as fit along it (and a printed square only up to 20 cm): keep the
  // choice valid when shape or size change.
  const sizeFits = (s: Shape, sz: number) => pinList.some((p) => fits(s, sz, p));
  useEffect(() => {
    if (fits(shape, size, pinCount)) return;
    const ok = pinList.filter((p) => fits(shape, size, p));
    if (ok.length) setPins(ok[ok.length - 1]);
    else {
      const room = sizeList.filter((sz) => sizeFits(shape, sz));
      if (room.length) setSize(room[room.length - 1]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape, size, pinCount, print]);

  // ---- Photo ----
  function choose(file: File | undefined, demo = false) {
    if (!file) return;
    if (!accepted.includes(file.type) || file.size > 12 * 1024 * 1024) {
      setErr(t("ფოტო უნდა იყოს JPG, PNG ან WebP, 12 მბ-მდე.", "Use a JPG, PNG or WebP photo up to 12 MB.", "Фото JPG, PNG или WebP до 12 МБ."));
      return;
    }
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = URL.createObjectURL(file);
    const im = new Image();
    im.onerror = () => {
      if (latest.current === im)
        setErr(
          t("ფოტო ვერ გაიხსნა. აირჩიე სხვა ფაილი.", "Cannot open image. Choose another file.", "Не удалось открыть фото. Выберите другой файл."),
        );
    };
    im.onload = () => {
      if (latest.current !== im) return;
      if (Math.min(im.naturalWidth, im.naturalHeight) < 300) {
        setErr(
          t(
            "ფოტო ძალიან პატარაა (მინ. 300 პიქსელი).",
            "The photo is too small (300 px minimum).",
            "Фото слишком маленькое (мин. 300 пикселей).",
          ),
        );
        return;
      }
      setSample(demo);
      setDistance(false);
      setConsent(false);
      setOriginal(false);
      setResult(null);
      setTarget(null);
      requestKey.current = "";
      setFailed(false);
      setProgress(0);
      setAdj({ ...defaultAdjust, invert: adj.invert });
      setImg(im);
      setCrop(defaultCrop);
      setView("art");
      setErr("");
      touched.current = false;
      setFaces([]);
      setFraming("searching");
      if (window.innerWidth <= 900) requestAnimationFrame(() => canvas.current?.closest(".b-stage")?.scrollIntoView({ block: "start" }));
      findCrop(im)
        .catch(() => null)
        .then((found) => {
          if (latest.current !== im) return;
          if (found && !touched.current) setCrop(found.crop);
          setFaces(found?.faces ?? []);
          setFraming(found ? "found" : "idle");
        });
    };
    latest.current = im;
    im.src = objectUrl.current;
  }
  useEffect(() => () => void (objectUrl.current && URL.revokeObjectURL(objectUrl.current)), []);

  async function useSample() {
    try {
      const res = await fetch("/samples/photo.webp");
      if (!res.ok) throw Error();
      choose(new File([await res.blob()], "couple.webp", { type: "image/webp" }), true);
    } catch {
      setErr(t("მაგალითი ვერ ჩაიტვირთა.", "Could not load the example.", "Не удалось загрузить пример."));
    }
  }

  useEffect(() => {
    const { img, crop, adj, faces, framing, shape, size, pins, density, kind } = job;
    if (!img || framing === "searching" || !(kind === "print" ? printFits(shape, size, pins) : pinStyle(shape, size, pins))) return;
    let cancelled = false,
      worker: Worker | undefined;
    setFailed(false);
    setProgress(0);
    const timer = setTimeout(() => {
      const args = { lum: luminance(img, crop), adj, focus: focusPoints(faces, img, crop), shape, size, pins, density, kind };
      let prepared: Uint8Array | null = null;
      function receive(update: Update) {
        if (cancelled) return;
        if (update.type === "prepared") {
          prepared = update.target;
          setPlain(update.plain);
          setSoft(update.lowContrast);
          setTarget({ job, pixels: prepared });
        } else if (update.type === "progress") {
          setProgress(update.progress);
        } else if (prepared) {
          setResult({ job, sequence: update.sequence, shape, pins, size, target: prepared });
          setProgress(1);
          worker?.terminate();
        }
      }
      async function fallback() {
        worker?.terminate();
        if (cancelled) return;
        try {
          for (const update of generate(args, 16)) {
            if (cancelled) return;
            receive(update);
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        } catch {
          if (!cancelled) setFailed(true);
        }
      }
      try {
        worker = new Worker(new URL("./solver.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (event: MessageEvent<Update>) => receive(event.data);
        worker.onerror = (event) => {
          event.preventDefault();
          void fallback();
        };
        worker.postMessage(args);
      } catch {
        void fallback();
      }
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [job]);

  // ---- Drawing ----
  function drawPhoto(prepared?: Uint8Array) {
    const c = canvas.current;
    if (!c) return;
    c.width = c.height = RES;
    const ctx = c.getContext("2d")!;
    if ((original || !prepared) && img) {
      const side = Math.min(img.naturalWidth, img.naturalHeight) / crop.zoom;
      const sx = Math.min(img.naturalWidth - side, Math.max(0, crop.x * img.naturalWidth - side / 2));
      const sy = Math.min(img.naturalHeight - side, Math.max(0, crop.y * img.naturalHeight - side / 2));
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, RES, RES);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, RES, RES);
    } else if (prepared) {
      const im = ctx.createImageData(RES, RES);
      for (let i = 0; i < RES * RES; i++) {
        const v = adj.invert ? prepared[i] : 255 - prepared[i];
        im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v;
        im.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(im, 0, 0);
    }
    // Dim what falls outside the frame's shape.
    ctx.save();
    ctx.fillStyle = "rgba(16,38,36,0.62)";
    ctx.beginPath();
    ctx.rect(0, 0, RES, RES);
    outline(shape).forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](((x + 1) / 2) * (RES - 1), ((y + 1) / 2) * (RES - 1)));
    ctx.closePath();
    ctx.fill("evenodd");
    ctx.restore();
  }
  function drawArt(walk: Walk) {
    const { sequence: seq, shape, pins: pinCount, size } = walk;
    const c = canvas.current;
    if (!c) return;
    if (print) {
      c.width = c.height = 1400;
      const ctx = c.getContext("2d")!;
      const pixels = ctx.createImageData(1400, 1400);
      pixels.data.set(printPreview(shape, size, pinCount, seq, white));
      ctx.putImageData(pixels, 0, 0);
      return;
    }
    const S = 1100;
    c.width = c.height = S;
    const ctx = c.getContext("2d")!;
    const half = pinSpan(size) / 2;
    const outside = frame.band - frame.inset;
    const scale = (S / 2 - 6) / (half + outside);
    const toPx = ([x, y]: number[]) => [S / 2 + x * half * scale, S / 2 + y * half * scale];

    ctx.fillStyle = white ? "#1b1d1f" : "#fbf9f5";
    ctx.fillRect(0, 0, S, S);
    const pp = pinsOf(shape, pinCount).map(toPx);
    // Each thread is stroked on its own so crossings build up darkness like real thread does (one
    // combined path would paint all overlaps once, flattening the picture into a grey mass).
    // Browsers draw sub-pixel strokes as full 1 px hairlines, so a thread thinner than a pixel is
    // drawn 1 px wide with its real coverage as opacity — the same model the engine uses.
    const px = frame.width * scale;
    const alpha = (Math.min(1, px) * 0.92).toFixed(3);
    ctx.lineWidth = Math.max(1, px);
    ctx.lineCap = "butt";
    ctx.strokeStyle = white ? `rgba(246,246,242,${alpha})` : `rgba(14,14,16,${alpha})`;
    for (let k = 1; k < seq.length; k++) {
      const [ax, ay] = pp[seq[k - 1]],
        [bx, by] = pp[seq[k]];
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    // The band (centred between its inner and outer edge), its pins and its colour.
    const width = frame.band;
    const centre = frame.band / 2 - frame.inset;
    ctx.lineJoin = "round";
    ctx.strokeStyle = frameColors[frameColor];
    ctx.lineWidth = width * scale;
    ctx.beginPath();
    outline(shape)
      .map(([x, y]) => toPx([x * (1 + centre / half), y * (1 + centre / half)]))
      .forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](x, y));
    ctx.closePath();
    ctx.stroke();

    const metal = pinStyle(shape, size, pinCount) === "nail";
    ctx.fillStyle = metal ? "#8f9196" : frameColor === "black" ? "#6d6d70" : "rgba(60,50,35,0.55)";
    for (const [x, y] of pp) {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1, ((metal ? nail.d : frame.pinD) / 2) * scale), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  useEffect(() => {
    if (!img) return;
    if (view === "art" && current && result && result.sequence.length > 1) drawArt(result);
    else drawPhoto(target?.job === job ? target.pixels : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, original, result, frameColor, white, job, target, current, img]);
  function showLarge() {
    const pic = dialog.current?.querySelector("img");
    if (pic && canvas.current) {
      pic.src = canvas.current.toDataURL("image/png");
      dialog.current?.showModal();
    }
  }
  function download() {
    const a = document.createElement("a");
    if (!canvas.current) return;
    a.href = canvas.current.toDataURL("image/png");
    a.download = "PIJILO-String-Art.png";
    a.click();
  }

  // Drag the photo inside the frame to place the face.
  function down(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!img || view !== "photo" || step !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    touched.current = true;
    drag.current = { x: e.clientX, y: e.clientY, cx: crop.x, cy: crop.y };
  }
  function move(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!img || !drag.current) return;
    const box = e.currentTarget.getBoundingClientRect();
    const side = Math.min(img.naturalWidth, img.naturalHeight) / crop.zoom;
    const dx = ((e.clientX - drag.current.x) / box.width) * side,
      dy = ((e.clientY - drag.current.y) / box.height) * side;
    const hx = side / 2 / img.naturalWidth,
      hy = side / 2 / img.naturalHeight;
    const { cx, cy } = drag.current;
    setCrop((c) => ({
      ...c,
      x: Math.min(1 - hx, Math.max(hx, cx - dx / img.naturalWidth)),
      y: Math.min(1 - hy, Math.max(hy, cy - dy / img.naturalHeight)),
    }));
  }

  // ---- Order ----
  async function order(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!validPhone(String(f.get("phone")))) {
      e.currentTarget.querySelector<HTMLInputElement>('[name="phone"]')?.focus();
      setErr(t("შეამოწმე ტელეფონის ნომერი.", "Check the phone number.", "Проверьте номер телефона."));
      return;
    }
    if (!img || !result || !current || running || !consent || submitting.current || sample || result.sequence.length < 51) return;
    submitting.current = true;
    requestKey.current ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    f.set("requestKey", requestKey.current);
    f.set("sequence", JSON.stringify(result.sequence));
    setBusy(true);
    setErr("");
    try {
      const [tgt, photo] = await Promise.all([pngOf(result.target), cropJpeg(img, crop)]);
      if (!tgt || !photo) throw Error();
      f.set("target", tgt, "target.png");
      f.set("photo", photo, "photo.jpg");
      f.set("area", area);
      f.set("locale", locale);
      f.set(
        "params",
        JSON.stringify({
          kind,
          shape,
          size,
          pins: pinCount,
          density,
          threadColor: white ? "white" : "black",
          frameColor,
          adjust: adj,
          lines: result ? result.sequence.length - 1 : 0,
        }),
      );
      const res = await fetch("/api/string-art", { method: "POST", headers: { "X-Pijilo": "string-art" }, body: f });
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      setReference(data.reference);
      requestAnimationFrame(() => document.querySelector(".b-form")?.scrollIntoView({ block: "start" }));
    } catch (e) {
      setErr(
        (e as Error).message === "limit"
          ? t("ბევრი მცდელობაა. სცადე მოგვიანებით.", "Too many attempts. Try again later.", "Слишком много попыток. Попробуйте позже.")
          : t(
              "შეკვეთა ვერ გაიგზავნა. სცადე ხელახლა.",
              "The order could not be sent. Please try again.",
              "Не удалось отправить заказ. Попробуйте ещё раз.",
            ),
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const names = [t("ფოტო", "Photo", "Фото"), t("დიზაინი", "Design", "Дизайн"), t("შეკვეთა", "Order", "Заказ")];
  const shapeName: Record<Shape, string> = {
    circle: t("წრე", "Circle", "Круг"),
    square: t("კვადრატი", "Square", "Квадрат"),
    heart: t("გული", "Heart", "Сердце"),
  };
  const shapeIcon = { circle: <Circle />, square: <Square />, heart: <Heart /> };
  const colorName: Record<FrameColor, string> = {
    ivory: t("სპილოსძვლისფერი", "Ivory", "Слоновая кость"),
    white: t("თეთრი", "White", "Белый"),
    black: t("შავი", "Black", "Чёрный"),
    wood: t("ხისფერი", "Wood", "Дерево"),
    silver: t("ვერცხლისფერი", "Silver", "Серебро"),
    gold: t("ოქროსფერი", "Gold", "Золото"),
  };
  const lines = current && result ? Math.max(0, result.sequence.length - 1) : 0;
  const slider = (
    label: string,
    value: number,
    min: number,
    max: number,
    stepBy: number,
    set: (v: number) => void,
    show = (v: number) => String(v),
  ) => (
    <label className="sa-range">
      <span>
        {label} <small>{show(value)}</small>
      </span>
      <input type="range" min={min} max={max} step={stepBy} value={value} onChange={(e) => set(Number(e.target.value))} />
    </label>
  );
  const pct = (v: number) => (v > 0 ? "+" : "") + Math.round(v * 100) + "%";

  return (
    <div
      className={"b-studio sa-studio" + (isDragging ? " sa-dragging" : "")}
      id="studio"
      onDragOver={(e) => {
        e.preventDefault();
        if (step === 0) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (step === 0) choose(e.dataTransfer.files?.[0]);
      }}
    >
      <dialog
        ref={dialog}
        className="sa-dialog"
        aria-label="String Art"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <button type="button" aria-label={t("დახურვა", "Close", "Закрыть")} onClick={() => dialog.current?.close()}>
          <X size={22} />
        </button>
        <img alt="String Art" />
      </dialog>
      <div className="b-top">
        <a href={"/" + locale + "/custom-3d"}>
          <ArrowLeft size={15} />
          Personalized 3D
        </a>
        <span>/</span> {product}
      </div>
      <div className="b-shell">
        <div className="b-stage">
          <div className={"b-picture sa-picture" + (white && view === "art" ? " dark" : "")}>
            {img ? (
              <canvas
                ref={canvas}
                className={
                  view === "photo" && step === 0
                    ? "sa-canvas drag"
                    : distance && view === "art" && current
                      ? "sa-canvas sa-distance"
                      : "sa-canvas"
                }
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
                aria-label={view === "photo" ? t("ფოტოს გადაადგილება", "Move the photo", "Переместить фото") : "String Art"}
              />
            ) : (
              <label className="sa-empty">
                <img
                  src={print ? "/string-art/print-sample.webp" : "/string-art/sample.webp"}
                  alt={t("String Art-ის ნიმუში", "String Art example", "Пример String Art")}
                />
                <span>
                  <ImagePlus size={18} /> {t("ატვირთე ფოტო", "Upload photo", "Загрузить фото")}
                </span>
                <input
                  type="file"
                  accept={accepted.join(",")}
                  onChange={(e) => {
                    choose(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
            {img && step === 0 && (
              <div className="sa-views" role="group" aria-label={t("ხედები", "Views", "Режим просмотра")}>
                <button
                  type="button"
                  aria-pressed={view === "photo" && original}
                  onClick={() => {
                    setView("photo");
                    setOriginal(true);
                  }}
                >
                  {t("ფოტო", "Photo", "Фото")}
                </button>
                <button
                  type="button"
                  aria-pressed={view === "photo" && !original}
                  onClick={() => {
                    setView("photo");
                    setOriginal(false);
                  }}
                >
                  {t("ტონები", "Tones", "Тона")}
                </button>
                <button type="button" aria-pressed={view === "art"} onClick={() => setView("art")}>
                  String Art
                </button>
              </div>
            )}
            {img && view === "art" && lines > 0 && (
              <div className="sa-tools">
                <button type="button" onClick={showLarge} aria-label={t("გადიდება", "Enlarge", "Увеличить")}>
                  <Maximize2 size={16} />
                </button>
                {admin && (
                  <button type="button" onClick={download} aria-label={t("ესკიზის შენახვა", "Save preview", "Сохранить эскиз")}>
                    <Download size={17} />
                  </button>
                )}
              </div>
            )}
            {img && running && (
              <div className="sa-progress" role="status">
                <LoaderCircle className="animate-spin" size={15} />
                {print ? t("ხაზების გათვლა", "Laying lines", "Расчёт линий") : t("ძაფების გათვლა", "Laying threads", "Расчёт нитей")} ·{" "}
                {Math.round(progress * 100)}%
              </div>
            )}
          </div>
          {!img ? (
            <div className="b-caption sa-sample-label">
              <span className="sa-dot" />
              {t("ნიმუში", "Example", "Пример")} ·{" "}
              {print
                ? t("3D პორტრეტი · 15–25 სმ", "3D portrait · 15–25 cm", "3D-портрет · 15–25 см")
                : t("ხელით დახვეული ძაფი · 20–45 სმ", "Hand-wound thread · 20–45 cm", "Ручная намотка · 20–45 см")}
            </div>
          ) : (
            <div className="b-caption">
              <span className="sa-dot" style={{ background: print ? (white ? "#f1f1ec" : "#151517") : frameColors[frameColor] }} />
              <div>
                {sample && <>{t("ნიმუში", "Example", "Пример")} · </>}
                {shapeName[shape]} · {size / 10} {t("სმ", "cm", "см")}
                {admin && <> · {actualPins} {print ? t("წერტილი", "points", "точек") : t("ლურსმანი", "pins", "гвоздей")}</>}
                {lines > 0 && (
                  <strong>
                    {admin ? <>{lines} {t("ხაზი", "lines", "линий")}{!print && <> · ≈ {metres} {t("მ ძაფი", "m of thread", "м нити")}</>}</>
                      : print ? t("ხაზების ფერი", "Line colour", "Цвет линий") + " · " + (white ? colorName.white : colorName.black)
                      : t("ჩარჩო", "Frame", "Рамка") + " · " + colorName[frameColor]}
                  </strong>
                )}
              </div>
            </div>
          )}
          {img && view === "art" && lines > 0 && (
            <button type="button" className="sa-far" aria-pressed={distance} onClick={() => setDistance((v) => !v)}>
              {distance
                ? t("ახლოდან ნახვა", "See close up", "Посмотреть вблизи")
                : t("შორიდან ნახვა", "View from a distance", "Посмотреть издалека")}
            </button>
          )}
          {current && lines < 50 && (
            <p className="b-error" role="alert">
              {t(
                "ესკიზისთვის დეტალები არ არის საკმარისი. შეცვალე ფოტო ან ტონები.",
                "Too little detail for a preview. Change the photo or tones.",
                "Недостаточно деталей. Измените фото или настройки.",
              )}
            </p>
          )}
          {failed && (
            <button className="b-quiet" type="button" onClick={() => setRetry((x) => x + 1)}>
              {t("ხელახლა გამოთვლა", "Try generating again", "Повторить расчёт")}
            </button>
          )}
        </div>

        <div className="b-form">
          <ol className="b-steps sa-steps">
            {names.map((n, i) => (
              <li key={n} aria-current={i === step ? "step" : undefined} data-active={i <= step}>
                <span>{step > i || reference ? <Check size={13} /> : i + 1}</span>
                {n}
              </li>
            ))}
          </ol>
          <h1>
            {reference
              ? t("შეკვეთა მიღებულია", "Order received", "Заказ принят")
              : step === 0
                ? print
                  ? product
                  : t("შენი String Art", "Your String Art", "Ваш String Art")
                : step === 1
                  ? print
                    ? t("ზომა და ფერები", "Size and colours", "Размер и цвета")
                    : t("ჩარჩო და ძაფი", "Frame and thread", "Рамка и нить")
                  : t("შეკვეთის დეტალები", "Order details", "Детали заказа")}
          </h1>

          {reference ? (
            <div className="b-stack" role="status">
              <strong className="b-code">{reference}</strong>
              <p>
                {t(
                  "შეინახე შეკვეთის ნომერი. ფასსა და დამზადების ვადას დაგიდასტურებთ.",
                  "Save your order number. We’ll contact you to confirm the price and timing.",
                  "Сохраните номер заказа. Мы свяжемся с вами и уточним цену и сроки.",
                )}
              </p>
              <button type="button" className="b-main" onClick={() => location.reload()}>
                {t("ახალი String Art", "New String Art", "Новый String Art")}
                <ArrowRight />
              </button>
            </div>
          ) : step === 0 ? (
            <div className="b-stack">
              {!img && (
                <p>
                  {print
                    ? t(
                        "ატვირთე ერთი ადამიანის ან წყვილის ახლო კადრი და ნახე, როგორ გამოიყურება შენი პორტრეტი თხელი რელიეფური ხაზებით.",
                        "Start with a close-up of one person or a couple. See your portrait take shape in fine raised lines.",
                        "Загрузите крупный план одного человека или пары. Посмотрите, как тонкие рельефные линии образуют портрет.",
                      )
                    : t(
                        "შენი პორტრეტი ერთი უწყვეტი ძაფით, რომელსაც ჩარჩოზე ხელით ვახვევთ. ატვირთე ფოტო და შეარჩიე ფორმა.",
                        "We wind one continuous thread around a frame by hand. Upload a photo and choose a shape for your portrait.",
                        "Мы вручную натягиваем одну непрерывную нить на рамку. Загрузите фото и выберите форму портрета.",
                      )}
                </p>
              )}
              <label className={"b-drop-file" + (!img || sample ? " primary" : "")}>
                <ImagePlus size={20} />
                {img && !sample
                  ? t("სხვა ფოტოს არჩევა", "Choose another photo", "Выбрать другое фото")
                  : t("აირჩიე შენი ფოტო", "Choose your photo", "Выберите своё фото")}
                <input
                  type="file"
                  accept={accepted.join(",")}
                  onChange={(e) => {
                    choose(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {!img && (
                <div className="sa-start">
                  <small>JPG, PNG, WebP · {t("12 მბ-მდე", "up to 12 MB", "до 12 МБ")}</small>
                  <button type="button" onClick={useSample}>
                    {t("სცადე წყვილის ფოტო", "Try a couple photo", "Попробовать фото пары")} <ArrowRight size={15} />
                  </button>
                </div>
              )}
              <AiPhoto t={t} couple={faces.length > 1 || sample} shape={shape} />
              {!img && (
                <div className="sa-tip">
                  <strong>{t("რომელი ფოტო გამოდგება?", "Which photo works best?", "Какое фото подойдёт?")}</strong>
                  <small>
                    {t(
                      "აირჩიე ახლო კადრი, მკაფიო თვალებითა და სადა ფონით. წყვილისთვის ორივე სახე თანაბრად უნდა იყოს განათებული.",
                      "Use a close crop, clear eyes and a simple background. For couples, choose even lighting on both faces.",
                      "Выберите крупный план с чёткими глазами и простым фоном. У пары оба лица должны быть освещены равномерно.",
                    )}
                  </small>
                </div>
              )}
              {img && (
                <>
                  <small className="sa-framing" role="status">
                    {framing === "searching"
                      ? t("სახეს ვეძებთ ფოტოზე…", "Finding the face…", "Ищем лицо на фото…")
                      : framing === "found"
                        ? t(
                            "სახე ავტომატურად ჩავსვით ჩარჩოში. საჭიროების შემთხვევაში აირჩიე „ფოტო“ და გადაადგილე კადრი.",
                            "Auto-framed. Choose Photo to move or zoom the image.",
                            "Кадр подобран автоматически. Выберите «Фото», чтобы передвинуть изображение.",
                          )
                        : t(
                            "აირჩიე „ფოტო“, რომ კადრი გადაადგილო ან გაადიდო.",
                            "Drag and zoom the photo so the face fills the frame.",
                            "Перетащите и увеличьте фото, чтобы лицо заполнило рамку.",
                          )}{" "}
                    {faces.length > 1 &&
                      (print
                        ? t(
                            "ორივე სახე მოაქციე ჩარჩოში. წყვილისთვის სცადე 25 სმ წრე და მაღალი სიმკვრივე.",
                            "Keep both faces in the frame. Try a 25 cm circle with high density.",
                            "Оба лица должны попасть в кадр. Для пары попробуйте круг 25 см с высокой плотностью.",
                          )
                        : t(
                            "წყვილისთვის სცადე 45 სმ ჩარჩო და მაღალი დეტალიზაცია.",
                            "For two faces, try a 45 cm frame with high detail.",
                            "Для пары попробуйте рамку 45 см с высокой детализацией.",
                          ))}
                    {framing !== "searching" &&
                      img &&
                      Math.min(img.naturalWidth, img.naturalHeight) / crop.zoom < 450 &&
                      t(
                        " ამ მასშტაბზე დეტალები იკარგება. სცადე უფრო დიდი ფოტო.",
                        " This crop is small. Try a higher resolution photo.",
                        " При таком масштабе теряются детали. Попробуйте фото большего размера.",
                      )}
                  </small>
                  <fieldset>
                    <legend>{t("ფოტოს დამუშავება", "Photo treatment", "Обработка фото")}</legend>
                    <div className="b-choice sa-presets">
                      {[
                        { name: t("ავტო", "Auto", "Авто"), values: defaultAdjust },
                        {
                          name: t("კონტური", "Contours", "Контуры"),
                          values: { ...defaultAdjust, brightness: 0.06, contrast: 1.35, detail: 1, focus: 0.95 },
                        },
                        {
                          name: t("რბილი", "Soft", "Мягко"),
                          values: { ...defaultAdjust, brightness: 0.04, contrast: 0.95, detail: 0.35, focus: 0.65 },
                        },
                      ].map(({ name, values }) => (
                        <button
                          key={name}
                          type="button"
                          aria-pressed={
                            adj.focus === values.focus &&
                            adj.detail === values.detail &&
                            adj.contrast === values.contrast &&
                            adj.brightness === values.brightness
                          }
                          onClick={() => {
                            setAdj({ ...values, invert: adj.invert });
                            setView("art");
                          }}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  {soft && current && (
                    <small className="sa-warning">
                      {t(
                        "ფოტოს დაბალი კონტრასტი აქვს. სცადე „კონტური“ ან AI პრომპტი.",
                        "This photo has low contrast. Try Contours or the AI prompt.",
                        "Низкая контрастность. Попробуйте «Контуры» или промпт для ИИ.",
                      )}
                    </small>
                  )}
                  {slider(
                    t("მასშტაბი", "Zoom", "Масштаб"),
                    crop.zoom,
                    1,
                    4,
                    0.05,
                    (v) => {
                      setView("photo");
                      touched.current = true;
                      setCrop((c) => ({ ...c, zoom: v }));
                    },
                    (v) => v.toFixed(2) + "×",
                  )}
                  <details className="sa-adjust">
                    <summary>{t("სიკაშკაშე, კონტრასტი და ფოკუსი", "Brightness, contrast and focus", "Яркость, контраст и фокус")}</summary>
                    <div className="b-stack">
                  {slider(
                    t("სიკაშკაშე", "Brightness", "Яркость"),
                    adj.brightness,
                    -0.3,
                    0.3,
                    0.02,
                    (v) => setAdj((a) => ({ ...a, brightness: v })),
                    pct,
                  )}
                  {slider(
                    t("კონტრასტი", "Contrast", "Контраст"),
                    adj.contrast,
                    0.6,
                    2,
                    0.01,
                    (v) => setAdj((a) => ({ ...a, contrast: v })),
                    (v) => v.toFixed(2),
                  )}
                  {slider(
                    t("დეტალები", "Detail", "Детали"),
                    adj.detail,
                    0,
                    1,
                    0.05,
                    (v) => setAdj((a) => ({ ...a, detail: v })),
                    (v) => Math.round(v * 100) + "%",
                  )}
                  {slider(
                    t("ფოკუსი სახეზე", "Focus on the face", "Фокус на лице"),
                    adj.focus,
                    0,
                    1,
                    0.01,
                    (v) => setAdj((a) => ({ ...a, focus: v })),
                    (v) => Math.round(v * 100) + "%",
                  )}
                  {plain && (
                    <label className="b-check">
                      <input
                        type="checkbox"
                        checked={adj.background !== false}
                        onChange={(e) => setAdj((a) => ({ ...a, background: e.target.checked }))}
                      />
                      <span>
                        {t(
                          "შეამცირე ერთფეროვანი ფონის გავლენა.",
                          "Reduce the influence of a plain background.",
                          "Уменьшить влияние однотонного фона.",
                        )}
                      </span>
                    </label>
                  )}
                  <button type="button" className="b-quiet" onClick={() => setAdj((a) => ({ ...defaultAdjust, invert: a.invert }))}>
                    <RotateCcw size={14} />
                    {t("საწყისი პარამეტრები", "Reset adjustments", "Сбросить настройки")}
                  </button>
                    </div>
                  </details>
                </>
              )}
              {img && (
                <button type="button" className="b-main" disabled={!current || lines < 50} onClick={() => steps(1)}>
                  {running
                    ? t("ესკიზი მზადდება…", "Preparing preview…", "Готовим эскиз…")
                    : t("ნახე ესკიზი და აირჩიე ზომა", "Preview and choose size", "Эскиз и выбор размера")}
                  <ArrowRight />
                </button>
              )}
              <small className="b-private">
                <LockKeyhole size={14} />
                {t(
                  "ფოტო შენს ბრაუზერში მუშავდება და მხოლოდ შეკვეთისას იგზავნება",
                  "Your photo is processed in your browser and sent only with an order",
                  "Фото обрабатывается в браузере и отправляется только с заказом",
                )}
              </small>
            </div>
          ) : step === 1 ? (
            <div className="b-stack">
              <fieldset>
                <legend>{t("ფორმა", "Shape", "Форма")}</legend>
                <div className="b-choice sa-shapes">
                  {shapes.map((s) => (
                    <button key={s} type="button" aria-pressed={shape === s} onClick={() => setShape(s)}>
                      {shapeIcon[s]}
                      {shapeName[s]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>
                  {t("ზომა", "Size", "Размер")}{" "}
                  <small>
                    ·{" "}
                    {print
                      ? t("დიდ ზომაზე მეტი დეტალი ჩანს", "larger frames reveal finer detail", "на большем размере видно больше деталей")
                      : t("პორტრეტისთვის საუკეთესოა 40–45 სმ", "40–45 cm is best for portraits", "Для портрета лучше 40–45 см")}
                  </small>
                </legend>
                <div className="b-choice">
                  {sizeList.map((s) => (
                    <button key={s} type="button" aria-pressed={size === s} disabled={!sizeFits(shape, s)} onClick={() => setSize(s)}>
                      {s / 10} {t("სმ", "cm", "см")}
                    </button>
                  ))}
                </div>
              </fieldset>
              {admin ? (
              <fieldset>
                <legend>
                  {print ? t("ქინძისთავები", "Pins", "Штифты") : t("ლურსმნები", "Pins", "Гвозди")}{" "}
                  <small>
                    ·{" "}
                    {print
                      ? t("მეტი ქინძისთავი, მეტი დეტალი", "more pins, finer detail", "больше штифтов — больше деталей")
                      : t("მეტი ლურსმანი, მეტი დეტალი", "more pins, finer detail", "больше гвоздей — больше деталей")}
                  </small>
                </legend>
                <div className="b-choice sa-pins">
                  {pinList
                    .filter((p, i) => !print || i === pinList.length - 1 || presetPins(p) !== presetPins(pinList[i + 1]))
                    .map((p) => (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={actualPins === presetPins(p)}
                        disabled={!fits(shape, size, p)}
                        onClick={() => setPins(p)}
                      >
                        {presetPins(p)}
                      </button>
                    ))}
                </div>
                <small>
                  {print
                    ? t(
                        "პრინტერი თვითონ ჭიმავს ~0.1 მმ ძაფს ქინძისთავიდან ქინძისთავამდე: ძაფი და ლურსმანი არ გჭირდება, ყველაფერი ერთად იბეჭდება.",
                        "The printer stretches each ~0.1 mm strand from pin to pin itself: no thread, no nails, all in one print.",
                        "Принтер сам натягивает нить ~0,1 мм от штифта к штифту: без нитей и гвоздей, всё за одну печать.",
                      )
                    : style === "nail"
                      ? t(
                          `ლითონის ლურსმნები ${nail.d} მმ, ჩარჩოს ხვრელებში: ასე მეტი ლურსმანი ეტევა და დეტალი უკეთესია.`,
                          `Metal ${nail.d} mm nails set into the frame: more pins fit, for finer detail.`,
                          `Металлические гвозди ${nail.d} мм в отверстиях рамки: помещается больше гвоздей, больше деталей.`,
                        )
                      : t("ლურსმნები ჩარჩოსთან ერთად იბეჭდება.", "The pins are printed with the frame.", "Гвозди печатаются вместе с рамкой.")}
                </small>
              </fieldset>
              ) : detailLevels.length > 1 && slider(
                t("დეტალიზაცია", "Detail level", "Детализация"),
                Math.max(1, detailIndex + 1), 1, detailLevels.length, 1,
                (v) => setPins(detailLevels[v - 1]),
                (v) => v === 1 ? t("რბილი", "Soft", "Мягкая") : v === detailLevels.length
                  ? t("მაქსიმალური", "Maximum", "Максимальная") : `${v}/${detailLevels.length}`,
              )}
              {slider(
                t("სიმკვრივე", "Density", "Плотность"),
                density,
                1,
                5,
                1,
                setDensity,
                (v) => admin ? `${v}/5 · ≈ ${budget(kind, v, size)} ${t("ხაზი", "lines", "линий")}` : `${v}/5`,
              )}
              <>
                <fieldset>
                  <legend>{print ? t("ხაზების ფერი", "Line colour", "Цвет линий") : t("ძაფი", "Thread", "Нить")}</legend>
                  <div className="b-choice">
                    <button
                      type="button"
                      aria-pressed={!white}
                      onClick={() => {
                        setLight(false);
                        setAdj((a) => ({ ...a, invert: false }));
                      }}
                    >
                      <span className="sa-dot" style={{ background: "#151517" }} />
                      {t("შავი · ღია კედელზე", "Black · light wall", "Чёрная · светлая стена")}
                    </button>
                    <button type="button" aria-pressed={white} onClick={() => setLight(true)}>
                      <span className="sa-dot" style={{ background: "#f4f4f0", boxShadow: "inset 0 0 0 1px #0003" }} />
                      {t("თეთრი · მუქ კედელზე", "White · dark wall", "Белая · тёмная стена")}
                    </button>
                  </div>
                  {white && (
                    <label className="b-check">
                      <input type="checkbox" checked={adj.invert} onChange={(e) => setAdj((a) => ({ ...a, invert: e.target.checked }))} />
                      <span>
                        {t(
                          "გამოკვეთე ფოტოს ნათელი ადგილები თეთრი ხაზებით.",
                          "Use white lines for the light areas of the photo.",
                          "Выделить светлые участки фотографии белыми линиями.",
                        )}
                      </span>
                    </label>
                  )}
                </fieldset>
                {!print && (
                  <fieldset>
                    <legend>
                      {t("ჩარჩოს ფერი", "Frame color", "Цвет рамки")} <small>· {colorName[frameColor]}</small>
                    </legend>
                    <div className="b-colors">
                      {(Object.keys(frameColors) as FrameColor[]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          title={colorName[k]}
                          aria-label={colorName[k]}
                          aria-pressed={frameColor === k}
                          style={{ backgroundColor: frameColors[k] }}
                          onClick={() => setFrameColor(k)}
                        >
                          {frameColor === k && <Check size={17} color={k === "black" || k === "wood" ? "white" : "#183837"} />}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
              </>
              {admin && <div className="sa-facts">
                <div>
                  <strong>{running ? "…" : lines}</strong>
                  {t("ხაზი", "lines", "линий")}
                </div>
                {print ? (
                  <div>
                    <strong>{size / 10}</strong>
                    {t("სმ, ერთი ნაწილი", "cm, one piece", "см, одна деталь")}
                  </div>
                ) : (
                  <div>
                    <strong>{running ? "…" : "≈ " + metres}</strong>
                    {t("მ ძაფი", "m thread", "м нити")}
                  </div>
                )}
                <div>
                  <strong>{print ? actualPins : parts}</strong>
                  {print
                    ? t("სამაგრი", "pins", "штифтов")
                    : parts > 1
                      ? t("ნაწილად ბეჭდვა", "printed parts", "части рамки")
                      : t("ერთიანი ჩარჩო", "one-piece frame", "цельная рамка")}
                </div>
              </div>}
              <div className="b-line">
                {product} · {size / 10}{" "}
                {t("სმ", "cm", "см")}{" "}
                <strong>{price === null ? t("ფასი შეთანხმებით", "Price on request", "Цена по запросу") : price + " ₾"}</strong>
              </div>
              <small>
                {t(
                  "ესკიზი სიმულაციაა. განათებამ და კედლის ფერმა შეიძლება შეცვალოს საბოლოო იერი.",
                  "This is a simulation. Lighting and wall colour affect the finished piece.",
                  "Это симуляция. Освещение и цвет стены влияют на итоговый вид.",
                )}
              </small>
              <div className="b-buttons">
                <button type="button" aria-label={names[0]} onClick={() => steps(0)}>
                  <ArrowLeft />
                </button>
                <button type="button" className="b-main" disabled={running || !current || lines < 50} onClick={() => steps(sample ? 0 : 2)}>
                  {running ? t("ესკიზი მზადდება…", "Preparing preview…", "Готовим эскиз…") : sample ? t("ატვირთე შენი ფოტო", "Use your own photo", "Загрузить своё фото") : t("შეკვეთაზე გადასვლა", "Continue to order", "Перейти к заказу")}
                  {running ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}
                </button>
              </div>
            </div>
          ) : (
            <form
              className="b-stack"
              onSubmit={order}
              onInput={(e) => {
                const field = e.target as HTMLInputElement;
                const { name, value } = field;
                if (Object.hasOwn(draft, name)) setDraft((prev) => ({ ...prev, [name]: value }));
              }}
            >
              <div className="sa-tip">
                <strong>
                  {product} · {shapeName[shape]} · {size / 10} {t("სმ", "cm", "см")}
                </strong>
                <small>
                  {print ? t("ხაზები", "Lines", "Линии") : t("ძაფი", "Thread", "Нить")} · {white ? colorName.white : colorName.black}{" "}
                  {!print && " · " + t("ჩარჩო", "Frame", "Рамка") + " · " + colorName[frameColor]}
                </small>
              </div>
              <label>
                {t("სახელი", "Name", "Имя")}
                <input required name="name" defaultValue={draft.name} autoComplete="name" maxLength={80} />
              </label>
              <label>
                {t("ტელეფონი", "Mobile", "Телефон")}
                <input
                  type="tel"
                  name="phone"
                  defaultValue={draft.phone}
                  autoComplete="tel"
                  required
                  maxLength={32}
                  placeholder="+995 5XX XX XX XX"
                />
              </label>
              <label>
                {t("მიწოდება", "Delivery", "Доставка")}
                <select value={area} onChange={(e) => setArea(e.target.value as typeof area)}>
                  <option value="tbilisi">
                    {t("თბილისი", "Tbilisi", "Тбилиси")} · {config.delivery.tbilisi} ₾
                  </option>
                  <option value="regions">
                    {t("რეგიონები", "Regions", "Регионы")} · {config.delivery.regions} ₾
                  </option>
                </select>
              </label>
              <label>
                {t("მისამართი", "Address", "Адрес")}
                <input name="address" defaultValue={draft.address} autoComplete="street-address" required maxLength={180} />
              </label>
              <label>
                {t("კომენტარი (სურვილისამებრ)", "Order notes (optional)", "Комментарий (необязательно)")}
                <textarea name="notes" defaultValue={draft.notes} maxLength={500} />
              </label>
              {price !== null && <>
                <div className="b-line">{product}<strong>{price} ₾</strong></div>
                <div className="b-line">{t("მიწოდება", "Delivery", "Доставка")}<strong>{config.delivery[area]} ₾</strong></div>
              </>}
              <div className="b-line" aria-live="polite">
                {t("ჯამი", "Total", "Итого")}
                <strong>
                  {price === null
                    ? t("ფასი შეთანხმებით", "Price on request", "Цена по запросу")
                    : (price + config.delivery[area]).toFixed(2) + " ₾"}
                </strong>
              </div>
              <label className="b-check">
                <input type="checkbox" name="consent" value="yes" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>
                  {t(
                    "ფოტოს გამოყენების უფლება მაქვს და ვეთანხმები მის დამუშავებას სტუდიაში.",
                    "I have permission to use this photo and agree to studio processing.",
                    "У меня есть разрешение на использование фото и его обработку студией.",
                  )}{" "}
                  <a href={`/${locale}/info/privacy`} target="_blank" rel="noreferrer">
                    {t("კონფიდენციალურობა", "Privacy", "Конфиденциальность")}
                  </a>
                </span>
              </label>
              <label className="b-check">
                <input name="confirm" value="yes" type="checkbox" required />
                {t(
                  "ვადასტურებ დეტალებს. ფასს და ვადას სტუდიასთან შევათანხმებ. ახლა თანხა არ ჩამომეჭრება.",
                  "I confirm the details. The studio will confirm price and timing. No charge now.",
                  "Подтверждаю детали. Студия согласует цену и сроки. Сейчас оплата не взимается.",
                )}
              </label>
              {!open && (
                <p className="b-note">
                  {t("სტუდია ჯერ არ იღებს შეკვეთებს.", "The studio is not accepting orders yet.", "Студия пока не принимает заказы.")}
                </p>
              )}
              <div className="b-buttons">
                <button type="button" aria-label={names[1]} disabled={busy} onClick={() => steps(1)}>
                  <ArrowLeft />
                </button>
                <button type="submit" className="b-main" disabled={busy || !consent || !open || !current || running || lines < 50}>
                  {t("შეკვეთის გაგზავნა", "Submit order", "Отправить заказ")}
                  {busy ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}
                </button>
              </div>
            </form>
          )}
          {err && (
            <p className="b-error" role="alert">
              {err}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

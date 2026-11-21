"use client";

import { Camera, Flashlight, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "code_93", "itf", "codabar", "qr_code", "data_matrix"];

/** Native BarcodeDetector where the browser has it (Android, macOS), otherwise ZXing (WebAssembly, self-hosted). */
async function createDetector(): Promise<Detector> {
  const w = window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } };
  if (w.BarcodeDetector) {
    try {
      const supported = (await w.BarcodeDetector.getSupportedFormats?.()) ?? [];
      const formats = FORMATS.filter((f) => supported.includes(f));
      if (formats.includes("ean_13")) return new w.BarcodeDetector({ formats });
    } catch {
      /* fall back to ZXing */
    }
  }
  const mod = await import("barcode-detector/ponyfill");
  mod.prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? "/vendor/zxing_reader.wasm" : prefix + path) },
  });
  return new mod.BarcodeDetector({ formats: FORMATS as never }) as unknown as Detector;
}

let audio: AudioContext | null = null;
export function beep(ok = true) {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = ok ? 1250 : 320;
    g.gain.value = 0.08;
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + (ok ? 0.09 : 0.22));
    navigator.vibrate?.(ok ? 50 : [80, 60, 80]);
  } catch {
    /* no sound */
  }
}

/**
 * Camera barcode scanner. Calls onDetect once per code (the same code again only after a pause),
 * so a box of identical items can be counted by scanning them one by one.
 */
export function BarcodeScanner({ onDetect, onClose, repeatAfterMs = 1500 }: { onDetect: (code: string) => void; onClose?: () => void; repeatAfterMs?: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "ready" | "error" | "insecure">("starting");
  const [torch, setTorch] = useState<boolean | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const onDetectRef = useRef(onDetect);
  onDetectRef.current = onDetect;

  useEffect(() => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setState("insecure");
      return;
    }
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    const last = { code: "", at: 0 };

    (async () => {
      try {
        const [s, detector] = await Promise.all([
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }),
          createDetector(),
        ]);
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const track = s.getVideoTracks()[0];
        trackRef.current = track;
        const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
        if (caps.torch) setTorch(false);
        const v = video.current!;
        v.srcObject = s;
        await v.play();
        setState("ready");

        const tick = async () => {
          if (stopped) return;
          if (v.readyState >= 2) {
            try {
              const found = await detector.detect(v);
              const code = found[0]?.rawValue?.trim();
              const now = Date.now();
              if (code && (code !== last.code || now - last.at > repeatAfterMs)) {
                last.code = code;
                last.at = now;
                onDetectRef.current(code);
              } else if (code) {
                last.at = now;
              }
            } catch {
              /* frame not ready */
            }
          }
          timer = window.setTimeout(tick, 180);
        };
        tick();
      } catch {
        if (!stopped) setState("error");
      }
    })();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [repeatAfterMs]);

  const toggleTorch = async () => {
    const t = trackRef.current;
    if (!t || torch === null) return;
    try {
      await t.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      /* not supported */
    }
  };

  return (
    <div className="relative overflow-hidden rounded-2xl bg-black">
      <video ref={video} playsInline muted className="aspect-[4/3] w-full object-cover sm:aspect-video" />
      {state === "ready" && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="relative h-[38%] w-[78%] rounded-2xl ring-[999px] ring-black/35">
            <span className="absolute inset-x-4 top-1/2 h-0.5 -translate-y-1/2 animate-pulse rounded bg-flame/90 shadow-[0_0_12px_rgba(240,127,44,0.9)]" />
            {["left-0 top-0 border-l-4 border-t-4 rounded-tl-2xl", "right-0 top-0 border-r-4 border-t-4 rounded-tr-2xl", "left-0 bottom-0 border-l-4 border-b-4 rounded-bl-2xl", "right-0 bottom-0 border-r-4 border-b-4 rounded-br-2xl"].map((c) => (
              <span key={c} className={`absolute size-7 border-white ${c}`} />
            ))}
          </div>
        </div>
      )}
      {state !== "ready" && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-[14px] text-white/85">
          {state === "starting" && (
            <span className="flex items-center gap-2">
              <Loader2 className="size-5 animate-spin" />
              კამერა ირთვება…
            </span>
          )}
          {state === "error" && (
            <span>
              <Camera className="mx-auto mb-2 size-7" />
              კამერა ვერ ჩაირთო. ნება დართე კამერაზე წვდომას ბრაუზერის პარამეტრებში, ან გამოიყენე USB სკანერი / ხელით შეყვანა.
            </span>
          )}
          {state === "insecure" && (
            <span>
              <Camera className="mx-auto mb-2 size-7" />
              კამერა მუშაობს მხოლოდ დაცულ მისამართზე (https — გაშვებულ საიტზე) ან localhost-ზე. ახლა გამოიყენე USB სკანერი ან შეიყვანე კოდი ხელით.
            </span>
          )}
        </div>
      )}
      <div className="absolute right-3 top-3 flex gap-2">
        {torch !== null && (
          <button type="button" onClick={toggleTorch} aria-label="ფანარი" className={`grid size-10 place-items-center rounded-full ${torch ? "bg-sun text-ink" : "bg-black/50 text-white"}`}>
            <Flashlight className="size-5" />
          </button>
        )}
        {onClose && (
          <button type="button" onClick={onClose} aria-label="კამერის დახურვა" className="grid size-10 place-items-center rounded-full bg-black/50 text-white">
            <X className="size-5" />
          </button>
        )}
      </div>
    </div>
  );
}

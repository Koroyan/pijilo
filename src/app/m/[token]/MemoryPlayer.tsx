"use client";
import { useEffect, useRef, useState } from "react";

const time = (s: number) => (Number.isFinite(s) ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") : "0:00");

/** Play button and the plaque's soundwave as the progress bar (tap or drag on it to seek). */
export function MemoryPlayer({ src, bars }: { src: string; bars: number[] }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);
  useEffect(() => {
    const a = audio.current!;
    const tick = () => setAt(a.currentTime);
    const meta = () => setLength(a.duration);
    const end = () => setPlaying(false);
    const play = () => setPlaying(true);
    a.addEventListener("timeupdate", tick);
    a.addEventListener("loadedmetadata", meta);
    a.addEventListener("ended", end);
    a.addEventListener("pause", end);
    a.addEventListener("play", play);
    return () => {
      a.removeEventListener("timeupdate", tick);
      a.removeEventListener("loadedmetadata", meta);
      a.removeEventListener("ended", end);
      a.removeEventListener("pause", end);
      a.removeEventListener("play", play);
    };
  }, []);
  const toggle = () => {
    const a = audio.current!;
    if (a.paused) void a.play();
    else a.pause();
  };
  const seek = (e: React.PointerEvent<HTMLDivElement>) => {
    const a = audio.current!;
    if (!length || (e.type === "pointermove" && !e.buttons)) return;
    const r = e.currentTarget.getBoundingClientRect();
    a.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * length;
  };
  const done = length ? at / length : 0;
  return (
    <div>
      <audio ref={audio} src={src} preload="metadata" />
      <div className="m-wave" onPointerDown={seek} onPointerMove={seek} role="presentation">
        {bars.map((v, i) => (
          <span key={i} className={i / bars.length < done ? "on" : ""} style={{ height: Math.max(3, v * 1.15) + "px" }} />
        ))}
      </div>
      <button type="button" className="m-play" onClick={toggle} aria-label={playing ? "პაუზა" : "მოსმენა"}>
        {playing ? (
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <rect x="6" y="4.5" width="4" height="15" rx="1.2" />
            <rect x="14" y="4.5" width="4" height="15" rx="1.2" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2Z" />
          </svg>
        )}
      </button>
      <p className="m-time">
        {time(at)} / {time(length)}
      </p>
    </div>
  );
}

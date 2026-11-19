"use client";

import { useEffect } from "react";

const COLORS = ["#3b6fe0", "#f6b62b", "#f07f2c", "#d89599", "#b0646b"];
const HEART =
  '<svg viewBox="0 0 24 22" width="100%" height="100%"><path fill="currentColor" d="M12 21.2C6.6 17.6 1 13.5 1 7.6 1 4 3.8 1.2 7.1 1.2c2.1 0 3.8 1.1 4.9 2.8 1.1-1.7 2.8-2.8 4.9-2.8C20.2 1.2 23 4 23 7.6c0 5.9-5.6 10-11 13.6Z"/></svg>';

/** A small burst of hearts in the brand colours. */
export function burstHearts(x: number, y: number) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let i = 0; i < 12; i++) {
    const el = document.createElement("span");
    const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.5;
    const dist = 40 + Math.random() * 46;
    el.className = "heart-particle";
    el.innerHTML = HEART;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.color = COLORS[i % COLORS.length];
    el.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    el.style.setProperty("--dy", `${Math.sin(angle) * dist - 24}px`);
    el.style.setProperty("--rot", `${(Math.random() - 0.5) * 70}deg`);
    el.style.setProperty("--s", `${0.6 + Math.random() * 0.7}`);
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 1000);
  }
}

/** Adds the heart burst to every element marked with data-burst (order buttons). */
export function Delight() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = (e.target as Element | null)?.closest?.("[data-burst]");
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const fromPointer = e.clientX !== 0 || e.clientY !== 0;
      burstHearts(fromPointer ? e.clientX : rect.left + rect.width / 2, fromPointer ? e.clientY : rect.top + rect.height / 2);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}

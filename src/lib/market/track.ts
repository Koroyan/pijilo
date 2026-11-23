/**
 * Anonymous demand counters for the shop owner (admin → Analytics): which products are opened and added to
 * the cart and what is searched. No cookies, no personal data; visitors with "Do Not Track" are not counted.
 */
export type TrackEvent =
  | { e: "view"; id: string }
  | { e: "cart"; id: string; n: number }
  | { e: "search"; q: string; n: number }
  | { e: "page"; p: "market" | "checkout" };

export function track(ev: TrackEvent) {
  if (typeof window === "undefined") return;
  try {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.doNotTrack === "1" || nav.globalPrivacyControl) return;
    const body = JSON.stringify(ev);
    if (nav.sendBeacon?.("/api/t", new Blob([body], { type: "text/plain" }))) return;
    void fetch("/api/t", { method: "POST", body, keepalive: true }).catch(() => {});
  } catch {
    /* never disturb the visitor */
  }
}

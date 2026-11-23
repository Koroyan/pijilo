"use client";

import { useEffect } from "react";
import { track, type TrackEvent } from "@/lib/market/track";

/** Counts one anonymous event when the page opens (product page, checkout) — see lib/market/track.ts. */
export function TrackView({ event }: { event: TrackEvent }) {
  const key = JSON.stringify(event);
  useEffect(() => {
    track(JSON.parse(key) as TrackEvent);
  }, [key]);
  return null;
}

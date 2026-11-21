"use client";

import { Printer } from "lucide-react";

export function PrintButton({ label = "ბეჭდვა" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="a-btn-ghost">
      <Printer className="size-4" />
      {label}
    </button>
  );
}

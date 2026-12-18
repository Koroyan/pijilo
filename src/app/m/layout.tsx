import type { Metadata, Viewport } from "next";
import { ignoreExtensionErrors } from "@/lib/dev/ignore-extension-errors";
import "../fonts.css";
import "./memory.css";

export const metadata: Metadata = {
  title: "PIJILO · ხმოვანი მოგონება",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const viewport: Viewport = { themeColor: "#14211d", width: "device-width", initialScale: 1, viewportFit: "cover" };

/** Separate root layout: the memory page behind a voice plaque's QR is a single private page, not part of the shop. */
export default function MemoryLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ka">
      {process.env.NODE_ENV === "development" && (
        <head>
          <script dangerouslySetInnerHTML={{ __html: ignoreExtensionErrors }} />
        </head>
      )}
      <body>{children}</body>
    </html>
  );
}

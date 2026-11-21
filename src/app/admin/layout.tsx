import type { Metadata, Viewport } from "next";
import { Manrope, Noto_Sans_Georgian } from "next/font/google";
import { ignoreExtensionErrors } from "@/lib/dev/ignore-extension-errors";
import "./admin.css";

const manrope = Manrope({ subsets: ["latin", "cyrillic"], variable: "--font-manrope", display: "swap" });
const georgian = Noto_Sans_Georgian({ subsets: ["georgian"], variable: "--font-noto-sans-georgian", display: "swap" });

export const metadata: Metadata = {
  title: { default: "ადმინი · PIJILO", template: "%s · PIJILO ადმინი" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1, viewportFit: "cover" };

/** Separate root layout: the admin panel shares nothing visual with the shop. */
export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ka" className={`${manrope.variable} ${georgian.variable}`}>
      {process.env.NODE_ENV === "development" && (
        <head>
          <script dangerouslySetInnerHTML={{ __html: ignoreExtensionErrors }} />
        </head>
      )}
      <body>{children}</body>
    </html>
  );
}

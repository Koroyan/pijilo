import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getDictionary } from "@/i18n";
import { defaultLocale, isLocale, locales } from "@/i18n/config";
import { findPublicFile } from "@/lib/images";
import { brandLogos } from "@/config/images";
import { stripAccent } from "@/components/Accent";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "PIJILO";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

const font = (pkg: string, file: string) => readFile(path.join(process.cwd(), "node_modules", "@fontsource", pkg, "files", file));

export default async function OpengraphImage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  const locale = isLocale(raw) ? raw : defaultLocale;
  const t = getDictionary(locale);

  const logoPath = brandLogos.full.map(findPublicFile).find(Boolean);
  const logo = logoPath
    ? `data:image/png;base64,${(await readFile(path.join(process.cwd(), "public", logoPath))).toString("base64")}`
    : null;

  const [latin, cyrillic, georgian] = await Promise.all([
    font("cormorant-garamond", "cormorant-garamond-latin-600-normal.woff"),
    font("cormorant-garamond", "cormorant-garamond-cyrillic-600-normal.woff"),
    font("noto-serif-georgian", "noto-serif-georgian-georgian-600-normal.woff"),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          background: "linear-gradient(135deg, #FFF9F5 0%, #FFF2E9 55%, #F7DDDA 100%)",
          padding: "0 80px",
          fontFamily: locale === "ka" ? "Georgian, Latin" : locale === "ru" ? "Cyrillic, Latin" : "Latin",
          color: "#392F2C",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", flex: 1, paddingRight: 40 }}>
          <div style={{ fontSize: 26, color: "#704D43", letterSpacing: 1 }}>{t.hero.eyebrow}</div>
          <div style={{ fontSize: locale === "ka" ? 64 : 82, lineHeight: 1.08, marginTop: 24 }}>{stripAccent(t.hero.title)}</div>
          <div style={{ display: "flex", alignItems: "center", marginTop: 36, fontSize: 32, color: "#B0646B" }}>
            {t.brand.slogan}
            <div style={{ display: "flex", marginLeft: 16, gap: 8 }}>
              {["#3B6FE0", "#F6B62B", "#F07F2C"].map((c) => (
                <div key={c} style={{ width: 16, height: 16, borderRadius: 999, background: c }} />
              ))}
            </div>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 430,
            height: 500,
            borderRadius: "215px 215px 36px 36px",
            background: "#FFFDFB",
            boxShadow: "0 30px 60px -30px rgba(112,77,67,.4)",
          }}
        >
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} width={360} height={350} style={{ objectFit: "contain" }} alt="" />
          ) : (
            <div style={{ fontSize: 72, letterSpacing: 12 }}>PIJILO</div>
          )}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Latin", data: latin, weight: 600, style: "normal" },
        { name: "Cyrillic", data: cyrillic, weight: 600, style: "normal" },
        { name: "Georgian", data: georgian, weight: 600, style: "normal" },
      ],
    },
  );
}

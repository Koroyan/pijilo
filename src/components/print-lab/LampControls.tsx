import { Box, Eye, Grid2x2, Lightbulb, Projector, Shirt, SunMedium } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { T } from "./shared";

type Mode = "hero" | "wall" | "projector";
export type LampView = "wall" | "panel" | "3d";

type ModesProps = { t: T; admin: boolean; locale: Locale; mode: Mode; busy?: boolean; switchMode?: () => void };
export function LampModes({ t, admin, locale, mode, busy, switchMode }: ModesProps) {
  const base = "/" + locale + "/custom-3d/shadow-lamp";
  const choices = [
    ["hero", Shirt, t("სილუეტი", "Silhouette", "Силуэт")],
    ["wall", SunMedium, t("კედლის სანათი", "Wall lamp", "На стене")],
    ["projector", Projector, t("პროექტორი", "Projector", "Проектор")],
  ] as const;
  return <nav className="sl-modes" aria-label={t("სანათის ტიპი", "Lamp type", "Тип светильника")}>
    {choices.map(([id, Icon, label]) => {
      const content = <><Icon size={20} aria-hidden />{label}</>;
      if (id === mode || (id !== "hero" && switchMode)) {
        return <button key={id} type="button" aria-pressed={mode === id} disabled={busy}
          onClick={mode === id ? undefined : switchMode}>{content}</button>;
      }
      return <a key={id} href={base + (id === "hero" ? "" : "?mode=" + id)}>{content}</a>;
    })}
  </nav>;
}

export function LampViews({ t, admin, view, change, single }: {
  t: T; admin: boolean; view: LampView; change: (view: LampView) => void; single?: boolean;
}) {
  return <div className="sl-tabs" role="group" aria-label={t("ხედი", "Preview", "Просмотр")}>
    <button type="button" aria-pressed={view === "wall"} onClick={() => change("wall")}>
      <Lightbulb size={16} />{t("ჩრდილი კედელზე", "Wall shadow", "Тень на стене")}
    </button>
    {admin && <button type="button" aria-pressed={view === "panel"} onClick={() => change("panel")}>
      <Grid2x2 size={16} />{single ? t("პანელი", "Panel", "Панель") : t("4 პანელი", "4 panels", "4 панели")}
    </button>}
    <button type="button" aria-pressed={view === "3d"} onClick={() => change("3d")}>
      <Box size={16} />{t("სანათი 3D-ში", "Lamp in 3D", "Светильник в 3D")}
    </button>
  </div>;
}

export function LampPreviewLink({ t, show }: { t: T; show: () => void }) {
  return <button type="button" className="sl-preview-link" onClick={show}>
    <Eye size={17} />{t("ნახე შედეგი", "View preview", "Посмотреть результат")}
  </button>;
}

export const paletteNames = (t: T) => ({
  sunset: t("დაისი", "Sunset", "Закат"),
  studio: t("სტუდია", "Studio", "Студия"),
  berry: t("კენკრა", "Berry", "Ягоды"),
  ocean: t("ოკეანე", "Ocean", "Океан"),
});

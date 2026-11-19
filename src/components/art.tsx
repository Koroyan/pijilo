import type { SVGProps } from "react";

type ArtProps = SVGProps<SVGSVGElement>;

/**
 * Delicate line-art figurine. Used for placeholders and the size guide —
 * an illustration, never presented as a real PIJILO product.
 */
export function FigurineArt({ variant = "single", ...props }: ArtProps & { variant?: "single" | "pair" }) {
  if (variant === "pair") {
    return (
      <svg viewBox="0 0 200 200" fill="none" aria-hidden="true" {...props}>
        <g transform="translate(-6 6) scale(.94)">
          <FigurinePaths hair="long" />
        </g>
        <g transform="translate(86 0)">
          <FigurinePaths hair="short" />
        </g>
        <path d="M95 92c-3-4-9-2-8 3 1 4 8 7 8 7s7-3 8-7c1-5-5-7-8-3Z" fill="currentColor" opacity=".5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 200" fill="none" aria-hidden="true" {...props}>
      <FigurinePaths hair="long" />
    </svg>
  );
}

function FigurinePaths({ hair }: { hair: "long" | "short" }) {
  return (
    <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {/* plinth */}
      <path d="M22 182c0-5 17-9 38-9s38 4 38 9-17 9-38 9-38-4-38-9Z" fill="currentColor" fillOpacity=".08" />
      <path d="M22 182v5c0 5 17 9 38 9s38-4 38-9v-5" />
      {/* body */}
      <path d="M41 120c2-12 10-17 19-17s17 5 19 17l6 50c-8 4-17 5-25 5s-17-1-25-5l6-50Z" fill="currentColor" fillOpacity=".1" />
      <path d="M43 128c-6 6-9 16-8 26M77 128c6 6 9 16 8 26" />
      <path d="M52 175v-8M68 175v-8" />
      {/* head */}
      <circle cx="60" cy="66" r="31" fill="var(--color-paper, #fff)" />
      {hair === "long" ? (
        <path
          d="M29 70c-3-24 11-40 31-40s34 14 32 38c-6-10-15-16-26-17-6 7-18 11-29 10-3 3-6 6-8 9Zm0 0c-2 18 1 32 8 42m55-44c2 18-1 32-8 42"
          fill="currentColor"
          fillOpacity=".16"
        />
      ) : (
        <path d="M30 64c0-21 13-33 30-33s31 11 30 31c-7-9-17-13-28-12-9 6-20 8-32 14Z" fill="currentColor" fillOpacity=".16" />
      )}
      {/* face */}
      <path d="M49 70v2M71 70v2" strokeWidth="2.6" />
      <path d="M55 81c3 2.5 7 2.5 10 0" />
      <circle cx="44" cy="80" r="3.5" fill="#D89599" fillOpacity=".35" stroke="none" />
      <circle cx="76" cy="80" r="3.5" fill="#D89599" fillOpacity=".35" stroke="none" />
    </g>
  );
}

export function Sparkle(props: ArtProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M12 0c.6 6.4 2.6 9.9 12 12-9.4 2.1-11.4 5.6-12 12-.6-6.4-2.6-9.9-12-12C9.4 9.9 11.4 6.4 12 0Z" />
    </svg>
  );
}

export function Heart(props: ArtProps) {
  return (
    <svg viewBox="0 0 24 22" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M12 21.2C6.6 17.6 1 13.5 1 7.6 1 4 3.8 1.2 7.1 1.2c2.1 0 3.8 1.1 4.9 2.8 1.1-1.7 2.8-2.8 4.9-2.8C20.2 1.2 23 4 23 7.6c0 5.9-5.6 10-11 13.6Z" />
    </svg>
  );
}

/** The three hearts from the PIJILO bio — blue, sun and orange, like the logo lettering. */
export function TriHearts({ className = "", size = "size-2.5" }: { className?: string; size?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex items-center gap-1 ${className}`}>
      <Heart className={`${size} text-pj-blue`} />
      <Heart className={`${size} text-pj-sun`} />
      <Heart className={`${size} text-pj-orange`} />
    </span>
  );
}

export function HeartLine(props: ArtProps) {
  return (
    <svg viewBox="0 0 40 36" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true" {...props}>
      <path d="M20 33C11 27 3 20.5 3 11.5 3 6.3 7 2.5 11.7 2.5c3.5 0 6.4 2 8.3 5 1.9-3 4.8-5 8.3-5C33 2.5 37 6.3 37 11.5 37 20.5 29 27 20 33Z" />
      <path d="M9 10.5c.6-2.4 2.2-3.8 4.4-4.2" opacity=".6" />
    </svg>
  );
}

/** Hand-drawn curved arrow. Uses pathLength so it can be "drawn" with .intro-draw. */
export function CurlyArrow({ drawClass = "", ...props }: ArtProps & { drawClass?: string }) {
  return (
    <svg viewBox="0 0 120 70" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path pathLength={1} className={drawClass} d="M4 52c18 10 40 10 54-4 10-10 6-24-4-22-12 3-6 22 10 26 18 4 36-6 48-24" />
      <path pathLength={1} className={drawClass} d="M104 22l9 5-1 10" />
    </svg>
  );
}

export function Squiggle(props: ArtProps) {
  return (
    <svg viewBox="0 0 120 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true" {...props}>
      <path d="M2 6c8-6 14-6 20 0s12 6 20 0 14-6 20 0 12 6 20 0 14-6 20 0 10 5 16 2" />
    </svg>
  );
}

/* ───────── Step illustrations (How it works) ───────── */

export function StepPhoto(props: ArtProps) {
  return (
    <svg viewBox="0 0 96 96" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <g transform="rotate(-8 48 48)">
        <rect x="22" y="18" width="50" height="60" rx="3" fill="var(--color-paper)" />
        <rect x="27" y="23" width="40" height="38" rx="1.5" fill="var(--color-blush)" />
        <circle cx="47" cy="37" r="7" fill="var(--color-paper)" />
        <path d="M34 61c1.5-8 6.6-12 13-12s11.5 4 13 12" fill="var(--color-paper)" />
      </g>
      <path d="M70 18c-2-3-7-1.5-6 2 .7 3 6 5.2 6 5.2s5.3-2.2 6-5.2c1-3.5-4-5-6-2Z" fill="var(--color-rose)" stroke="none" />
      <path d="M78 64l8-6m-6 12 9-1" opacity=".6" />
    </svg>
  );
}

export function StepDetails(props: ArtProps) {
  return (
    <svg viewBox="0 0 96 96" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M16 26c0-5 4-9 9-9h34c5 0 9 4 9 9v18c0 5-4 9-9 9H36l-11 9v-9c-5 0-9-4-9-9V26Z" fill="var(--color-paper)" />
      <circle cx="30" cy="35" r="5" fill="var(--color-blush)" />
      <circle cx="42" cy="35" r="5" fill="var(--color-apricot)" />
      <circle cx="54" cy="35" r="5" fill="var(--color-rose)" />
      <path d="M50 58h22c4 0 7 3 7 7v10c0 4-3 7-7 7h-2v6l-8-6H50c-4 0-7-3-7-7V65c0-4 3-7 7-7Z" fill="var(--color-blush)" />
      <path d="M52 68h18M52 74h11" />
    </svg>
  );
}

export function StepGift(props: ArtProps) {
  return (
    <svg viewBox="0 0 96 96" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <rect x="20" y="42" width="56" height="38" rx="3" fill="var(--color-blush)" />
      <rect x="16" y="32" width="64" height="12" rx="3" fill="var(--color-paper)" />
      <path d="M48 32v48" stroke="var(--color-rose-deep)" strokeWidth="3" />
      <path d="M48 31c-6-10-18-12-18-4 0 5 10 5 18 4Zm0 0c6-10 18-12 18-4 0 5-10 5-18 4Z" fill="var(--color-paper)" />
      <path d="M78 16l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5 1.5-4Z" fill="currentColor" stroke="none" />
      <path d="M16 18l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1 1-2.6Z" fill="currentColor" stroke="none" opacity=".6" />
    </svg>
  );
}

/* ───────── Delivery icons ───────── */

export function IconPin(props: ArtProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M16 29s9-8.2 9-15.5a9 9 0 0 0-18 0C7 20.8 16 29 16 29Z" fill="var(--color-blush)" />
      <path d="M16 16.6c-2.4-1.7-4-3-4-4.6 0-1.2.9-2.1 2-2.1.8 0 1.5.4 2 1.1.5-.7 1.2-1.1 2-1.1 1.1 0 2 .9 2 2.1 0 1.6-1.6 2.9-4 4.6Z" fill="var(--color-rose-deep)" stroke="none" />
    </svg>
  );
}

export function IconMap(props: ArtProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M4 8.5 11 6l10 3 7-2.5v17L21 26l-10-3-7 2.5v-17Z" fill="var(--color-blush)" />
      <path d="M11 6v17M21 9v17" opacity=".6" />
      <path d="M14 15.5c1.6 1.8 3.6 2.3 5 1" strokeDasharray="1.5 2" />
    </svg>
  );
}

export function IconGlobe(props: ArtProps) {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <circle cx="16" cy="16" r="12" fill="var(--color-blush)" />
      <path d="M4 16h24M16 4c3.2 3.4 4.8 7.4 4.8 12S19.2 24.6 16 28c-3.2-3.4-4.8-7.4-4.8-12S12.8 7.4 16 4Z" opacity=".7" />
      <path d="m24 4 .9 2.2L27 7l-2.1.8L24 10l-.9-2.2L21 7l2.1-.8L24 4Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/* ───────── Platform icons ───────── */

export function FacebookIcon(props: ArtProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M9.1 23.7v-8H6.6V12h2.5v-1.6c0-4.1 1.8-6 5.9-6 .8 0 2.1.2 2.6.3v3.3h-1.4c-2 0-2.7.8-2.7 2.7V12h3.9l-.7 3.7h-3.2V24C19.4 23.2 24 18.2 24 12c0-6.6-5.4-12-12-12S0 5.4 0 12c0 5.6 3.9 10.4 9.1 11.7Z" />
    </svg>
  );
}

export function InstagramIcon(props: ArtProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true" {...props}>
      <rect x="2.6" y="2.6" width="18.8" height="18.8" rx="5.4" />
      <circle cx="12" cy="12" r="4.4" />
      <circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TikTokIcon(props: ArtProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07Z" />
    </svg>
  );
}

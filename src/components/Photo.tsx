import Image from "next/image";
import { ImagePlus } from "lucide-react";
import type { ResolvedImage } from "@/lib/images";
import { FigurineArt } from "./art";

type PhotoProps = {
  image: ResolvedImage;
  sizes: string;
  /** Text on the placeholder, e.g. "Photo slot". */
  placeholderLabel: string;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
  art?: "single" | "pair";
  tone?: "blush" | "cream" | "apricot";
};

const tones = {
  blush: "from-[#fbe6e2] via-[#f7dcd8] to-[#f1cfc8]",
  cream: "from-[#fff6ef] via-[#fbebe0] to-[#f5dccf]",
  apricot: "from-[#fbe7dc] via-[#f3d3c3] to-[#ebc0ad]",
};

/**
 * Renders a real photo when the file exists in /public,
 * otherwise an elegant, clearly labelled placeholder that shows where to put the file.
 * The parent decides the size (use an aspect-ratio or fixed height).
 */
export function Photo({
  image,
  sizes,
  placeholderLabel,
  priority,
  className = "",
  imgClassName = "",
  art = "single",
  tone = "blush",
}: PhotoProps) {
  if (image.src) {
    return (
      <div className={`relative overflow-hidden ${className}`}>
        <Image
          src={image.src}
          alt={image.alt}
          fill
          sizes={sizes}
          priority={priority}
          className={`object-cover ${imgClassName}`}
        />
      </div>
    );
  }

  // The "put a photo here" label with the file path is for the owner only (npm run dev); visitors see the drawing.
  const dev = process.env.NODE_ENV === "development";
  return (
    <div
      role="img"
      aria-label={dev ? `${placeholderLabel}: ${image.alt}` : image.alt}
      className={`grain relative overflow-hidden bg-gradient-to-br ${tones[tone]} ${className}`}
    >
      <div className="absolute inset-0 grid place-items-center">
        <FigurineArt variant={art} className={`${art === "pair" ? "w-[62%]" : "w-[34%]"} max-w-56 text-cocoa/45`} />
      </div>
      {dev && (
        <div className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-full bg-paper/75 px-3 py-1.5 text-[10px] leading-tight text-cocoa backdrop-blur-sm sm:text-[11px]">
          <ImagePlus className="size-3.5 shrink-0 opacity-70" strokeWidth={1.6} />
          <span className="min-w-0 shrink truncate font-semibold">{placeholderLabel}</span>
          <span className="min-w-0 truncate font-mono opacity-60">/{image.slot}</span>
        </div>
      )}
    </div>
  );
}

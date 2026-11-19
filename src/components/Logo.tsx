/** The PIJILO wordmark: clean vector lettering in the brand colours (/public/brand/wordmark.svg). */
export function Logo({ className = "h-5 sm:h-6" }: { className?: string }) {
  return (
    // Plain <img>: a tiny static SVG needs no image optimisation; width/height reserve its space.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/wordmark.svg"
      alt="PIJILO"
      width={356}
      height={104}
      decoding="async"
      className={`w-auto select-none ${className}`}
    />
  );
}

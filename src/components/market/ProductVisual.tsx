import {
  BookOpen,
  Boxes,
  Droplets,
  FlaskConical,
  Mountain,
  Package,
  Paintbrush,
  PaintBucket,
  Palette,
  Shapes,
  SprayCan,
  Trees,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { lines } from "@/config/market-taxonomy";
import type { MarketProduct } from "@/lib/market/catalog";
import { lineMedia, mediaUrl, type LineMedia } from "@/lib/market/media";

const ICONS: Record<string, LucideIcon> = {
  brushes: Paintbrush,
  tools: Wrench,
  accessories: Package,
  "wet-palette": Palette,
  airbrush: SprayCan,
  books: BookOpen,
  scenics: Mountain,
  scenery: Trees,
  stencils: Shapes,
  "artist-mediums": FlaskConical,
  "auxiliary-fa": FlaskConical,
  auxiliary: FlaskConical,
  gesso: PaintBucket,
  "artist-textures": PaintBucket,
  "artist-varnish": Droplets,
  varnish: Droplets,
  "diorama-fx": Mountain,
};

function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, "0")).join("")}`;
}

/** How a product is shown — exported so pages can label it honestly. */
export function visualKind(product: MarketProduct): "photo" | "swatch" | "catalog" | "palette" | "drawn" | "example" | "icon" {
  if (product.image || (product.photo && product.realPhoto)) return "photo";
  if (product.color && lineMedia(product.line)?.bottleMono) return "swatch";
  if (product.photo) return "catalog";
  if (product.palette && product.palette.length >= 3) return "palette";
  if (product.color && product.shape !== "icon") return "drawn";
  if (product.example) return "example";
  return "icon";
}

const chipShadow = "inset 0 -4px 8px rgb(0 0 0 / 0.16), inset 0 3px 6px rgb(255 255 255 / 0.22)";

/** The product's exact color as a CSS background (metallics get a sheen). */
export const colorFill = (p: MarketProduct) =>
  p.color ? (p.family === "metallic" ? metallicFill(p.color) : p.color) : undefined;

/** Swatch shown as the range's bottle in the product's own color (not next to a separate color circle). */
export const isTinted = (p: MarketProduct) => {
  const m = lineMedia(p.line);
  return visualKind(p) === "swatch" && Boolean(m?.paint) && (m?.paintArea ?? 0) >= 0.06;
};

/** Readable text on top of the color. */
export function inkOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150 ? "#141414" : "#ffffff";
}

const metallicFill = (c: string) =>
  `linear-gradient(135deg, ${shade(c, 0.6)} 0%, ${shade(c, -0.3)} 42%, ${shade(c, 0.45)} 58%, ${shade(c, -0.45)} 100%)`;

/**
 * Product image, best first:
 *  1. the product's own real photo,
 *  2. its exact catalog color as a swatch + the range's real (black & white) example bottle,
 *  3. a catalog photo of the product / set,
 *  4. a set's exact colors (catalog set panel) + the example bottle,
 *  5. a drawn container in the exact color,
 *  6. an example picture (same item in another size, the range's real bottle or cover), or a category icon.
 */
export function ProductVisual({ product, size = "card" }: { product: MarketProduct; size?: "card" | "large" | "thumb" }) {
  const accent = lines[product.line]?.accent ?? "#704d43";
  const kind = visualKind(product);
  const eager = size === "large";

  if (kind === "photo" || kind === "catalog") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={product.image ?? `/market/img/${product.photo}`}
        alt={product.name}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className="size-full object-contain mix-blend-multiply"
      />
    );
  }

  if (kind === "swatch" && product.color) {
    const media = lineMedia(product.line)!;
    const metallic = product.family === "metallic";
    const bottle = (className: string) =>
      media.paint && media.ratio ? (
        <TintedBottle media={media} color={product.color!} eager={eager} className={className} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaUrl(media.bottleMono!)} alt="" loading={eager ? "eager" : "lazy"} decoding="async" className={`object-contain object-bottom ${className}`} />
      );
    if (isTinted(product)) {
      // The range's real bottle, its paint in this product's exact color.
      return (
        <div className="grid size-full place-items-center" role="img" aria-label={product.name}>
          {bottle("h-full max-w-full drop-shadow-[0_14px_16px_rgb(0_0_0/0.28)]")}
        </div>
      );
    }
    // Tubes & grey bottles (the paint barely shows): the exact color as a big swatch beside the bottle.
    return (
      <div className="relative size-full" role="img" aria-label={product.name}>
        <span
          aria-hidden
          className="absolute left-[3%] top-1/2 aspect-square w-[66%] -translate-y-1/2 rounded-full ring-1 ring-black/10"
          style={{
            background: metallic ? metallicFill(product.color) : product.color,
            boxShadow:
              "inset 0 -14px 28px rgb(0 0 0 / 0.16), inset 0 10px 22px rgb(255 255 255 / 0.22), 0 18px 32px -18px rgb(0 0 0 / 0.45)",
          }}
        />
        <div className="absolute bottom-[2%] right-[2%] flex h-[90%] max-w-[52%] items-end justify-end">
          {bottle("h-full w-auto max-w-full drop-shadow-[0_12px_14px_rgb(0_0_0/0.28)]")}
        </div>
      </div>
    );
  }

  if (kind === "palette" && product.palette) {
    // A set: its exact colors (from the catalog's set panel) next to the range's example bottle.
    const chips = product.palette.slice(0, 36);
    const cols = chips.length <= 4 ? 2 : chips.length <= 9 ? 3 : chips.length <= 16 ? 4 : chips.length <= 25 ? 5 : 6;
    const bottle = lineMedia(product.line)?.bottleMono;
    return (
      <div className="relative size-full" role="img" aria-label={product.name}>
        <div
          aria-hidden
          className={`absolute top-1/2 grid -translate-y-1/2 ${size === "thumb" ? "gap-px" : size === "large" ? "gap-2.5" : "gap-1.5"} ${
            bottle ? "left-[4%] w-[60%]" : "left-1/2 w-[76%] -translate-x-1/2"
          }`}
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {chips.map((c, i) => (
            <span key={i} className="aspect-square rounded-full ring-1 ring-black/10" style={{ background: c, boxShadow: chipShadow }} />
          ))}
        </div>
        {bottle && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mediaUrl(bottle)}
            alt=""
            loading={eager ? "eager" : "lazy"}
            decoding="async"
            className="absolute bottom-[2%] right-[2%] h-[86%] w-auto max-w-[36%] object-contain object-bottom drop-shadow-[0_12px_14px_rgb(0_0_0/0.28)]"
          />
        )}
      </div>
    );
  }

  if (kind === "drawn" && product.color) {
    return <PaintContainer product={product} color={product.color} large={size === "large"} />;
  }

  if (kind === "example" && product.example) {
    // No picture of its own: the same item in another size, the range's real bottle or its brochure cover.
    const cover = product.example.startsWith("lines/cover-");
    const bottle = !cover && product.example.startsWith("lines/");
    return (
      <div className="grid size-full place-items-center" role="img" aria-label={product.name}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/market/${product.example}`}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          className={
            cover
              ? "h-[92%] w-auto max-w-full rounded-md object-contain shadow-lift ring-1 ring-black/10"
              : bottle
                ? "h-[92%] w-auto max-w-full object-contain drop-shadow-[0_12px_14px_rgb(0_0_0/0.28)]"
                : "size-full object-contain mix-blend-multiply"
          }
        />
      </div>
    );
  }

  const Icon = ICONS[product.line] ?? (/(set|case)/i.test(`${product.range} ${product.name}`) ? Boxes : Package);
  return (
    <div className="grid size-full place-items-center" role="img" aria-label={product.name}>
      <span
        className={`grid place-items-center rounded-full ${size === "thumb" ? "size-9" : size === "large" ? "size-36" : "size-20"}`}
        style={{ background: `${accent}14`, color: accent }}
      >
        <Icon className={size === "thumb" ? "size-4" : size === "large" ? "size-14" : "size-8"} strokeWidth={1.4} />
      </span>
    </div>
  );
}

function PaintContainer({ product, color, large }: { product: MarketProduct; color: string; large: boolean }) {
  const metallic = product.family === "metallic";
  const id = `g${product.id.replace(/[^a-z0-9]/gi, "")}`;
  const fill = metallic ? `url(#${id})` : color;
  const label = product.ref;

  const defs = (
    <defs>
      <linearGradient id={id} x1="0" x2="1" y1="0" y2="1">
        <stop offset="0" stopColor={shade(color, 0.55)} />
        <stop offset="0.45" stopColor={shade(color, -0.35)} />
        <stop offset="0.6" stopColor={shade(color, 0.4)} />
        <stop offset="1" stopColor={shade(color, -0.45)} />
      </linearGradient>
      <linearGradient id={`${id}s`} x1="0" x2="1">
        <stop offset="0" stopColor="#fff" stopOpacity="0.38" />
        <stop offset="0.35" stopColor="#fff" stopOpacity="0" />
        <stop offset="0.85" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.18" />
      </linearGradient>
    </defs>
  );

  if (product.shape === "tube") {
    return (
      <svg viewBox="0 0 120 160" className={`h-full ${large ? "max-h-[420px]" : ""}`} role="img" aria-label={product.name}>
        {defs}
        <ellipse cx="60" cy="152" rx="26" ry="4" fill="#000" opacity="0.08" />
        <rect x="47" y="10" width="26" height="20" rx="3" fill="#2b2826" />
        <rect x="52" y="30" width="16" height="8" fill="#3a3633" />
        <path d="M34 40 Q34 36 38 36 H82 Q86 36 86 40 L92 140 H28 Z" fill="#eceae6" />
        <path d="M36 52 H84 L88 118 H32 Z" fill={fill} />
        <path d="M34 40 Q34 36 38 36 H82 Q86 36 86 40 L92 140 H28 Z" fill={`url(#${id}s)`} />
        <rect x="26" y="138" width="68" height="8" rx="2" fill="#d9d6d1" />
        <text x="60" y="132" textAnchor="middle" fontSize="8.5" fontFamily="ui-sans-serif, system-ui" fontWeight="700" fill="#5b524c">
          {label}
        </text>
      </svg>
    );
  }

  if (product.shape === "jar") {
    return (
      <svg viewBox="0 0 120 160" className={`h-full ${large ? "max-h-[420px]" : ""}`} role="img" aria-label={product.name}>
        {defs}
        <ellipse cx="60" cy="150" rx="40" ry="5" fill="#000" opacity="0.08" />
        <rect x="22" y="40" width="76" height="22" rx="5" fill="#2b2826" />
        <rect x="24" y="60" width="72" height="88" rx="10" fill={fill} />
        <rect x="24" y="60" width="72" height="88" rx="10" fill={`url(#${id}s)`} />
        <rect x="24" y="88" width="72" height="30" fill="#fbfaf8" />
        <text x="60" y="107" textAnchor="middle" fontSize="10" fontFamily="ui-sans-serif, system-ui" fontWeight="700" fill="#5b524c">
          {label}
        </text>
      </svg>
    );
  }

  // Dropper bottle (Model Color, Model Air, Game Color …)
  return (
    <svg viewBox="0 0 120 160" className={`h-full ${large ? "max-h-[420px]" : ""}`} role="img" aria-label={product.name}>
      {defs}
      <ellipse cx="60" cy="152" rx="30" ry="4.5" fill="#000" opacity="0.08" />
      <path d="M56 6 h8 l3 22 h-14 z" fill="#2b2826" />
      <rect x="44" y="28" width="32" height="26" rx="4" fill="#2b2826" />
      <rect x="46" y="31" width="5" height="20" rx="2" fill="#fff" opacity="0.12" />
      <rect x="32" y="54" width="56" height="94" rx="12" fill={fill} />
      <rect x="32" y="54" width="56" height="94" rx="12" fill={`url(#${id}s)`} />
      <rect x="32" y="92" width="56" height="34" fill="#fbfaf8" />
      <rect x="40" y="99" width="40" height="3" rx="1.5" fill={color} opacity="0.9" />
      <text x="60" y="116" textAnchor="middle" fontSize="10" fontFamily="ui-sans-serif, system-ui" fontWeight="700" fill="#5b524c">
        {label}
      </text>
    </svg>
  );
}

/**
 * The range's black & white bottle with its paint area (alpha of the paint map) filled with `color`;
 * the map's grey, blended "hard-light", puts the photo's own light and shadow back on top.
 */
function TintedBottle({ media, color, eager, className }: { media: LineMedia; color: string; eager: boolean; className: string }) {
  const paint = `url(${mediaUrl(media.paint!)})`;
  return (
    <span className={`relative isolate block ${className}`} style={{ aspectRatio: media.ratio }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={mediaUrl(media.bottleMono!)} alt="" loading={eager ? "eager" : "lazy"} decoding="async" className="absolute inset-0 size-full" />
      <span
        aria-hidden
        className="absolute inset-0"
        style={{ background: color, WebkitMaskImage: paint, maskImage: paint, WebkitMaskSize: "100% 100%", maskSize: "100% 100%" }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={mediaUrl(media.paint!)}
        alt=""
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className="absolute inset-0 size-full mix-blend-hard-light"
      />
    </span>
  );
}

/**
 * Text → flat outlines in millimetres for the Maker products, from the site's own font files (public/fonts/maker).
 * The caller passes the parsed opentype fonts, so this pure module runs in the browser preview and in the
 * server's print-file process alike. Every character takes the first font of its family that has it.
 */
import type { Font, PathCommand } from "opentype.js";

export type Vec2 = [number, number];
export type FontKey = "sans" | "serif" | "script";
export type FontSet = Record<FontKey, Font[]>;
export const fontKeys: FontKey[] = ["sans", "serif", "script"];

/** Files in public/fonts/maker per family, in fallback order (Georgian first; Latin and Cyrillic after). */
export const fontFiles: Record<FontKey, string[]> = {
  sans: ["sans-georgian-700.woff", "sans-latin-800.woff", "sans-cyrillic-800.woff"],
  serif: ["serif-georgian-700.woff", "serif-latin-700.woff", "sans-cyrillic-800.woff"],
  script: ["script-latin-700.woff", "script-cyrillic-700.woff", "serif-georgian-700.woff"],
};
export const allFontFiles = [...new Set(Object.values(fontFiles).flat())];

/** Mkhedruli → Mtavruli (Georgian capitals, all of one height). Other characters are kept. */
export function toMtavruli(s: string) {
  return Array.from(s, (c) => {
    const n = c.codePointAt(0)!;
    return (n >= 0x10d0 && n <= 0x10fa) || (n >= 0x10fd && n <= 0x10ff) ? String.fromCodePoint(n + 0x0bc0) : c;
  }).join("");
}

/** Letters, digits, spaces and a little punctuation: what the fonts carry and what prints cleanly. */
export const textPattern = /^[\p{L}\p{N} .,!?'’"&+\-–:;()/№#*]*$/u;
export const cleanText = (s: unknown, max: number) => {
  if (typeof s !== "string") return null;
  const v = s.replace(/\s+/g, " ").trim();
  return v.length <= max && textPattern.test(v) ? v : null;
};

export type Glyph = { char: string; contours: Vec2[][]; x0: number; x1: number };

function fontFor(fonts: Font[], char: string) {
  return fonts.find((f) => f.charToGlyphIndex(char) > 0);
}

/**
 * One line of text, baseline at y = 0, starting at x = 0. `size` is the em size in mm. Curves are flattened into
 * short segments. Throws "glyph" for a character no font of the family has.
 */
export function lineGlyphs(fonts: Font[], text: string, size: number, tracking = 0): { glyphs: Glyph[]; width: number } {
  const glyphs: Glyph[] = [];
  const steps = Math.max(6, Math.min(16, Math.round(size / 3)));
  let x = 0;
  let previous: { font: Font; glyph: ReturnType<Font["charToGlyph"]> } | null = null;
  for (const char of text) {
    if (char === " ") {
      const f = fonts[0];
      x += (f.charToGlyph(" ").advanceWidth ?? f.unitsPerEm * 0.26) * (size / f.unitsPerEm) + tracking;
      previous = null;
      continue;
    }
    const font = fontFor(fonts, char);
    if (!font) throw Error("glyph");
    const glyph = font.charToGlyph(char);
    if (previous && previous.font === font) x += (font.getKerningValue(previous.glyph, glyph) * size) / font.unitsPerEm;
    const contours: Vec2[][] = [];
    let line: Vec2[] = [];
    const commands: PathCommand[] = glyph.getPath(x, 0, size).commands;
    for (const c of commands) {
      if (c.type === "M") {
        line = [[c.x, -c.y]];
        contours.push(line);
      } else if (c.type === "L") line.push([c.x, -c.y]);
      else if (c.type === "Q" || c.type === "C") {
        const [u, v] = line.at(-1) ?? [c.x, -c.y];
        for (let k = 1; k <= steps; k++) {
          const t = k / steps,
            a = 1 - t;
          line.push(
            c.type === "Q"
              ? [a * a * u + 2 * a * t * c.x1 + t * t * c.x, a * a * v - 2 * a * t * c.y1 - t * t * c.y]
              : [
                  a ** 3 * u + 3 * a * a * t * c.x1 + 3 * a * t * t * c.x2 + t ** 3 * c.x,
                  a ** 3 * v - 3 * a * a * t * c.y1 - 3 * a * t * t * c.y2 - t ** 3 * c.y,
                ],
          );
        }
      }
    }
    const advance = ((glyph.advanceWidth ?? font.unitsPerEm * 0.6) * size) / font.unitsPerEm;
    glyphs.push({ char, contours: contours.filter((c) => c.length > 2), x0: x, x1: x + advance });
    x += advance + tracking;
    previous = { font, glyph };
  }
  return { glyphs, width: Math.max(0, x - tracking) };
}

/** A reference string per script, so a line's height does not depend on which letters it happens to contain. */
export function referenceText(text: string) {
  if (/[Ა-Ჿ]/.test(text)) return "ᲑᲧ";
  if (/[Ⴀ-ჿ]/.test(text)) return "ბყ";
  if (/[Ѐ-ӿ]/.test(text)) return "ДЙу";
  return "Hgy";
}

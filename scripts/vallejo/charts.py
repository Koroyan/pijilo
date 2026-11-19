"""Extracts the real Vallejo photos listed in charts.json from the official PDFs.

    python -P scripts/vallejo/charts.py      (part of `npm run market:import`)

Writes:
  vallejo/photos/charts/<ref>.png           exact product photos (picked up by images.mjs like any real photo)
  scripts/vallejo/.cache/examples/<ref>.png illustrative pictures for products the PDFs show no photo of
  scripts/vallejo/.cache/lines/<line>-bottle.png   example bottle per range
  scripts/vallejo/.cache/lines/<line>-banner.png   wide range artwork
"""
import io
import json
import math
from pathlib import Path

import pymupdf
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SRC = ROOT / "vallejo"
PRODUCTS_OUT = SRC / "photos" / "charts"
EXAMPLES_OUT = HERE / ".cache" / "examples"
LINES_OUT = HERE / ".cache" / "lines"
MAX_SIDE = 1800

cfg = json.loads((HERE / "charts.json").read_text(encoding="utf8"))
docs: dict[str, pymupdf.Document] = {}


def doc_of(pdf: str) -> pymupdf.Document:
    if pdf not in docs:
        docs[pdf] = pymupdf.open(SRC / pdf)
    return docs[pdf]


def image(pdf: str, xref: int) -> pymupdf.Pixmap:
    doc = doc_of(pdf)
    pix = pymupdf.Pixmap(doc, xref)
    if pix.colorspace and pix.colorspace.n not in (1, 3):
        pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
    if pix.alpha == 0:
        smask = next((i[1] for p in doc for i in p.get_images(full=True) if i[0] == xref and i[1]), 0)
        if smask:
            pix = pymupdf.Pixmap(pix, pymupdf.Pixmap(doc, smask))
    while max(pix.width, pix.height) > MAX_SIDE:
        pix.shrink(1)
    return pix


_pages: dict[tuple, pymupdf.Page] = {}


def photos_only(pdf: str, n: int) -> pymupdf.Page:
    """Page n with its text and vector art removed — only the photos stay (rotated / scaled as printed)."""
    if (pdf, n) not in _pages:
        tmp = pymupdf.open()
        tmp.insert_pdf(doc_of(pdf), from_page=n, to_page=n)
        page = tmp[0]
        page.add_redact_annot(page.rect, fill=False)
        page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=2, text=0)
        _pages[(pdf, n)] = page
    return _pages[(pdf, n)]


def _band(x0, y0, x1, y1, w):
    """A strip of half-width w along a line (a needle, a brush shown diagonally …)."""
    L = math.hypot(x1 - x0, y1 - y0)
    nx, ny = -(y1 - y0) / L * w, (x1 - x0) / L * w
    return [(x0 + nx, y0 + ny), (x1 + nx, y1 + ny), (x1 - nx, y1 - ny), (x0 - nx, y0 - ny)]


def clip(spec: dict, dpi: int = 300) -> Image.Image:
    """{pdf, page, rect, keep?}: the photos printed in `rect` (page points). `keep` = pieces to keep —
    [x0,y0,x1,y1] boxes or {line: [x0,y0,x1,y1,halfWidth]} strips, each with an optional shift: [dx, dy]
    (to lay parts of an exploded view out closer together). Everything else becomes transparent."""
    R = pymupdf.Rect(spec["rect"])
    k = dpi / 72
    page = photos_only(spec["pdf"], spec["page"])
    im = Image.open(io.BytesIO(page.get_pixmap(clip=R, dpi=dpi, alpha=True).tobytes("png"))).convert("RGBA")
    if spec.get("keep"):
        out = Image.new("RGBA", im.size, (0, 0, 0, 0))
        for piece in spec["keep"]:
            piece = piece if isinstance(piece, dict) else {"box": piece}
            if "line" in piece:
                poly = _band(*piece["line"])
            else:
                x0, y0, x1, y1 = piece["box"]
                poly = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
            mask = Image.new("L", im.size, 0)
            ImageDraw.Draw(mask).polygon([((x - R.x0) * k, (y - R.y0) * k) for x, y in poly], fill=255)
            part = im.copy()
            part.putalpha(Image.composite(im.getchannel("A"), mask, mask))
            dx, dy = piece.get("shift", (0, 0))
            layer = Image.new("RGBA", im.size, (0, 0, 0, 0))
            layer.paste(part, (round(dx * k), round(dy * k)))
            out.alpha_composite(layer)
        im = out
    box = im.getbbox()
    return im.crop(box) if box else im


def picture(spec) -> Image.Image:
    """A raw PDF image ([pdf, xref]) or a page clip ({pdf, page, rect, keep?})."""
    if isinstance(spec, dict):
        return clip(spec)
    return Image.open(io.BytesIO(image(spec[0], int(spec[1])).tobytes("png")))


def main() -> None:
    PRODUCTS_OUT.mkdir(parents=True, exist_ok=True)
    EXAMPLES_OUT.mkdir(parents=True, exist_ok=True)
    LINES_OUT.mkdir(parents=True, exist_ok=True)
    for old in [*EXAMPLES_OUT.glob("*.png"), *PRODUCTS_OUT.glob("*.png")]:  # generated here only
        old.unlink()
    n = 0
    for pdf, refs in cfg["products"].items():
        for xref, ref in refs.items():
            pix = image(pdf, int(xref))
            for r in ref if isinstance(ref, list) else [ref]:  # one photo can show several sizes
                pix.save(PRODUCTS_OUT / f"{r}.png")
                n += 1
    for ref, spec in cfg.get("clips", {}).items():
        if ref.startswith("_"):
            continue
        picture(spec).save(PRODUCTS_OUT / f"{ref}.png")
        n += 1
    ex = 0
    for ref, spec in cfg.get("examples", {}).items():
        if ref.startswith("_") or not (isinstance(spec, list) or "rect" in spec):
            continue  # {line: …} / {art: …} / {of: …} are resolved by images.mjs
        picture(spec).save(EXAMPLES_OUT / f"{ref}.png")
        ex += 1
    for line, (pdf, xref) in cfg["lineBottles"].items():
        image(pdf, xref).save(LINES_OUT / f"{line}-bottle.png")
    for line, (pdf, xref) in cfg["banners"].items():
        image(pdf, xref).save(LINES_OUT / f"{line}-banner.png")
    print(
        f"charts: {n} product photos, {ex} example pictures, {len(cfg['lineBottles'])} range bottles,"
        f" {len(cfg['banners'])} banners"
    )


if __name__ == "__main__":
    main()

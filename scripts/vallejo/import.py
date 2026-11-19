"""
Vallejo catalog import for the PIJILO market.

Reads the official price lists (.xlsx) and catalogs (.pdf) from ./vallejo and writes:
  • src/data/market/catalog.json   — products (prices in EUR; GEL prices are computed on the site)
  • scripts/vallejo/.cache/img/*.png — catalog photos for non-paint products (converted to WebP by images.mjs)

Run:  npm run market:import      (python scripts/vallejo/import.py && node scripts/vallejo/images.mjs)
Needs: Python 3 with PyMuPDF  (pip install pymupdf)
"""
from __future__ import annotations

import colorsys
import json
import math
import re
import sys
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "vallejo"
OUT_JSON = ROOT / "src" / "data" / "market" / "catalog.json"
CACHE = Path(__file__).resolve().parent / ".cache" / "img"

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

# ────────────────────────────── taxonomy ──────────────────────────────
# Raw "PRODUCT" column → line id. Lines are described (names, departments, categories,
# localized descriptions) in src/config/market-taxonomy.ts.
LINE_MAP = {
    "Model Color": "model-color",
    "Liquid Metal": "liquid-metal",
    "Model Air": "model-air",
    "Primer": "surface-primer",
    "Primers": "surface-primer",
    "Auxiliary": "auxiliary",
    "Auxiliary ": "auxiliary",
    "Metal Color": "metal-color",
    "Mecha Color": "mecha-color",
    "Xpress Color": "xpress-color",
    "Game Color": "game-color",
    "Game Color ": "game-color",
    "Wizkids": "wizkids",
    "Game Air": "game-air",
    "Squidmar Color": "squidmar",
    "TMM": "true-metallic",
    "The Shifters": "the-shifters",
    "Aerosol": "aerosol",
    "Weathering FX": "weathering-fx",
    "Pigment FX": "pigment-fx",
    "Wash FX": "wash-fx",
    "Diorama FX": "diorama-fx",
    "Premium Color": "premium",
    "Premium": "premium",
    "Varnish": "varnish",
    "Accessories": "accessories",
    "Tools": "tools",
    "Vallejo Scenics": "scenics",
    "Vallejo Stencils": "stencils",
    "Vallejo Scenery": "scenery",
    "Publications": "books",
    "Brush": "brushes",
    "Brush Set": "brushes",
    "Flat Brush": "brushes",
    "Wet Palette": "wet-palette",
    "Airbrush": "airbrush",
    "Compressors": "airbrush",
    # Fine Arts
    "Acrylic Artist Color": "artist-acrylic",
    "Acrylic Artist Fluid": "artist-fluid",
    "Acrylic Studio": "studio-acrylic",
    "Artist Gesso": "gesso",
    "Studio Gesso": "gesso",
    "Artist Mediums": "artist-mediums",
    "Special Artist Mediums": "artist-mediums",
    "Pouring Medium": "artist-mediums",
    "Silicone Oil": "artist-mediums",
    "Studio Medium": "artist-mediums",
    "Artist Gel Mediums": "artist-mediums",
    "Artist Bookbinding Glue": "artist-mediums",
    "Airbrush Mediums": "auxiliary-fa",
    "Artist Textures": "artist-textures",
    "Artist Varnish": "artist-varnish",
    "Spray Varnish": "artist-varnish",
    "Liquid Watercolor": "watercolor",
    "Watercolor Auxiliaries": "watercolor",
    "Liquid Gold": "liquid-gold",
    "Textile Color": "textile",
}

# Fine Arts "Auxiliary" rows belong to the artist mediums.
FA_LINE_OVERRIDES = {"Auxiliary": "artist-mediums"}

SKIP_RANGES = {
    "complete range", "product display", "product display: module", "product display: header",
    "product display: die cut cards", "product display: color strips", "conversion pack",
    "hobby range", "basic range", "full range", "aerosols assortment", "assortment",
}

# Lines whose products are paints with one color each (get a swatch).
COLOR_LINES = {
    "model-color", "model-air", "game-color", "xpress-color", "game-air", "mecha-color", "metal-color",
    "liquid-metal", "true-metallic", "squidmar", "premium", "surface-primer", "aerosol", "pigment-fx",
    "wash-fx", "weathering-fx", "artist-acrylic", "artist-fluid", "studio-acrylic", "watercolor",
    "textile", "liquid-gold",
}

METALLIC_LINES = {"metal-color", "liquid-metal", "true-metallic", "liquid-gold"}


# ────────────────────────────── xlsx ──────────────────────────────
def read_xlsx(path: Path):
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall(f"{NS}si"):
                shared.append("".join(t.text or "" for t in si.iter(f"{NS}t")))
        sheet = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
        for row in sheet.iter(f"{NS}row"):
            cells = {}
            for c in row.findall(f"{NS}c"):
                letters = re.match(r"[A-Z]+", c.get("r")).group(0)
                idx = 0
                for ch in letters:
                    idx = idx * 26 + (ord(ch) - 64)
                v = c.find(f"{NS}v")
                if c.get("t") == "s" and v is not None:
                    val = shared[int(v.text)]
                elif c.get("t") == "inlineStr":
                    val = "".join(x.text or "" for x in c.iter(f"{NS}t"))
                else:
                    val = v.text if v is not None else None
                if val not in (None, ""):
                    cells[idx - 1] = val
            if cells:
                yield [cells.get(i) for i in range(max(cells) + 1)]


def num(value) -> float | None:
    try:
        f = float(value)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def clean(text) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60]


def display_ref(ref: str) -> str:
    return f"{ref[:2]}.{ref[2:]}" if re.fullmatch(r"\d{5}", ref) else ref


def clean_name(line: str, desc: str) -> tuple[str, str | None]:
    desc = clean(desc)
    chart_no = None
    m = re.match(r"^(\d{3})\s*-\s*(.+)$", desc)  # Model Color: "117 - Cam. Middle Brown"
    if m:
        chart_no, desc = m.group(1), m.group(2)
    desc = re.sub(r"^Squidmar Color \d+\s*-\s*", "", desc)
    desc = re.sub(r"\s+\d+\s*ml$", "", desc)
    return desc.strip(" -"), chart_no


def parse_price_list(path: Path, department: str):
    products, sections = [], {}
    current_title, current_desc = None, []
    for cells in read_xlsx(path):
        c = (cells + [None] * 11)[:11]
        ref, prod, rng, desc, vol, _pack, unit, srp, _q, _sub, barcode = c
        # Section titles and their description paragraphs (single text cell rows).
        if ref and all(x is None for x in c[1:]):
            text = clean(ref)
            if len(text) < 60 and not text.endswith("."):
                current_title, current_desc = text, []
            elif current_title:
                current_desc.append(text)
                sections.setdefault(current_title, " ".join(current_desc))
                sections[current_title] = " ".join(current_desc)
            continue
        if not ref or clean(ref) == "REF." or not prod:
            continue
        ref = clean(ref)
        raw_line = str(prod).replace("\n", " ")
        line = (FA_LINE_OVERRIDES.get(raw_line.strip()) if department == "fine-arts" else None) or LINE_MAP.get(
            raw_line
        ) or LINE_MAP.get(raw_line.strip())
        unit_eur, srp_eur = num(unit), num(srp)
        rng_clean = clean(rng)
        if (
            not line
            or unit_eur is None
            or unit_eur < 0.5
            or rng_clean.lower() in SKIP_RANGES
            or re.match(r"^(EX|TEX|TX)", ref)
            or "FULL" in ref
            or "/" in ref
            or re.match(r"^Series \d+", clean(desc))
            or re.match(r"^\d+ .*(Colors|colors|Watercolors|Metallics|Fluorescent)", clean(desc))
            or re.match(r"^(Basic Colors|Metallic & Fluorescent) .*\(\d+\)", clean(desc))
        ):
            continue
        name, chart_no = clean_name(line, desc)
        if not name:
            continue
        if line == "game-color" and rng_clean.lower().startswith("xpress color"):
            line = "xpress-color"
        products.append(
            {
                "ref": ref,
                "line": line,
                "dept": department,
                "range": rng_clean if rng_clean not in ("-", "") else None,
                "name": name,
                "chart": chart_no,
                "vol": clean(vol) if clean(vol) not in ("", "-") else None,
                "barcode": clean(barcode) if barcode and re.fullmatch(r"\d{8,14}", clean(barcode)) else None,
                "unit": round(unit_eur, 2),
                "srp": round(srp_eur, 2) if srp_eur else None,
            }
        )
    return products, sections


# ────────────────────────────── catalog colors ──────────────────────────────
REF_RE = re.compile(r"^(\d{2})\.(\d{3})$")


def hexify(rgb) -> str:
    return "#%02x%02x%02x" % tuple(max(0, min(255, round(v * 255 if v <= 1 else v))) for v in rgb)


def vector_swatches(doc) -> dict[str, str]:
    """Model catalogs: a filled swatch rectangle sits directly above each 'NN.NNN' code."""
    colors: dict[str, str] = {}
    for page in doc:
        spans = []
        for b in page.get_text("dict")["blocks"]:
            for l in b.get("lines", []):
                for s in l["spans"]:
                    t = s["text"].strip()
                    if REF_RE.match(t):
                        spans.append((t.replace(".", ""), pymupdf.Rect(s["bbox"])))
        if not spans:
            continue
        fills = [
            d
            for d in page.get_drawings()
            if d.get("fill") and 12 <= d["rect"].width <= 90 and 8 <= d["rect"].height <= 70
        ]
        images = [pymupdf.Rect(i["bbox"]) for i in page.get_image_info()]
        render = None
        for ref, r in spans:
            if ref in colors:
                continue
            best, best_gap = None, 99.0
            for d in fills:
                fr = d["rect"]
                if not (fr.x0 - 4 <= r.x0 <= fr.x0 + 8):
                    continue
                gap = r.y0 - fr.y1
                if -4 <= gap <= 10 and abs(gap) < best_gap:
                    best, best_gap = d, abs(gap)
            if best is not None:
                colors[ref] = hexify(best["fill"])
                continue
            # Some charts (e.g. metallics) use a small picture instead of a vector swatch:
            # sample the rendered page inside that picture.
            for box in images:
                if 25 <= box.width <= 90 and 15 <= box.height <= 70 and box.x0 - 4 <= r.x0 <= box.x0 + 8 and -4 <= r.y0 - box.y1 <= 10:
                    if render is None:
                        render = page.get_pixmap(dpi=72)
                    sx, sy = render.width / page.rect.width, render.height / page.rect.height
                    acc, k = [0, 0, 0], 0
                    for yy in range(int((box.y0 + box.height * 0.25) * sy), int((box.y1 - box.height * 0.25) * sy)):
                        for xx in range(int((box.x0 + box.width * 0.2) * sx), int((box.x1 - box.width * 0.2) * sx), 2):
                            px = render.pixel(xx, yy)
                            acc[0] += px[0]; acc[1] += px[1]; acc[2] += px[2]; k += 1
                    if k:
                        colors[ref] = "#%02x%02x%02x" % tuple(round(a / k) for a in acc)
                    break
    return colors


def raster_swatches(doc, pages: dict[int, list[str]]) -> dict[str, str]:
    """Fine Arts catalog: paint-stroke images with the color number printed to their right.
    `pages` maps page number → ref prefixes that use that number (e.g. ['16','17','18'])."""
    colors: dict[str, str] = {}
    for pno, prefixes in pages.items():
        page = doc[pno - 1]
        labels = []
        for b in page.get_text("dict")["blocks"]:
            for l in b.get("lines", []):
                for s in l["spans"]:
                    t = s["text"].strip()
                    if re.fullmatch(r"\d{1,3}", t):
                        labels.append((int(t), pymupdf.Rect(s["bbox"])))
        for info in page.get_image_info(xrefs=True):
            box = pymupdf.Rect(info["bbox"])
            if box.width < 30 or box.height < 10:
                continue
            cands = [(n, r) for n, r in labels if box.x1 - 4 <= r.x0 <= box.x1 + 30 and abs(r.y0 - box.y0) < 10]
            if not cands:
                continue
            number = min(cands, key=lambda c: abs(c[1].x0 - box.x1))[0]
            try:
                pix = pymupdf.Pixmap(doc, info["xref"])
                if pix.n - pix.alpha >= 4:
                    pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
                w, h = pix.width, pix.height
                acc, k = [0, 0, 0], 0
                for yy in range(int(h * 0.3), int(h * 0.7), max(1, h // 20)):
                    for xx in range(int(w * 0.2), int(w * 0.8), max(1, w // 30)):
                        px = pix.pixel(xx, yy)
                        acc[0] += px[0]; acc[1] += px[1]; acc[2] += px[2]; k += 1
                if k:
                    hx = "#%02x%02x%02x" % tuple(round(a / k) for a in acc)
                    for p in prefixes:
                        colors.setdefault(f"{p}{number:03d}", hx)
            except Exception:
                continue
    return colors


# ────────────────────────────── color charts ──────────────────────────────
CHART_TOKEN = re.compile(r"^(?:(\d{2})\.)?(\d{1,3})\*?(?:\(\d+\))?$")
# Auxiliaries printed in the charts with a blank box — not a paint color.
NOT_A_COLOR = re.compile(r"varnish|reducer|cleaner|thinner|retarder|mask|flow improver|^\S*\s*medium$", re.I)


def _swatch_for(mode: str, word: pymupdf.Rect, boxes: list[pymupdf.Rect]) -> pymupdf.Rect | None:
    """The chart swatch that belongs to a color number: above it, left of it, or right of it."""
    best, score = None, 1e9
    for b in boxes:
        if mode == "above":
            gap = word.y0 - b.y1
            ok = abs(b.x0 - word.x0) <= 10 and -3 <= gap <= 22
            s = abs(gap) + abs(b.x0 - word.x0) * 0.5
        elif mode == "left":
            gap = word.x0 - b.x1
            ok = -3 <= gap <= 22 and abs(b.y0 - word.y0) <= 16
            s = abs(gap) + abs(b.y0 - word.y0) * 0.5
        else:  # right
            gap = b.x0 - word.x1
            ok = -2 <= gap <= 140 and b.y0 - 6 <= word.y0 <= b.y1 and b.width >= 25
            s = gap + abs(b.y0 - word.y0)
        if ok and s < score:
            best, score = b, s
    return best


def _median_color(pix: pymupdf.Pixmap, box: pymupdf.Rect, scale: float, where: str) -> str | None:
    """Median of the swatch's inner area (skips borders, corner labels and highlights)."""
    a, b = (0.04, 0.16) if where == "left" else (0.25, 0.75)  # watercolors: full-strength end of the wash
    xs = range(int((box.x0 + box.width * a) * scale), max(int((box.x0 + box.width * a) * scale) + 1, int((box.x0 + box.width * b) * scale)))
    ys = range(int((box.y0 + box.height * 0.3) * scale), max(int((box.y0 + box.height * 0.3) * scale) + 1, int((box.y1 - box.height * 0.2) * scale)))
    ch: list[list[int]] = [[], [], []]
    for y in ys:
        for x in xs:
            if 0 <= x < pix.width and 0 <= y < pix.height:
                px = pix.pixel(x, y)
                for i in range(3):
                    ch[i].append(px[i])
    if not ch[0]:
        return None
    return "#%02x%02x%02x" % tuple(sorted(c)[len(c) // 2] for c in ch)


def chart_swatches(charts: list[dict], prefixes: dict[str, set[str]]) -> dict[str, dict[str, str]]:
    """Official color charts (vallejo/charts, listed in charts.json → colors.charts): the swatch next to
    each color number is sampled on the rendered page. → {line: {"ref:16305" | "num:305": hex}}"""
    scale = 2.0
    out: dict[str, dict[str, tuple[float, str]]] = {}
    for c in charts:
        path = SRC / c["pdf"]
        if not path.exists():
            print("  (color chart missing:", c["pdf"], ")")
            continue
        doc = pymupdf.open(path)
        found = out.setdefault(c["line"], {})
        clip = pymupdf.Rect(c["clip"]) if c.get("clip") else None
        for page in doc:
            if c.get("pages") and page.number + 1 not in c["pages"]:
                continue
            boxes = [
                pymupdf.Rect(d["rect"])
                for d in page.get_drawings()
                if d.get("fill") is not None or (len(d["items"]) == 1 and d["items"][0][0] == "re")
            ] + [pymupdf.Rect(i["bbox"]) for i in page.get_image_info()]
            # Gradient swatches drawn as thin strips without a frame (watercolor washes).
            strips = [b for b in boxes if b.width < 10 and 7 <= b.height <= 170]
            boxes = [b for b in boxes if 10 <= b.width <= 170 and 7 <= b.height <= 170]
            pix = None
            for w in page.get_text("words"):
                m = CHART_TOKEN.match(w[4])
                r = pymupdf.Rect(w[:4])
                if not m or (clip and not clip.contains(r)):
                    continue
                if m.group(1) and m.group(1) not in prefixes.get(c["line"], set()):
                    continue  # another range's code printed on the same chart
                box = _swatch_for(c["mode"], r, boxes)
                if box is None and c["mode"] == "above":
                    area = pymupdf.Rect(r.x0 - 3, r.y0 - 45, r.x0 + 90, r.y0 + 1)
                    near = [s for s in strips if area.contains(s)]
                    if len(near) >= 5:
                        box = pymupdf.Rect(near[0])
                        for s in near[1:]:
                            box |= s
                if box is None:
                    continue
                if pix is None:
                    pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale))
                hx = _median_color(pix, box, scale, c.get("sample", "center"))
                if not hx:
                    continue
                keys = [f"num:{int(m.group(2))}"] + ([f"ref:{m.group(1)}{m.group(2)}"] if m.group(1) else [])
                for k in keys:  # the same number twice (set panels, legends): keep the biggest swatch
                    if k not in found or box.get_area() > found[k][0]:
                        found[k] = (box.get_area(), hx)
    return {line: {k: v[1] for k, v in d.items()} for line, d in out.items()}


def chart_number(p: dict) -> int | None:
    tail = p["ref"][-3:]
    if not tail.isdigit():
        return None
    n = int(tail)
    # Acrylic Studio 21.5NN carries chart number NN (fluorescents & metallics 21.530–540 → 930–940).
    if p["line"] == "studio-acrylic" and p["ref"].startswith("215"):
        n = n - 500 + (900 if 530 <= n <= 540 else 0)
    return n


def set_contents(docs, set_refs: set[str]) -> dict[str, list[str]]:
    """Catalog set panels: "Ref. 70.108 Panzer Colors" followed by the codes of the colors inside.
    Each code belongs to the nearest set header above it whose column starts left of it."""
    code = re.compile(r"^\d{2}\.\d{3}$")
    out: dict[str, list[str]] = {}
    for doc in docs:
        for page in doc:
            words = page.get_text("words")
            headers = [
                (w[4].replace(".", ""), pymupdf.Rect(w[:4]))
                for i, w in enumerate(words)
                if code.match(w[4]) and i and words[i - 1][4] in ("Ref.", "Art.")
            ]
            mine = {k for k, _ in headers if k in set_refs and k not in out}
            if not mine:
                continue
            header_words = {(round(r.x0), round(r.y0)) for _, r in headers}
            found: dict[str, list[str]] = {k: [] for k in mine}
            for w in words:
                r = pymupdf.Rect(w[:4])
                if not code.match(w[4]) or (round(r.x0), round(r.y0)) in header_words:
                    continue
                owners = [(h.x0, h.y0, k) for k, h in headers if h.x0 - 25 <= r.x0 and h.y1 < r.y0 <= h.y1 + 220]
                if not owners:
                    continue
                owner = max(owners)[2]
                ref = w[4].replace(".", "")
                if owner in found and ref not in found[owner]:
                    found[owner].append(ref)
            out.update({k: v for k, v in found.items() if v})
    return out


# ────────────────────────────── catalog photos ──────────────────────────────
def _usable_image(page, info) -> bool:
    box = pymupdf.Rect(info["bbox"])
    if not info["xref"] or box.width < 60 or box.height < 60:
        return False
    if not 0.34 <= box.width / box.height <= 3:  # decorative strips
        return False
    w, h = page.rect.width, page.rect.height
    bleeds = box.x0 <= 1 or box.y0 <= 1 or box.x1 >= w - 1 or box.y1 >= h - 1
    if bleeds and not 0.6 <= box.width / box.height <= 2:  # tall/wide artwork bleeding off the page
        return False
    # Skip decorative page banners (wide lifestyle photos), keep product shots.
    if box.width > page.rect.width * 0.55 and box.width / box.height > 1.5:
        return False
    return box.width < page.rect.width * 0.9


def _save_image(doc, xref: int, tag: str, saved: dict[int, str]) -> str | None:
    if xref not in saved:
        try:
            pix = pymupdf.Pixmap(doc, xref)
            smask = doc.extract_image(xref).get("smask", 0)
            if smask:
                pix = pymupdf.Pixmap(pix, pymupdf.Pixmap(doc, smask))
            if pix.n - pix.alpha >= 4:
                pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
            saved[xref] = f"{tag}-{xref}.png"
            pix.save(CACHE / saved[xref])
        except Exception:
            return None
    return saved[xref]


def catalog_photos_layout(doc, wanted: set[str], tag: str) -> dict[str, str]:
    """Product labels ("Art. ST-AFV001", "Ref. 70.108", "Art. 26.180  Art. 28.180" = one product in
    several sizes): a catalog page lays every product out the same way, so each label's photo sits at
    the offset most labels on that page share — robust where the nearest photo belongs to a neighbour."""
    found: dict[str, str] = {}
    saved: dict[int, str] = {}
    CACHE.mkdir(parents=True, exist_ok=True)
    for page in doc:
        words = page.get_text("words")
        labels = []
        for i, w in enumerate(words):
            key = re.sub(r"^(Ref|Art)\.", "", w[4]).replace(".", "")
            labelled = bool(i > 0 and words[i - 1][4] in ("Ref.", "Art.") and re.fullmatch(r"[A-Z0-9-]{4,}", key))
            if key in wanted or labelled:
                labels.append((key, pymupdf.Rect(w[:4]), labelled))
        if not any(k in wanted and k not in found for k, _, _ in labels):
            continue
        labels.sort(key=lambda l: (round(l[1].y0), l[1].x0))
        groups: list[list] = []  # [keys, first rect, last rect]
        for k, r, labelled in labels:
            g = groups[-1] if groups else None
            # "Art. 26.180  Art. 28.180  Art. 29.180" on one line = one product in three sizes
            if g and labelled and g[3] and abs(g[1].y0 - r.y0) < 3 and 0 < r.x0 - g[2].x1 < 70:
                g[0].append(k)
                g[2] = r
            else:
                groups.append([[k], r, r, labelled])
        images = [i for i in page.get_image_info(xrefs=True) if _usable_image(page, i)]
        if not images:
            continue
        boxes = [pymupdf.Rect(i["bbox"]) for i in images]
        # Pages with "Ref./Art." product labels: only those count (codes listed inside a set don't).
        if any(g[3] for g in groups):
            groups = [g for g in groups if g[3]]
        anchors = [(g[0], pymupdf.Point((g[1].x0 + g[1].x1) / 2, (g[1].y0 + g[1].y1) / 2)) for g in groups]

        def hit(p: pymupdf.Point) -> int | None:
            inside = [j for j, b in enumerate(boxes) if (b + (-10, -10, 10, 10)).contains(p)]
            return min(inside, key=lambda j: abs(boxes[j].x0 + boxes[j].width / 2 - p.x) + abs(boxes[j].y0 + boxes[j].height / 2 - p.y)) if inside else None

        best, best_n = None, 0
        for _, a in anchors:
            for b in boxes:
                v = (b.x0 + b.width / 2 - a.x, b.y0 + b.height / 2 - a.y)
                # one photo per product: count the distinct photos this offset reaches
                n = len({hit(pymupdf.Point(a2.x + v[0], a2.y + v[1])) for _, a2 in anchors} - {None})
                if n > best_n or (n == best_n and best and math.hypot(*v) < math.hypot(*best)):
                    best, best_n = v, n
        for keys, a in anchors:
            if not any(k in wanted and k not in found for k in keys):
                continue
            # Only pages laid out consistently (most labels share the offset); others → nearest-photo pass.
            if len(anchors) >= 3 and best_n >= 0.75 * len(anchors):
                j = hit(pymupdf.Point(a.x + best[0], a.y + best[1]))
            elif len(anchors) == 1:  # a page with one product: its nearest photo
                gaps = [math.hypot(max(b.x0 - a.x, 0, a.x - b.x1), max(b.y0 - a.y, 0, a.y - b.y1)) for b in boxes]
                j = min(range(len(boxes)), key=gaps.__getitem__)
                j = j if gaps[j] <= 240 else None
            else:
                j = None
            if j is None:
                continue
            name = _save_image(doc, images[j]["xref"], tag, saved)
            if name:
                for k in keys:
                    if k in wanted:
                        found.setdefault(k, name)
    return found


def catalog_photos(doc, wanted: set[str], tag: str) -> dict[str, str]:
    """Fallback: the nearest catalog photo to a bare code ("70.108") on the page where it appears."""
    found: dict[str, str] = {}
    saved: dict[int, str] = {}
    CACHE.mkdir(parents=True, exist_ok=True)
    for page in doc:
        text_spans = []
        for b in page.get_text("dict")["blocks"]:
            for l in b.get("lines", []):
                for s in l["spans"]:
                    key = s["text"].strip().replace("Ref.", "").strip().replace(".", "")
                    if key in wanted and key not in found:
                        text_spans.append((key, pymupdf.Rect(s["bbox"])))
        if not text_spans:
            continue
        images = [i for i in page.get_image_info(xrefs=True) if _usable_image(page, i)]
        if not images:
            continue
        for key, r in text_spans:
            center = pymupdf.Point((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2)

            def dist(info):
                box = pymupdf.Rect(info["bbox"])
                return math.hypot(max(box.x0 - center.x, 0, center.x - box.x1), max(box.y0 - center.y, 0, center.y - box.y1))

            best = min(images, key=dist)
            if dist(best) <= 240 and (name := _save_image(doc, best["xref"], tag, saved)):
                found[key] = name
    return found


# ────────────────────────────── helpers ──────────────────────────────
def color_family(hex_color: str | None, line: str, rng: str | None) -> str | None:
    if line in METALLIC_LINES or (rng and re.search(r"metal", rng, re.I)):
        return "metallic"
    if not hex_color:
        return None
    r, g, b = (int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    hue = h * 360
    if l >= 0.88 and s < 0.35:
        return "white"
    if l <= 0.16:
        return "black"
    if s < 0.14 or (l < 0.3 and s < 0.2):
        return "grey"
    if 15 <= hue < 45 and l < 0.42:
        return "brown"
    if 12 <= hue < 40 and l >= 0.6 and s < 0.75:
        return "skin"
    if hue < 12 or hue >= 345:
        return "pink" if l > 0.68 else "red"
    if hue < 40:
        return "orange"
    if hue < 66:
        return "yellow" if l > 0.35 else "brown"
    if hue < 170:
        return "green"
    if hue < 255:
        return "blue"
    if hue < 300:
        return "purple"
    return "pink"


def main():
    models_xlsx = next(SRC.glob("*Models*Miniatures*.xlsx"))
    arts_xlsx = next(SRC.glob("*Fine Arts*.xlsx"))
    models_pdf = next(p for p in SRC.glob("*.pdf") if "2026" in p.name or "Catalogo" in p.name)
    arts_pdf = next(p for p in SRC.glob("*.pdf") if p != models_pdf)

    models, msec = parse_price_list(models_xlsx, "models")
    arts, asec = parse_price_list(arts_xlsx, "fine-arts")

    # De-duplicate refs (some products are listed in both lists / two sections).
    seen, products = set(), []
    for p in models + arts:
        if p["ref"] in seen:
            continue
        seen.add(p["ref"])
        products.append(p)

    mdoc, adoc = pymupdf.open(models_pdf), pymupdf.open(arts_pdf)
    colors = vector_swatches(mdoc)
    colors.update({k: v for k, v in vector_swatches(adoc).items() if k not in colors})
    # Fine Arts strokes: Artist Acrylic (16/17/18 + Fluid 68), Studio Acrylic (21/22/23/24/25 …)
    colors.update(
        {
            k: v
            for k, v in raster_swatches(
                adoc,
                {
                    12: ["16", "17", "18", "68"],
                    13: ["16", "17", "18", "68"],
                    26: ["21", "22", "23", "24", "25", "26"],
                    27: ["21", "22", "23", "24", "25", "26"],
                },
            ).items()
            if k not in colors
        }
    )

    def is_set(p):
        # whole words: "Sunset Orange" is a color, "4 colors set" / "Basic Case" are sets
        return bool(re.search(r"\b(sets?|cases?)\b|colou?rs\b", (p["range"] or "") + " " + p["name"], re.I))

    # Ranges the catalogs don't swatch (Squidmar, Fine Arts, textile, primers …): the official color charts.
    charts_json = json.loads((Path(__file__).resolve().parent / "charts.json").read_text(encoding="utf8"))
    chart_cfg = charts_json.get("colors", {})
    prefixes: dict[str, set[str]] = {}
    for p in products:
        prefixes.setdefault(p["line"], set()).add(p["ref"][:2])
    charts = chart_swatches(chart_cfg.get("charts", []), prefixes)
    whites = set(chart_cfg.get("white", []))
    fixed_colors = {k: v for k, v in chart_cfg.get("fixed", {}).items() if not k.startswith("_")}
    # Same color, other size (62.048 60 ml ↔ 63.048 200 ml): reuse the catalog swatch.
    sibling: dict[tuple, str] = {}
    for p in products:
        n = chart_number(p)
        if p["line"] in COLOR_LINES and colors.get(p["ref"]) and n is not None and not is_set(p):
            sibling.setdefault((p["line"], n, p["name"].lower()), colors[p["ref"]])

    def color_for(p) -> str | None:
        if p["line"] not in COLOR_LINES:
            return None
        if colors.get(p["ref"]):
            return colors[p["ref"]]
        if is_set(p) or NOT_A_COLOR.search(p["name"]):
            return None
        chart, n = charts.get(p["line"], {}), chart_number(p)
        return (
            chart.get(f"ref:{p['ref']}")
            or (n is not None and (sibling.get((p["line"], n, p["name"].lower())) or chart.get(f"num:{n}")))
            or ("#f7f6f2" if p["ref"] in whites else None)
            or fixed_colors.get(display_ref(p["ref"]))
        )

    final_colors = {p["ref"]: color_for(p) for p in products}

    # Sets: the exact colors inside, as listed under each set in the catalogs.
    contents = set_contents((mdoc, adoc), {p["ref"] for p in products if is_set(p)})
    palettes: dict[str, list[str]] = {}
    for p in products:
        refs = contents.get(p["ref"])
        if not refs:
            continue
        m = re.search(r"(\d+)\s*colou?rs", f"{p['range'] or ''} {p['name']}", re.I)
        picked = refs[: int(m.group(1))] if m else refs
        hexes = [h for h in (final_colors.get(r) for r in picked) if h]
        if len(hexes) >= 3:
            palettes[p["ref"]] = hexes
    # Sets named after one color ("Forged Red", 4 colors set): its Light / Base / Shade / Airbrush bottles.
    singles: dict[tuple, list] = {}
    for p in products:
        if final_colors[p["ref"]] and not is_set(p):
            singles.setdefault((p["line"], p["name"].lower()), []).append(final_colors[p["ref"]])
    for p in products:
        if is_set(p) and p["ref"] not in palettes and len(singles.get((p["line"], p["name"].lower()), [])) >= 3:
            palettes[p["ref"]] = singles[(p["line"], p["name"].lower())]

    # Photos where they really show the product: non-paint items, sets/cases, and anything without a swatch.
    PHOTO_LINES = {"pigment-fx", "wash-fx", "weathering-fx", "aerosol"}  # one photo per product in the catalog
    need_photo = {
        p["ref"]
        for p in products
        if p["line"] not in COLOR_LINES or p["line"] in PHOTO_LINES or is_set(p) or not final_colors[p["ref"]]
    }
    # Page-layout matching first; the nearest photo to a bare code only where that finds nothing.
    photos = catalog_photos_layout(mdoc, need_photo, "m")
    photos.update(catalog_photos_layout(adoc, need_photo - set(photos), "a"))
    photos.update(catalog_photos(mdoc, need_photo - set(photos), "m"))
    photos.update(catalog_photos(adoc, need_photo - set(photos), "a"))
    # Checked by hand: catalog photos that show something else (charts.json → noPhoto).
    for r in charts_json.get("noPhoto", {}).get("refs", []):
        photos.pop(r.replace(".", ""), None)

    out, slugs = [], set()
    for p in products:
        hx = final_colors[p["ref"]]
        slug = f"{p['ref'].lower()}-{slugify(p['name'])}".strip("-")
        while slug in slugs:
            slug += "-x"
        slugs.add(slug)
        out.append(
            {
                "id": p["ref"],
                "ref": display_ref(p["ref"]),
                "slug": slug,
                "name": p["name"],
                "line": p["line"],
                "dept": p["dept"],
                "range": p["range"],
                "vol": p["vol"],
                "barcode": p["barcode"],
                "unit": p["unit"],
                "srp": p["srp"],
                "color": hx,
                "family": color_family(hx, p["line"], p["range"]) if p["line"] in COLOR_LINES else None,
                "photo": photos.get(p["ref"]),
                "palette": palettes.get(p["ref"]),
            }
        )

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "source": {"models": models_xlsx.name, "fineArts": arts_xlsx.name},
        "sections": {**msec, **{k: v for k, v in asec.items() if k not in msec}},
        "products": out,
    }
    OUT_JSON.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    by_line = {}
    for p in out:
        by_line.setdefault(p["line"], [0, 0, 0])
        by_line[p["line"]][0] += 1
        by_line[p["line"]][1] += 1 if p["color"] else 0
        by_line[p["line"]][2] += 1 if p["photo"] else 0
    print(
        f"products: {len(out)}  colors: {sum(1 for p in out if p['color'])}  photos: {sum(1 for p in out if p['photo'])}"
        f"  set palettes: {len(palettes)}"
    )
    for k, (n, c, ph) in sorted(by_line.items(), key=lambda x: -x[1][0]):
        print(f"  {k:<18} {n:>4}  color {c:>4}  photo {ph:>4}")
    print("wrote", OUT_JSON.relative_to(ROOT), "| photos in", CACHE.relative_to(ROOT))


if __name__ == "__main__":
    sys.exit(main())

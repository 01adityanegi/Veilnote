#!/usr/bin/env python3
"""
Veilnote Brand Asset Generator — Concept 2 ("Monogram") Iteration 2
Generates all brand SVGs (pure vector, outlined wordmark paths), PNGs (256..2048),
PWA icons (any & 80% safe-zone maskable), favicons, iOS startup images, banners,
brand sheet, contact sheet (16..512px + grayscale), and maskable crop preview.
Zero external services; uses local Chrome headless + Pillow (PIL).
"""

import json
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parent.parent
BRAND_DIR = ROOT / "public" / "assets" / "brand"
PNG_DIR = BRAND_DIR / "png"
ICONS_DIR = ROOT / "public" / "assets" / "icons"
SPLASH_DIR = ROOT / "public" / "assets" / "splash"
ALT_DIR = BRAND_DIR / "alt"
DOCS_DIR = ROOT / "docs"

CHROME_BIN = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

DARK_BG = "#0E1116"
LIGHT_BG = "#F7F5F0"
INDIGO_A = "#8B9BFF"
INDIGO_B = "#4D5EFF"
INDIGO_LIGHT_A = "#5B6CFF"
INDIGO_LIGHT_B = "#404ED6"
AMBER_DARK = "#E6B87A"
AMBER_LIGHT = "#D19444"
INK_LIGHT = "#1A1D23"
TEXT_DARK = "#E8ECF1"
MUTED_DARK = "#8A96A6"
MUTED_LIGHT = "#5A6270"

IOS_SPLASH_SIZES = [
    ("iphone-16-pro-max", 1320, 2868, 440, 956, 3),
    ("iphone-16-pro", 1206, 2622, 402, 874, 3),
    ("iphone-15-pro-max", 1290, 2796, 430, 932, 3),
    ("iphone-15-pro", 1179, 2556, 393, 852, 3),
    ("iphone-14", 1170, 2532, 390, 844, 3),
    ("iphone-se-3", 750, 1334, 375, 667, 2),
    ("ipad-pro-13", 2064, 2752, 1032, 1376, 2),
    ("ipad-pro-11", 1668, 2420, 834, 1210, 2),
    ("ipad-air-11", 1640, 2360, 820, 1180, 2),
]

# Pure vector outlined glyphs for "Veilnote" (viewBox 0 0 180 40, baseline y=29)
# Zero <text> elements so SVGs render identically without system or web fonts.
WORDMARK_PATHS = (
    # V
    "M3 9H9.5L14.5 24.5L19.5 9H25.2L17.1 30H11.8L3 9Z "
    # e
    "M35.5 14.5C40.2 14.5 43.2 17.6 43.2 22.3V23.4H29.8C30.2 26 32.1 27.6 35 27.6C37.1 27.6 38.7 26.8 39.8 25.4L42.5 27.6C40.8 29.6 38.3 30.6 34.9 30.6C29.4 30.6 25.8 27.2 25.8 22.5C25.8 17.8 29.5 14.5 35.5 14.5ZM29.9 20.6H39.3C39 18.4 37.5 17.1 35.4 17.1C32.7 17.1 30.6 18.4 29.9 20.6Z "
    # i
    "M47.6 9.2C49.1 9.2 50.2 10.2 50.2 11.6C50.2 13 49.1 14 47.6 14C46.1 14 45 13 45 11.6C45 10.2 46.1 9.2 47.6 9.2ZM45.6 15.2H49.6V30H45.6V15.2Z "
    # l
    "M54.2 8.5H58.2V30H54.2V8.5Z "
    # n
    "M62.6 15.2H66.5V17.4C67.7 15.6 69.7 14.5 72.2 14.5C76.2 14.5 78.6 17.1 78.6 21.3V30H74.6V22C74.6 19.2 73.2 17.8 70.8 17.8C68.3 17.8 66.6 19.5 66.6 22.3V30H62.6V15.2Z "
    # o
    "M90.5 14.5C95.4 14.5 99 17.9 99 22.5C99 27.1 95.4 30.6 90.5 30.6C85.6 30.6 82 27.1 82 22.5C82 17.9 85.6 14.5 90.5 14.5ZM90.5 17.8C87.7 17.8 85.9 19.8 85.9 22.5C85.9 25.3 87.7 27.3 90.5 27.3C93.3 27.3 95.1 25.3 95.1 22.5C95.1 19.8 93.3 17.8 90.5 17.8Z "
    # t
    "M104.2 10.8H108.2V15.2H112.1V18.3H108.2V24.9C108.2 26.5 109 27.3 110.5 27.3C111.2 27.3 111.8 27.1 112.4 26.9V30C111.5 30.3 110.5 30.5 109.4 30.5C105.9 30.5 104.2 28.7 104.2 25.1V18.3H101.4V15.2H104.2V10.8Z "
    # e
    "M122.8 14.5C127.5 14.5 130.5 17.6 130.5 22.3V23.4H117.1C117.5 26 119.4 27.6 122.3 27.6C124.4 27.6 126 26.8 127.1 25.4L129.8 27.6C128.1 29.6 125.6 30.6 122.2 30.6C116.7 30.6 113.1 27.2 113.1 22.5C113.1 17.8 116.8 14.5 122.8 14.5ZM117.2 20.6H126.6C126.3 18.4 124.8 17.1 122.7 17.1C120 17.1 117.9 18.4 117.2 20.6Z"
)


def ensure_dirs():
    for d in (BRAND_DIR, PNG_DIR, ICONS_DIR, SPLASH_DIR, ALT_DIR, DOCS_DIR):
        d.mkdir(parents=True, exist_ok=True)


def mark_svg(variant="dark-bg", bg_radius=15, maskable=False, size=64, tint=None):
    """
    Concept 2 ("Monogram") Iteration 2:
    3 shapes, 2 colors (indigo gradient) + 1 highlight (amber veil crest).
    maskable uses 80% safe zone (scale 0.78 around center 32,32).
    """
    is_light = variant in ("light", "light-bg")
    is_mono_black = variant == "mono-black"
    is_mono_white = variant in ("mono-white", "mono")
    is_transparent = variant in ("color", "transparent", "mono", "mono-black", "mono-white")

    bg_fill = LIGHT_BG if is_light else DARK_BG
    if tint == "amber":
        bg_fill = "#1D160F"
    elif tint == "indigo":
        bg_fill = "#131936"

    ind_a = INDIGO_LIGHT_A if is_light else INDIGO_A
    ind_b = INDIGO_LIGHT_B if is_light else INDIGO_B
    amb = AMBER_LIGHT if is_light else AMBER_DARK
    transform = ' transform="translate(32,32) scale(0.78) translate(-32,-32)"' if maskable else ""

    if is_mono_black or is_mono_white:
        ink = "#000000" if is_mono_black else "#FFFFFF"
        return f"""<svg width="{size}" height="{size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <g{transform}>
    <path d="M14 16C14 12.6863 16.6863 10 20 10H23.5L32 28.5L40.5 10H44C47.3137 10 50 12.6863 50 16V31.5C43 28 37.5 37.5 32 39.5C26.5 37.5 21 28 14 31.5V16Z" fill="{ink}" fill-opacity="0.22" stroke="{ink}" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M14 35.5C21 31 26.5 41.5 32 43.5C37.5 41.5 43 31 50 35.5V48C50 51.3137 47.3137 54 44 54H20C16.6863 54 14 51.3137 14 48V35.5Z" fill="{ink}"/>
  </g>
</svg>
"""

    bg_rect = ""
    if not is_transparent:
        rim = "rgba(255,255,255,0.09)" if not is_light else "rgba(26,29,35,0.08)"
        bg_rect = (
            f'<rect width="64" height="64" rx="{bg_radius}" fill="{bg_fill}"/>'
            f'<rect x="0.75" y="0.75" width="62.5" height="62.5" rx="{max(0, bg_radius - 1)}" stroke="{rim}" stroke-width="1.5"/>'
        )

    return f"""<svg width="{size}" height="{size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="vn-ind" x1="14" y1="10" x2="50" y2="54" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="{ind_a}"/>
      <stop offset="100%" stop-color="{ind_b}"/>
    </linearGradient>
  </defs>
  {bg_rect}
  <g{transform}>
    <path d="M14 16C14 12.6863 16.6863 10 20 10H23.5L32 28.5L40.5 10H44C47.3137 10 50 12.6863 50 16V31.5C43 28 37.5 37.5 32 39.5C26.5 37.5 21 28 14 31.5V16Z" fill="url(#vn-ind)" fill-opacity="0.20" stroke="url(#vn-ind)" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M14 35.5C21 31 26.5 41.5 32 43.5C37.5 41.5 43 31 50 35.5V48C50 51.3137 47.3137 54 44 54H20C16.6863 54 14 51.3137 14 48V35.5Z" fill="url(#vn-ind)"/>
    <path d="M14 35.5C21 31 26.5 41.5 32 43.5C37.5 41.5 43 31 50 35.5" stroke="{amb}" stroke-width="2.8" stroke-linecap="round"/>
  </g>
</svg>
"""


def animated_mark_svg():
    """CSS-animated SVG matching Concept 2 Iteration 2 (<= 2s, static reduced-motion fallback)."""
    return f"""<svg width="96" height="96" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" class="vn-intro-mark">
  <defs>
    <linearGradient id="vn-a-ind" x1="14" y1="10" x2="50" y2="54" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="{INDIGO_A}"/>
      <stop offset="100%" stop-color="{INDIGO_B}"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="15" fill="{DARK_BG}" stroke="rgba(255,255,255,0.09)" stroke-width="1.5"/>
  <path class="vn-i-page" pathLength="1" d="M14 16C14 12.6863 16.6863 10 20 10H23.5L32 28.5L40.5 10H44C47.3137 10 50 12.6863 50 16V31.5C43 28 37.5 37.5 32 39.5C26.5 37.5 21 28 14 31.5V16Z" fill="url(#vn-a-ind)" fill-opacity="0.20" stroke="url(#vn-a-ind)" stroke-width="2.8" stroke-linejoin="round"/>
  <path class="vn-i-veil-fill" d="M14 35.5C21 31 26.5 41.5 32 43.5C37.5 41.5 43 31 50 35.5V48C50 51.3137 47.3137 54 44 54H20C16.6863 54 14 51.3137 14 48V35.5Z" fill="url(#vn-a-ind)"/>
  <path class="vn-i-veil-line" pathLength="1" d="M14 35.5C21 31 26.5 41.5 32 43.5C37.5 41.5 43 31 50 35.5" stroke="{AMBER_DARK}" stroke-width="2.8" stroke-linecap="round"/>
</svg>
"""


def wordmark_svg(variant="dark-bg"):
    """Outlined-path wordmark SVG (zero <text> dependency)."""
    is_light = variant in ("light-bg", "mono-black")
    fill = "#000000" if variant == "mono-black" else "#FFFFFF" if variant == "mono-white" else (INK_LIGHT if is_light else TEXT_DARK)
    bg = f'<rect width="136" height="40" fill="{DARK_BG if variant == "dark-bg" else LIGHT_BG}"/>' if variant in ("dark-bg", "light-bg") else ""
    return f"""<svg width="136" height="40" viewBox="0 0 136 40" fill="none" xmlns="http://www.w3.org/2000/svg">
  {bg}
  <path d="{WORDMARK_PATHS}" fill="{fill}"/>
</svg>
"""


def lockup_horizontal_svg(variant="dark-bg"):
    is_light = variant in ("light-bg", "mono-black")
    bg = f'<rect width="212" height="64" rx="12" fill="{DARK_BG if variant == "dark-bg" else LIGHT_BG}"/>' if variant in ("dark-bg", "light-bg") else ""
    mark_var = "mono-black" if variant == "mono-black" else "mono-white" if variant == "mono-white" else ("light-bg" if is_light else "color")
    fill = "#000000" if variant == "mono-black" else "#FFFFFF" if variant == "mono-white" else (INK_LIGHT if is_light else TEXT_DARK)
    inner = mark_svg(variant=mark_var, bg_radius=12)
    inner_body = "\n".join(inner.splitlines()[1:-1])
    return f"""<svg width="212" height="64" viewBox="0 0 212 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  {bg}
  <g transform="translate(8,10) scale(0.68)">
    {inner_body}
  </g>
  <g transform="translate(62,12)">
    <path d="{WORDMARK_PATHS}" fill="{fill}"/>
  </g>
</svg>
"""


def lockup_stacked_svg(variant="dark-bg"):
    is_light = variant in ("light-bg", "mono-black")
    bg = f'<rect width="180" height="128" rx="14" fill="{DARK_BG if variant == "dark-bg" else LIGHT_BG}"/>' if variant in ("dark-bg", "light-bg") else ""
    mark_var = "mono-black" if variant == "mono-black" else "mono-white" if variant == "mono-white" else ("light-bg" if is_light else "color")
    fill = "#000000" if variant == "mono-black" else "#FFFFFF" if variant == "mono-white" else (INK_LIGHT if is_light else TEXT_DARK)
    inner = mark_svg(variant=mark_var, bg_radius=14)
    inner_body = "\n".join(inner.splitlines()[1:-1])
    return f"""<svg width="180" height="128" viewBox="0 0 180 128" fill="none" xmlns="http://www.w3.org/2000/svg">
  {bg}
  <g transform="translate(58,12)">
    {inner_body}
  </g>
  <g transform="translate(22,82)">
    <path d="{WORDMARK_PATHS}" fill="{fill}"/>
  </g>
</svg>
"""


def notification_badge_svg():
    """Simplified monochrome fold+veil badge readable at 24px."""
    return """<svg width="96" height="96" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M14 16C14 12.6863 16.6863 10 20 10H23.5L32 28.5L40.5 10H44C47.3137 10 50 12.6863 50 16V31.5C43 28 37.5 37.5 32 39.5C26.5 37.5 21 28 14 31.5V16Z" stroke="#FFFFFF" stroke-width="4" stroke-linejoin="round"/>
  <path d="M14 35.5C21 31 26.5 41.5 32 43.5C37.5 41.5 43 31 50 35.5V48C50 51.3137 47.3137 54 44 54H20C16.6863 54 14 51.3137 14 48V35.5Z" fill="#FFFFFF"/>
</svg>
"""


def og_or_banner_svg(width=1200, height=630):
    inner = mark_svg("dark-bg", bg_radius=16)
    inner_body = "\n".join(inner.splitlines()[1:-1])
    scale = 2.4 if height > 550 else 2.0
    mark_x = (width - 64 * scale) / 2
    mark_y = 110 if height > 550 else 75
    wm_scale = 2.0 if height > 550 else 1.7
    wm_x = (width - 136 * wm_scale) / 2
    wm_y = mark_y + 64 * scale + 28
    return f"""<svg width="{width}" height="{height}" viewBox="0 0 {width} {height}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="b-glow" cx="50%" cy="35%" r="60%">
      <stop offset="0%" stop-color="#5B6CFF" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="{DARK_BG}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="{width}" height="{height}" fill="{DARK_BG}"/>
  <rect width="{width}" height="{height}" fill="url(#b-glow)"/>
  <g transform="translate({mark_x},{mark_y}) scale({scale})">
    {inner_body}
  </g>
  <g transform="translate({wm_x},{wm_y}) scale({wm_scale})">
    <path d="{WORDMARK_PATHS}" fill="{TEXT_DARK}"/>
  </g>
</svg>
"""


def brand_sheet_svg():
    dark_m = "\n".join(mark_svg("dark-bg").splitlines()[1:-1])
    light_m = "\n".join(mark_svg("light-bg").splitlines()[1:-1])
    mono_m = "\n".join(mark_svg("mono-white").splitlines()[1:-1])
    return f"""<svg width="1200" height="800" viewBox="0 0 1200 800" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="800" fill="{DARK_BG}"/>
  <rect x="40" y="40" width="1120" height="720" rx="24" fill="#161B22" stroke="#2A3340"/>
  <g transform="translate(88,88) scale(1.6)">{dark_m}</g>
  <g transform="translate(220,104) scale(1.8)"><path d="{WORDMARK_PATHS}" fill="{TEXT_DARK}"/></g>
  <rect x="88" y="250" width="320" height="220" rx="16" fill="{DARK_BG}" stroke="#2A3340"/>
  <g transform="translate(184,296) scale(2)">{dark_m}</g>
  <rect x="440" y="250" width="320" height="220" rx="16" fill="{LIGHT_BG}"/>
  <g transform="translate(536,296) scale(2)">{light_m}</g>
  <rect x="792" y="250" width="320" height="220" rx="16" fill="#1E2530"/>
  <g transform="translate(888,296) scale(2)">{mono_m}</g>
  <rect x="88" y="510" width="240" height="90" rx="12" fill="#7C8CFF"/>
  <rect x="352" y="510" width="240" height="90" rx="12" fill="#5B6CFF"/>
  <rect x="616" y="510" width="240" height="90" rx="12" fill="{AMBER_DARK}"/>
  <rect x="880" y="510" width="232" height="90" rx="12" fill="{LIGHT_BG}"/>
</svg>
"""


def rasterize_svg_chrome(svg_content: str, width: int, height: int, out_png: Path, transparent: bool = False):
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        html_path = tmp_dir / "render.html"
        bg_css = "transparent" if transparent else DARK_BG
        html = f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
* {{ margin: 0; padding: 0; }}
html, body {{ width: {width}px; height: {height}px; background: {bg_css}; overflow: hidden; }}
svg {{ display: block; width: {width}px; height: {height}px; }}
</style></head><body>{svg_content}</body></html>"""
        html_path.write_text(html, encoding="utf-8")
        subprocess.run([
            CHROME_BIN, "--headless=new", "--disable-gpu", "--hide-scrollbars",
            f"--window-size={width},{height}", "--force-device-scale-factor=1",
            "--default-background-color=00000000" if transparent else "--default-background-color=0E1116ff",
            f"--screenshot={out_png}", html_path.as_uri(),
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def generate_splash_png(width: int, height: int, bg_hex: str, mark_img: Image.Image, out_path: Path):
    canvas = Image.new("RGB", (width, height), bg_hex)
    mark_size = max(120, min(width, height) // 5)
    resized = mark_img.resize((mark_size, mark_size), Image.Resampling.LANCZOS)
    x, y = (width - mark_size) // 2, (height - mark_size) // 2
    canvas.paste(resized, (x, y), resized)
    canvas.save(out_path, format="PNG", optimize=True)


def build_contact_sheet(dark_512: Path, light_512: Path, out_path: Path):
    sizes = [16, 24, 32, 48, 64, 180, 512]
    sheet = Image.new("RGB", (1260, 1460), "#11141B")
    draw = ImageDraw.Draw(sheet)
    dark_img = Image.open(dark_512).convert("RGBA")
    light_img = Image.open(light_512).convert("RGBA")

    draw.text((40, 24), "Veilnote Brand Contact Sheet — Concept 2 (Monogram) Iteration 2", fill="#E8ECF1")
    draw.text((40, 46), "Sizes: 16, 24, 32, 48, 64, 180, 512 px | Dark (#0E1116), Light (#F7F5F0) & Grayscale Squint Check", fill="#8A96A6")

    # Dark strip
    draw.rounded_rectangle([32, 78, 1228, 636], radius=16, fill=DARK_BG, outline="#2A3340")
    x = 52
    for s in sizes:
        tile = dark_img.resize((s, s), Image.Resampling.LANCZOS)
        y = 140 + (180 - s) // 2 if s <= 180 else 104
        if s == 512:
            x = 680
        sheet.paste(tile, (x, y), tile)
        draw.text((x, y + s + 8), f"{s}px", fill="#8A96A6")
        if s < 512:
            x += max(s + 28, 56)

    # Light strip
    draw.rounded_rectangle([32, 656, 1228, 1214], radius=16, fill=LIGHT_BG, outline="#E0DACE")
    x = 52
    for s in sizes:
        tile = light_img.resize((s, s), Image.Resampling.LANCZOS)
        y = 718 + (180 - s) // 2 if s <= 180 else 682
        if s == 512:
            x = 680
        sheet.paste(tile, (x, y), tile)
        draw.text((x, y + s + 8), f"{s}px", fill="#5A6270")
        if s < 512:
            x += max(s + 28, 56)

    # Grayscale strip
    draw.rounded_rectangle([32, 1234, 1228, 1430], radius=16, fill="#1B2028", outline="#2A3340")
    draw.text((52, 1250), "GRAYSCALE & SQUINT TEST (32, 64, 128 px)", fill="#8A96A6")
    gx = 52
    for s in [32, 64, 128]:
        gray = ImageOps.grayscale(dark_img.resize((s, s), Image.Resampling.LANCZOS)).convert("RGBA")
        sheet.paste(gray, (gx, 1284))
        gx += s + 40

    sheet.save(out_path, format="PNG", optimize=True)


def build_maskable_preview(maskable_512: Path, out_path: Path):
    src = Image.open(maskable_512).convert("RGBA").resize((240, 240), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (840, 320), "#11141B")
    draw = ImageDraw.Draw(canvas)
    draw.text((28, 20), "Maskable Safe-Zone Crop Preview (Circle, Squircle, Rounded Square)", fill="#E8ECF1")

    shapes = ["circle", "squircle", "rounded"]
    for i, shape in enumerate(shapes):
        mask = Image.new("L", (240, 240), 0)
        md = ImageDraw.Draw(mask)
        if shape == "circle":
            md.ellipse([0, 0, 239, 239], fill=255)
        elif shape == "squircle":
            md.rounded_rectangle([0, 0, 239, 239], radius=64, fill=255)
        else:
            md.rounded_rectangle([0, 0, 239, 239], radius=36, fill=255)
        ox = 36 + i * 268
        canvas.paste(src, (ox, 54), mask)
        draw.text((ox, 300), shape, fill="#8A96A6")

    canvas.save(out_path, format="PNG", optimize=True)


def main():
    ensure_dirs()

    # 1. Complete Brand SVG Suite (color, dark-bg, light-bg, mono-black, mono-white)
    for var in ("color", "dark-bg", "light-bg", "mono-black", "mono-white"):
        (BRAND_DIR / f"veilnote-mark-{var}.svg").write_text(mark_svg(var), encoding="utf-8")
        (BRAND_DIR / f"veilnote-wordmark-{var}.svg").write_text(wordmark_svg(var), encoding="utf-8")
        (BRAND_DIR / f"lockup-horizontal-{var}.svg").write_text(lockup_horizontal_svg(var), encoding="utf-8")
        (BRAND_DIR / f"lockup-stacked-{var}.svg").write_text(lockup_stacked_svg(var), encoding="utf-8")

    # Canonical aliases
    (BRAND_DIR / "veilnote-mark.svg").write_text(mark_svg("color"), encoding="utf-8")
    (BRAND_DIR / "veilnote-wordmark.svg").write_text(wordmark_svg("color"), encoding="utf-8")
    (BRAND_DIR / "lockup-horizontal.svg").write_text(lockup_horizontal_svg("dark-bg"), encoding="utf-8")
    (BRAND_DIR / "lockup-stacked.svg").write_text(lockup_stacked_svg("dark-bg"), encoding="utf-8")
    (BRAND_DIR / "mark-dark.svg").write_text(mark_svg("dark-bg"), encoding="utf-8")
    (BRAND_DIR / "mark-light.svg").write_text(mark_svg("light-bg"), encoding="utf-8")
    (BRAND_DIR / "mark-mono.svg").write_text(mark_svg("mono-white"), encoding="utf-8")
    (BRAND_DIR / "mark-transparent.svg").write_text(mark_svg("color"), encoding="utf-8")
    (BRAND_DIR / "mark-animated.svg").write_text(animated_mark_svg(), encoding="utf-8")
    (BRAND_DIR / "notification-badge.svg").write_text(notification_badge_svg(), encoding="utf-8")
    (BRAND_DIR / "notification-icon.svg").write_text(mark_svg("dark-bg"), encoding="utf-8")
    (BRAND_DIR / "brand-sheet.svg").write_text(brand_sheet_svg(), encoding="utf-8")

    (ICONS_DIR / "icon-192.svg").write_text(mark_svg("dark-bg", size=192), encoding="utf-8")
    (ICONS_DIR / "icon-512.svg").write_text(mark_svg("dark-bg", size=512), encoding="utf-8")
    (ICONS_DIR / "favicon.svg").write_text(mark_svg("dark-bg", size=64), encoding="utf-8")

    # 2. PNG exports at 256, 512, 1024, 2048 (transparent & solid)
    rasterize_svg_chrome(mark_svg("color", size=2048), 2048, 2048, PNG_DIR / "veilnote-mark-transparent-2048.png", transparent=True)
    rasterize_svg_chrome(mark_svg("dark-bg", bg_radius=0, size=2048), 2048, 2048, PNG_DIR / "veilnote-mark-solid-2048.png")
    trans_2048 = Image.open(PNG_DIR / "veilnote-mark-transparent-2048.png")
    solid_2048 = Image.open(PNG_DIR / "veilnote-mark-solid-2048.png")
    for sz in (1024, 512, 256):
        trans_2048.resize((sz, sz), Image.Resampling.LANCZOS).save(PNG_DIR / f"veilnote-mark-transparent-{sz}.png", optimize=True)
        solid_2048.resize((sz, sz), Image.Resampling.LANCZOS).save(PNG_DIR / f"veilnote-mark-solid-{sz}.png", optimize=True)

    # PWA, Apple, Tile, Alternates
    solid_2048.resize((512, 512), Image.Resampling.LANCZOS).save(ICONS_DIR / "icon-512.png", optimize=True)
    solid_2048.resize((192, 192), Image.Resampling.LANCZOS).save(ICONS_DIR / "icon-192.png", optimize=True)
    solid_2048.resize((180, 180), Image.Resampling.LANCZOS).save(ICONS_DIR / "apple-touch-icon.png", optimize=True)
    rasterize_svg_chrome(mark_svg("dark-bg", bg_radius=0, maskable=True, size=512), 512, 512, ICONS_DIR / "icon-512-maskable.png")
    Image.open(ICONS_DIR / "icon-512-maskable.png").resize((192, 192), Image.Resampling.LANCZOS).save(ICONS_DIR / "icon-192-maskable.png", optimize=True)
    rasterize_svg_chrome(mark_svg("dark-bg", bg_radius=15, size=150), 150, 150, ICONS_DIR / "mstile-150x150.png", transparent=True)

    rasterize_svg_chrome(mark_svg("light-bg", bg_radius=15, size=512), 512, 512, ALT_DIR / "icon-light-512.png", transparent=True)
    rasterize_svg_chrome(mark_svg("dark-bg", bg_radius=15, size=512), 512, 512, ALT_DIR / "icon-dark-512.png", transparent=True)
    rasterize_svg_chrome(mark_svg("dark-bg", bg_radius=15, size=512, tint="amber"), 512, 512, ALT_DIR / "icon-amber-512.png", transparent=True)
    rasterize_svg_chrome(mark_svg("dark-bg", bg_radius=15, size=512, tint="indigo"), 512, 512, ALT_DIR / "icon-indigo-512.png", transparent=True)

    # Favicons
    rasterize_svg_chrome(mark_svg("dark-bg", bg_radius=15, size=32), 32, 32, ICONS_DIR / "favicon-32x32.png", transparent=True)
    rasterize_svg_chrome(mark_svg("dark-bg", bg_radius=15, size=16), 16, 16, ICONS_DIR / "favicon-16x16.png", transparent=True)
    Image.open(ICONS_DIR / "favicon-32x32.png").convert("RGBA").save(ICONS_DIR / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32)])

    # Notification badge & icon
    rasterize_svg_chrome(notification_badge_svg(), 96, 96, ICONS_DIR / "notification-badge.png", transparent=True)
    rasterize_svg_chrome(mark_svg("dark-bg", bg_radius=15, size=192), 192, 192, ICONS_DIR / "notification-icon.png", transparent=True)

    # Social preview (1200x630) & banner (1500x500)
    rasterize_svg_chrome(og_or_banner_svg(1200, 630), 1200, 630, BRAND_DIR / "og-preview.png")
    rasterize_svg_chrome(og_or_banner_svg(1500, 500), 1500, 500, BRAND_DIR / "brand-banner.png")

    # iOS Startup Images
    mark_dark_rgba = Image.open(ALT_DIR / "icon-dark-512.png").convert("RGBA")
    mark_light_rgba = Image.open(ALT_DIR / "icon-light-512.png").convert("RGBA")
    splash_manifest = []
    for name, w, h, dw, dh, ratio in IOS_SPLASH_SIZES:
        dark_out = SPLASH_DIR / f"splash-{name}-dark.png"
        light_out = SPLASH_DIR / f"splash-{name}-light.png"
        generate_splash_png(w, h, DARK_BG, mark_dark_rgba, dark_out)
        generate_splash_png(w, h, LIGHT_BG, mark_light_rgba, light_out)
        splash_manifest.append({"name": name, "w": w, "h": h, "dw": dw, "dh": dh, "ratio": ratio, "dark": f"/assets/splash/{dark_out.name}", "light": f"/assets/splash/{light_out.name}"})
    (SPLASH_DIR / "startup-images.json").write_text(json.dumps(splash_manifest, indent=2), encoding="utf-8")

    # Contact sheet & maskable crop preview
    build_contact_sheet(ALT_DIR / "icon-dark-512.png", ALT_DIR / "icon-light-512.png", BRAND_DIR / "contact-sheet.png")
    build_maskable_preview(ICONS_DIR / "icon-512-maskable.png", BRAND_DIR / "maskable-preview.png")

    print("Concept 2 brand assets generated successfully.")


if __name__ == "__main__":
    main()

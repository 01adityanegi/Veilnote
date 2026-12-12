#!/usr/bin/env python3
"""
Veilnote Brand Asset Generator — Concept A ("The V Mark") Round 2 + Option 1 ("Indigo Glow")
Generates all brand SVGs (symbol under 2 KB, outlined geometric sans wordmark),
PNG exports (256..2048), PWA icons (any & 80% safe-zone maskable), favicons,
iOS startup images, notification badge/icon, banners, brand sheet,
contact sheet (16..512px + blur + grayscale), maskable crop preview, and home-screen mockup.
"""

import json
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
BRAND_DIR = ROOT / "public" / "assets" / "brand"
PNG_DIR = BRAND_DIR / "png"
ICONS_DIR = ROOT / "public" / "assets" / "icons"
SPLASH_DIR = ROOT / "public" / "assets" / "splash"
ALT_DIR = BRAND_DIR / "alt"

CHROME_BIN = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

GRAD_A = "#7C8CFF"
GRAD_B = "#4F46E5"
FLAT_INDIGO = "#5B5FEF"
DARK_BG = "#0E1116"
LIGHT_BG = "#F7F5F0"
TEXT_DARK = "#E8ECF1"
TEXT_LIGHT = "#1A1D23"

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

# Clean geometric medium-bold sans outlined paths for "Veilnote" (viewBox 0 0 136 40)
WORDMARK_PATHS = (
    "M3 9H8.8L14.4 25L20 9H25.4L17 30H11.6L3 9Z "
    "M34.8 14.2C39.6 14.2 42.6 17.4 42.6 22.1V23.3H29.4C29.8 25.9 31.7 27.5 34.6 27.5C36.7 27.5 38.3 26.7 39.4 25.3L42.1 27.5C40.4 29.6 37.9 30.6 34.5 30.6C29 30.6 25.4 27.2 25.4 22.4C25.4 17.6 29.1 14.2 34.8 14.2ZM29.5 20.4H38.8C38.5 18.2 37 16.9 34.9 16.9C32.2 16.9 30.2 18.2 29.5 20.4Z "
    "M47.2 9C48.7 9 49.8 10 49.8 11.4C49.8 12.8 48.7 13.8 47.2 13.8C45.7 13.8 44.6 12.8 44.6 11.4C44.6 10 45.7 9 47.2 9ZM45.2 15H49.2V30H45.2V15Z "
    "M53.8 8.5H57.8V30H53.8V8.5Z "
    "M62.2 15H66.1V17.2C67.3 15.4 69.3 14.2 71.8 14.2C75.8 14.2 78.2 16.9 78.2 21.1V30H74.2V21.8C74.2 19 72.8 17.6 70.4 17.6C67.9 17.6 66.2 19.3 66.2 22.1V30H62.2V15Z "
    "M90.1 14.2C95 14.2 98.6 17.7 98.6 22.4C98.6 27.1 95 30.6 90.1 30.6C85.2 30.6 81.6 27.1 81.6 22.4C81.6 17.7 85.2 14.2 90.1 14.2ZM90.1 17.6C87.3 17.6 85.5 19.6 85.5 22.4C85.5 25.2 87.3 27.2 90.1 27.2C92.9 27.2 94.7 25.2 94.7 22.4C94.7 19.6 92.9 17.6 90.1 17.6Z "
    "M103.8 10.6H107.8V15H111.7V18.1H107.8V24.7C107.8 26.3 108.6 27.1 110.1 27.1C110.8 27.1 111.4 26.9 112 26.7V29.8C111.1 30.1 110.1 30.3 109 30.3C105.5 30.3 103.8 28.5 103.8 24.9V18.1H101V15H103.8V10.6Z "
    "M122.4 14.2C127.1 14.2 130.1 17.4 130.1 22.1V23.3H116.7C117.1 25.9 119 27.5 121.9 27.5C124 27.5 125.6 26.7 126.7 25.3L129.4 27.5C127.7 29.6 125.2 30.6 121.8 30.6C116.3 30.6 112.7 27.2 112.7 22.4C112.7 17.6 116.4 14.2 122.4 14.2ZM116.8 20.4H126.2C125.9 18.2 124.4 16.9 122.3 16.9C119.6 16.9 117.5 18.2 116.8 20.4Z"
)

V_PATH = "M18 21.5L32 45.5L46 21.5"


def ensure_dirs():
    for d in (BRAND_DIR, PNG_DIR, ICONS_DIR, SPLASH_DIR, ALT_DIR):
        d.mkdir(parents=True, exist_ok=True)


def mark_svg(variant="color", bg_radius=16, maskable=False, size=64, tint=None):
    """
    Concept A ("The V Mark") Round 2 + Indigo Glow.
    Symbol alone is a single stroke path (< 600 bytes!).
    """
    transform = ' transform="translate(32,32) scale(0.76) translate(-32,-32)"' if maskable else ""

    if variant == "mono-black":
        return f'<svg width="{size}" height="{size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><g{transform}><path d="{V_PATH}" stroke="#000000" stroke-width="9.2" stroke-linecap="round" stroke-linejoin="round"/></g></svg>\n'
    if variant in ("mono-white", "mono"):
        return f'<svg width="{size}" height="{size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><g{transform}><path d="{V_PATH}" stroke="#FFFFFF" stroke-width="9.2" stroke-linecap="round" stroke-linejoin="round"/></g></svg>\n'
    if variant == "bare-color":
        return f'<svg width="{size}" height="{size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="vn-b" x1="18" y1="21" x2="46" y2="46" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="{GRAD_A}"/><stop offset="100%" stop-color="{GRAD_B}"/></linearGradient></defs><path d="{V_PATH}" stroke="url(#vn-b)" stroke-width="9.2" stroke-linecap="round" stroke-linejoin="round"/></svg>\n'

    if variant in ("light", "light-bg"):
        return f'<svg width="{size}" height="{size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" rx="{bg_radius}" fill="{LIGHT_BG}"/><g{transform}><path d="{V_PATH}" stroke="{GRAD_B}" stroke-width="9.2" stroke-linecap="round" stroke-linejoin="round"/></g></svg>\n'

    if variant == "ink":
        return f'<svg width="{size}" height="{size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="vn-i" x1="18" y1="21" x2="46" y2="46" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="{GRAD_A}"/><stop offset="100%" stop-color="#5B6CFF"/></linearGradient></defs><rect width="64" height="64" rx="{bg_radius}" fill="{DARK_BG}"/><g{transform}><path d="{V_PATH}" stroke="url(#vn-i)" stroke-width="9.2" stroke-linecap="round" stroke-linejoin="round"/></g></svg>\n'

    if tint == "amber":
        bg = '<rect width="64" height="64" rx="16" fill="#D97706"/>'
    elif tint == "indigo":
        bg = '<rect width="64" height="64" rx="16" fill="#312E81"/>'
    else:
        bg = f'<defs><linearGradient id="vn-g" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="{GRAD_A}"/><stop offset="100%" stop-color="{GRAD_B}"/></linearGradient></defs><rect width="64" height="64" rx="{bg_radius}" fill="url(#vn-g)"/>'

    return f'<svg width="{size}" height="{size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">{bg}<g{transform}><path d="{V_PATH}" stroke="#FFFFFF" stroke-width="9.2" stroke-linecap="round" stroke-linejoin="round"/></g></svg>\n'


def animated_mark_svg():
    return f"""<svg width="96" height="96" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" class="vn-intro-mark">
  <defs>
    <linearGradient id="vn-ag" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="{GRAD_A}"/>
      <stop offset="100%" stop-color="{GRAD_B}"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="16" fill="url(#vn-ag)"/>
  <path class="vn-i-page" pathLength="1" d="{V_PATH}" stroke="#FFFFFF" stroke-width="9.2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
"""


def wordmark_svg(variant="dark-bg"):
    is_light = variant in ("light-bg", "mono-black")
    fill = "#000000" if variant == "mono-black" else "#FFFFFF" if variant == "mono-white" else (TEXT_LIGHT if is_light else TEXT_DARK)
    bg = f'<rect width="136" height="40" fill="{DARK_BG if variant == "dark-bg" else LIGHT_BG}"/>' if variant in ("dark-bg", "light-bg") else ""
    return f'<svg width="136" height="40" viewBox="0 0 136 40" fill="none" xmlns="http://www.w3.org/2000/svg">{bg}<path d="{WORDMARK_PATHS}" fill="{fill}"/></svg>\n'


def lockup_horizontal_svg(variant="dark-bg"):
    is_light = variant in ("light-bg", "mono-black")
    bg = f'<rect width="208" height="64" rx="12" fill="{DARK_BG if variant == "dark-bg" else LIGHT_BG}"/>' if variant in ("dark-bg", "light-bg") else ""
    mark_var = "mono-black" if variant == "mono-black" else "mono-white" if variant == "mono-white" else ("light-bg" if is_light else "color")
    fill = "#000000" if variant == "mono-black" else "#FFFFFF" if variant == "mono-white" else (TEXT_LIGHT if is_light else TEXT_DARK)
    inner = mark_svg(variant=mark_var, bg_radius=14).replace('<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">', '').replace('</svg>', '')
    return f'<svg width="208" height="64" viewBox="0 0 208 64" fill="none" xmlns="http://www.w3.org/2000/svg">{bg}<g transform="translate(8,10) scale(0.68)">{inner}</g><g transform="translate(60,12)"><path d="{WORDMARK_PATHS}" fill="{fill}"/></g></svg>\n'


def lockup_stacked_svg(variant="dark-bg"):
    is_light = variant in ("light-bg", "mono-black")
    bg = f'<rect width="180" height="128" rx="14" fill="{DARK_BG if variant == "dark-bg" else LIGHT_BG}"/>' if variant in ("dark-bg", "light-bg") else ""
    mark_var = "mono-black" if variant == "mono-black" else "mono-white" if variant == "mono-white" else ("light-bg" if is_light else "color")
    fill = "#000000" if variant == "mono-black" else "#FFFFFF" if variant == "mono-white" else (TEXT_LIGHT if is_light else TEXT_DARK)
    inner = mark_svg(variant=mark_var, bg_radius=16).replace('<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">', '').replace('</svg>', '')
    return f'<svg width="180" height="128" viewBox="0 0 180 128" fill="none" xmlns="http://www.w3.org/2000/svg">{bg}<g transform="translate(58,12)">{inner}</g><g transform="translate(22,82)"><path d="{WORDMARK_PATHS}" fill="{fill}"/></g></svg>\n'


def og_or_banner_svg(width=1200, height=630):
    inner = mark_svg("color", bg_radius=16).replace('<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">', '').replace('</svg>', '')
    scale = 2.4 if height > 550 else 2.0
    mark_x = (width - 64 * scale) / 2
    mark_y = 110 if height > 550 else 75
    wm_scale = 2.0 if height > 550 else 1.7
    wm_x = (width - 136 * wm_scale) / 2
    wm_y = mark_y + 64 * scale + 28
    return f'<svg width="{width}" height="{height}" viewBox="0 0 {width} {height}" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="{width}" height="{height}" fill="{DARK_BG}"/><g transform="translate({mark_x},{mark_y}) scale({scale})">{inner}</g><g transform="translate({wm_x},{wm_y}) scale({wm_scale})"><path d="{WORDMARK_PATHS}" fill="{TEXT_DARK}"/></g></svg>\n'


def brand_sheet_svg():
    p_m = mark_svg("color").replace('<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">', '').replace('</svg>', '')
    l_m = mark_svg("light-bg").replace('<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">', '').replace('</svg>', '')
    i_m = mark_svg("ink").replace('<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">', '').replace('</svg>', '')
    return f'<svg width="1200" height="720" viewBox="0 0 1200 720" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="1200" height="720" fill="{DARK_BG}"/><g transform="translate(80,72) scale(1.5)">{p_m}</g><g transform="translate(200,88) scale(1.8)"><path d="{WORDMARK_PATHS}" fill="{TEXT_DARK}"/></g><rect x="80" y="220" width="320" height="220" rx="16" fill="#161B22"/><g transform="translate(176,266) scale(2)">{p_m}</g><rect x="440" y="220" width="320" height="220" rx="16" fill="{LIGHT_BG}"/><g transform="translate(536,266) scale(2)">{l_m}</g><rect x="800" y="220" width="320" height="220" rx="16" fill="#161B22"/><g transform="translate(896,266) scale(2)">{i_m}</g><rect x="80" y="480" width="320" height="80" rx="12" fill="{GRAD_A}"/><rect x="440" y="480" width="320" height="80" rx="12" fill="{GRAD_B}"/><rect x="800" y="480" width="320" height="80" rx="12" fill="{LIGHT_BG}"/></svg>\n'


def rasterize_svg_chrome(svg_content: str, width: int, height: int, out_png: Path, transparent: bool = False):
    with tempfile.TemporaryDirectory() as tmp:
        html_path = Path(tmp) / "render.html"
        bg_css = "transparent" if transparent else DARK_BG
        html = f'<!DOCTYPE html><html><head><meta charset="utf-8"><style>*{{margin:0;padding:0}}html,body{{width:{width}px;height:{height}px;background:{bg_css};overflow:hidden}}svg{{display:block;width:{width}px;height:{height}px}}</style></head><body>{svg_content}</body></html>'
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
    canvas.paste(resized, ((width - mark_size) // 2, (height - mark_size) // 2), resized)
    canvas.save(out_path, format="PNG", optimize=True)


def build_contact_sheet(color_512: Path, light_512: Path, out_path: Path):
    sizes = [16, 24, 32, 48, 64, 180, 512]
    sheet = Image.new("RGB", (1260, 1500), "#11141B")
    draw = ImageDraw.Draw(sheet)
    dark_img = Image.open(color_512).convert("RGBA")
    light_img = Image.open(light_512).convert("RGBA")

    draw.text((40, 24), "Veilnote Contact Sheet - Concept A (The V Mark) Indigo Glow", fill="#E8ECF1")
    draw.text((40, 46), "Sizes: 16, 24, 32, 48, 64, 180, 512 px | Dark, Light, Grayscale & Blur Check", fill="#8A96A6")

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

    # Grayscale + Blur Test row
    draw.rounded_rectangle([32, 1234, 1228, 1468], radius=16, fill="#1B2028", outline="#2A3340")
    draw.text((52, 1250), "GRAYSCALE, SQUINT & BLUR TEST (32, 64, 128 px)", fill="#8A96A6")
    gx = 52
    for s in [32, 64, 128]:
        gray = ImageOps.grayscale(dark_img.resize((s, s), Image.Resampling.LANCZOS)).convert("RGBA")
        sheet.paste(gray, (gx, 1288))
        gx += s + 32
    blurred = dark_img.resize((128, 128), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(radius=4))
    sheet.paste(blurred, (gx + 40, 1288), blurred)
    draw.text((gx + 40, 1424), "Blur r=4", fill="#8A96A6")

    sheet.save(out_path, format="PNG", optimize=True)


def build_maskable_preview(maskable_512: Path, out_path: Path):
    src = Image.open(maskable_512).convert("RGBA").resize((240, 240), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (840, 320), "#11141B")
    draw = ImageDraw.Draw(canvas)
    draw.text((28, 20), "Maskable Safe-Zone Crop Preview (Circle, Squircle, Rounded Square)", fill="#E8ECF1")
    for i, shape in enumerate(["circle", "squircle", "rounded"]):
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


def build_homescreen_mockup(color_512: Path, out_path: Path):
    canvas = Image.new("RGB", (780, 260), "#12151E")
    draw = ImageDraw.Draw(canvas)
    draw.text((32, 22), "Phone Home-Screen Wallpaper Mockup", fill="#E8ECF1")
    colors = ["#2A3040", "#1F2D27", None, "#2F2622", "#262A36"]
    labels = ["Calendar", "Focus", "Veilnote", "Mail", "Files"]
    icon_img = Image.open(color_512).convert("RGBA").resize((104, 104), Image.Resampling.LANCZOS)
    for i, c in enumerate(colors):
        x = 36 + i * 146
        y = 76
        if c is None:
            mask = Image.new("L", (104, 104), 0)
            ImageDraw.Draw(mask).rounded_rectangle([0, 0, 103, 103], radius=26, fill=255)
            canvas.paste(icon_img, (x, y), mask)
        else:
            draw.rounded_rectangle([x, y, x + 104, y + 104], radius=26, fill=c)
            draw.ellipse([x + 34, y + 34, x + 70, y + 70], fill="#4B5570")
        draw.text((x + 28, y + 116), labels[i], fill="#E8ECF1" if c is None else "#8A96A6")
    canvas.save(out_path, format="PNG", optimize=True)


def main():
    ensure_dirs()

    for var in ("color", "dark-bg", "light-bg", "mono-black", "mono-white"):
        mv = "ink" if var == "dark-bg" else var
        (BRAND_DIR / f"veilnote-mark-{var}.svg").write_text(mark_svg(mv), encoding="utf-8")
        (BRAND_DIR / f"veilnote-wordmark-{var}.svg").write_text(wordmark_svg(var), encoding="utf-8")
        (BRAND_DIR / f"lockup-horizontal-{var}.svg").write_text(lockup_horizontal_svg(var), encoding="utf-8")
        (BRAND_DIR / f"lockup-stacked-{var}.svg").write_text(lockup_stacked_svg(var), encoding="utf-8")

    (BRAND_DIR / "veilnote-mark.svg").write_text(mark_svg("bare-color"), encoding="utf-8")
    (BRAND_DIR / "veilnote-wordmark.svg").write_text(wordmark_svg("color"), encoding="utf-8")
    (BRAND_DIR / "lockup-horizontal.svg").write_text(lockup_horizontal_svg("dark-bg"), encoding="utf-8")
    (BRAND_DIR / "lockup-stacked.svg").write_text(lockup_stacked_svg("dark-bg"), encoding="utf-8")
    (BRAND_DIR / "mark-dark.svg").write_text(mark_svg("color"), encoding="utf-8")
    (BRAND_DIR / "mark-light.svg").write_text(mark_svg("light-bg"), encoding="utf-8")
    (BRAND_DIR / "mark-mono.svg").write_text(mark_svg("mono-white"), encoding="utf-8")
    (BRAND_DIR / "mark-transparent.svg").write_text(mark_svg("bare-color"), encoding="utf-8")
    (BRAND_DIR / "mark-animated.svg").write_text(animated_mark_svg(), encoding="utf-8")
    (BRAND_DIR / "notification-badge.svg").write_text(mark_svg("mono-white", size=96), encoding="utf-8")
    (BRAND_DIR / "notification-icon.svg").write_text(mark_svg("color"), encoding="utf-8")
    (BRAND_DIR / "brand-sheet.svg").write_text(brand_sheet_svg(), encoding="utf-8")

    (ICONS_DIR / "icon-192.svg").write_text(mark_svg("color", size=192), encoding="utf-8")
    (ICONS_DIR / "icon-512.svg").write_text(mark_svg("color", size=512), encoding="utf-8")
    (ICONS_DIR / "favicon.svg").write_text(mark_svg("color", size=64), encoding="utf-8")

    # PNGs 256..2048
    rasterize_svg_chrome(mark_svg("bare-color", size=2048), 2048, 2048, PNG_DIR / "veilnote-mark-transparent-2048.png", transparent=True)
    rasterize_svg_chrome(mark_svg("color", bg_radius=0, size=2048), 2048, 2048, PNG_DIR / "veilnote-mark-solid-2048.png")
    trans_2048 = Image.open(PNG_DIR / "veilnote-mark-transparent-2048.png")
    solid_2048 = Image.open(PNG_DIR / "veilnote-mark-solid-2048.png")
    for sz in (1024, 512, 256):
        trans_2048.resize((sz, sz), Image.Resampling.LANCZOS).save(PNG_DIR / f"veilnote-mark-transparent-{sz}.png", optimize=True)
        solid_2048.resize((sz, sz), Image.Resampling.LANCZOS).save(PNG_DIR / f"veilnote-mark-solid-{sz}.png", optimize=True)

    solid_2048.resize((512, 512), Image.Resampling.LANCZOS).save(ICONS_DIR / "icon-512.png", optimize=True)
    solid_2048.resize((192, 192), Image.Resampling.LANCZOS).save(ICONS_DIR / "icon-192.png", optimize=True)
    solid_2048.resize((180, 180), Image.Resampling.LANCZOS).save(ICONS_DIR / "apple-touch-icon.png", optimize=True)
    rasterize_svg_chrome(mark_svg("color", bg_radius=0, maskable=True, size=512), 512, 512, ICONS_DIR / "icon-512-maskable.png")
    Image.open(ICONS_DIR / "icon-512-maskable.png").resize((192, 192), Image.Resampling.LANCZOS).save(ICONS_DIR / "icon-192-maskable.png", optimize=True)
    rasterize_svg_chrome(mark_svg("color", bg_radius=16, size=150), 150, 150, ICONS_DIR / "mstile-150x150.png", transparent=True)

    rasterize_svg_chrome(mark_svg("light-bg", bg_radius=16, size=512), 512, 512, ALT_DIR / "icon-light-512.png", transparent=True)
    rasterize_svg_chrome(mark_svg("color", bg_radius=16, size=512), 512, 512, ALT_DIR / "icon-dark-512.png", transparent=True)
    rasterize_svg_chrome(mark_svg("color", bg_radius=16, size=512, tint="amber"), 512, 512, ALT_DIR / "icon-amber-512.png", transparent=True)
    rasterize_svg_chrome(mark_svg("color", bg_radius=16, size=512, tint="indigo"), 512, 512, ALT_DIR / "icon-indigo-512.png", transparent=True)

    rasterize_svg_chrome(mark_svg("color", bg_radius=16, size=32), 32, 32, ICONS_DIR / "favicon-32x32.png", transparent=True)
    rasterize_svg_chrome(mark_svg("color", bg_radius=16, size=16), 16, 16, ICONS_DIR / "favicon-16x16.png", transparent=True)
    Image.open(ICONS_DIR / "favicon-32x32.png").convert("RGBA").save(ICONS_DIR / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32)])

    rasterize_svg_chrome(mark_svg("mono-white", size=96), 96, 96, ICONS_DIR / "notification-badge.png", transparent=True)
    rasterize_svg_chrome(mark_svg("color", bg_radius=16, size=192), 192, 192, ICONS_DIR / "notification-icon.png", transparent=True)

    rasterize_svg_chrome(og_or_banner_svg(1200, 630), 1200, 630, BRAND_DIR / "og-preview.png")
    rasterize_svg_chrome(og_or_banner_svg(1500, 500), 1500, 500, BRAND_DIR / "brand-banner.png")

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

    build_contact_sheet(ALT_DIR / "icon-dark-512.png", ALT_DIR / "icon-light-512.png", BRAND_DIR / "contact-sheet.png")
    build_maskable_preview(ICONS_DIR / "icon-512-maskable.png", BRAND_DIR / "maskable-preview.png")
    build_homescreen_mockup(ICONS_DIR / "icon-512.png", BRAND_DIR / "homescreen-mockup.png")

    print("Concept A (The V Mark) brand assets generated successfully.")


if __name__ == "__main__":
    main()

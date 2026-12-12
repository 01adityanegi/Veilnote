#!/usr/bin/env python3
"""
Veilnote Brand Asset Generator (Concept 1: Folded Veil Page)
Generates master SVGs, PWA icons (any & maskable), favicons, iOS startup images,
notification badge/icon, social preview, alternate icons, and legibility contact sheet.
Zero external services; uses local Chrome headless + Pillow (PIL).
"""

import json
import os
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BRAND_DIR = ROOT / "public" / "assets" / "brand"
ICONS_DIR = ROOT / "public" / "assets" / "icons"
SPLASH_DIR = ROOT / "public" / "assets" / "splash"
ALT_DIR = BRAND_DIR / "alt"
DOCS_DIR = ROOT / "docs"

CHROME_BIN = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# Palette (matches tokens.css)
DARK_BG = "#0E1116"
DARK_BG_TOP = "#141923"
LIGHT_BG = "#F7F5F0"
LIGHT_SURFACE = "#FFFFFF"
INDIGO_START = "#7C8CFF"
INDIGO_END = "#5B6CFF"
INDIGO_LIGHT_START = "#4F5BD5"
INDIGO_LIGHT_END = "#3E48B8"
AMBER = "#E6B87A"
AMBER_LIGHT = "#C58B3E"
INK_TEXT = "#1A1D23"
DARK_TEXT = "#E8ECF1"
DARK_MUTED = "#8A96A6"
LIGHT_MUTED = "#5A6270"

# iOS & iPadOS startup screen sizes (width, height, device-width, device-height, ratio)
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


def ensure_dirs():
    for d in (BRAND_DIR, ICONS_DIR, SPLASH_DIR, ALT_DIR, DOCS_DIR):
        d.mkdir(parents=True, exist_ok=True)


def mark_svg(variant="dark", bg_radius=16, maskable=False, size=64, tint=None):
    """
    Studio-grade layered iOS app icon: Folded Veil Page.
    Uses solid dimensional planes (not thin wireframes) so it reads crisply at 16px and 1024px.
    Safe zone for maskable: inner 72% around center (32, 32).
    """
    is_light = variant == "light"
    is_mono = variant == "mono"
    is_transparent = variant in ("transparent", "mono")

    bg_top = "#181E2C"
    bg_bot = "#0B0E14"
    if is_light:
        bg_top = "#FFFFFF"
        bg_bot = "#EDE8DF"
    elif tint == "amber":
        bg_top = "#231B12"
        bg_bot = "#100C08"
    elif tint == "indigo":
        bg_top = "#181F3D"
        bg_bot = "#0C1022"

    ind_a = INDIGO_LIGHT_START if is_light else "#8B9BFF"
    ind_b = INDIGO_LIGHT_END if is_light else "#4D5EFF"
    amb_a = "#F0C78E" if not is_light else "#D99B4E"
    amb_b = "#D49B54" if not is_light else "#B37428"
    page_top = "#FFFFFF" if is_light else "#252D3F"
    page_bot = "#F5F2EB" if is_light else "#1A202E"
    page_stroke = "rgba(79,91,213,0.22)" if is_light else "rgba(124,140,255,0.28)"

    transform = ' transform="translate(32,32) scale(0.72) translate(-32,-32)"' if maskable else ""

    if is_mono:
        return f"""<svg width="{size}" height="{size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <g{transform}>
    <path d="M17 13.5C17 11.567 18.567 10 20.5 10H37.5L47 19.5V50.5C47 52.433 45.433 54 43.5 54H20.5C18.567 54 17 52.433 17 50.5V13.5Z" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/>
    <path d="M37.5 10V17.5C37.5 18.6046 38.3954 19.5 39.5 19.5H47L37.5 10Z" fill="currentColor"/>
    <path d="M17 34.5C23.5 29.5 29 41.5 34.5 38C40 34.5 42.5 30 47 32V50.5C47 52.433 45.433 54 43.5 54H20.5C18.567 54 17 52.433 17 50.5V34.5Z" fill="currentColor" fill-opacity="0.32"/>
  </g>
</svg>
"""

    bg_layer = ""
    if not is_transparent:
        rim = "rgba(255,255,255,0.09)" if not is_light else "rgba(26,29,35,0.08)"
        bg_layer = (
            f'<rect width="64" height="64" rx="{bg_radius}" fill="url(#vn-bg)"/>'
            f'<rect x="0.75" y="0.75" width="62.5" height="62.5" rx="{max(0, bg_radius - 1)}" stroke="{rim}" stroke-width="1.5"/>'
        )

    return f"""<svg width="{size}" height="{size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="vn-bg" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="{bg_top}"/>
      <stop offset="100%" stop-color="{bg_bot}"/>
    </linearGradient>
    <linearGradient id="vn-page" x1="17" y1="10" x2="47" y2="54" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="{page_top}"/>
      <stop offset="100%" stop-color="{page_bot}"/>
    </linearGradient>
    <linearGradient id="vn-indigo" x1="17" y1="28" x2="47" y2="54" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="{ind_a}"/>
      <stop offset="100%" stop-color="{ind_b}"/>
    </linearGradient>
    <linearGradient id="vn-amber" x1="37" y1="10" x2="47" y2="20" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="{amb_a}"/>
      <stop offset="100%" stop-color="{amb_b}"/>
    </linearGradient>
  </defs>
  {bg_layer}
  <g{transform}>
    <!-- Elevated Page Body -->
    <path d="M17 13.5C17 11.567 18.567 10 20.5 10H37.5L47 19.5V50.5C47 52.433 45.433 54 43.5 54H20.5C18.567 54 17 52.433 17 50.5V13.5Z" fill="url(#vn-page)" stroke="{page_stroke}" stroke-width="1.2"/>
    <!-- Subtle ruled lines on open upper half -->
    <rect x="22.5" y="18.5" width="11" height="2.4" rx="1.2" fill="{ind_a}" fill-opacity="0.45"/>
    <rect x="22.5" y="24" width="15" height="2.4" rx="1.2" fill="{ind_a}" fill-opacity="0.28"/>
    <!-- Dimensional Folded Corner -->
    <path d="M37.5 10V17.5C37.5 18.6046 38.3954 19.5 39.5 19.5H47L37.5 10Z" fill="url(#vn-amber)"/>
    <!-- Layered Veil Wave (subtle V-dip) -->
    <path d="M17 34.5C23.5 29.5 29 41.5 34.5 38C40 34.5 42.5 30 47 32V50.5C47 52.433 45.433 54 43.5 54H20.5C18.567 54 17 52.433 17 50.5V34.5Z" fill="url(#vn-indigo)"/>
    <!-- Amber Veil Crest -->
    <path d="M17 34.5C23.5 29.5 29 41.5 34.5 38C40 34.5 42.5 30 47 32" stroke="url(#vn-amber)" stroke-width="2.2" stroke-linecap="round"/>
  </g>
</svg>
"""


def animated_mark_svg():
    """Animated SVG for the intro (stroke draw, fold settle, veil sweep) using CSS only."""
    return f"""<svg width="96" height="96" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" class="vn-intro-mark">
  <defs>
    <linearGradient id="vn-intro-indigo" x1="16" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="{INDIGO_START}"/>
      <stop offset="100%" stop-color="{INDIGO_END}"/>
    </linearGradient>
    <clipPath id="vn-intro-veil-clip">
      <rect class="vn-veil-reveal" x="16" y="28" width="32" height="26"/>
    </clipPath>
  </defs>
  <path class="vn-path-page" d="M18 14C18 12.8954 18.8954 12 20 12H37L46 21V50C46 51.1046 45.1046 52 44 52H20C18.8954 52 18 51.1046 18 50V14Z" stroke="url(#vn-intro-indigo)" stroke-width="3.2" stroke-linejoin="round"/>
  <path class="vn-path-fold" d="M37 12V19C37 20.1046 37.8954 21 39 21H46" stroke="{AMBER}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="vn-path-veil-fill" clip-path="url(#vn-intro-veil-clip)" d="M18 35C25 30 39 40 46 33V50C46 51.1046 45.1046 52 44 52H20C18.8954 52 18 51.1046 18 50V35Z" fill="url(#vn-intro-indigo)" fill-opacity="0.30"/>
  <path class="vn-path-veil-line" d="M18 35C25 30 39 40 46 33" stroke="{AMBER}" stroke-width="2.4" stroke-linecap="round"/>
</svg>
"""


def notification_badge_svg():
    """Monochrome, transparent, simple silhouette for Android status bar badge."""
    return """<svg width="96" height="96" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M19 13C19 11.8954 19.8954 11 21 11H38L47 20V51C47 52.1046 46.1046 53 45 53H21C19.8954 53 19 52.1046 19 51V13Z" stroke="#FFFFFF" stroke-width="5" stroke-linejoin="round"/>
  <path d="M38 11V18C38 19.1046 38.8954 20 40 20H47" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M19 35C26 30 39 40 47 33V51C47 52.1046 46.1046 53 45 53H21C19.8954 53 19 52.1046 19 51V35Z" fill="#FFFFFF"/>
</svg>
"""


def wordmark_svg(variant="dark"):
    color = DARK_TEXT if variant == "dark" else INK_TEXT
    return f"""<svg width="160" height="40" viewBox="0 0 160 40" fill="none" xmlns="http://www.w3.org/2000/svg">
  <text x="2" y="29" fill="{color}" font-family="Fraunces, Georgia, serif" font-size="28" font-weight="600" letter-spacing="-0.02em">Veilnote</text>
</svg>
"""


def lockup_horizontal_svg(variant="dark"):
    color = DARK_TEXT if variant == "dark" else INK_TEXT
    muted = DARK_MUTED if variant == "dark" else LIGHT_MUTED
    inner = mark_svg(variant=variant, bg_radius=14, size=48)
    inner_body = "\n".join(inner.splitlines()[1:-1])
    return f"""<svg width="260" height="64" viewBox="0 0 260 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <g transform="translate(4,8) scale(0.75)">
    {inner_body}
  </g>
  <text x="64" y="34" fill="{color}" font-family="Fraunces, Georgia, serif" font-size="26" font-weight="600" letter-spacing="-0.02em">Veilnote</text>
  <text x="65" y="50" fill="{muted}" font-family="Inter, sans-serif" font-size="11" font-weight="500" letter-spacing="0.02em">Write openly. Hide quietly.</text>
</svg>
"""


def lockup_stacked_svg(variant="dark"):
    color = DARK_TEXT if variant == "dark" else INK_TEXT
    muted = DARK_MUTED if variant == "dark" else LIGHT_MUTED
    inner = mark_svg(variant=variant, bg_radius=16, size=64)
    inner_body = "\n".join(inner.splitlines()[1:-1])
    return f"""<svg width="220" height="148" viewBox="0 0 220 148" fill="none" xmlns="http://www.w3.org/2000/svg">
  <g transform="translate(78,12)">
    {inner_body}
  </g>
  <text x="110" y="106" text-anchor="middle" fill="{color}" font-family="Fraunces, Georgia, serif" font-size="26" font-weight="600" letter-spacing="-0.02em">Veilnote</text>
  <text x="110" y="128" text-anchor="middle" fill="{muted}" font-family="Inter, sans-serif" font-size="12" font-weight="500">Write openly. Hide quietly.</text>
</svg>
"""


def og_preview_svg():
    inner = mark_svg(variant="dark", bg_radius=20, size=64)
    inner_body = "\n".join(inner.splitlines()[1:-1])
    return f"""<svg width="1200" height="630" viewBox="0 0 1200 630" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="og-glow" cx="50%" cy="35%" r="60%">
      <stop offset="0%" stop-color="#5B6CFF" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#0E1116" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="{DARK_BG}"/>
  <rect width="1200" height="630" fill="url(#og-glow)"/>
  <g transform="translate(520,125) scale(2.5)">
    {inner_body}
  </g>
  <text x="600" y="365" text-anchor="middle" fill="{DARK_TEXT}" font-family="Fraunces, Georgia, serif" font-size="76" font-weight="600" letter-spacing="-0.025em">Veilnote</text>
  <text x="600" y="425" text-anchor="middle" fill="{DARK_MUTED}" font-family="Inter, sans-serif" font-size="28" font-weight="500">Write openly. Hide quietly.</text>
  <text x="600" y="510" text-anchor="middle" fill="{AMBER}" font-family="Inter, sans-serif" font-size="20" font-weight="500" letter-spacing="0.06em">PRIVATE NOTES · TASKS · RITUALS · WHITEBOARD</text>
</svg>
"""


def rasterize_svg_chrome(svg_content: str, width: int, height: int, out_png: Path, transparent: bool = False):
    """Render an SVG string to an exact-size PNG using local Chrome headless."""
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        html_path = tmp_dir / "render.html"
        bg_css = "transparent" if transparent else "#0E1116"
        html = f"""<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
* {{ margin: 0; padding: 0; }}
html, body {{ width: {width}px; height: {height}px; background: {bg_css}; overflow: hidden; }}
svg {{ display: block; width: {width}px; height: {height}px; }}
</style></head><body>{svg_content}</body></html>"""
        html_path.write_text(html, encoding="utf-8")
        cmd = [
            CHROME_BIN,
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            f"--window-size={width},{height}",
            "--force-device-scale-factor=1",
            "--default-background-color=00000000" if transparent else "--default-background-color=0E1116ff",
            f"--screenshot={out_png}",
            html_path.as_uri(),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def generate_splash_png(width: int, height: int, bg_hex: str, mark_img: Image.Image, out_path: Path):
    """Compose an iOS startup splash image cleanly using Pillow."""
    canvas = Image.new("RGB", (width, height), bg_hex)
    mark_size = max(120, min(width, height) // 5)
    resized = mark_img.resize((mark_size, mark_size), Image.Resampling.LANCZOS)
    x = (width - mark_size) // 2
    y = (height - mark_size) // 2
    if resized.mode == "RGBA":
        canvas.paste(resized, (x, y), resized)
    else:
        canvas.paste(resized, (x, y))
    canvas.save(out_path, format="PNG", optimize=True)


def build_contact_sheet(dark_512: Path, light_512: Path, mono_512: Path, out_path: Path):
    """Render a legibility contact sheet at 16, 24, 32, 48, 180, and 512 px on dark & light."""
    sizes = [16, 24, 32, 48, 180, 512]
    sheet_w = 1180
    sheet_h = 1220
    sheet = Image.new("RGB", (sheet_w, sheet_h), "#11141B")
    draw = ImageDraw.Draw(sheet)

    dark_img = Image.open(dark_512).convert("RGBA")
    light_img = Image.open(light_512).convert("RGBA")

    # Header
    draw.text((40, 28), "Veilnote Logo Legibility Contact Sheet (Concept 1: Folded Veil Page)", fill="#E8ECF1")
    draw.text((40, 52), "Sizes: 16, 24, 32, 48, 180, 512 px | Tested on Dark (#0E1116) and Light (#F7F5F0)", fill="#8A96A6")

    # Dark strip
    draw.rounded_rectangle([32, 88, 1148, 636], radius=16, fill="#0E1116", outline="#2A3340")
    draw.text((52, 104), "DARK THEME (#0E1116)", fill="#8A96A6")
    x = 52
    for s in sizes:
        tile = dark_img.resize((s, s), Image.Resampling.LANCZOS)
        y = 140 + (512 - s) // 2 if s <= 180 else 132
        if s == 512:
            x = 610
            y = 112
        sheet.paste(tile, (x, y), tile)
        draw.text((x, y + s + 8), f"{s}px", fill="#8A96A6")
        if s < 512:
            x += max(s + 36, 68)

    # Light strip
    draw.rounded_rectangle([32, 656, 1148, 1200], radius=16, fill="#F7F5F0", outline="#E0DACE")
    draw.text((52, 672), "LIGHT THEME (#F7F5F0)", fill="#5A6270")
    x = 52
    for s in sizes:
        tile = light_img.resize((s, s), Image.Resampling.LANCZOS)
        y = 708 + (512 - s) // 2 if s <= 180 else 700
        if s == 512:
            x = 610
            y = 680
        sheet.paste(tile, (x, y), tile)
        draw.text((x, y + s + 8), f"{s}px", fill="#5A6270")
        if s < 512:
            x += max(s + 36, 68)

    sheet.save(out_path, format="PNG", optimize=True)


def main():
    ensure_dirs()

    # 1. Write master SVGs
    (BRAND_DIR / "mark-dark.svg").write_text(mark_svg("dark", bg_radius=16), encoding="utf-8")
    (BRAND_DIR / "mark-light.svg").write_text(mark_svg("light", bg_radius=16), encoding="utf-8")
    (BRAND_DIR / "mark-mono.svg").write_text(mark_svg("mono"), encoding="utf-8")
    (BRAND_DIR / "mark-transparent.svg").write_text(mark_svg("transparent"), encoding="utf-8")
    (BRAND_DIR / "mark-animated.svg").write_text(animated_mark_svg(), encoding="utf-8")
    (BRAND_DIR / "wordmark-dark.svg").write_text(wordmark_svg("dark"), encoding="utf-8")
    (BRAND_DIR / "wordmark-light.svg").write_text(wordmark_svg("light"), encoding="utf-8")
    (BRAND_DIR / "lockup-horizontal-dark.svg").write_text(lockup_horizontal_svg("dark"), encoding="utf-8")
    (BRAND_DIR / "lockup-horizontal-light.svg").write_text(lockup_horizontal_svg("light"), encoding="utf-8")
    (BRAND_DIR / "lockup-stacked-dark.svg").write_text(lockup_stacked_svg("dark"), encoding="utf-8")
    (BRAND_DIR / "lockup-stacked-light.svg").write_text(lockup_stacked_svg("light"), encoding="utf-8")
    (BRAND_DIR / "notification-badge.svg").write_text(notification_badge_svg(), encoding="utf-8")
    (BRAND_DIR / "notification-icon.svg").write_text(mark_svg("dark", bg_radius=16), encoding="utf-8")
    (BRAND_DIR / "og-preview.svg").write_text(og_preview_svg(), encoding="utf-8")

    # Replace existing SVG icons in /public/assets/icons/
    (ICONS_DIR / "icon-192.svg").write_text(mark_svg("dark", bg_radius=16, size=192), encoding="utf-8")
    (ICONS_DIR / "icon-512.svg").write_text(mark_svg("dark", bg_radius=16, size=512), encoding="utf-8")
    (ICONS_DIR / "favicon.svg").write_text(mark_svg("dark", bg_radius=16, size=64), encoding="utf-8")

    # 2. Rasterize PNGs via Chrome headless
    rasterize_svg_chrome(mark_svg("dark", bg_radius=0, size=512), 512, 512, ICONS_DIR / "icon-512.png")
    rasterize_svg_chrome(mark_svg("dark", bg_radius=0, maskable=True, size=512), 512, 512, ICONS_DIR / "icon-512-maskable.png")
    rasterize_svg_chrome(mark_svg("dark", bg_radius=0, size=192), 192, 192, ICONS_DIR / "icon-192.png")
    rasterize_svg_chrome(mark_svg("dark", bg_radius=0, maskable=True, size=192), 192, 192, ICONS_DIR / "icon-192-maskable.png")
    rasterize_svg_chrome(mark_svg("dark", bg_radius=0, size=180), 180, 180, ICONS_DIR / "apple-touch-icon.png")
    rasterize_svg_chrome(mark_svg("dark", bg_radius=16, size=150), 150, 150, ICONS_DIR / "mstile-150x150.png")

    # Light & mono 512 for contact sheet and alternates
    rasterize_svg_chrome(mark_svg("light", bg_radius=16, size=512), 512, 512, ALT_DIR / "icon-light-512.png", transparent=True)
    rasterize_svg_chrome(mark_svg("dark", bg_radius=16, size=512), 512, 512, ALT_DIR / "icon-dark-512.png", transparent=True)
    rasterize_svg_chrome(mark_svg("dark", bg_radius=16, size=512, tint="amber"), 512, 512, ALT_DIR / "icon-amber-512.png", transparent=True)
    rasterize_svg_chrome(mark_svg("dark", bg_radius=16, size=512, tint="indigo"), 512, 512, ALT_DIR / "icon-indigo-512.png", transparent=True)

    # Favicons (32, 16, ICO)
    rasterize_svg_chrome(mark_svg("dark", bg_radius=16, size=32), 32, 32, ICONS_DIR / "favicon-32x32.png", transparent=True)
    rasterize_svg_chrome(mark_svg("dark", bg_radius=16, size=16), 16, 16, ICONS_DIR / "favicon-16x16.png", transparent=True)
    fav32 = Image.open(ICONS_DIR / "favicon-32x32.png").convert("RGBA")
    fav16 = Image.open(ICONS_DIR / "favicon-16x16.png").convert("RGBA")
    fav32.save(ICONS_DIR / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32)])

    # Notification badge (96x96 transparent mono) & icon (192x192)
    rasterize_svg_chrome(notification_badge_svg(), 96, 96, ICONS_DIR / "notification-badge.png", transparent=True)
    rasterize_svg_chrome(mark_svg("dark", bg_radius=16, size=192), 192, 192, ICONS_DIR / "notification-icon.png", transparent=True)

    # Social preview (1200x630)
    rasterize_svg_chrome(og_preview_svg(), 1200, 630, BRAND_DIR / "og-preview.png")

    # 3. iOS startup images (light & dark)
    mark_dark_rgba = Image.open(ALT_DIR / "icon-dark-512.png").convert("RGBA")
    mark_light_rgba = Image.open(ALT_DIR / "icon-light-512.png").convert("RGBA")
    splash_manifest = []
    for name, w, h, dw, dh, ratio in IOS_SPLASH_SIZES:
        dark_out = SPLASH_DIR / f"splash-{name}-dark.png"
        light_out = SPLASH_DIR / f"splash-{name}-light.png"
        generate_splash_png(w, h, DARK_BG, mark_dark_rgba, dark_out)
        generate_splash_png(w, h, LIGHT_BG, mark_light_rgba, light_out)
        splash_manifest.append({
            "name": name, "w": w, "h": h, "dw": dw, "dh": dh, "ratio": ratio,
            "dark": f"/assets/splash/{dark_out.name}",
            "light": f"/assets/splash/{light_out.name}",
        })
    (SPLASH_DIR / "startup-images.json").write_text(json.dumps(splash_manifest, indent=2), encoding="utf-8")

    # 4. Legibility contact sheet
    build_contact_sheet(
        ALT_DIR / "icon-dark-512.png",
        ALT_DIR / "icon-light-512.png",
        ALT_DIR / "icon-dark-512.png",
        BRAND_DIR / "contact-sheet.png",
    )

    print("Brand assets generated successfully.")


if __name__ == "__main__":
    main()

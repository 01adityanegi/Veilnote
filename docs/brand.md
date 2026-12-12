# Veilnote Brand Guide

**Name:** Veilnote  
**Tagline:** Write openly. Hide quietly.  
**Mark:** Concept 1 — Folded Veil Page (`64x64` geometric grid, continuous-curvature corners).

---

## 1. Logo Mark & Lockups

All brand assets are generated from master SVGs via `scripts/generate_brand_assets.py` and stored under `public/assets/brand/` and `public/assets/icons/`:

- **Master Mark:** `mark-dark.svg`, `mark-light.svg`, `mark-mono.svg`, `mark-transparent.svg`, `mark-animated.svg`
- **Wordmark:** `wordmark-dark.svg`, `wordmark-light.svg` (set in **Fraunces**, weight `600`, `-0.02em` tracking)
- **Horizontal Lockup:** `lockup-horizontal-dark.svg`, `lockup-horizontal-light.svg`
- **Stacked Lockup:** `lockup-stacked-dark.svg`, `lockup-stacked-light.svg`
- **Notification Assets:** `notification-badge.svg` / `notification-badge.png` (monochrome white silhouette on transparent), `notification-icon.png` (`192x192`)
- **Social Preview:** `og-preview.png` (`1200x630`)

---

## 2. Clear Space & Minimum Size

- **Clear Space:** Maintain a minimum clear space equal to **25% of the mark's width** (i.e. `16px` around a `64px` mark) on all four sides. No text, borders, or UI controls may enter this zone.
- **Minimum Size:**
  - **Digital UI / Favicon:** `16 x 16 px` minimum (stroke weights tuned to remain legible at 16 px; verified on the legibility contact sheet `public/assets/brand/contact-sheet.png`).
  - **In-App Header:** `28 x 28 px` to `32 x 32 px`.
  - **Wordmark / Lockups:** `120 px` minimum width for horizontal lockup; `140 px` minimum width for stacked lockup.
- **Maskable Safe Zone:** `icon-192-maskable.png` and `icon-512-maskable.png` scale the mark to **72%** inside the canvas center so circular, squircle, and teardrop OS masks never clip the page corner or veil curve.

---

## 3. Color Values

| Role | Dark Theme (Default) | Light Theme |
| :--- | :--- | :--- |
| **Background** | `#0E1116` (gradient top `#141923`) | `#F7F5F0` (Warm Paper) |
| **Primary Indigo** | `#7C8CFF` to `#5B6CFF` | `#4F5BD5` to `#3E48B8` |
| **Amber Accent** | `#E6B87A` (fold & veil highlight) | `#C58B3E` |
| **Wordmark Text** | `#E8ECF1` | `#1A1D23` |
| **Tagline Text** | `#8A96A6` | `#5A6270` |

Contrast check: `#E8ECF1` on `#0E1116` (> 14:1), `#1A1D23` on `#F7F5F0` (> 14:1), `#7C8CFF` on `#0E1116` (> 6.5:1), `#4F5BD5` on `#F7F5F0` (> 5.2:1). All meet WCAG AA.

---

## 4. Usage: Do and Do Not

**Do:**
- Use `mark-dark.svg` on dark surfaces (`#0E1116`, `#161B22`) and `mark-light.svg` on light paper surfaces (`#F7F5F0`, `#FFFFFF`).
- Use `mark-mono.svg` (`currentColor`) for monochrome contexts, print, and status indicators.
- Use `notification-badge.png` (pure white silhouette on transparent) for Android notification status bar badges.

**Do Not:**
- Do not add padlocks, keys, eyes, pens, mascots, or emoji to the mark.
- Do not stretch, rotate, skew, or add drop shadows to the mark outside its squircle container.
- Do not place the light-theme indigo (`#4F5BD5`) on dark backgrounds or `#7C8CFF` on light paper without contrast verification.
- Do not use external CDN URLs for any brand asset.

---

## 5. Alternate App Icons (Settings)

Users can select an alternate in-app/shortcut icon theme in **Settings** (`dark`, `light`, `amber`, `indigo`):
- **Supported:** In-app header logo, desktop/mobile PWA dynamic `<link rel="icon">` preview, and Capacitor native app icons (Phase B6 if enabled).
- **Platform Limit:** Installed iOS Home Screen icons and Android WebAPK launcher icons are frozen at install time by the OS and cannot be swapped dynamically by a web PWA without re-adding to the Home Screen (or using a native Capacitor wrapper). This is documented in Settings.

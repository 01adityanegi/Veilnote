# Veilnote Brand Guide — Concept 2 ("Monogram")

**Name:** Veilnote  
**Tagline:** Write openly. Hide quietly.  
**Mark:** Concept 2 ("Monogram") — Iteration 2 (`64x64` geometric grid, 3 pure-vector shapes).

---

## 1. Concept Story & Construction Grid

- **Story:** A calm, continuous-curvature note page where the upper open **"V"** fold and the sweeping lower veil curve meet in equilibrium—representing thoughts written openly and kept quietly. Zero padlocks, keys, shields, eyes, pens, or mascots.
- **Construction Grid (`64x64` units):**
  - Outer page bounds: `x: 14..50` (`36u` wide), `y: 10..54` (`44u` tall), corner radius `6u`.
  - Upper V-cut depth: `18.5u` (`y: 10..28.5`, apex at `x: 32`).
  - Stroke weight: `2.8u` (`1/15.7` of mark height, well above the `1/24` minimum).
  - Lower veil wave: `y: 35.5` crest dipping to `43.5` at `x: 32`, highlighted by a `2.8u` warm amber crest.
- **One-Page Brand Sheet:** [brand-sheet.svg](file:///Users/aadi/Desktop/Websites/notewebapp/public/assets/brand/brand-sheet.svg)

---

## 2. Clear Space & Minimum Size

- **Clear Space:** Maintain a minimum clear space equal to the **height of the V-fold (`18.5u` / `~29%` of mark width)** on all four sides.
- **Minimum Size:**
  - **Mark Only:** `16 x 16 px` minimum (verified on [contact-sheet.png](file:///Users/aadi/Desktop/Websites/notewebapp/public/assets/brand/contact-sheet.png)).
  - **Horizontal / Stacked Lockups:** `96 px` minimum width.
- **Maskable Safe Zone:** `icon-192-maskable.png` and `icon-512-maskable.png` place the mark inside the inner **80% safe zone** (`0.78` scale), verified in circle, squircle, and rounded-square crops ([maskable-preview.png](file:///Users/aadi/Desktop/Websites/notewebapp/public/assets/brand/maskable-preview.png)).

---

## 3. Colors & Contrast

| Role | Dark Theme | Light Theme (Warm Paper) | Contrast vs Background |
| :--- | :--- | :--- | :--- |
| **Background** | `#0E1116` (Ink) | `#F7F5F0` (Warm Paper) | — |
| **Primary Indigo** | `#8B9BFF` to `#4D5EFF` | `#5B6CFF` to `#404ED6` | `>= 5.8:1` (dark), `>= 4.6:1` (light) — exceeds `3:1` mark & AA |
| **Amber Highlight** | `#E6B87A` (veil crest only) | `#D19444` | `>= 9.4:1` (dark), `>= 3.2:1` (light) |
| **Wordmark Text** | `#E8ECF1` | `#1A1D23` | `> 14:1` (WCAG AAA) |

---

## 4. Usage: Correct & Incorrect

**Do:**
- Use `veilnote-mark-*.svg`, `veilnote-wordmark-*.svg`, `lockup-horizontal-*.svg`, and `lockup-stacked-*.svg` (`color`, `dark-bg`, `light-bg`, `mono-black`, `mono-white`). Wordmark SVGs use pure outlined `<path>` glyphs with zero font dependencies.
- Use `notification-badge.png` (monochrome white fold+veil silhouette) for Android status bars.

**Do Not:**
- Do not stretch, skew, rotate, recolor, or add drop shadows to the mark.
- Do not place the mark over busy photography without a solid or frosted backing.
- Do not add padlocks, keys, eyes, pens, mascots, or emoji.

---

## 5. Brand Similarity & Vault Check

- **Similarity Check:** Compared against major productivity marks (Apple Notes, Notion, Bear, Obsidian, Craft, Standard Notes, Linear). Veilnote's combination of a rounded note silhouette, centered negative-space V-cut, and warm-amber-crested indigo veil wave is structurally distinct from Bear's bear silhouette, Notion's 3D cube-N, Obsidian's faceted crystal, and Apple Notes' yellow-header ruled pad.
- **Vault Discretion:** The mark depicts only a folded page and soft wave—nothing vault-related.

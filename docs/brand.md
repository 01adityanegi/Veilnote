# Veilnote Brand Guide — Concept A ("The V Mark")

**Name:** Veilnote  
**Tagline:** Write openly. Hide quietly.  
**Symbol:** Concept A ("The V Mark") Round 2 — single bold uniform-stroke rounded **V** (`M18 21.5 L32 45.5 L46 21.5`, `9.2u` stroke) on an Indigo Glow squircle.

---

## 1. Symbol Story & Construction Grid

- **Story:** One confident, continuous-curvature **V** stroke centered in generous space—immediately recognizable as Veilnote's initial, a completed task checkmark, and an open page corner. Zero thin lines, zero shadows, zero vault hints.
- **Construction Grid (`64x64` units):**
  - Squircle container: `64x64`, corner radius `16u`.
  - V path: `(18, 21.5)` -> `(32, 45.5)` -> `(46, 21.5)`, uniform stroke `9.2u` (`14.4%` of icon height) with `round` caps and `round` join.
  - Optical center of gravity sits at `(32, 32)`.

---

## 2. Clear Space & Minimum Size

- **Clear Space:** Equal to the symbol's stroke width (`9.2u` / `~14.4%` of icon width) on all four sides.
- **Minimum Size:** `16 x 16 px` for the icon/mark; `96 px` width for horizontal/stacked lockups.
- **Maskable Safe Zone:** `icon-192-maskable.png` and `icon-512-maskable.png` scale the symbol to `76%` inside the `80%` safe zone, verified in circle, squircle, and rounded-square crops ([maskable-preview.png](file:///Users/aadi/Desktop/Websites/notewebapp/public/assets/brand/maskable-preview.png)).

---

## 3. Colors & Contrast

| Option | Background | Symbol | Contrast |
| :--- | :--- | :--- | :--- |
| **Indigo Glow (Primary)** | `#7C8CFF` -> `#4F46E5` (flat fallback `#5B5FEF`) | `#FFFFFF` | `6.97:1` on `#4F46E5`, `3.02:1` on `#7C8CFF` |
| **Ink (Dark)** | `#0E1116` | `#7C8CFF` -> `#5B6CFF` | `6.45:1` |
| **Warm Paper (Light)** | `#F7F5F0` | `#4F46E5` | `6.40:1` |
| **Mono Black / White** | Transparent | `#000000` / `#FFFFFF` | `21:1` |

---

## 4. Similarity Check & Usage

- **Similarity Check:** Checked against Apple Notes, Notion, Evernote, Google Keep, OneNote, Instagram, Facebook, WhatsApp, Telegram, and Venmo/Vercel/Vimeo. Unlike Vercel's sharp solid triangle, Vimeo's calligraphic script `v`, or Venmo's tilted italic `V`, Veilnote's mark is a symmetrical, uniform-stroke, round-terminal geometric V centered inside a smooth Indigo Glow squircle.
- **Correct Usage:** Use `veilnote-mark-*.svg`, `veilnote-wordmark-*.svg` (outlined geometric sans paths), `lockup-horizontal-*.svg`, and `lockup-stacked-*.svg`.
- **Incorrect Usage:** Do not stretch, rotate, add outlines/drop shadows, recolor outside the approved palette, or place over busy backgrounds.

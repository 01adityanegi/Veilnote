# Veilnote Design System (v3)

## Tokens (`public/assets/css/tokens.css`)

- **8-Point Spacing Grid:** `--sp-1` (4px), `--sp-2` (8px), `--sp-3` (12px), `--sp-4` (16px), `--sp-6` (24px), `--sp-8` (32px), `--sp-12` (48px).
- **Typography:** Self-hosted `Fraunces` (display/headings), `Inter` (UI/body), `JetBrains Mono` (code/mono), plus `--text-fluid-title` (`clamp(1.35rem, 2.5vw, 1.85rem)`).
- **Accent Choices:** `indigo` (default `#7C8CFF`), `emerald` (`#38B28B`), `amber` (`#D99B52`), `rose` (`#E06C88`), `slate` (`#7890B5`) via `[data-accent]`.
- **Calm Mode:** `[data-calm="true"]` softens accent saturation and reduces spring durations.
- **Density & Reading Width:** `[data-density="comfortable|compact|list"]` and `[data-reading-width="narrow|standard|wide"]`.
- **Z-Index Scale:** `--z-base` (1), `--z-sticky` (200), `--z-sheet` (900), `--z-modal` (1100), `--z-toast` (1300).

## Localization & RTL Readiness (`public/assets/js/core/i18n.js`)

- Provides English (`en`) and Hindi (`hi`) strings and `applyLocaleDirection(lang)` to toggle `dir="ltr"` / `dir="rtl"`.

## Component Gallery (`#component-gallery`)

- Hidden developer route (`#component-gallery` or `?dev=component-gallery`) displaying buttons, chips, inputs, toggles, progress rings, spinners, skeletons, and empty states in both Light and Dark themes.

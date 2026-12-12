# Veilnote Motion Rulebook

Every tap, drag, transition, and wait state in Veilnote should feel like a native iOS app: **responsive, physical, interruptible, and calm**.

---

## 1. Seven Motion Principles

1. **Direct manipulation:** Elements follow the finger 1:1 while dragging, then settle with a spring using the release velocity.
2. **Springs over durations:** Use spring animations for anything the user moves or that has physical weight. Use short ease-out curves only for fades.
3. **Interruptible:** Any animation can be grabbed or reversed mid-flight without a jump (retarget velocity via `spring.retarget()`, never restart from zero).
4. **Meaningful:** Motion explains cause and effect (where something came from and where it goes). No decorative loops, no bounce for its own sake.
5. **Fast:** Feedback within one frame of touch (`pointerdown`); most transitions 250–450 ms of perceived time; nothing blocks input.
6. **Consistent:** All values come from tokens (`tokens.css` & `motion/tokens.js`). No hard-coded durations or easings in components.
7. **Quiet:** Motion never competes with content; respect reduced motion (`prefers-reduced-motion` + in-app override).

---

## 2. Final Motion Tokens

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--spring-snappy` | `response: 0.30, damping: 0.85` (`420ms` CSS `linear()`) | Buttons, toggles, chips, swatches, press release |
| `--spring-smooth` | `response: 0.45, damping: 0.88` (`560ms` CSS `linear()`) | Sheets, navigation push/pop, progress rings, menus |
| `--spring-bouncy` | `response: 0.50, damping: 0.62` (`640ms` CSS `linear()`) | Habit completion ring & milestone/like heart burst only |
| `--spring-gentle` | `response: 0.65, damping: 0.95` (`760ms` CSS `linear()`) | Large surfaces, intro handoff, onboarding parallax |
| `--ease-out-quick` | `cubic-bezier(0.2, 0.8, 0.2, 1)` (`160–220ms`) | Opacity fades |
| `--ease-standard` | `cubic-bezier(0.32, 0.72, 0, 1)` | iOS-like deceleration & scroll-to-top |
| `--press-scale` | `0.96` (`0.98` cards, `0.90` icons) | Universal `pointerdown` scale |
| `--stagger-step` | `35ms` (max 8 items; rest appear together) | Staggered list/grid entry |
| `--dur-fast` / `--dur-base` / `--dur-slow` | `120ms` / `220ms` / `360ms` | Quick fades, standard fades, backdrop dims |

---

## 3. Technical Rules

- **Compositor-only properties:** Animate `transform` and `opacity` only (plus `filter` and `clip-path` where measured safe). Never animate `width`, `height`, `top`, or `left`. Use `flip.js` for layout changes.
- **`will-change` hygiene:** Set `will-change` only during active animation and clear it immediately on settle.
- **Adaptive scheduler (`scheduler.js`):** Adapts to 60 Hz and 120 Hz (ProMotion), pauses all animations when `document.hidden` is true, stops `requestAnimationFrame` when idle, and degrades to opacity-only if sustained frame times exceed `26ms` (frame-time sampling, never UA-sniffing).
- **Haptics (`haptics.js`):** Uses `navigator.vibrate` on Android and the `<input type="checkbox" switch>` label-click technique on iOS 17.4+, failing silently elsewhere. Controlled by the Settings Haptics toggle.
- **Developer Tool:** Preview and tune springs, slow-motion scale (`0.1x–1.0x`), and haptics at `#motion-lab`.

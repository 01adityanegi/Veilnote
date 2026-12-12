# Veilnote Loader Kit

Shared loading, skeleton, and progress components (`public/assets/js/motion/loaders.js`).

## Components

- **12-Tick Activity Spinner:** `spinner12Html('sm' | 'md' | 'lg', label)` — iOS-style SVG spinner.
- **Brand Arc Spinner:** `brandArcSpinnerHtml(size, label)` — smooth circular arc for brand moments.
- **Screen Skeletons:** `skeletonScreenHtml(screen, count)` — supports `notes`, `tasks`, `habits`, `boards`, `gallery`, `feed`, `leaderboard`, `profile`. Shimmer uses `transform: translate3d(...)` and pauses automatically when offscreen via `observeSkeletons()`.
- **Linear Progress:** `createLinearProgress({ label, onCancel })` — spring-smoothed `scaleX()` bar with MB & ETA readout.
- **Error / Retry:** `renderErrorRetry(container, message, onRetry)`.

## Anti-Flicker Timing Rules

Use `withLoaderTiming(container, asyncTask, skeletonHtmlStr, onRenderResult)`:
1. **200 ms grace period:** If `asyncTask` resolves in `< 200 ms`, no skeleton is ever shown.
2. **400 ms minimum display:** Once shown, the skeleton remains visible for at least `400 ms` before crossfading to real content.

## Developer Gallery

Open `#loader-gallery` or `?dev=loader-gallery` to preview every spinner, progress bar, and skeleton in both dark and light themes.

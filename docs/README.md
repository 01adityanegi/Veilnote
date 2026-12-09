# Veilnote

> Write openly. Hide quietly.

Veilnote is a self-hosted, offline-first, mobile-first Progressive Web App (PWA) for private notes, to-do lists, reminders, and habits, with a stealth keyword-unlocked encrypted vault.

## Architecture
- **Frontend:** Vanilla JS (ES modules), semantic HTML5, modern CSS (`tokens.css`, View Transitions API, `visualViewport` floating toolbar), IndexedDB local source of truth, hand-written Service Worker (`public/sw.js`).
- **Backend:** PHP 8.2+ (no framework, MVC structure under `/app` and `/api`), PDO with prepared statements only, MySQL / MariaDB (`utf8mb4`).
- **Fully Self-Hosted:** Zero external CDN links. Fonts (`Fraunces`, `Inter`, `JetBrains Mono`), 53-icon Lucide SVG sprite, and 8 original notification `.wav` tones are bundled locally.

## Notification Platform Limits & Capacitor Upgrade Path
Web PWAs cannot guarantee exact background alarm delivery when the OS force-closes the browser or aggressively throttles background timers (especially on iOS Safari and battery-optimized Android devices). Veilnote mitigates this with 4 delivery layers (in-app scheduler, Service Worker Notification Triggers, VAPID Web Push via `cron/send_push.php`, and a quiet Missed Reminders list).

For guaranteed native local notifications when the app is terminated, wrap `public/` with **Capacitor** (`@capacitor/local-notifications`) in a future release while keeping the same web codebase.

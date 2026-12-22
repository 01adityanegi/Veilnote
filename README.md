# Veilnote

**Write openly. Hide quietly.**

Veilnote is a private, offline-first notes app for your phone. It combines notes, to-do lists, reminders, a habit tracker with streaks, a whiteboard, and voice writing. A hidden vault is unlocked by a secret keyword typed into the search bar. It is built as a Progressive Web App (PWA) with a PHP and MySQL backend.

[Live demo](#) | [Report a bug](../../issues) | [Request a feature](../../issues)

<!-- Add screenshots here -->
<!-- ![Home](docs/screenshots/home.png) -->

---

## Table of contents

- [Features](#features)
- [How the hidden vault works](#how-the-hidden-vault-works)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Google sign-in setup](#google-sign-in-setup)
- [Notifications when the app is closed](#notifications-when-the-app-is-closed)
- [Offline support](#offline-support)
- [Data safety and backups](#data-safety-and-backups)
- [Security and privacy](#security-and-privacy)
- [Testing](#testing)
- [Deployment](#deployment)
- [Known limitations](#known-limitations)
- [Contributing](#contributing)
- [License](#license)

---

## Features

**Notes**
- Rich text editor: bold, italic, underline, headings, lists, checklists, quotes, code, links
- Full clipboard support: cut, copy, paste, select all, paste as plain text, paste images, undo and redo
- Pin, color labels, tags, archive, trash with 30-day recovery
- Fuzzy full-text search that works offline
- Export to Markdown, JSON and PDF

**Tasks and reminders**
- To-do lists inside notes, with subtasks, priorities and due dates
- Natural-language quick add, for example "call Sam tomorrow 6pm"
- Reminders with sound, vibration, snooze and repeat rules
- Notifications that arrive even when the app is closed (see [Notifications](#notifications-when-the-app-is-closed))

**Habits and streaks**
- Daily, weekday, X-times-per-week and every-N-days habits
- Current and longest streaks, streak freezes, heatmap and statistics
- Milestone animations and streak-at-risk reminders

**Whiteboard**
- Draw and write with finger, stylus or mouse on a white canvas
- Brushes, sizes, colors, eraser, layers, shapes, undo and redo, share and export
- Learning and painting templates, coloring pages
- Camera gesture drawing, processed fully on the device

**Voice**
- Speak to write, with automatic punctuation, filler removal and voice commands
- Floating voice pill with hold-to-talk and hands-free modes
- Read aloud with word highlighting and playback controls
- English, Hindi and mixed Hindi-English

**AI (on-device)**
- Smart titles, summaries, auto-tags, semantic search, rewrite tools
- Shape cleanup and handwriting-to-text on the whiteboard
- All models run in the browser and are cached for offline use

**Social**
- Friends, shared notes and boards with View, Comment or Edit permissions
- Friends can see the consistency data you allow, never more
- Points, levels, badges, friend leaderboards and challenges
- Painting gallery with likes and comments, plus moderation tools

**Accounts**
- Email and password sign-in
- Google sign-in (OAuth 2.0 with PKCE), linked safely to existing accounts
- New-device restore with a verified summary

**Design**
- iOS-level motion: spring animations, interruptible gestures, loaders and skeletons
- Animated intro screen and onboarding
- Light and dark themes, large collapsing titles, reduced-motion support

---

## How the hidden vault works

The vault is a set of notes that stay invisible until you type a secret keyword into the normal search bar.

- Nothing in the interface hints that a vault exists. A wrong keyword behaves like any normal search with no results.
- Vault content is encrypted **on your device** with AES-GCM 256. The key is derived from your keyword with PBKDF2 and a per-vault random salt using the Web Crypto API.
- The server stores **ciphertext only**. It never receives your keyword or your plaintext.
- Vault items can never be shared, liked, published or shown to friends. The server rejects any attempt.
- Notifications for vault items show a neutral message with no content.

**Important:** if you forget your keyword and have no recovery code, the vault cannot be recovered by anyone, including the developers. An optional recovery code can be generated in Settings.

---

## Tech stack

| Layer | Technology |
|---|---|
| Backend | PHP 8.2+, PDO with prepared statements, no framework |
| Database | MySQL 8 or MariaDB 10.6+ (utf8mb4) |
| Frontend | Vanilla JavaScript (ES modules), semantic HTML5, modern CSS |
| Local storage | IndexedDB (source of truth on the device) |
| Offline | Hand-written service worker, Cache Storage, Background Sync |
| Push | Web Push with VAPID |
| Encryption | Web Crypto API (AES-GCM, PBKDF2) |
| On-device AI | Transformers.js and ONNX Runtime Web, MediaPipe |
| Fonts | Fraunces, Inter, JetBrains Mono (self-hosted) |
| Icons | Lucide (inlined SVG sprite) |

Everything is self-hosted. There are no CDN links, so the app works fully offline.

---

## Project structure

```text
/public          Entry point, manifest.json, sw.js, assets
  /assets
    /css  /js  /fonts  /icons  /sounds  /models  /brand
/app             Controllers, Models, Services, Middleware, Config
/api             REST entry points
/cron            dispatch_reminders.php, send_push.php, backups, purge
/database        schema.sql, migrations, seed data
/tests           Unit, integration and end-to-end tests
/docs            Setup, security, brand, motion, recovery and runbooks
.env.example     Configuration template
```

---

## Getting started

### Requirements

- PHP 8.2 or newer with extensions: pdo_mysql, openssl, mbstring, gd or imagick, sodium, curl
- MySQL 8 or MariaDB 10.6 or newer
- Composer
- Node.js 20 or newer (for build and tests)
- HTTPS. Service workers, Web Crypto, push, camera and microphone require a secure origin. `localhost` is allowed during development.

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/[your-username]/veilnote.git
cd veilnote

# 2. Install dependencies
composer install
npm install

# 3. Create your configuration
cp .env.example .env

# 4. Generate VAPID keys for push notifications
php setup.php --vapid

# 5. Create the database and run migrations
php setup.php --migrate

# 6. (Optional) Load demo data: two users, friends, habits, a painting
php setup.php --seed

# 7. Build assets
npm run build

# 8. Start a local server
php -S localhost:8000 -t public
```

Open `http://localhost:8000`.

### Testing on your phone

Your phone needs HTTPS to use the service worker, notifications and voice. Use a tunnel tool or a host with an SSL certificate, and add the app to your Home Screen.

---

## Configuration

Copy `.env.example` to `.env` and fill in the values. Never commit `.env`.

| Variable | Purpose |
|---|---|
| `APP_URL` | Public HTTPS address of the app |
| `APP_ENV` | `development` or `production` |
| `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS` | MySQL connection |
| `SESSION_SECRET` | Random secret for sessions and tokens |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push keys |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth client |
| `GOOGLE_REDIRECT_URI` | Must match the URI set in Google Cloud |
| `FEATURE_GOOGLE_LOGIN` | `true` or `false` flag to switch Google login on or off |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Email for verification and recovery |
| `STORAGE_DRIVER`, `STORAGE_PATH` | Where uploaded paintings are stored (local or S3-compatible) |
| `CRON_SECRET` | Secret for the HTTP cron fallback |

---

## Google sign-in setup

1. Open the Google Cloud Console and create a project.
2. Configure the OAuth consent screen. Request only the `openid`, `email` and `profile` scopes.
3. Create an OAuth client ID of type "Web application".
4. Add your redirect URI, for example `https://your-domain.com/auth/google/callback`, and `http://localhost:8000/auth/google/callback` for development.
5. Put the client ID and secret in `.env` and set `FEATURE_GOOGLE_LOGIN=true`.

If a Google account uses the same verified email as an existing Veilnote account, it is linked to that account and all existing data is kept.

See `docs/google-setup.md` for a full walkthrough.

---

## Notifications when the app is closed

A closed web app cannot run timers. Reminders reach a closed app through **Web Push**, sent by your server at the reminder time.

**Set up the scheduler (required for closed-app reminders):**

```bash
# Run every minute
* * * * * php /path/to/veilnote/cron/dispatch_reminders.php >> /var/log/veilnote-cron.log 2>&1
```

On shared hosting without cron access, use the HTTP fallback with a free pinger:

```text
https://your-domain.com/cron/dispatch?token=[CRON_SECRET]
```

**Platform notes**

| Platform | Behavior |
|---|---|
| Android Chrome and Edge | Works with the app swiped away. Battery optimization must not block the browser. |
| iPhone and iPad (iOS 16.4+) | Works only after the app is added to the Home Screen and permission is granted from inside it. |
| Desktop | Works while the browser is running. |
| Phone offline at reminder time | Delivered when the phone reconnects, or listed in Missed Reminders. |

Notification sound follows the phone's system settings. Exact no-internet alarms need the optional native wrapper (see [Known limitations](#known-limitations)).

Run the **Notification Health Check** in Settings to verify permission, subscription, delivery and battery advice on your device.

---

## Offline support

- All reads and writes go to IndexedDB first, so the app is instant and works with no network.
- The service worker caches the app shell, fonts, icons, sounds, templates and AI models.
- Changes are queued and synced when the connection returns, with conflict handling by version number and a conflict history.
- Settings includes an **Offline ready** check that lists anything not yet cached.
- Google sign-in, friends, gallery and push need internet. The app shows cached data and queues actions such as likes and comments.

---

## Data safety and backups

Existing user data is never deleted by an update.

- **Additive migrations only.** No `DROP`, `TRUNCATE` or destructive `ALTER` on user data. Every migration is idempotent and has a rollback script.
- **Back up before upgrading:** the setup script creates a timestamped database dump and an uploads copy, then verifies the backup by restoring it into a scratch database.
- **Sync is merge, never replace.** An empty or failed server response never deletes local notes. A note is removed only after an explicit user delete.
- **Trash purge is guarded.** It removes only notes deleted more than 30 days ago, in small batches, with a dry-run mode and a safety cap.
- **Automatic server backups:** daily dumps kept 14 days and weekly dumps kept 8 weeks.
- **Persistent storage** is requested so browsers do not evict your notes.

Run a backup manually:

```bash
php cron/backup.php
```

Restore procedures are in `docs/backup-restore.md`.

---

## Security and privacy

- Passwords hashed with Argon2id (bcrypt fallback)
- HttpOnly, Secure, SameSite=Strict cookies, CSRF tokens, rate limiting and lockout
- All SQL uses prepared statements, all output is escaped, pasted HTML is sanitized
- Strict Content Security Policy with no inline scripts and no third-party scripts
- Vault content is encrypted client-side and never leaves the device in plaintext
- Camera and microphone are used only while an indicator is visible. No audio or video is uploaded.
- Uploaded images are re-encoded and stripped of EXIF and location data
- Every sharing, privacy and points rule is enforced on the server

To report a vulnerability, please email [your-security-email] instead of opening a public issue.

---

## Testing

```bash
composer test        # PHP unit and integration tests
npm test             # JavaScript unit tests
npm run test:e2e     # Browser tests at 390x844
npm run smoke        # Quick check of the most important flows
npm run lint         # PHP, JS and CSS linting
npm run check        # Emoji grep, CDN grep, inline-script grep, destructive-SQL grep
```

Test areas include the streak engine, points engine, privacy policy checks, sync merge, clipboard sanitizer, notification composer and recurrence across daylight saving, and a randomized sync fuzz test. Real-device checks (push with the app closed, haptics, camera and microphone) are listed in `docs/manual-device-checklist.md`.

---

## Deployment

1. Use a host with PHP 8.2+, MySQL, HTTPS and cron support.
2. Set `APP_ENV=production` and fill in `.env`.
3. Run `php setup.php --migrate`. A backup is taken automatically first.
4. Point the web root at `/public`.
5. Add the cron jobs for reminders, backups and trash purge.
6. Turn on `FEATURE_GOOGLE_LOGIN` for yourself first, then a small group, then everyone.

See `docs/deployment.md` for details.

---

## Known limitations

- **Closed-app reminders need your server and internet.** If the phone is offline at that moment, delivery happens on reconnect or appears in Missed Reminders.
- **iPhone requires installing to the Home Screen** for push notifications, and Safari does not support all vibration and haptic features.
- **Custom notification sounds** follow the system notification settings on most phones. Fully reliable exact alarms with custom sounds need a native wrapper (Capacitor), which is an optional future upgrade.
- **Vault recovery:** a forgotten keyword with no recovery code cannot be recovered.
- **On-device voice and AI** accuracy and speed depend on the phone. Choose Fast, Balanced or Accurate in Settings.
- **Browser speech fallback** may need internet.

---

## Contributing

Contributions are welcome.

1. Fork the repository and create a branch: `git checkout -b feature/your-change`
2. Follow the project rules: no emoji, no CDN links, prepared statements only, animations from motion tokens, additive migrations only.
3. Add or update tests, and run `npm run check` and `composer test`.
4. Open a pull request describing what changed and why.

**Golden rule:** never add code that deletes user data automatically.

---

## License

[Choose a license, for example MIT] See the `LICENSE` file for details.

---

## Acknowledgements

Fraunces, Inter and JetBrains Mono fonts, Lucide icons, Transformers.js, ONNX Runtime Web, MediaPipe, and the open-source Web Push libraries used in this project.

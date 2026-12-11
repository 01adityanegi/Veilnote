# Veilnote Social Hosting & Operations Guide

## 1. Database Migrations
Apply migrations `001` through `010` in `database/migrations/` in numeric order against MySQL 8.0+ / MariaDB 10.6+ (`utf8mb4_unicode_ci`).

## 2. Shared PHP Hosting & Realtime Fallback
- `GET /api/events/stream` uses Server-Sent Events (SSE) with `session_write_close()` and a 25-second loop.
- On shared PHP-FPM/Apache hosting with low worker limits, set `REALTIME_MODE=poll` in `.env`. The client automatically falls back to 30-second adaptive polling when SSE returns `503` or disconnects.

## 3. Media Storage & EXIF Stripping
- `MediaService` validates MIME/dimensions (max 8 MB) and re-encodes avatars (`256x256`) and paintings (`sm`, `md`, `lg` WebP/PNG) server-side via GD, stripping all EXIF and location metadata.
- Ensure `public/storage/` is writable by the web server user.

## 4. Email & Cron
- Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_EMAIL` in `.env` for email verification and password reset.
- Keep `cron/send_push.php` scheduled every minute for Web Push reminders.

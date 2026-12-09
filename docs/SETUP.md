# Veilnote Setup Guide

## 1. Prerequisites
- PHP 8.2+ with `pdo_mysql`, `openssl`, `mbstring`, and `curl` extensions.
- MySQL 8.0+ or MariaDB 10.6+.
- HTTPS in production (required for Service Workers, Web Crypto, Clipboard API, and Web Push).

## 2. Database & Environment
1. Copy `.env.example` to `.env` and fill in `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, and `CSRF_SECRET`.
2. Run the one-command database setup (add `--seed` for demo data):
   ```bash
   php database/setup.php --seed
   ```
   Demo credentials (when `--seed` is used): `demo@veilnote.local` / `VeilnoteDemo!2026`.

## 3. Running Locally
Serve `public/` and route `/api/*` to `api/index.php` (for example with PHP built-in server or Nginx/Apache).

## 4. Scheduled Web Push Cron
Add a cron entry to dispatch due reminders every minute:
```cron
* * * * * php /path/to/veilnote/cron/send_push.php >> /var/log/veilnote_push.log 2>&1
```
Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in `.env` for Web Push delivery.

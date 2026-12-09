# Veilnote Security Model

## Authentication & Sessions
- Passwords hashed with `PASSWORD_ARGON2ID` (fallback `PASSWORD_BCRYPT`).
- `HttpOnly`, `Secure`, `SameSite=Strict` session cookies; `session_regenerate_id(true)` on login and refresh.
- Rotating refresh tokens stored as SHA-256 hashes in `refresh_tokens`.
- CSRF tokens (`X-CSRF-Token`) enforced on all `POST`, `PUT`, `PATCH`, and `DELETE` requests.
- Rate limiting and temporary lockout backed by `login_attempts`.
- Offline login: PBKDF2-SHA256 (`600,000` iterations, per-user 16-byte salt) verifier stored in IndexedDB after first online login.

## Keyword Vault Cryptography
- Keys are derived client-side from the secret keyword using PBKDF2-SHA256 (`600,000` iterations, per-vault 16-byte random salt) via Web Crypto.
- Keywords are never stored on disk or sent to the server. Each vault stores only an AES-GCM-256 encrypted verifier constant (`VEILNOTE_VAULT_VERIFIER_V1`).
- Vault-linked notes (`title_enc`, `body_enc`) are encrypted client-side with AES-GCM-256 and a fresh 12-byte random IV per write.
- Derived keys and decrypted notes exist only in memory and are wiped on `visibilitychange`, idle timeout, two-finger tap, or shake.
- Vault reminders always emit neutral push/notification text (`"You have a reminder"`).

## Content Security & XSS Prevention
- Strict CSP header (`default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; object-src 'none'; frame-ancestors 'none'`).
- All pasted HTML is sanitized via `sanitizeHtml()` in `public/assets/js/modules/clipboard.js`.
- All SQL queries use PDO prepared statements with `PDO::ATTR_EMULATE_PREPARES => false`.

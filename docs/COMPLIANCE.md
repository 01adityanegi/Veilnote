# Veilnote Social Compliance Notes (DPDP Act & GDPR)

## 1. Privacy by Default & Consent
- All social features are opt-in. New accounts default to `friends` profile visibility (or `private` for ages 13-17) and `nobody` for consistency/streak sharing.
- Explicit consent checkbox is required on registration (`consent` field).
- Optional phone contact matching is off by default and hashes phone numbers locally with SHA-256 before transmission; raw contact numbers are never uploaded.

## 2. Children's Data Protection
- Under-13 registration (`age_band = under_13`) is blocked at both client and server (`422 UNDER_AGE`).
- Ages 13-17 (`age_band = 13_17`) are flagged `is_minor_restricted = 1`, locked to `private` profile visibility, and prevented from publishing to the public gallery (`403 MINOR_RESTRICTION`).

## 3. Data Principal / Subject Rights (India DPDP Act & GDPR)
- **Right to Access & Portability**: `GET /api/profile/export` provides a full JSON export of profile, privacy settings, friendships, and shared items.
- **Right to Erasure**: `POST /api/profile/delete-request` schedules full cascade deletion with a 14-day recovery window (`POST /api/profile/delete-cancel`).
- **Vault Isolation**: Safe Folder (`vault_id IS NOT NULL`) items are client-side encrypted and excluded from all social sharing, gallery, feed, and push notification payloads.

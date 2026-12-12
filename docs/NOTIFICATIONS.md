# Veilnote Reliable Notifications Guide

## 1. Honest Platform Model

A closed PWA cannot run background timers. Closed-app delivery comes from a server-sent **Web Push** that wakes `public/sw.js`:

| Platform | Closed-App Push Delivery | Exact Offline Alarms | Sound & Appearance |
| :--- | :--- | :--- | :--- |
| **Android Chrome / Edge** | Works when swiped away, if browser is not force-stopped and battery optimization allows | Requires internet at fire time (or Capacitor native wrapper) | Controlled by OS notification channel; app requests only |
| **iPhone & iPad (iOS 16.4+)** | Works **only** when added to Home Screen and permission granted from inside the installed app | Requires internet at fire time (or Capacitor native wrapper) | Controlled by iOS Focus & Notification settings |
| **iOS / iPadOS (< 16.4)** | Not supported | Not supported | N/A |
| **Desktop** | Works while browser process is running | Not supported when browser is quit | OS notification center |

---

## 2. VAPID Setup & Composer

1. Install `minishlink/web-push` (recommended for RFC 8291 encryption):
   ```bash
   composer require minishlink/web-push
   ```
2. Generate VAPID keys and add them to `.env`:
   ```bash
   php scripts/generate_vapid.php
   ```
   Set `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `CRON_SECRET` in `.env`.

---

## 3. Running the Dispatcher

### Option A: System Cron (Recommended)
```cron
* * * * * php /path/to/veilnote/cron/dispatch_reminders.php >> /var/log/veilnote-push.log 2>&1
```

### Option B: Shared-Hosting HTTP Fallback
Configure an external pinger (every 1 minute) to `POST /api/cron/dispatch-reminders` with header:
`X-Cron-Secret: <your CRON_SECRET>` (rate-limited by IP).

---

## 4. Privacy & Security

- **What Google (FCM), Mozilla, and Apple (APNs) see:** Only an RFC 8291 encrypted payload, routing endpoint, TTL, urgency, and topic. They cannot read titles or bodies.
- **Vault Rule:** Vault reminders always use neutral text (`"Reminder"` / `"You have a reminder in Veilnote. Open the app to view it."`). Zero vault strings are stored in `notification_log`, push payloads, or caches.
- **Logs:** `notification_log` stores metadata only (`occurrence_id`, `event_type`, `http_status`, `latency_ms`, `error_code`) — never endpoint URLs, keys, or message bodies.

---

## 5. Troubleshooting

- **iOS:** Must be iOS 16.4+, added to Home Screen via Safari Share -> Add to Home Screen, and opened from the Home Screen icon before granting permission.
- **Android Battery Managers (Xiaomi/MIUI, Huawei/EMUI, Oppo/ColorOS, Vivo, OnePlus, Samsung):** Disable battery optimization / allow background activity for Chrome or Edge in Android Settings.
- **Missed Reminders:** If offline at fire time beyond TTL, Veilnote surfaces the animated Missed Reminders sheet on next open (collapsing > 3 items into a summary).

---

## 6. Capacitor Native Upgrade Path (Optional)

For guaranteed offline exact alarms, custom Android notification channel sounds, iOS bundled sounds, and native `UIImpactFeedbackGenerator` / Android `HapticFeedback`, wrap `public/` in Capacitor with a thin bridge (keeping the web PWA fully functional).

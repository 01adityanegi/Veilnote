# Veilnote Capacitor Native Wrapper Plan (Phase B6)

This document defines the thin Capacitor wrapper around `public/` so Veilnote remains a **single codebase** that works as a standard offline-first Web PWA while gaining native OS capabilities when packaged for iOS and Android.

---

## 1. Architecture: Single Codebase + Thin Bridge

- **Web Assets:** Capacitor `webDir` points directly to `public/` (zero build-step fork required).
- **Thin Bridge (`public/assets/js/core/native_bridge.js`):**
  - Checks `window.Capacitor?.isNativePlatform?.()`.
  - In a normal browser/PWA, every bridge call is a no-op or delegates to the Web PWA path.
  - Inside Capacitor, it routes to native plugins:
    1. **Offline Exact Alarms (`@capacitor/local-notifications`):**
       - **Android:** Uses `SCHEDULE_EXACT_ALARM` (Android 12+) / `USE_EXACT_ALARM` with an in-app explanation primer before opening `ACTION_REQUEST_SCHEDULE_EXACT_ALARM`. Fires with zero internet, after swipe-away, and after device reboot (`BOOT_COMPLETED` handled by Capacitor Local Notifications).
       - **iOS:** Uses `UNUserNotificationCenter` (`UNCalendarNotificationTrigger` / `UNTimeIntervalNotificationTrigger`) — fires offline and when killed.
    2. **Notification Channels & Custom Sounds:**
       - **Android Channels:** `veilnote_reminders`, `veilnote_tasks`, `veilnote_habits`, `veilnote_social` created on startup, each mapped to bundled WAV files from `public/assets/sounds/` copied into `android/app/src/main/res/raw/`.
       - **iOS Sounds:** Same WAV/CAF files bundled into `ios/App/App/Sounds/` and referenced by `sound` name in `UNNotificationSound`.
    3. **Native Push (`@capacitor/push-notifications`):**
       - Registers FCM (Android) and APNs (iOS) device tokens as an alternative to Web Push (`platform: 'android_native' | 'ios_native'`), avoiding Safari A2HS and browser battery-manager limits.
    4. **Native Haptics (`@capacitor/haptics`):**
       - Maps Motion Catalog haptic classes (`selection`, `light`, `medium`, `success`, `warning`, `error`) directly to `UIImpactFeedbackGenerator` / `UINotificationFeedbackGenerator` (iOS) and Android `HapticFeedbackConstants`.
    5. **Alternate App Icons:**
       - Uses `capacitor-app-icon` (iOS `UIApplication.setAlternateIconName` + Android `<activity-alias>`) driven by the existing Settings selector (`dark`, `light`, `amber`, `indigo`).

---

## 2. Build Steps (When Ready to Package)

```bash
# 1. Install Capacitor CLI and core plugins
npm install @capacitor/core @capacitor/local-notifications @capacitor/push-notifications @capacitor/haptics
npm install -D @capacitor/cli

# 2. Initialize with webDir = public
npx cap init Veilnote app.veilnote.app --web-dir=public

# 3. Add native platforms
npx cap add ios
npx cap add android

# 4. Sync web assets & open IDEs
npx cap sync
npx cap open ios
npx cap open android
```

### Android Manifest Additions (`android/app/src/main/AndroidManifest.xml`)
- `<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />`
- `<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />`
- `<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />`

---

## 3. Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **Google Play Exact Alarm Policy** | Play Store rejects `USE_EXACT_ALARM` for non-alarm-clock apps | Use `SCHEDULE_EXACT_ALARM` with a clear user primer and graceful fallback to inexact/push if denied |
| **iOS 64 Pending Local Notifications Limit** | `UNUserNotificationCenter` caps pending local notifications at 64 | Schedule only the next 60 soonest occurrences and reconcile on every app open / background fetch |
| **Dual Delivery (Local + Push)** | User could receive both native local alarm and Web Push | Tag native notifications identically (`vn-<reminderId>-<occKey>`) and skip Web Push for `*_native` devices when local alarm is active |
| **App Store / Play Review** | Privacy & vault discretion | Keep vault notifications strictly neutral; document encryption and notification permissions in store metadata |

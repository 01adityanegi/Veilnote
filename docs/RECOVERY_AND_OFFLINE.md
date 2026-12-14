# Signing In, Recovering Your Data, and Full Offline Use

## 1. Signing In on a New Device

1. Open Veilnote and sign in with **Continue with Google** or your **Email and password**.
2. Veilnote automatically pulls your workspace from the server and shows a **Restoring your notes** progress screen with item counts.
3. After syncing completes, Veilnote compares local counts and a SHA-256 checksum against `/api/recovery/summary` and confirms **All data restored**. If your connection drops mid-restore, you can tap **Retry** to resume safely.

## 2. Honest Safe Folder (Vault) Recovery Model

- Safe Folder notes are encrypted **on your device** using PBKDF2-SHA256 (600,000 iterations) and AES-GCM-256.
- The server and Google only ever store ciphertext. **Neither Veilnote nor Google can read or unlock your Safe Folder.**
- When you sign in on a new phone, your encrypted Safe Folder records are restored, and you unlock them with your **keyword** or your **24-character Recovery Code**.
- You can generate or rotate a Recovery Code in **Settings > Backup & Recovery** while your Safe Folder is unlocked. Store it somewhere safe offline (print or copy); without your keyword or Recovery Code, the Safe Folder cannot be recovered by anyone.

## 3. Backups & Device Management

- **Export ZIP / JSON:** Creates a self-contained backup of your notes, tasks, reminders, habits, boards, and encrypted Safe Folder records (`encrypted: true`).
- **Import Backup:** Preview item counts and choose **Merge** or **Replace**. Choosing Replace automatically creates a 30-day local safety snapshot first.
- **Signed-in Devices:** View active sessions in **Settings > Account > Signed-in devices**, rename devices, or sign out individual/other devices without deleting server data.

## 4. Full Offline Operation

- All private features (Notes, Editor, Tasks, Reminders, Habits, Whiteboard, Voice, AI, Safe Folder, Search, Export, Settings) run from **IndexedDB** and the precached Service Worker shell (`public/sw.js`).
- **Offline Device Passcode:** Set a local passcode in **Settings > Backup & Recovery** so even Google-only accounts can unlock offline without internet. (A brand-new device needs internet once to sign in.)
- **Offline Ready Check:** Open **Settings > Sync & Offline Storage** and tap **Check offline ready** to verify the Service Worker, IndexedDB, persistent storage (`navigator.storage.persist`), quota headroom, and cached app-shell files.
- **Safe Cleanup:** Removes only optional cached model/media bundles (`veilnote-models*`) and never deletes user notes or vaults.

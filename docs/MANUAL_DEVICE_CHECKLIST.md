# Veilnote Manual Device Verification Checklist

Print or check off each item on physical devices before final sign-off.

- [ ] **Android Chrome (Installed PWA):** Create 10 notes, close the app completely, wait **3 days** without opening it, reopen: all 10 notes and last screen are present.
- [ ] **iPhone Safari Tab:** Create 10 notes, close tab, wait **8 days** without visiting: record whether Safari evicted local storage, and verify signed-in notes restore from server with `"Your notes were restored from backup"` banner.
- [ ] **iPhone Home Screen App (Standalone):** Create 10 notes, close app, wait **8 days** without opening: confirm Home Screen PWA keeps all 10 notes locally.
- [ ] **Sign out and Sign in again (Email & Google):** Sign out, confirm local notes remain; sign in again, confirm all notes remain with zero duplicates.
- [ ] **Airplane Mode & Force Kill:** Turn on Airplane Mode, write 3 notes, force-kill the app immediately after typing, reopen offline: all 3 notes/drafts remain; turn off Airplane Mode: notes sync without duplicates.
- [ ] **Home-Screen Icon & Notification Launch:** Open the app from the Home Screen icon and from a reminder notification: opens the home screen or exact item, never a blank new note, and focuses the existing window.
- [ ] **Second Phone Restore:** Log in to the same account on a second phone: all notes (including encrypted Safe Folder notes) restore with a verified count.
- [ ] **Device Reboot:** Reboot the phone and reopen Veilnote: all data and last screen are present.

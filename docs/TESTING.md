# Veilnote Testing & Demo Script

## Automated Unit Tests
Run all unit tests with Node.js:
```bash
node --test tests/*.test.mjs
```

## Zero-Emoji & Self-Hosted Verification
- Verify zero emoji in code and UI across the workspace.
- Verify zero external CDN links in `public/`.

## Manual Acceptance Checklist (390x844 Mobile Viewport)
1. **Offline Mode:** Open DevTools -> Application -> Service Workers (`veilnote-v6` active), toggle Network to **Offline**, create and edit a note, tick a checklist item, and log a habit.
2. **Clipboard & Editor:** Select text in a note to verify the `visualViewport` floating toolbar; paste multi-line text and convert to checklist.
3. **1-Minute Reminder:** Open **Settings -> Test notification** or set a reminder 1 minute ahead; confirm sound plays and banner shows `Done` / `Snooze 10m`.
4. **Habit Streaks:** Log `Hydration` and `Evening Walk`, open detail sheet to inspect the 12-week SVG heatmap and 7-day bar chart, and test backfill/freeze.
5. **Keyword Vault:** Open **Settings -> Keyed Spaces & Privacy**, create a space with keyword `river`, return to Notes, type `river` in search to reveal encrypted notes, then tap with two fingers (or switch tabs) to auto-lock.
6. **On-Device AI:** Open a note, tap the sparkles icon (`AI tools`), test Smart Title, One-tap Summary, Auto-Tags, and Action Extractor.

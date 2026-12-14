# Voice Flow (Wispr-Flow-Style Voice Writing)

## Overview

Voice Flow provides a floating glass-style voice capsule (`#voice-flow-pill`) inside text surfaces (editor, quick actions) with two modes:
- **Hold-to-talk:** press and hold (or `Alt+Space` on desktop), release to clean and insert.
- **Hands-free tap mode:** tap to start, tap to stop.

## Smart Writing Cleanup (On-Device)

- Removes speech fillers (`um`, `uh`, `you know`, `I mean`) and repeated words.
- Handles self-corrections (`"meet at 5, no, 6"` -> `"Meet at 6."`).
- Formats spoken times (`"5 pm"` -> `"5:00 PM"`), spoken email addresses (`"sam at example dot com"` -> `"sam@example.com"`), and spoken punctuation (`"new paragraph"`, `"comma"`, `"question mark"`).
- Supports **Natural**, **Formal**, **Casual**, and **Bullet points** tones, plus a **Raw transcript** toggle and a **Personal dictionary / Snippets** store in IndexedDB.

## Command Mode

Say `"Command ..."` or toggle the **Cmd** button on the capsule:
- **Formatting:** `new line`, `new paragraph`, `bullet point`, `numbered list`, `heading`, `bold that`, `make this a checklist`, `quote`
- **Editing:** `delete last sentence`, `undo`, `redo`, `select last paragraph`, `replace X with Y`, `rewrite this shorter`, `fix grammar`
- **Actions:** `add task <title>`, `set reminder for <time>`, `add a tag <tag>`, `pin this note`, `read this aloud`, `start a new note`, `open board`, `search for <query>`
- **Safety:** Destructive commands (`delete note`, `clear board`) require confirmation. Commands referencing the vault/safe folder are blocked when locked, and spoken text never triggers or reveals the hidden vault.

## Privacy & Accuracy Notes

- Audio is processed via the browser's on-device speech engine where supported; Veilnote does not upload raw audio.
- The microphone stops immediately on screen exit, lock, or app switch (`visibilitychange` / `pagehide`).
- **Word Error Rate (WER) & Latency:** On-device WER and 10-second release-to-first-word latency depend on the host browser/OS speech recognizer (typically ~5–12% WER in quiet English, ~10–18% in Hindi/mixed Hindi-English). Live device WER & noise-floor benchmarks are listed on the Manual Device Checklist as **UNVERIFIED** until run on target hardware.

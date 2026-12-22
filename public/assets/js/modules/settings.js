/**
 * Veilnote Settings & Account Screen
 */

import { getSetting, setSetting, idbGetAll, idbPut, listPreUpgradeSnapshots, restorePreUpgradeSnapshot } from '../core/idb.js';
import { flushSyncQueue, getSyncOverview, repairSyncState } from '../core/sync.js';
import {
  getCurrentUser,
  login,
  register,
  logout,
  changePassword,
  deleteAccount,
  evaluatePasswordStrength,
  checkUsernameAvailability,
  forgotPassword,
  apiFetch,
  setLocalPasscode,
  hasLocalPasscode,
  getOrCreateDeviceId,
} from '../core/auth.js';
import { iconSvg } from '../ui/icons.js';
import { showToast, escapeHtml } from '../ui/components.js';
import { htmlToMarkdown, compressImageFile } from './clipboard.js';
import { getAllAvailableSounds, saveCustomSoundFile, playReminderTone, fireReminder, runNotificationHealthCheck } from './reminders.js';
import { createVault, listVaultRecords, changeVaultKeyword, deleteVault, tryUnlockByKeyword, isVaultUnlocked } from '../core/vault.js';
import { generateRecoveryCode } from '../core/crypto.js';
import { createBackupDownload, parseBackupFile, importBackupData } from '../core/backup.js';
import { runOfflineReadinessAudit, fixOfflineReadiness, cleanupNonUserCaches, formatBytes } from '../core/offline.js';
import { showRestoreProgressModal, showCantSignInModal, generateAndShowVaultRecoveryCode, unlockVaultWithRecoveryCode } from './recovery.js';
import { CURATED_COVERS, getRandomCover, saveAppWallpaper } from './media.js';
import { setReducedMotionOverride, setReducedTransparencyOverride, setHapticsEnabled } from '../motion/index.js';

export async function renderSettingsScreen(container) {
  const theme = await getSetting('theme', 'auto');
  const fontSize = await getSetting('fontSize', 'md');
  const reduceMotion = await getSetting('reduceMotion', null);
  const reduceTransparency = await getSetting('reduceTransparency', null);
  const hapticsEnabled = await getSetting('hapticsEnabled', true);
  const appIconVariant = await getSetting('appIconVariant', 'dark');
  const pastePlain = await getSetting('pastePlainText', false);
  const defaultSound = await getSetting('defaultSound', 'chime');
  const quietEnabled = await getSetting('quietHoursEnabled', false);
  const quietStart = await getSetting('quietHoursStart', '22:00');
  const quietEnd = await getSetting('quietHoursEnd', '07:00');
  const dayBoundary = await getSetting('dayBoundaryHour', 3);
  const autoLockSeconds = await getSetting('autoLockSeconds', 120);
  const quickHideEnabled = await getSetting('quickHideEnabled', true);
  const aiEnabled = await getSetting('aiEnabled', true);
  const storagePersisted = await getSetting('storagePersisted', false);
  const vaultRecords = await listVaultRecords();
  const syncInfo = await getSyncOverview();
  const availableSounds = await getAllAvailableSounds();
  const user = getCurrentUser();

  container.innerHTML = `
    <section class="card-panel">
      <h2 style="font-size:1.1rem;margin-bottom:10px;">Appearance</h2>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Theme</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Auto follows your system setting</div>
        </div>
        <select id="set-theme" class="btn-secondary" aria-label="Theme">
          <option value="auto" ${theme === 'auto' ? 'selected' : ''}>Auto</option>
          <option value="dark" ${theme === 'dark' ? 'selected' : ''}>Dark</option>
          <option value="light" ${theme === 'light' ? 'selected' : ''}>Light</option>
        </select>
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Text size</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Comfortable reading scale</div>
        </div>
        <select id="set-font-size" class="btn-secondary" aria-label="Text size">
          <option value="sm" ${fontSize === 'sm' ? 'selected' : ''}>Small</option>
          <option value="md" ${fontSize === 'md' ? 'selected' : ''}>Default</option>
          <option value="lg" ${fontSize === 'lg' ? 'selected' : ''}>Large</option>
        </select>
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Accent color</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Choose your primary highlight palette</div>
        </div>
        <select id="set-accent-color" class="btn-secondary" aria-label="Accent color">
          <option value="indigo">Indigo (Default)</option>
          <option value="emerald">Emerald</option>
          <option value="amber">Amber</option>
          <option value="rose">Rose</option>
          <option value="slate">Slate</option>
        </select>
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Calm mode</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Softens accent color and minimizes motion</div>
        </div>
        <input type="checkbox" id="set-calm-mode" style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Calm mode">
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Note card density</div>
        </div>
        <select id="set-note-density" class="btn-secondary" aria-label="Note card density">
          <option value="comfortable">Comfortable</option>
          <option value="compact">Compact</option>
          <option value="list">List</option>
        </select>
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Editor reading width</div>
        </div>
        <select id="set-reading-width" class="btn-secondary" aria-label="Editor reading width">
          <option value="narrow">Narrow</option>
          <option value="standard">Standard</option>
          <option value="wide">Wide</option>
        </select>
      </div>
      <div style="margin-top:8px;">
        <a href="#component-gallery" class="btn-secondary" style="text-decoration:none;font-size:0.8rem;">Open Component Gallery</a>
      </div>
      <div style="padding-top:12px;border-top:1px solid color-mix(in srgb, var(--border) 60%, transparent);">
        <div style="font-weight:500;margin-bottom:4px;">App background picture</div>
        <div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:8px;">Upload your own photo or pick a random theme (Mountains, Cars, Programming)</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <label class="btn-secondary" style="cursor:pointer;">
            ${iconSvg('image')}<span>Upload photo</span>
            <input type="file" id="inp-bg-upload" accept="image/*" class="hidden">
          </label>
          <button type="button" class="btn-secondary" data-bg-cat="mountains">Mountains</button>
          <button type="button" class="btn-secondary" data-bg-cat="cars">Cars</button>
          <button type="button" class="btn-secondary" data-bg-cat="programming">Programming</button>
          <button type="button" id="btn-bg-clear" class="btn-secondary">Clear</button>
        </div>
        <div class="cover-picker-grid">
          ${CURATED_COVERS.map((c) => `<img src="${c.url}" alt="${c.label}" class="cover-thumb" data-bg-url="${c.url}">`).join('')}
        </div>
      </div>
    </section>

    <section class="card-panel">
      <h2 style="font-size:1.1rem;margin-bottom:10px;">Motion &amp; Brand</h2>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Reduce motion</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Replace springs and parallax with short crossfades</div>
        </div>
        <select id="set-reduce-motion" class="btn-secondary" aria-label="Reduce motion">
          <option value="auto" ${reduceMotion === null ? 'selected' : ''}>System</option>
          <option value="true" ${reduceMotion === true ? 'selected' : ''}>On</option>
          <option value="false" ${reduceMotion === false ? 'selected' : ''}>Off</option>
        </select>
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Reduce transparency</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Use solid surfaces instead of glass blur</div>
        </div>
        <select id="set-reduce-transparency" class="btn-secondary" aria-label="Reduce transparency">
          <option value="auto" ${reduceTransparency === null ? 'selected' : ''}>System</option>
          <option value="true" ${reduceTransparency === true ? 'selected' : ''}>On</option>
          <option value="false" ${reduceTransparency === false ? 'selected' : ''}>Off</option>
        </select>
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Haptic feedback</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Subtle touch feedback on Android and iOS 17.4+</div>
        </div>
        <input type="checkbox" id="set-haptics" ${hapticsEnabled !== false ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Haptic feedback">
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">App icon style</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Updates header &amp; tab icon (installed home screen icon requires re-add)</div>
        </div>
        <select id="set-app-icon" class="btn-secondary" aria-label="App icon style">
          <option value="dark" ${appIconVariant === 'dark' ? 'selected' : ''}>Deep Ink</option>
          <option value="light" ${appIconVariant === 'light' ? 'selected' : ''}>Warm Paper</option>
          <option value="amber" ${appIconVariant === 'amber' ? 'selected' : ''}>Amber Dusk</option>
          <option value="indigo" ${appIconVariant === 'indigo' ? 'selected' : ''}>Indigo Night</option>
        </select>
      </div>
      <div style="padding-top:10px;">
        <button type="button" id="btn-replay-intro" class="btn-secondary">Replay launch intro</button>
      </div>
    </section>

    <section class="card-panel">
      <h2 style="font-size:1.1rem;margin-bottom:10px;">Editor & Clipboard</h2>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Paste as plain text by default</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Strip external formatting when pasting</div>
        </div>
        <input type="checkbox" id="set-paste-plain" ${pastePlain ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Paste as plain text by default">
      </div>
    </section>

    <section class="card-panel">
      <h2 style="font-size:1.1rem;margin-bottom:10px;">Backup & Export</h2>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" id="btn-export-json" class="btn-secondary">${iconSvg('download')}<span>Export JSON</span></button>
        <button type="button" id="btn-export-md" class="btn-secondary">${iconSvg('file-text')}<span>Export Markdown</span></button>
        <label class="btn-secondary" style="cursor:pointer;">
          <span>Import JSON</span>
          <input type="file" id="inp-import-json" accept="application/json" class="hidden">
        </label>
      </div>
    </section>

    <section class="card-panel">
      <h2 style="font-size:1.1rem;margin-bottom:10px;">Reminders & Notifications</h2>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Default tone</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">System notifications may follow OS channel settings</div>
        </div>
        <div style="display:flex;gap:6px;">
          <select id="set-default-sound" class="btn-secondary" aria-label="Default reminder sound">
            ${availableSounds.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === defaultSound ? 'selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
          </select>
          <button type="button" id="btn-preview-default-sound" class="btn-secondary" aria-label="Preview default tone">${iconSvg('bell')}</button>
        </div>
      </div>
      <div style="padding:8px 0;">
        <label class="btn-secondary" style="cursor:pointer;display:inline-flex;">
          ${iconSvg('plus')}<span>Add sound from device</span>
          <input type="file" id="inp-upload-sound" accept="audio/*" class="hidden">
        </label>
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Quiet hours</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Mute reminder audio between ${escapeHtml(quietStart)} and ${escapeHtml(quietEnd)}</div>
        </div>
        <input type="checkbox" id="set-quiet-enabled" ${quietEnabled ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Enable quiet hours">
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Day boundary hour</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Habits roll over at this hour</div>
        </div>
        <select id="set-day-boundary" class="btn-secondary" aria-label="Day boundary hour">
          ${[0, 1, 2, 3, 4, 5].map((h) => `<option value="${h}" ${Number(dayBoundary) === h ? 'selected' : ''}>${h === 0 ? '12 AM' : `${h} AM`}</option>`).join('')}
        </select>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
        <button type="button" id="btn-test-notif" class="btn-secondary">Test notification</button>
        <button type="button" id="btn-health-check" class="btn-secondary">Health check</button>
      </div>
      <div id="health-check-out" style="margin-top:8px;font-size:0.75rem;color:var(--text-muted);"></div>
    </section>

    <section class="card-panel">
      <h2 style="font-size:1.1rem;margin-bottom:6px;">Keyed Spaces & Privacy</h2>
      <p style="margin:0 0 12px;font-size:0.75rem;color:var(--text-muted);">Type a space keyword into the search bar to reveal encrypted notes. Forgotten keywords cannot be recovered.</p>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Auto-lock timer</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Lock on idle or when leaving the app</div>
        </div>
        <select id="set-autolock" class="btn-secondary" aria-label="Auto-lock timer">
          <option value="30" ${Number(autoLockSeconds) === 30 ? 'selected' : ''}>30 sec</option>
          <option value="120" ${Number(autoLockSeconds) === 120 ? 'selected' : ''}>2 min</option>
          <option value="300" ${Number(autoLockSeconds) === 300 ? 'selected' : ''}>5 min</option>
          <option value="0" ${Number(autoLockSeconds) === 0 ? 'selected' : ''}>On exit only</option>
        </select>
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Quick-hide gesture</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Two-finger tap or shake to hide immediately</div>
        </div>
        <input type="checkbox" id="set-quickhide" ${quickHideEnabled ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Quick-hide gesture">
      </div>
      <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border);">
        <div style="font-weight:600;font-size:0.95rem;margin-bottom:4px;">Safe Folder (Password-Protected Notes)</div>
        <div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:10px;">Set a folder name and password. To access private notes, type the password in the Notes search bar or use "Move to Safe Folder" inside any note.</div>
        <form id="form-new-vault">
          <div class="field-group">
            <label class="field-label" for="nv-name">Safe Folder name</label>
            <input type="text" id="nv-name" class="text-input" placeholder="e.g. Private" required>
          </div>
          <div class="field-group">
            <label class="field-label" for="nv-keyword">Password / Secret keyword</label>
            <input type="password" id="nv-keyword" class="text-input font-mono" placeholder="Set password" minlength="3" required>
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-size:0.8rem;margin-bottom:10px;">
            <input type="checkbox" id="nv-decoy" style="width:18px;height:18px;accent-color:var(--accent);">
            <span>Create as decoy folder (includes harmless sample notes)</span>
          </label>
          <button type="submit" class="btn-primary">Create Safe Folder</button>
          <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <button type="button" id="btn-cant-signin" class="btn-secondary" style="min-height:34px;padding:4px 12px;font-size:0.8rem;">Can't sign in?</button>
      </div>
    </form>
        <div id="recovery-code-box" style="margin-top:10px;font-size:0.75rem;color:var(--accent-warm);"></div>
        <div id="vaults-list-box" style="margin-top:12px;">
          ${renderVaultListHtml(vaultRecords)}
        </div>
      </div>
    </section>

    <section class="card-panel">
      <h2 style="font-size:1.1rem;margin-bottom:10px;">On-Device AI</h2>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Enable local AI features</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Smart title, summary, auto-tags, rewrite, action extractor, habit insights</div>
        </div>
        <input type="checkbox" id="set-ai-enabled" ${aiEnabled ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Enable local AI features">
      </div>
      <div style="margin-top:10px;">
        <button type="button" id="btn-clear-ai-cache" class="btn-secondary">Clear local AI model cache</button>
      </div>
    </section>

    <section class="card-panel" id="voice-flow-settings">
      <h2 style="font-size:1.1rem;margin-bottom:10px;">Voice Flow</h2>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Hands-free tap mode</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Off = Hold-to-talk (release to insert). On = Tap to toggle.</div>
        </div>
        <input type="checkbox" id="set-voice-handsfree" style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Hands-free tap mode">
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Raw transcript</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Skip filler removal and smart formatting</div>
        </div>
        <input type="checkbox" id="set-voice-raw" style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Raw transcript">
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Left-hand mode</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Anchor floating Flow pill on the bottom-left</div>
        </div>
        <input type="checkbox" id="set-voice-lefthand" style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Left-hand mode">
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Writing tone</div>
        </div>
        <select id="set-voice-tone" class="text-input" style="width:auto;" aria-label="Writing tone">
          <option value="natural">Natural</option>
          <option value="formal">Formal</option>
          <option value="casual">Casual</option>
          <option value="bullets">Bullet points</option>
        </select>
      </div>
      <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);">
        <div style="font-weight:600;font-size:0.85rem;margin-bottom:6px;">Personal dictionary</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input type="text" id="vf-dict-spoken" class="text-input" placeholder="Spoken phrase" style="max-width:160px;">
          <input type="text" id="vf-dict-term" class="text-input" placeholder="Preferred spelling" style="max-width:160px;">
          <button type="button" id="btn-add-vf-dict" class="btn-secondary">Add word</button>
        </div>
      </div>
    </section>

    <section class="card-panel">
      <h2 style="font-size:1.1rem;margin-bottom:10px;">Sync & Offline Storage</h2>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Status: ${user?.localOnly ? 'Local-only (this device)' : (navigator.onLine ? 'Online' : 'Offline')}</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">
            Pending changes: ${syncInfo.pendingCount} &middot; Conflicts: ${syncInfo.conflictCount}
            ${syncInfo.lastSyncAt ? `<br>Last synced: ${escapeHtml(syncInfo.lastSyncAt)}` : ''}
          </div>
        </div>
        <button type="button" id="btn-manual-sync" class="btn-secondary">${iconSvg('repeat')}<span>Sync now</span></button>
      </div>
      ${syncInfo.conflictCount > 0 ? `
        <details style="margin-top:8px;">
          <summary style="cursor:pointer;font-size:0.8rem;color:var(--accent-warm);">View conflict history (${syncInfo.conflictCount})</summary>
          <div style="margin-top:8px;font-size:0.75rem;color:var(--text-muted);">
            ${syncInfo.conflicts.slice(0, 5).map((c) => `
              <div style="padding:6px 0;border-bottom:1px solid var(--border);">
                <strong>${escapeHtml(c.entity_type)}</strong> (${escapeHtml(c.detected_at)}) — kept version ${escapeHtml(String(c.winner?.version || '?'))}, archived version ${escapeHtml(String(c.loser?.version || '?'))}
              </div>
            `).join('')}
          </div>
        </details>
      ` : ''}
      <div id="offline-ready-slot" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border);">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <span style="font-weight:600;font-size:0.9rem;">Offline Ready Check</span>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btn-offline-audit" class="btn-secondary" style="min-height:32px;padding:4px 10px;font-size:0.78rem;">Check offline ready</button>
            <button type="button" id="btn-safe-cleanup" class="btn-secondary" style="min-height:32px;padding:4px 10px;font-size:0.78rem;">Clean optional caches</button>
          </div>
        </div>
        <div id="storage-protection-status" style="font-size:0.82rem;margin-bottom:6px;">
          <strong>Storage protection:</strong> <span id="storage-protection-val">${storagePersisted ? 'On' : 'Off'}</span> — ${storagePersisted ? 'Browser agreed to protect local notes from automatic cleanup.' : 'Best-effort storage; install the app or sign in to keep notes backed up.'}
        </div>
        <div id="offline-audit-results" style="font-size:0.78rem;color:var(--text-muted);">Tap "Check offline ready" to verify assets, storage quota, and service worker status.</div>
      </div>
    </section>

    <section class="card-panel" id="account-panel">
      ${user ? renderSignedInAccount(user) : renderAuthForm()}
    </section>

    <section class="card-panel" id="backup-recovery-box">
      <h2 style="font-size:1.1rem;margin-bottom:8px;">Backup &amp; Recovery</h2>
      <p style="margin:0 0 10px;font-size:0.8rem;color:var(--text-muted);" id="backup-last-status">
        ${syncInfo.pendingCount > 0 ? `${syncInfo.pendingCount} item(s) waiting to sync` : (syncInfo.lastSyncAt ? `All notes backed up (${escapeHtml(syncInfo.lastSyncAt)})` : 'Local backups include notes, tasks, habits, boards, and encrypted Safe Folder items.')}
      </p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        <button type="button" id="btn-sync-now-settings" class="btn-secondary">Sync now</button>
        <button type="button" id="btn-repair-sync" class="btn-secondary">Repair sync</button>
        <button type="button" id="btn-restore-last-backup" class="btn-secondary">Restore all from last backup</button>
        <button type="button" id="btn-backup-now" class="btn-secondary">Back up now</button>
        <button type="button" id="btn-export-zip" class="btn-secondary">Export ZIP</button>
        <button type="button" id="btn-export-json" class="btn-secondary">Export JSON</button>
        ${user ? '<button type="button" id="btn-verify-restore" class="btn-secondary">Verify &amp; restore from cloud</button>' : ''}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
        <label class="btn-secondary" for="input-import-backup" style="cursor:pointer;">
          <span>Import backup (.zip / .json)</span>
          <input type="file" id="input-import-backup" accept=".zip,.json,application/zip,application/json" style="display:none;">
        </label>
        <select id="import-backup-mode" class="text-input" style="width:auto;min-width:140px;" aria-label="Import mode">
          <option value="merge">Merge with existing</option>
          <option value="replace">Replace local (auto-snapshot first)</option>
        </select>
      </div>
      <div id="import-preview-box" style="font-size:0.8rem;color:var(--text-muted);margin-bottom:10px;"></div>
      <div style="padding-top:10px;border-top:1px solid var(--border);margin-top:10px;">
        <div style="font-weight:600;font-size:0.875rem;margin-bottom:4px;">Offline device passcode</div>
        <div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:8px;">Unlock this device offline (useful for Google-only accounts). Brand-new devices need internet once to sign in.</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input type="password" id="local-passcode-input" class="text-input" placeholder="4-32 character passcode" style="max-width:220px;">
          <button type="button" id="btn-save-local-passcode" class="btn-secondary">Save local passcode</button>
        </div>
        <div id="local-passcode-status" style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;"></div>
      </div>
      <div id="vault-recovery-slot" style="margin-top:10px;"></div>
      <div id="local-snapshots-slot" style="margin-top:10px;"></div>
    </section>

    <section class="card-panel">
      <h2 style="font-size:1.1rem;margin-bottom:8px;">Legal &amp; Community</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" id="btn-legal-guidelines" class="btn-secondary">Community Guidelines</button>
        <button type="button" id="btn-legal-terms" class="btn-secondary">Terms</button>
        <button type="button" id="btn-legal-privacy" class="btn-secondary">Privacy Policy</button>
      </div>
    </section>
  `;

  document.getElementById('set-theme').addEventListener('change', async (e) => {
    const val = e.target.value;
    await setSetting('theme', val);
    applyTheme(val);
  });

  document.getElementById('set-font-size').addEventListener('change', async (e) => {
    const val = e.target.value;
    await setSetting('fontSize', val);
    document.documentElement.dataset.fontSize = val;
  });

  document.getElementById('set-reduce-motion')?.addEventListener('change', async (e) => {
    const raw = e.target.value;
    const val = raw === 'auto' ? null : raw === 'true';
    await setSetting('reduceMotion', val);
    setReducedMotionOverride(val);
    showToast('Motion preference updated');
  });

  document.getElementById('set-reduce-transparency')?.addEventListener('change', async (e) => {
    const raw = e.target.value;
    const val = raw === 'auto' ? null : raw === 'true';
    await setSetting('reduceTransparency', val);
    setReducedTransparencyOverride(val);
    showToast('Transparency preference updated');
  });

  document.getElementById('set-haptics')?.addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    await setSetting('hapticsEnabled', enabled);
    setHapticsEnabled(enabled);
  });

  document.getElementById('set-app-icon')?.addEventListener('change', async (e) => {
    const variant = e.target.value;
    await setSetting('appIconVariant', variant);
    const map = {
      dark: '/assets/brand/mark-dark.svg',
      light: '/assets/brand/mark-light.svg',
      amber: '/assets/brand/alt/icon-amber-512.png',
      indigo: '/assets/brand/alt/icon-indigo-512.png',
    };
    const mark = document.getElementById('brand-header-mark');
    if (mark) mark.src = map[variant] || map.dark;
    showToast('In-app icon updated');
  });

  document.getElementById('btn-replay-intro')?.addEventListener('click', () => {
    import('../motion/intro.js').then(({ playLaunchIntro }) => {
      playLaunchIntro({ forceFull: true });
    });
  });

  document.getElementById('inp-bg-upload')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 1400, 0.78);
      await saveAppWallpaper(dataUrl);
      showToast('Background photo applied');
    } catch {
      showToast('Could not process image');
    }
  });
  container.querySelectorAll('button[data-bg-cat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const picked = getRandomCover(btn.dataset.bgCat);
      await saveAppWallpaper(picked.url);
      showToast(`Background: ${picked.label}`);
    });
  });
  container.querySelectorAll('.cover-thumb[data-bg-url]').forEach((img) => {
    img.addEventListener('click', async () => {
      await saveAppWallpaper(img.dataset.bgUrl);
      showToast('Background updated');
    });
  });
  document.getElementById('btn-bg-clear')?.addEventListener('click', async () => {
    await saveAppWallpaper('');
    showToast('Background cleared');
  });

  document.getElementById('set-paste-plain').addEventListener('change', async (e) => {
    await setSetting('pastePlainText', e.target.checked);
    showToast('Clipboard preference saved');
  });

  document.getElementById('btn-export-json').addEventListener('click', async () => {
    const notes = (await idbGetAll('notes')).filter((n) => !n.vault_id && !n.deleted_at);
    download('veilnote-export.json', JSON.stringify({ exported_at: new Date().toISOString(), notes }, null, 2), 'application/json');
  });

  document.getElementById('btn-export-md').addEventListener('click', async () => {
    const notes = (await idbGetAll('notes')).filter((n) => !n.vault_id && !n.deleted_at);
    const md = notes.map((n) => htmlToMarkdown(n.title, n.body)).join('\n\n---\n\n');
    download('veilnote-export.md', md, 'text/markdown');
  });

  document.getElementById('inp-import-json').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const items = Array.isArray(parsed.notes) ? parsed.notes : [];
      for (const n of items) {
        if (n.id) await idbPut('notes', n);
      }
      showToast(`Imported ${items.length} notes`);
    } catch {
      showToast('Invalid JSON backup file');
    }
  });

  document.getElementById('set-default-sound')?.addEventListener('change', async (e) => {
    await setSetting('defaultSound', e.target.value);
    showToast('Default tone saved');
  });
  document.getElementById('btn-preview-default-sound')?.addEventListener('click', () => {
    playReminderTone(document.getElementById('set-default-sound').value);
  });
  document.getElementById('inp-upload-sound')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const entry = await saveCustomSoundFile(file);
      await setSetting('defaultSound', entry.id);
      showToast(`Added "${entry.label}"`);
      renderSettingsScreen(container);
    } catch (err) {
      showToast(err.message);
    }
  });
  document.getElementById('form-add-friend')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('inp-friend-email').value.trim();
    try {
      await addFriendByEmail(email);
      showToast(`Added ${email}`);
      renderSettingsScreen(container);
    } catch (err) {
      showToast(err.message);
    }
  });
  document.getElementById('set-quiet-enabled')?.addEventListener('change', async (e) => {
    await setSetting('quietHoursEnabled', e.target.checked);
    showToast(e.target.checked ? 'Quiet hours enabled' : 'Quiet hours disabled');
  });
  document.getElementById('set-day-boundary')?.addEventListener('change', async (e) => {
    await setSetting('dayBoundaryHour', Number(e.target.value));
    showToast('Day boundary updated');
  });
  document.getElementById('btn-test-notif')?.addEventListener('click', async () => {
    if ('Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => {});
    }
    const sound = document.getElementById('set-default-sound').value;
    await fireReminder({
      id: 'test-' + Date.now(),
      vault_id: null,
      target_type: 'note',
      target_id: null,
      remind_at: new Date().toISOString(),
      repeat_rule: 'none',
      sound_id: sound,
      vibrate: 1,
      message: 'This is a test reminder from Veilnote.',
      status: 'scheduled',
    }, false);
  });
  document.getElementById('btn-health-check')?.addEventListener('click', async () => {
    const { openNotificationHealthCheck } = await import('./notification_health.js');
    openNotificationHealthCheck();
  });

  document.getElementById('set-autolock')?.addEventListener('change', async (e) => {
    await setSetting('autoLockSeconds', Number(e.target.value));
    showToast('Auto-lock timer saved');
  });
  document.getElementById('set-quickhide')?.addEventListener('change', async (e) => {
    await setSetting('quickHideEnabled', e.target.checked);
    showToast('Quick-hide preference saved');
  });
  const bindVaultRowActions = () => {
    container.querySelectorAll('button[data-vopen]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pw = prompt('Enter Safe Folder password to open:');
        if (!pw) return;
        const ok = await tryUnlockByKeyword(pw);
        if (!ok) {
          showToast('Incorrect password');
          return;
        }
        showToast('Safe Folder unlocked');
        document.querySelector('.nav-item[data-tab="notes"]')?.click();
      });
    });
    container.querySelectorAll('button[data-vrekey]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const oldKw = prompt('Enter current password:');
        const newKw = oldKw ? prompt('Enter new password:') : null;
        if (!oldKw || !newKw) return;
        try {
          await changeVaultKeyword(btn.dataset.vrekey, oldKw, newKw);
          showToast('Password updated and notes re-encrypted');
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    container.querySelectorAll('button[data-vdel]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this Safe Folder and its encrypted notes?')) return;
        await deleteVault(btn.dataset.vdel);
        showToast('Safe Folder deleted');
        const listBox = document.getElementById('vaults-list-box');
        if (listBox) {
          listBox.innerHTML = renderVaultListHtml(await listVaultRecords());
          bindVaultRowActions();
        }
      });
    });
  };

  document.getElementById('form-new-vault')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameEl = document.getElementById('nv-name');
    const kwEl = document.getElementById('nv-keyword');
    const decoyEl = document.getElementById('nv-decoy');
    const name = nameEl.value.trim();
    const keyword = kwEl.value.trim();
    const isDecoy = decoyEl.checked;
    if (!name || !keyword) return;

    await createVault(name, keyword, isDecoy);
    nameEl.value = '';
    kwEl.value = '';
    decoyEl.checked = false;

    const code = generateRecoveryCode();
    const box = document.getElementById('recovery-code-box');
    if (box) {
      box.textContent = `Recovery reference (save safely): ${code} — Forgotten passwords cannot be recovered.`;
    }
    const listBox = document.getElementById('vaults-list-box');
    if (listBox) {
      listBox.innerHTML = renderVaultListHtml(await listVaultRecords());
      bindVaultRowActions();
    }
    showToast('Safe Folder created');
  });

  bindVaultRowActions();

  document.getElementById('set-ai-enabled')?.addEventListener('change', async (e) => {
    await setSetting('aiEnabled', e.target.checked);
    showToast(e.target.checked ? 'On-device AI enabled' : 'On-device AI disabled');
  });
  document.getElementById('btn-clear-ai-cache')?.addEventListener('click', async () => {
    if ('caches' in window) {
      await caches.delete('veilnote-ai-models');
    }
    showToast('AI model cache cleared');
  });

  document.getElementById('btn-sync-now-settings')?.addEventListener('click', async () => {
    const res = await flushSyncQueue();
    showToast(res.ok ? 'All notes backed up' : `Sync waiting: ${res.reason || 'offline'}`);
    renderSettingsScreen(container);
  });

  document.getElementById('btn-repair-sync')?.addEventListener('click', async () => {
    const res = await repairSyncState();
    showToast(res.ok ? `Sync repaired (${res.pulled || 0} synced)` : `Repair failed: ${res.reason || 'offline'}`);
    renderSettingsScreen(container);
  });

  document.getElementById('btn-restore-last-backup')?.addEventListener('click', async () => {
    const { createPreUpgradeSnapshot } = await import('../core/idb.js');
    await createPreUpgradeSnapshot('pre-restore-all-backup').catch(() => {});
    const snaps = await listPreUpgradeSnapshots();
    if (snaps.length > 0) {
      await restorePreUpgradeSnapshot(snaps[0].id);
    }
    const res = await repairSyncState();
    await setSetting('recoveryNoticePending', true);
    showToast(res.ok ? 'Restored all notes from backup' : 'Restored local snapshot');
    renderSettingsScreen(container);
  });

  document.getElementById('btn-manual-sync')?.addEventListener('click', async () => {
    const res = await flushSyncQueue();
    if (res.localOnly) {
      showToast('Saved locally on this device (cloud sync requires a PHP + MySQL host).');
    } else if (res.ok) {
      showToast(`Synced (${res.pulled || 0} pulled, ${res.conflicts || 0} conflicts)`);
      renderSettingsScreen(container);
    } else {
      showToast(`Sync skipped: ${res.reason}`);
    }
  });

  bindAccountEvents(container, user);

  ['guidelines', 'terms', 'privacy'].forEach((sec) => {
    document.getElementById(`btn-legal-${sec}`)?.addEventListener('click', async () => {
      const { openLegalScreen } = await import('./social/admin.js');
      openLegalScreen(sec);
    });
  });
}

function renderSignedInAccount(user) {
  return `
    <h2 style="font-size:1.1rem;margin-bottom:8px;">Account</h2>
    <p style="margin:0 0 12px;font-size:0.875rem;color:var(--text-muted);">Signed in as <strong>${escapeHtml(user.email)}</strong></p>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
      <button type="button" id="btn-open-profile-from-settings" class="btn-primary">${iconSvg('user')}<span>My Profile &amp; Privacy</span></button>
      <button type="button" id="btn-logout" class="btn-secondary">${iconSvg('log-out')}<span>Log out</span></button>
    </div>
    <div id="signin-methods-box" style="margin-bottom:14px;padding:12px;border-radius:var(--radius-md);background:var(--surface-2);border:1px solid var(--border);">
      <div style="font-weight:600;font-size:0.9rem;margin-bottom:6px;">Sign-in methods</div>
      <div id="signin-methods-body" style="font-size:0.8rem;color:var(--text-muted);">Checking linked methods...</div>
    </div>
    <div id="devices-box" style="margin-bottom:14px;padding:12px;border-radius:var(--radius-md);background:var(--surface-2);border:1px solid var(--border);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
        <span style="font-weight:600;font-size:0.9rem;">Signed-in devices</span>
        <button type="button" id="btn-revoke-other-devices" class="btn-secondary" style="min-height:30px;padding:4px 10px;font-size:0.75rem;">Sign out other devices</button>
      </div>
      <div id="devices-body" style="font-size:0.8rem;color:var(--text-muted);">Loading devices...</div>
    </div>
    <details>
      <summary style="cursor:pointer;font-size:0.875rem;color:var(--text-muted);">Change password or delete account</summary>
      <form id="form-change-pw" style="margin-top:12px;">
        <div class="field-group">
          <label class="field-label" for="cp-current">Current password</label>
          <input type="password" id="cp-current" class="text-input" required>
        </div>
        <div class="field-group">
          <label class="field-label" for="cp-next">New password</label>
          <input type="password" id="cp-next" class="text-input" minlength="8" required>
        </div>
        <button type="submit" class="btn-secondary">Update password</button>
        <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <button type="button" id="btn-cant-signin" class="btn-secondary" style="min-height:34px;padding:4px 12px;font-size:0.8rem;">Can't sign in?</button>
      </div>
    </form>
      <form id="form-delete-acct" style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border);">
        <div class="field-group">
          <label class="field-label" for="da-pw">Password to confirm deletion</label>
          <input type="password" id="da-pw" class="text-input" required>
        </div>
        <div class="field-group">
          <label class="field-label" for="da-confirm">Type DELETE to confirm</label>
          <input type="text" id="da-confirm" class="text-input" placeholder="DELETE" required>
        </div>
        <button type="submit" class="btn-secondary" style="color:var(--danger);border-color:var(--danger);">Delete account</button>
        <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <button type="button" id="btn-cant-signin" class="btn-secondary" style="min-height:34px;padding:4px 12px;font-size:0.8rem;">Can't sign in?</button>
      </div>
    </form>
    </details>
  `;
}

function renderAuthForm() {
  return `
    <h2 style="font-size:1.1rem;margin-bottom:6px;">Account &amp; Profile</h2>
    <p style="margin:0 0 14px;font-size:0.8rem;color:var(--text-muted);">Veilnote works locally without an account. Sign in or create an account to sync and opt in to social features.</p>
    <div id="google-auth-box" class="hidden" style="margin-bottom:14px;">
      <a href="/api/auth/google/start?mode=login" id="btn-google-login" class="btn-secondary" style="width:100%;justify-content:center;gap:10px;text-decoration:none;background:#FFFFFF;color:#1F1F1F;border-color:#747775;font-weight:500;">
        <img src="/assets/brand/google-g.svg" alt="" width="18" height="18">
        <span>Continue with Google</span>
      </a>
      <div id="google-pwa-note" class="hidden" style="margin-top:6px;font-size:0.75rem;color:var(--text-muted);">
        Installed app: Google sign-in opens in your browser and returns you to Veilnote.
      </div>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:12px;">
      <button type="button" id="tab-auth-login" class="seg-pill is-active">Sign in</button>
      <button type="button" id="tab-auth-register" class="seg-pill">Create account</button>
    </div>
    <form id="auth-form">
      <div class="field-group">
        <label class="field-label" for="auth-email">Email</label>
        <input type="email" id="auth-email" class="text-input" placeholder="you@example.com" required autocomplete="email">
      </div>
      <div id="auth-register-fields" class="hidden">
        <div class="field-group">
          <label class="field-label" for="auth-username">Username (3-20 chars)</label>
          <input type="text" id="auth-username" class="text-input" placeholder="your_handle" maxlength="20" autocomplete="username">
          <div id="auth-username-hint" class="field-hint"></div>
        </div>
        <div class="field-group">
          <label class="field-label" for="auth-display-name">Display name</label>
          <input type="text" id="auth-display-name" class="text-input" placeholder="How friends see you" maxlength="60">
        </div>
        <div class="field-group">
          <label class="field-label" for="auth-age-band">Age confirmation</label>
          <select id="auth-age-band" class="text-input">
            <option value="18_plus">18 or older</option>
            <option value="13_17">13 to 17 (private defaults, no public gallery)</option>
            <option value="under_13">Under 13</option>
          </select>
        </div>
      </div>
      <div class="field-group">
        <label class="field-label" for="auth-password">Password</label>
        <div class="input-with-btn">
          <input type="password" id="auth-password" class="text-input" minlength="8" required autocomplete="current-password">
          <button type="button" id="auth-toggle-pw" aria-label="Show password">${iconSvg('eye')}</button>
        </div>
        <div class="strength-meter"><div class="strength-bar" id="pw-strength-bar"></div></div>
        <div id="pw-strength-label" style="font-size:0.75rem;color:var(--text-muted);"></div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-size:0.85rem;margin-bottom:10px;cursor:pointer;">
        <input type="checkbox" id="auth-remember" checked style="width:18px;height:18px;accent-color:var(--accent);">
        <span>Remember this device</span>
      </label>
      <label id="auth-consent-wrap" class="hidden" style="display:none;align-items:center;gap:8px;font-size:0.8rem;margin-bottom:14px;cursor:pointer;">
        <input type="checkbox" id="auth-consent" checked style="width:18px;height:18px;accent-color:var(--accent);">
        <span>I agree to the Veilnote Community Guidelines and Privacy Policy</span>
      </label>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
        <button type="submit" id="btn-signin" data-mode="login" class="btn-primary">Sign in</button>
        <button type="button" id="btn-register" class="btn-primary hidden" style="flex-shrink:0;">Create account</button>
        <button type="button" id="btn-forgot-pw" class="btn-secondary" style="font-size:0.8rem;">Forgot password?</button>
      </div>
      <div id="auth-status-msg" style="margin-top:8px;font-size:0.8rem;color:var(--danger);"></div>
      <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <button type="button" id="btn-cant-signin" class="btn-secondary" style="min-height:34px;padding:4px 12px;font-size:0.8rem;">Can't sign in?</button>
      </div>
    </form>
  `;
}

function bindAccountEvents(container, user) {
  if (user) {
    import('../core/auth.js').then(({ apiFetch }) => {
      apiFetch('/api/auth/methods').then((res) => {
        const body = document.getElementById('signin-methods-body');
        if (!body || !res?.ok) return;
        const hasGoogle = (res.providers || []).some((p) => p.provider === 'google');
        const gRow = (res.providers || []).find((p) => p.provider === 'google');
        body.innerHTML = `
          <div style="display:grid;gap:8px;">
            <div>Email &amp; password: <strong>${res.has_password ? 'Enabled' : 'Not set'}</strong></div>
            <div>Google: <strong>${hasGoogle ? escapeHtml(gRow?.email_at_link || 'Linked') : 'Not linked'}</strong></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">
              ${res.google_enabled && !hasGoogle ? '<a href="/api/auth/google/start?mode=link" class="btn-secondary" style="text-decoration:none;">Link Google</a>' : ''}
              ${hasGoogle ? '<button type="button" id="btn-unlink-google" class="btn-secondary">Unlink Google</button>' : ''}
              ${!res.has_password ? '<button type="button" id="btn-add-pw" class="btn-secondary">Add password</button>' : ''}
            </div>
          </div>
        `;
        document.getElementById('btn-unlink-google')?.addEventListener('click', async () => {
          try {
            await apiFetch('/api/auth/google/unlink', { method: 'POST', body: '{}' });
            showToast('Google unlinked');
            renderSettingsScreen(container);
          } catch (err) {
            showToast(err.message || 'Add a password first');
          }
        });
        document.getElementById('btn-add-pw')?.addEventListener('click', async () => {
          const pw = prompt('Enter a new password (min 10 chars):');
          if (!pw) return;
          try {
            await apiFetch('/api/auth/set-password', { method: 'POST', body: JSON.stringify({ password: pw }) });
            showToast('Password added');
            renderSettingsScreen(container);
          } catch (err) {
            showToast(err.message || 'Could not set password');
          }
        });
      }).catch(() => {
        const body = document.getElementById('signin-methods-body');
        if (body) body.textContent = 'Offline: sign-in methods available when online.';
      });

      apiFetch('/api/devices').then((res) => {
        const devBody = document.getElementById('devices-body');
        if (!devBody || !res?.ok) return;
        const list = res.devices || [];
        if (list.length === 0) {
          devBody.textContent = 'No active device sessions recorded yet.';
          return;
        }
        devBody.innerHTML = list.map((d) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border);">
            <div>
              <strong>${escapeHtml(d.device_name || 'Browser')}</strong> ${d.is_current ? '<span class="chip">This device</span>' : ''}
              <div style="font-size:0.72rem;color:var(--text-muted);">Last active: ${escapeHtml(d.last_active_at || '')}</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn-secondary" data-dev-rename="${escapeHtml(d.id)}" style="min-height:28px;padding:2px 8px;font-size:0.72rem;">Rename</button>
              <button type="button" class="btn-secondary" data-dev-revoke="${escapeHtml(d.id)}" style="min-height:28px;padding:2px 8px;font-size:0.72rem;">Sign out</button>
            </div>
          </div>
        `).join('');
        devBody.querySelectorAll('[data-dev-rename]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const name = prompt('Device name:');
            if (!name) return;
            await apiFetch(`/api/devices/${btn.dataset.devRename}`, { method: 'PATCH', body: JSON.stringify({ device_name: name }) });
            showToast('Device renamed');
            renderSettingsScreen(container);
          });
        });
        devBody.querySelectorAll('[data-dev-revoke]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            await apiFetch(`/api/devices/${btn.dataset.devRevoke}`, { method: 'DELETE' });
            showToast('Device signed out');
            renderSettingsScreen(container);
          });
        });
      }).catch(() => {
        const devBody = document.getElementById('devices-body');
        if (devBody) devBody.textContent = 'Offline: device list available when online.';
      });
    });

    document.getElementById('btn-revoke-other-devices')?.addEventListener('click', async () => {
      try {
        await apiFetch('/api/devices/revoke-other', { method: 'POST', body: '{}' });
        showToast('Signed out all other devices');
        renderSettingsScreen(container);
      } catch (err) {
        showToast(err.message || 'Could not revoke other devices');
      }
    });

    document.getElementById('btn-open-profile-from-settings')?.addEventListener('click', () => {
      document.getElementById('btn-header-profile')?.click();
    });
    document.getElementById('btn-logout')?.addEventListener('click', async () => {
      await logout();
      showToast('Signed out');
      renderSettingsScreen(container);
    });
    document.getElementById('form-change-pw')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await changePassword(document.getElementById('cp-current').value, document.getElementById('cp-next').value);
        showToast('Password updated');
      } catch (err) {
        showToast(err.message);
      }
    });
    document.getElementById('form-delete-acct')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await deleteAccount(document.getElementById('da-pw').value, document.getElementById('da-confirm').value);
        showToast('Account deleted');
        renderSettingsScreen(container);
      } catch (err) {
        showToast(err.message);
      }
    });
    return;
  }

  const pwInput = document.getElementById('auth-password');
  const toggleBtn = document.getElementById('auth-toggle-pw');
  const bar = document.getElementById('pw-strength-bar');
  const label = document.getElementById('pw-strength-label');

  toggleBtn?.addEventListener('click', () => {
    const show = pwInput.type === 'password';
    pwInput.type = show ? 'text' : 'password';
    toggleBtn.innerHTML = iconSvg(show ? 'eye-off' : 'eye');
  });

  pwInput?.addEventListener('input', () => {
    const s = evaluatePasswordStrength(pwInput.value);
    bar.style.width = `${s.pct}%`;
    bar.style.backgroundColor = s.color;
    label.textContent = pwInput.value ? s.label : '';
  });

  const tabLogin = document.getElementById('tab-auth-login');
  import('../core/auth.js').then(({ apiFetch }) => {
    apiFetch('/api/auth/providers').then((res) => {
      if (res?.google_enabled) {
        document.getElementById('google-auth-box')?.classList.remove('hidden');
        const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
        if (isStandalone) document.getElementById('google-pwa-note')?.classList.remove('hidden');
      }
    }).catch(() => {});
  });
  const tabReg = document.getElementById('tab-auth-register');
  const regFields = document.getElementById('auth-register-fields');
  const consentWrap = document.getElementById('auth-consent-wrap');
  const signInBtnEl = document.getElementById('btn-signin');
  const regBtnEl = document.getElementById('btn-register');

  const setAuthMode = (mode) => {
    const isReg = mode === 'register';
    tabLogin?.classList.toggle('is-active', !isReg);
    tabReg?.classList.toggle('is-active', isReg);
    regFields?.classList.toggle('hidden', !isReg);
    if (consentWrap) consentWrap.style.display = isReg ? 'flex' : 'none';
    signInBtnEl?.classList.toggle('hidden', isReg);
    regBtnEl?.classList.toggle('hidden', !isReg);
  };
  tabLogin?.addEventListener('click', () => setAuthMode('login'));
  tabReg?.addEventListener('click', () => setAuthMode('register'));

  const unameInput = document.getElementById('auth-username');
  const unameHint = document.getElementById('auth-username-hint');
  let unameTimer = null;
  unameInput?.addEventListener('input', () => {
    clearTimeout(unameTimer);
    unameTimer = setTimeout(async () => {
      const val = unameInput.value.trim();
      if (!val) {
        if (unameHint) unameHint.textContent = '';
        return;
      }
      const res = await checkUsernameAvailability(val);
      if (unameHint) {
        unameHint.textContent = res.available ? 'Username is available' : (res.reason || 'Unavailable');
        unameHint.className = `field-hint ${res.available ? 'is-ok' : 'is-err'}`;
      }
    }, 260);
  });

  document.getElementById('btn-forgot-pw')?.addEventListener('click', async () => {
    const email = document.getElementById('auth-email')?.value.trim();
    if (!email || !email.includes('@')) {
      showToast('Enter your email above first');
      return;
    }
    try {
      await forgotPassword(email);
      showToast('If an account exists, a reset link was sent');
    } catch (err) {
      showToast(err.message || 'Could not request reset');
    }
  });

  const handleAuth = async (isRegister) => {
    const email = document.getElementById('auth-email').value.trim();
    const pw = pwInput.value;
    const remember = document.getElementById('auth-remember').checked;
    const statusMsg = document.getElementById('auth-status-msg');
    const signInBtn = document.getElementById('btn-signin');
    const regBtn = document.getElementById('btn-register');

    if (statusMsg) statusMsg.textContent = '';
    if (!email || !email.includes('@')) {
      if (statusMsg) statusMsg.textContent = 'Please enter a valid email address.';
      return;
    }
    if (pw.length < 8) {
      if (statusMsg) statusMsg.textContent = 'Password must be at least 8 characters.';
      return;
    }

    if (isRegister) {
      const ageBand = document.getElementById('auth-age-band')?.value || '18_plus';
      if (ageBand === 'under_13') {
        if (statusMsg) statusMsg.textContent = 'Accounts are not available for users under 13.';
        return;
      }
      const consent = document.getElementById('auth-consent')?.checked;
      if (!consent) {
        if (statusMsg) statusMsg.textContent = 'Please accept the Community Guidelines and Privacy Policy.';
        return;
      }
    }

    if (signInBtn) signInBtn.disabled = true;
    if (regBtn) regBtn.disabled = true;
    if (isRegister && regBtn) regBtn.textContent = 'Creating...';
    if (!isRegister && signInBtn) signInBtn.textContent = 'Signing in...';

    try {
      let u;
      if (isRegister) {
        u = await register(email, pw, remember, {
          username: document.getElementById('auth-username')?.value.trim() || '',
          display_name: document.getElementById('auth-display-name')?.value.trim() || '',
          age_band: document.getElementById('auth-age-band')?.value || '18_plus',
          consent: Boolean(document.getElementById('auth-consent')?.checked),
        });
      } else {
        u = await login(email, pw, remember);
      }
      if (u?.localOnly) {
        showToast('Account active locally (PHP/MySQL host needed for cloud sync)');
      } else {
        await flushSyncQueue();
        showToast(isRegister ? 'Account created & synced' : 'Signed in & synced');
      }
      renderSettingsScreen(container);
    } catch (err) {
      if (statusMsg) statusMsg.textContent = err.message;
      showToast(err.message);
    } finally {
      if (signInBtn) { signInBtn.disabled = false; signInBtn.textContent = 'Sign in'; }
      if (regBtn) { regBtn.disabled = false; regBtn.textContent = 'Create account'; }
    }
  };

  document.getElementById('auth-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleAuth(false);
  });
  document.getElementById('btn-register')?.addEventListener('click', () => {
    const form = document.getElementById('auth-form');
    if (form && !form.reportValidity()) return;
    handleAuth(true);
  });

  document.getElementById('btn-cant-signin')?.addEventListener('click', () => {
    showCantSignInModal(() => {
      showToast('Unlocked offline');
      renderSettingsScreen(container);
    });
  });

  document.getElementById('btn-offline-audit')?.addEventListener('click', async () => {
    const out = document.getElementById('offline-audit-results');
    if (out) out.textContent = 'Checking offline readiness...';
    const audit = await runOfflineReadinessAudit();
    if (!out) return;
    out.innerHTML = `
      <div style="margin-bottom:6px;font-weight:600;color:${audit.ready ? 'var(--accent)' : 'var(--accent-warm)'};">
        ${audit.ready ? 'Ready for full offline use' : 'Action recommended for full offline use'}
      </div>
      ${audit.checks.map((c) => `
        <div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--border);">
          <span>${escapeHtml(c.label)}</span>
          <span style="color:${c.ok ? 'var(--text)' : 'var(--danger,#ff6b6b)'};">${c.ok ? 'Pass' : 'Check'} &middot; ${escapeHtml(c.detail)}</span>
        </div>
      `).join('')}
      ${audit.missingUrls.length > 0 ? `<button type="button" id="btn-fix-offline" class="btn-primary" style="margin-top:8px;min-height:34px;padding:4px 12px;">Download ${audit.missingUrls.length} missing files for offline</button>` : ''}
    `;
    document.getElementById('btn-fix-offline')?.addEventListener('click', async () => {
      const btn = document.getElementById('btn-fix-offline');
      if (btn) btn.disabled = true;
      const res = await fixOfflineReadiness(audit.missingUrls, (done, total) => {
        if (btn) btn.textContent = `Caching ${done}/${total}...`;
      });
      showToast(res.ok ? 'All offline assets cached' : `Cached ${res.cached} files (${res.failed.length} failed)`);
      document.getElementById('btn-offline-audit')?.click();
    });
  });

  document.getElementById('btn-safe-cleanup')?.addEventListener('click', async () => {
    const res = await cleanupNonUserCaches();
    showToast(res.deleted.length ? `Cleared ${res.deleted.length} optional cache(s)` : 'No optional caches to clean (user notes untouched)');
  });

  Promise.all([
    getSetting('voiceHandsFree', false),
    getSetting('voiceRawMode', false),
    getSetting('voiceLeftHand', false),
    getSetting('voiceTone', 'natural'),
  ]).then(([hf, raw, lh, tone]) => {
    const hfEl = document.getElementById('set-voice-handsfree');
    const rawEl = document.getElementById('set-voice-raw');
    const lhEl = document.getElementById('set-voice-lefthand');
    const toneEl = document.getElementById('set-voice-tone');
    if (hfEl) hfEl.checked = Boolean(hf);
    if (rawEl) rawEl.checked = Boolean(raw);
    if (lhEl) lhEl.checked = Boolean(lh);
    if (toneEl) toneEl.value = tone || 'natural';
  });

  document.getElementById('set-voice-handsfree')?.addEventListener('change', (e) => setSetting('voiceHandsFree', e.target.checked));
  document.getElementById('set-voice-raw')?.addEventListener('change', (e) => setSetting('voiceRawMode', e.target.checked));
  document.getElementById('set-voice-lefthand')?.addEventListener('change', (e) => setSetting('voiceLeftHand', e.target.checked));
  document.getElementById('set-voice-tone')?.addEventListener('change', (e) => setSetting('voiceTone', e.target.value));
  document.getElementById('btn-add-vf-dict')?.addEventListener('click', async () => {
    const spoken = document.getElementById('vf-dict-spoken')?.value.trim();
    const term = document.getElementById('vf-dict-term')?.value.trim();
    if (!spoken || !term) return;
    await idbPut('voice_dictionary', { term, spoken });
    showToast(`Added "${term}" to dictionary`);
  });

  Promise.all([
    getSetting('accentColor', 'indigo'),
    getSetting('calmMode', false),
    getSetting('noteDensity', 'comfortable'),
    getSetting('readingWidth', 'standard'),
  ]).then(([ac, calm, dens, rw]) => {
    const acEl = document.getElementById('set-accent-color');
    const calmEl = document.getElementById('set-calm-mode');
    const densEl = document.getElementById('set-note-density');
    const rwEl = document.getElementById('set-reading-width');
    if (acEl) acEl.value = ac || 'indigo';
    if (calmEl) calmEl.checked = Boolean(calm);
    if (densEl) densEl.value = dens || 'comfortable';
    if (rwEl) rwEl.value = rw || 'standard';
  });

  document.getElementById('set-accent-color')?.addEventListener('change', (e) => {
    setSetting('accentColor', e.target.value);
    document.documentElement.dataset.accent = e.target.value;
  });
  document.getElementById('set-calm-mode')?.addEventListener('change', (e) => {
    setSetting('calmMode', e.target.checked);
    document.documentElement.dataset.calm = e.target.checked ? 'true' : 'false';
  });
  document.getElementById('set-note-density')?.addEventListener('change', (e) => {
    setSetting('noteDensity', e.target.value);
    document.documentElement.dataset.density = e.target.value;
  });
  document.getElementById('set-reading-width')?.addEventListener('change', (e) => {
    setSetting('readingWidth', e.target.value);
    document.documentElement.dataset.readingWidth = e.target.value;
  });

  document.getElementById('btn-backup-now')?.addEventListener('click', async () => {
    try {
      await flushSyncQueue();
      await setSetting('lastBackupAt', new Date().toISOString());
      showToast('Backed up');
      renderSettingsScreen(container);
    } catch {
      showToast('Saved locally; will sync when online');
    }
  });

  document.getElementById('btn-export-zip')?.addEventListener('click', async () => {
    const { filename, blob } = await createBackupDownload('zip');
    download(filename, blob, 'application/zip');
    showToast('ZIP backup downloaded');
  });

  document.getElementById('btn-export-json')?.addEventListener('click', async () => {
    const { filename, blob } = await createBackupDownload('json');
    download(filename, blob, 'application/json');
    showToast('JSON backup downloaded');
  });

  document.getElementById('btn-verify-restore')?.addEventListener('click', () => {
    showRestoreProgressModal();
  });

  document.getElementById('input-import-backup')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const previewEl = document.getElementById('import-preview-box');
    try {
      const { data, counts } = await parseBackupFile(file);
      const mode = document.getElementById('import-backup-mode')?.value || 'merge';
      if (previewEl) {
        previewEl.innerHTML = `Found ${counts.notes} notes, ${counts.tasks} tasks, ${counts.habits} habits, ${counts.boards} boards. <button type="button" id="btn-confirm-import" class="btn-primary" style="margin-left:8px;min-height:30px;padding:4px 12px;">Confirm ${escapeHtml(mode)}</button>`;
        document.getElementById('btn-confirm-import')?.addEventListener('click', async () => {
          const res = await importBackupData(data, mode);
          showToast(`Restored ${res.restored} items`);
          renderSettingsScreen(container);
        });
      }
    } catch (err) {
      if (previewEl) previewEl.textContent = err.message || 'Invalid backup file';
    }
  });

  hasLocalPasscode().then((hasPin) => {
    const st = document.getElementById('local-passcode-status');
    if (st && hasPin) st.textContent = 'Local passcode is configured on this device.';
  });

  document.getElementById('btn-save-local-passcode')?.addEventListener('click', async () => {
    const pin = document.getElementById('local-passcode-input')?.value || '';
    const st = document.getElementById('local-passcode-status');
    try {
      await setLocalPasscode(pin);
      if (st) st.textContent = 'Local passcode saved.';
      showToast('Local passcode saved');
    } catch (err) {
      if (st) st.textContent = err.message;
    }
  });

  // Vault recovery code UI shown ONLY when vault is unlocked (keeps vault undiscoverable)
  const vRecSlot = document.getElementById('vault-recovery-slot');
  if (vRecSlot && isVaultUnlocked()) {
    vRecSlot.innerHTML = `
      <div style="padding:12px;border-radius:var(--radius-md);background:var(--surface-2);border:1px solid var(--border);">
        <div style="font-weight:600;font-size:0.875rem;margin-bottom:4px;">Safe Folder Recovery Code</div>
        <p style="font-size:0.75rem;color:var(--text-muted);margin:0 0 8px;">Without your keyword or recovery code, your Safe Folder cannot be recovered by anyone, including Veilnote and Google.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input type="password" id="vrec-keyword-confirm" class="text-input" placeholder="Confirm Safe Folder keyword" style="max-width:220px;">
          <button type="button" id="btn-gen-vrec" class="btn-secondary">Generate recovery code</button>
        </div>
        <div id="vrec-output" style="margin-top:8px;"></div>
      </div>
    `;
    document.getElementById('btn-gen-vrec')?.addEventListener('click', async () => {
      const kw = document.getElementById('vrec-keyword-confirm')?.value || '';
      const out = document.getElementById('vrec-output');
      try {
        const code = await generateAndShowVaultRecoveryCode(kw);
        out.innerHTML = `
          <div style="padding:10px;border-radius:var(--radius-sm);background:var(--surface-1);border:1px solid var(--border);font-family:var(--font-mono,monospace);font-size:0.9rem;">
            <div>${escapeHtml(code)}</div>
            <div style="display:flex;gap:8px;margin-top:8px;align-items:center;">
              <button type="button" id="btn-copy-vrec" class="btn-secondary" style="min-height:30px;padding:2px 10px;font-size:0.75rem;">Copy</button>
              <button type="button" id="btn-print-vrec" class="btn-secondary" style="min-height:30px;padding:2px 10px;font-size:0.75rem;">Print</button>
              <label style="font-size:0.75rem;"><input type="checkbox" id="chk-saved-vrec"> I saved this code</label>
            </div>
          </div>
        `;
        document.getElementById('btn-copy-vrec')?.addEventListener('click', () => {
          navigator.clipboard?.writeText(code);
          showToast('Recovery code copied');
        });
        document.getElementById('btn-print-vrec')?.addEventListener('click', () => window.print());
      } catch (err) {
        if (out) out.textContent = err.message || 'Could not generate recovery code.';
      }
    });
  }

  // Local pre-upgrade snapshot restore list
  listPreUpgradeSnapshots().then((snaps) => {
    const slot = document.getElementById('local-snapshots-slot');
    if (!slot || !snaps || snaps.length === 0) return;
    slot.innerHTML = `
      <details>
        <summary style="cursor:pointer;font-size:0.8rem;color:var(--text-muted);">Local safety snapshots (${snaps.length})</summary>
        <div style="margin-top:6px;">
          ${snaps.slice(0, 5).map((s) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0;font-size:0.75rem;">
              <span>${escapeHtml(s.reason || 'snapshot')} (${escapeHtml((s.created_at || '').slice(0, 16))})</span>
              <button type="button" class="btn-secondary" data-snap-restore="${escapeHtml(s.id)}" style="min-height:28px;padding:2px 8px;font-size:0.72rem;">Restore</button>
            </div>
          `).join('')}
        </div>
      </details>
    `;
    slot.querySelectorAll('[data-snap-restore]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await restorePreUpgradeSnapshot(btn.dataset.snapRestore);
        showToast('Local snapshot restored');
        renderSettingsScreen(container);
      });
    });
  });
}

export function applyTheme(theme) {
  if (theme === 'dark' || theme === 'light') {
    document.documentElement.dataset.theme = theme;
  } else {
    delete document.documentElement.dataset.theme;
  }
}

function renderVaultListHtml(vaultRecords) {
  if (!vaultRecords || vaultRecords.length === 0) return '';
  return `
    <div style="border-top:1px solid var(--border);padding-top:10px;">
      ${vaultRecords.map((v, idx) => `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 0;gap:8px;">
          <span style="font-size:0.85rem;">Safe Folder #${idx + 1} ${v.is_decoy ? '(Decoy)' : ''}</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn-primary" data-vopen="${escapeHtml(v.id)}" style="width:auto;min-height:34px;padding:4px 12px;font-size:0.75rem;">Open</button>
            <button type="button" class="btn-secondary" data-vrekey="${escapeHtml(v.id)}" style="min-height:34px;padding:4px 10px;font-size:0.75rem;">Change password</button>
            <button type="button" class="btn-secondary" data-vdel="${escapeHtml(v.id)}" style="min-height:34px;padding:4px 10px;font-size:0.75rem;color:var(--danger);">Delete</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

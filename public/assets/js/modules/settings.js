/**
 * Veilnote Settings & Account Screen
 */

import { getSetting, setSetting, idbGetAll, idbPut } from '../core/idb.js';
import { flushSyncQueue, getSyncOverview } from '../core/sync.js';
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
} from '../core/auth.js';
import { iconSvg } from '../ui/icons.js';
import { showToast, escapeHtml } from '../ui/components.js';
import { htmlToMarkdown, compressImageFile } from './clipboard.js';
import { getAllAvailableSounds, saveCustomSoundFile, playReminderTone, fireReminder, runNotificationHealthCheck } from './reminders.js';
import { createVault, listVaultRecords, changeVaultKeyword, deleteVault, tryUnlockByKeyword } from '../core/vault.js';
import { generateRecoveryCode } from '../core/crypto.js';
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

    <section class="card-panel">
      <h2 style="font-size:1.1rem;margin-bottom:10px;">Sync & Offline Storage</h2>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Status: ${navigator.onLine ? 'Online' : 'Offline'}</div>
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
    </section>

    <section class="card-panel" id="account-panel">
      ${user ? renderSignedInAccount(user) : renderAuthForm()}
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

  document.getElementById('btn-manual-sync')?.addEventListener('click', async () => {
    const res = await flushSyncQueue();
    if (res.ok) {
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
      </form>
    </details>
  `;
}

function renderAuthForm() {
  return `
    <h2 style="font-size:1.1rem;margin-bottom:6px;">Account &amp; Profile</h2>
    <p style="margin:0 0 14px;font-size:0.8rem;color:var(--text-muted);">Veilnote works locally without an account. Sign in or create an account to sync and opt in to social features.</p>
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
    </form>
  `;
}

function bindAccountEvents(container, user) {
  if (user) {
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

/**
 * Veilnote 4-Layer Reminder Engine, Web Audio Tones & Bottom Sheet Creator
 */

import { idbGetAll, idbPut, idbDelete, getSetting, setSetting, uuid } from '../core/idb.js';
import { enqueueChange } from '../core/sync.js';
import { iconSvg } from '../ui/icons.js';
import { openBottomSheet, closeBottomSheet, showToast, escapeHtml } from '../ui/components.js';

export const REMINDER_SOUNDS = [
  { id: 'chime', label: 'Chime' },
  { id: 'bell', label: 'Soft Bell' },
  { id: 'dew', label: 'Morning Dew' },
  { id: 'harp', label: 'Harp' },
  { id: 'marimba', label: 'Marimba' },
  { id: 'ripple', label: 'Ripple' },
  { id: 'solstice', label: 'Solstice' },
  { id: 'warmth', label: 'Warmth' },
  { id: 'alert_pulse', label: 'Alert Pulse (Loud)' },
  { id: 'alert_siren', label: 'Alert Siren (Loud)' },
  { id: 'alert_loud', label: 'Alert Chime (Loud)' },
  { id: 'silent', label: 'Silent' },
];

export async function getAllAvailableSounds() {
  const custom = await getSetting('customSounds', []);
  return [...REMINDER_SOUNDS, ...custom];
}

export async function saveCustomSoundFile(file) {
  if (!file) throw new Error('No audio file selected');
  if (file.size > 1500000) {
    throw new Error('Audio file must be under 1.5 MB');
  }
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const custom = await getSetting('customSounds', []);
  const entry = {
    id: `custom:${uuid()}`,
    label: `Custom: ${file.name.replace(/\.[^.]+$/, '').slice(0, 22)}`,
    dataUrl,
  };
  custom.push(entry);
  await setSetting('customSounds', custom);
  return entry;
}

let schedulerTimer = null;
let openTargetCallback = null;
const firingIds = new Set();

export async function playReminderTone(soundId = 'chime') {
  if (!soundId || soundId === 'silent') return;
  try {
    let src = `/assets/sounds/${soundId}.wav`;
    if (soundId.startsWith('custom:')) {
      const custom = await getSetting('customSounds', []);
      const found = custom.find((c) => c.id === soundId);
      if (!found?.dataUrl) return;
      src = found.dataUrl;
    }
    const audio = new Audio(src);
    audio.volume = soundId.startsWith('alert_') || soundId.startsWith('custom:') ? 1.0 : 0.78;
    await audio.play();
  } catch {
    // Web Audio API fallback
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.52);
    } catch {
      // Ignore audio policy block
    }
  }
}

export function computeNextOccurrence(isoString, repeatRule) {
  if (!repeatRule || repeatRule === 'none') return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  if (repeatRule === 'daily') d.setDate(d.getDate() + 1);
  else if (repeatRule === 'weekly') d.setDate(d.getDate() + 7);
  else if (repeatRule === 'monthly') d.setMonth(d.getMonth() + 1);
  else return null;
  return d.toISOString();
}

export function isWithinQuietHours(nowDate, quietStart, quietEnd) {
  if (!quietStart || !quietEnd) return false;
  const [sh, sm] = quietStart.split(':').map(Number);
  const [eh, em] = quietEnd.split(':').map(Number);
  const cur = nowDate.getHours() * 60 + nowDate.getMinutes();
  const s = sh * 60 + sm;
  const e = eh * 60 + em;
  if (s <= e) return cur >= s && cur <= e;
  return cur >= s || cur <= e;
}

export function startReminderScheduler(onOpenTarget) {
  openTargetCallback = onOpenTarget;
  if (schedulerTimer) clearInterval(schedulerTimer);
  checkDueReminders();
  schedulerTimer = setInterval(checkDueReminders, 15000);
}

export async function checkDueReminders() {
  const [reminders, quietEnabled, quietStart, quietEnd] = await Promise.all([
    idbGetAll('reminders'),
    getSetting('quietHoursEnabled', false),
    getSetting('quietHoursStart', '22:00'),
    getSetting('quietHoursEnd', '07:00'),
  ]);

  const now = new Date();
  const nowMs = now.getTime();
  const quiet = quietEnabled && isWithinQuietHours(now, quietStart, quietEnd);

  for (const r of reminders) {
    if (r.status !== 'scheduled' || firingIds.has(r.id)) continue;
    const dueMs = new Date(r.snoozed_until || r.remind_at).getTime();
    if (Number.isNaN(dueMs) || dueMs > nowMs) continue;

    // If overdue by more than 2 minutes (app was closed), mark as missed quietly
    if (nowMs - dueMs > 120000) {
      r.status = 'missed';
      r.snoozed_until = null;
      r.updated_at = now.toISOString();
      await idbPut('reminders', r);
      continue;
    }

    firingIds.add(r.id);
    try {
      await fireReminder(r, quiet);
    } finally {
      firingIds.delete(r.id);
    }
  }
}

export async function fireReminder(r, quiet = false) {
  const isVault = Boolean(r.vault_id);
  const bodyText = isVault ? 'You have a reminder' : (r.message || 'Scheduled reminder');

  if (!quiet) {
    await playReminderTone(r.sound_id || 'chime');
    if (r.vibrate && navigator.vibrate) {
      navigator.vibrate([120, 60, 120]);
    }
  }

  // Layer 2: System notification (Service Worker with direct Notification API fallback)
  if (!quiet && 'Notification' in window && Notification.permission === 'granted') {
    let shown = false;
    if ('serviceWorker' in navigator) {
      try {
        const reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((res) => setTimeout(() => res(null), 1200)),
        ]);
        if (reg && typeof reg.showNotification === 'function') {
          try {
            await reg.showNotification('Veilnote', {
              body: bodyText,
              icon: '/assets/icons/notification-icon.png',
              badge: '/assets/icons/notification-badge.png',
              tag: `veilnote-rem-${r.id}`,
              renotify: true,
              vibrate: r.vibrate ? [120, 60, 120] : undefined,
              data: { reminderId: r.id, targetType: isVault ? 'vault' : r.target_type, targetId: isVault ? null : r.target_id, url: '/' },
              actions: [
                { action: 'done', title: 'Done' },
                { action: 'snooze', title: 'Snooze 10m' },
              ],
            });
            shown = true;
          } catch {
            // Some browsers reject 'actions' on showNotification; retry without actions
            await reg.showNotification('Veilnote', {
              body: bodyText,
              icon: '/assets/icons/notification-icon.png',
              badge: '/assets/icons/notification-badge.png',
              tag: `veilnote-rem-${r.id}`,
            });
            shown = true;
          }
        }
      } catch {
        // Fallback to direct Notification constructor below
      }
    }

    if (!shown) {
      try {
        const notif = new Notification('Veilnote', {
          body: bodyText,
          icon: '/assets/icons/notification-icon.png',
          tag: `veilnote-rem-${r.id}`,
        });
        notif.onclick = () => {
          window.focus();
          if (!isVault && openTargetCallback) {
            openTargetCallback(r.target_type, r.target_id);
          }
          notif.close();
        };
      } catch {
        // Ignored if browser requires SW-only notifications
      }
    }
  }

  // Layer 1: Animated in-app banner
  showInAppReminderBanner(r, bodyText);

  // Reschedule recurring or mark fired
  const nextIso = computeNextOccurrence(r.remind_at, r.repeat_rule);
  if (nextIso) {
    r.remind_at = nextIso;
    r.snoozed_until = null;
    r.status = 'scheduled';
  } else {
    r.status = 'fired';
  }
  r.updated_at = new Date().toISOString();
  await idbPut('reminders', r);
}

function showInAppReminderBanner(reminder, bodyText) {
  const host = document.getElementById('toast-container');
  if (!host) return;

  const banner = document.createElement('div');
  banner.className = 'toast';
  banner.style.flexDirection = 'column';
  banner.style.alignItems = 'stretch';
  banner.style.borderColor = 'var(--accent-warm)';
  banner.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;">
      <span style="color:var(--accent-warm);">${iconSvg('bell')}</span>
      <div style="flex:1;min-width:0;">
        <div style="font-weight:600;font-size:0.85rem;">Reminder</div>
        <div style="font-size:0.8rem;color:var(--text-muted);">${escapeHtml(bodyText)}</div>
      </div>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px;">
      <button type="button" class="btn-secondary" data-rem-act="snooze" style="min-height:34px;padding:4px 10px;font-size:0.75rem;">Snooze 10m</button>
      <button type="button" class="btn-primary" data-rem-act="done" style="width:auto;min-height:34px;padding:4px 12px;font-size:0.75rem;">Done</button>
    </div>
  `;

  banner.addEventListener('click', async (e) => {
    const act = e.target.closest('button[data-rem-act]')?.dataset.remAct;
    if (act === 'done') {
      reminder.status = 'done';
      await idbPut('reminders', reminder);
      banner.remove();
    } else if (act === 'snooze') {
      reminder.status = 'scheduled';
      reminder.snoozed_until = new Date(Date.now() + 10 * 60000).toISOString();
      await idbPut('reminders', reminder);
      showToast('Snoozed for 10 minutes');
      banner.remove();
    } else if (!reminder.vault_id && openTargetCallback) {
      openTargetCallback(reminder.target_type, reminder.target_id);
      banner.remove();
    }
  });

  host.appendChild(banner);
}

export async function openReminderSheet({ targetType = 'note', targetId, vaultId = null, defaultMessage = '', onSaved = null }) {
  const defaultSound = await getSetting('defaultSound', 'chime');
  const sounds = await getAllAvailableSounds();
  const nowPlus10 = new Date(Date.now() + 10 * 60000);
  const localIso = new Date(nowPlus10.getTime() - nowPlus10.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
      <button type="button" class="chip" data-preset="10m">In 10 min</button>
      <button type="button" class="chip" data-preset="evening">This evening</button>
      <button type="button" class="chip" data-preset="tomorrow">Tomorrow 9 AM</button>
    </div>
    <div class="field-group">
      <label class="field-label" for="rem-dt">Date & time</label>
      <input type="datetime-local" id="rem-dt" class="text-input" value="${localIso}">
    </div>
    <div class="field-group">
      <label class="field-label" for="rem-msg">Message</label>
      <input type="text" id="rem-msg" class="text-input" value="${escapeHtml(defaultMessage)}" placeholder="Reminder message">
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">
      <div class="field-group" style="margin:0;">
        <label class="field-label" for="rem-repeat">Repeat</label>
        <select id="rem-repeat" class="text-input">
          <option value="none">Does not repeat</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
        </select>
      </div>
      <div class="field-group" style="margin:0;">
        <label class="field-label" for="rem-sound">Sound</label>
        <div style="display:flex;gap:6px;">
          <select id="rem-sound" class="text-input" style="flex:1;">
            ${sounds.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === defaultSound ? 'selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
          </select>
          <button type="button" id="rem-preview-sound" class="btn-secondary" aria-label="Preview sound">${iconSvg('bell')}</button>
        </div>
      </div>
    </div>
    <div style="margin-bottom:10px;">
      <label class="btn-secondary" style="cursor:pointer;display:inline-flex;">
        ${iconSvg('plus')}<span>Add sound from device</span>
        <input type="file" id="rem-upload-sound" accept="audio/*" class="hidden">
      </label>
    </div>
    <label style="display:flex;align-items:center;gap:8px;font-size:0.85rem;margin-bottom:14px;">
      <input type="checkbox" id="rem-vibrate" checked style="width:18px;height:18px;accent-color:var(--accent);">
      <span>Vibrate on reminder</span>
    </label>
    <button type="button" id="rem-save" class="btn-primary">Save reminder</button>
  `;

  wrap.querySelectorAll('button[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.preset;
      const d = new Date();
      if (p === '10m') d.setMinutes(d.getMinutes() + 10);
      else if (p === 'evening') d.setHours(19, 0, 0, 0);
      else if (p === 'tomorrow') {
        d.setDate(d.getDate() + 1);
        d.setHours(9, 0, 0, 0);
      }
      const val = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      wrap.querySelector('#rem-dt').value = val;
    });
  });

  wrap.querySelector('#rem-preview-sound').addEventListener('click', () => {
    playReminderTone(wrap.querySelector('#rem-sound').value);
  });

  wrap.querySelector('#rem-upload-sound')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const entry = await saveCustomSoundFile(file);
      const sel = wrap.querySelector('#rem-sound');
      const opt = document.createElement('option');
      opt.value = entry.id;
      opt.textContent = entry.label;
      opt.selected = true;
      sel.appendChild(opt);
      showToast(`Added "${entry.label}"`);
    } catch (err) {
      showToast(err.message);
    }
  });

  wrap.querySelector('#rem-save').addEventListener('click', async () => {
    const dtVal = wrap.querySelector('#rem-dt').value;
    if (!dtVal) return;

    // Permission flow with explanation
    if ('Notification' in window && Notification.permission === 'default') {
      showToast('Allow notifications so reminders can alert you in the background.');
      await Notification.requestPermission().catch(() => {});
    }

    const nowIso = new Date().toISOString();
    const remindAtIso = new Date(dtVal).toISOString();
    const reminder = {
      id: uuid(),
      vault_id: vaultId,
      target_type: targetType,
      target_id: targetId,
      remind_at: remindAtIso,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      repeat_rule: wrap.querySelector('#rem-repeat').value,
      sound_id: wrap.querySelector('#rem-sound').value,
      vibrate: wrap.querySelector('#rem-vibrate').checked ? 1 : 0,
      message: wrap.querySelector('#rem-msg').value.trim(),
      snoozed_until: null,
      status: 'scheduled',
      created_at: nowIso,
      updated_at: nowIso,
      version: 1,
    };

    await idbPut('reminders', reminder);
    await enqueueChange('reminder', reminder.id, 'create', reminder);

    // Exact foreground timer so reminder fires on the exact second
    const delayMs = Math.max(0, new Date(remindAtIso).getTime() - Date.now());
    if (delayMs <= 86400000) {
      setTimeout(() => checkDueReminders(), delayMs + 50);
    }

    // Layer 2: Notification Triggers API when supported
    if ('Notification' in window && Notification.permission === 'granted' && 'showTrigger' in Notification.prototype && typeof TimestampTrigger !== 'undefined' && 'serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification('Veilnote', {
          body: vaultId ? 'You have a reminder' : (reminder.message || 'Scheduled reminder'),
          icon: '/assets/icons/notification-icon.png',
          badge: '/assets/icons/notification-badge.png',
          tag: `veilnote-rem-${reminder.id}`,
          showTrigger: new TimestampTrigger(new Date(remindAtIso).getTime()),
        });
      } catch {
        // Fallback handled by in-app scheduler & Missed Reminders
      }
    }

    closeBottomSheet();
    showToast('Reminder scheduled');
    onSaved?.(reminder);
  });

  openBottomSheet('Set reminder', wrap);
}

export async function getMissedReminders() {
  const all = await idbGetAll('reminders');
  return all.filter((r) => r.status === 'missed' && !r.vault_id);
}

export async function runNotificationHealthCheck() {
  const permission = 'Notification' in window ? Notification.permission : 'unsupported';
  const swReady = 'serviceWorker' in navigator ? Boolean(await navigator.serviceWorker.getRegistration()) : false;
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  return {
    permission,
    swReady,
    triggersSupported: 'Notification' in window && 'showTrigger' in Notification.prototype,
    isIos,
    isStandalone,
  };
}

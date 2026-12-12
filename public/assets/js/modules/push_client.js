/**
 * Veilnote Push Client, Platform Guidance, Local Backup & Missed Reminders
 */

import { apiFetch } from '../core/auth.js';
import { getSetting, setSetting } from '../core/idb.js';
import { openBottomSheet, closeBottomSheet, showToast, escapeHtml } from '../ui/components.js';
import { showPillToast } from '../motion/controls.js';
import { swingBellIcon } from '../motion/features.js';
import { staggerChildren } from '../motion/lists.js';
import { composeNotification } from './notification_composer.js';

export function detectPlatformInfo() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isStandalone =
    (typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches) ||
    (typeof navigator !== 'undefined' && navigator.standalone === true);

  let iosVersion = null;
  if (isIos) {
    const m = ua.match(/OS (\d+)[_.](\d+)/);
    if (m) iosVersion = parseFloat(`${m[1]}.${m[2]}`);
  }

  let androidVendor = '';
  if (isAndroid) {
    if (/Xiaomi|Redmi|POCO|MIUI/i.test(ua)) androidVendor = 'Xiaomi / MIUI';
    else if (/HUAWEI|Honor/i.test(ua)) androidVendor = 'Huawei / Honor';
    else if (/OPPO|CPH/i.test(ua)) androidVendor = 'Oppo / ColorOS';
    else if (/vivo/i.test(ua)) androidVendor = 'Vivo';
    else if (/OnePlus/i.test(ua)) androidVendor = 'OnePlus';
    else if (/Samsung|SM-/i.test(ua)) androidVendor = 'Samsung';
  }

  return {
    platform: isIos ? 'ios' : isAndroid ? 'android' : 'desktop',
    isIos,
    isAndroid,
    isStandalone,
    iosVersion,
    iosPushSupported: !isIos || (iosVersion === null ? true : iosVersion >= 16.4),
    androidVendor,
    uaFamily: androidVendor || (isIos ? 'Safari-iOS' : 'Browser'),
  };
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

export async function getOrCreateDeviceId() {
  let id = await getSetting('pushDeviceId', '');
  if (!id) {
    id = crypto.randomUUID();
    await setSetting('pushDeviceId', id);
  }
  return id;
}

export async function ensurePushSubscription() {
  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, reason: 'unsupported' };
  }
  if (Notification.permission !== 'granted') {
    return { ok: false, reason: Notification.permission };
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const keyRes = await apiFetch('/api/push/vapid-key');
      if (!keyRes?.public_key) return { ok: false, reason: 'no_vapid' };
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyRes.public_key),
      });
    }
    const json = sub.toJSON();
    const info = detectPlatformInfo();
    const deviceId = await getOrCreateDeviceId();
    await apiFetch('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({
        device_id: deviceId,
        endpoint: json.endpoint,
        keys: json.keys || {},
        platform: info.platform,
        ua_family: info.uaFamily,
      }),
    });
    return { ok: true, subscription: sub };
  } catch (err) {
    return { ok: false, reason: err?.message || 'subscribe_failed' };
  }
}

export function openNotificationPrimer({ onGranted } = {}) {
  const info = detectPlatformInfo();

  if (info.isIos && !info.isStandalone) {
    openBottomSheet(
      'Install Veilnote for notifications',
      `<div style="display:grid;gap:12px;">
        <p style="font-size:var(--text-sm);color:var(--text-muted);margin:0;">
          ${info.iosPushSupported
            ? 'On iPhone and iPad, web notifications only work after you add Veilnote to your Home Screen:'
            : 'Web Push requires iOS / iPadOS 16.4 or newer and must be opened from the Home Screen.'}
        </p>
        <ol style="margin:0;padding-left:20px;display:grid;gap:8px;font-size:var(--text-sm);">
          <li>Tap the <strong>Share</strong> button in Safari.</li>
          <li>Select <strong>Add to Home Screen</strong>.</li>
          <li>Open Veilnote from your Home Screen and enable notifications.</li>
        </ol>
        <button type="button" class="btn btn-primary" id="primer-ios-ok">Got it</button>
      </div>`
    );
    document.getElementById('primer-ios-ok')?.addEventListener('click', closeBottomSheet);
    return;
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
    openBottomSheet(
      'Notifications are blocked',
      `<div style="display:grid;gap:12px;">
        <p style="font-size:var(--text-sm);color:var(--text-muted);margin:0;">
          Notifications were blocked in your browser or OS settings. To receive closed-app reminders, allow notifications for Veilnote in site settings.
        </p>
        <button type="button" class="btn btn-secondary" id="primer-denied-ok">Close</button>
      </div>`
    );
    document.getElementById('primer-denied-ok')?.addEventListener('click', closeBottomSheet);
    return;
  }

  openBottomSheet(
    'Never miss a reminder',
    `<div style="display:grid;gap:14px;">
      <p style="font-size:var(--text-sm);color:var(--text-muted);margin:0;">
        Enable push notifications so reminders, due tasks, and habit streaks arrive even when Veilnote is closed. Vault items always show neutral text only.
      </p>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button type="button" class="btn btn-secondary" id="primer-later">Not now</button>
        <button type="button" class="btn btn-primary" id="primer-enable">Allow notifications</button>
      </div>
    </div>`
  );

  document.getElementById('primer-later')?.addEventListener('click', closeBottomSheet);
  document.getElementById('primer-enable')?.addEventListener('click', async () => {
    closeBottomSheet();
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      await ensurePushSubscription();
      showToast('Notifications enabled');
      onGranted?.();
    } else {
      showToast('Notifications remain off');
    }
  });
}

export function showInAppReminderBanner({ title, body, onDone, onSnooze, onOpen }) {
  const dismiss = showPillToast({
    title,
    subtitle: body,
    durationMs: 9000,
    onTap: onOpen,
    actions: [
      { label: 'Snooze', onClick: () => onSnooze?.() },
      { label: 'Done', onClick: () => onDone?.() },
    ],
  });
  const bell = document.querySelector('#btn-header-notifications svg');
  if (bell) swingBellIcon(bell);
  return dismiss;
}

/**
 * Layer C: Local Backup Scheduling via Notification Triggers (TimestampTrigger) where supported.
 */
export async function reconcileLocalTriggers(scheduledReminders = []) {
  if (typeof window === 'undefined' || !('showTrigger' in Notification.prototype) || typeof window.TimestampTrigger !== 'function') {
    return { supported: false, count: 0 };
  }
  if (Notification.permission !== 'granted' || !('serviceWorker' in navigator)) {
    return { supported: true, count: 0 };
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const existing = await reg.getNotifications({ includeTriggered: true });
    for (const n of existing) {
      if (n.tag?.startsWith('vn-local-')) n.close();
    }
    let scheduled = 0;
    const now = Date.now();
    for (const r of scheduledReminders.slice(0, 20)) {
      const fireMs = new Date(r.snoozed_until || r.remind_at).getTime();
      if (!Number.isFinite(fireMs) || fireMs <= now) continue;
      const msg = composeNotification({
        kind: r.target_type === 'task' ? 'task_due' : r.target_type === 'habit' ? 'habit' : 'reminder_custom',
        vault_id: r.vault_id,
        message: r.message || '',
      });
      await reg.showNotification(msg.title, {
        body: msg.body,
        tag: `vn-local-${r.id}`,
        icon: '/assets/icons/notification-icon.png',
        badge: '/assets/icons/notification-badge.png',
        showTrigger: new window.TimestampTrigger(fireMs),
      });
      scheduled++;
    }
    return { supported: true, count: scheduled };
  } catch {
    return { supported: false, count: 0 };
  }
}

export async function closeNotificationByTag(tag) {
  if (!('serviceWorker' in navigator) || !tag) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const list = await reg.getNotifications({ tag });
    for (const n of list) n.close();
  } catch {}
}

export function showMissedRemindersSheet(items = [], { onDone, onReschedule } = {}) {
  if (!items.length) return;
  const listHtml = items.map((it) => `
    <div class="vn-missed-row" data-occ-id="${escapeHtml(it.occurrence_id)}" style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px;border-radius:var(--radius-md);background:var(--surface-2);border:1px solid var(--border);">
      <div>
        <div style="font-weight:500;font-size:var(--text-sm);">${escapeHtml(it.title || 'Reminder')}</div>
        <div style="font-size:var(--text-xs);color:var(--text-muted);">${escapeHtml(it.fire_at_utc || '')}</div>
      </div>
      <div style="display:flex;gap:6px;">
        <button type="button" class="btn btn-secondary vn-missed-snooze" style="padding:6px 10px;font-size:var(--text-xs);">+10m</button>
        <button type="button" class="btn btn-primary vn-missed-done" style="padding:6px 10px;font-size:var(--text-xs);">Done</button>
      </div>
    </div>
  `).join('');

  openBottomSheet(
    items.length > 3 ? `You missed ${items.length} reminders` : 'Missed reminders',
    `<div id="vn-missed-list" style="display:grid;gap:10px;">${listHtml}</div>`
  );

  const host = document.getElementById('vn-missed-list');
  if (host) {
    staggerChildren(host, '.vn-missed-row');
    host.addEventListener('click', async (e) => {
      const row = e.target.closest('.vn-missed-row');
      if (!row) return;
      const occId = row.dataset.occId;
      if (e.target.closest('.vn-missed-done')) {
        await onDone?.(occId);
        row.remove();
      } else if (e.target.closest('.vn-missed-snooze')) {
        await onReschedule?.(occId, 10);
        row.remove();
      }
      if (!host.children.length) closeBottomSheet();
    });
  }
}

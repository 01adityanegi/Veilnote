/**
 * Veilnote Notification Health Check Screen (Section 12)
 * Animates each check row from 12-tick loader to pass/fail with suggested fixes,
 * plus "Send test notification in 10 seconds" closed-app test.
 */

import { apiFetch } from '../core/auth.js';
import { openBottomSheet, showToast } from '../ui/components.js';
import { spinner12Html } from '../motion/loaders.js';
import { detectPlatformInfo, ensurePushSubscription, openNotificationPrimer } from './push_client.js';

export async function openNotificationHealthCheck() {
  const checks = [
    { id: 'perm', label: 'Notification permission' },
    { id: 'sw', label: 'Service worker active' },
    { id: 'ios_pwa', label: 'Installed as Home Screen app (iOS)' },
    { id: 'sub', label: 'Push subscription accepted by server' },
    { id: 'vapid', label: 'VAPID keys configured' },
    { id: 'quiet', label: 'Quiet hours not blocking' },
    { id: 'ack', label: 'Recent delivery confirmations' },
    { id: 'triggers', label: 'Local TimestampTrigger backup' },
  ];

  openBottomSheet(
    'Notification Health Check',
    `<div style="display:grid;gap:12px;">
      <div id="nh-rows" style="display:grid;gap:8px;">
        ${checks.map((c) => `
          <div class="nh-row" id="nh-${c.id}" style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border-radius:var(--radius-md);background:var(--surface-2);border:1px solid var(--border);">
            <div>
              <div style="font-size:var(--text-sm);font-weight:500;">${c.label}</div>
              <div class="nh-fix" style="font-size:var(--text-xs);color:var(--text-muted);">Checking...</div>
            </div>
            <div class="nh-status">${spinner12Html('sm')}</div>
          </div>
        `).join('')}
      </div>
      <div id="nh-battery-advice" style="font-size:var(--text-xs);color:var(--text-muted);"></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary" id="nh-test-10s">Send test in 10 seconds</button>
        <button type="button" class="btn btn-secondary" id="nh-fix-perm">Enable notifications</button>
      </div>
    </div>`
  );

  function setRow(id, ok, detail) {
    const row = document.getElementById(`nh-${id}`);
    if (!row) return;
    row.querySelector('.nh-fix').textContent = detail;
    const statusEl = row.querySelector('.nh-status');
    statusEl.innerHTML = ok
      ? '<span style="color:var(--success);font-weight:600;font-size:var(--text-xs);">PASS</span>'
      : '<span style="color:var(--danger);font-weight:600;font-size:var(--text-xs);">CHECK</span>';
  }

  const info = detectPlatformInfo();
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  setRow('perm', perm === 'granted', perm === 'granted' ? 'Granted' : `Current state: ${perm}`);

  let swOk = false;
  if ('serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.getRegistration();
    swOk = Boolean(reg?.active);
  }
  setRow('sw', swOk, swOk ? 'Active and ready' : 'Service worker not active yet');

  setRow(
    'ios_pwa',
    !info.isIos || info.isStandalone,
    info.isIos
      ? (info.isStandalone ? 'Running from Home Screen' : 'Add to Home Screen in Safari for push')
      : 'Not required on this device'
  );

  const hasTriggers = typeof Notification !== 'undefined' && 'showTrigger' in Notification.prototype;
  setRow('triggers', hasTriggers, hasTriggers ? 'Supported on this browser' : 'Not supported; relying on server Web Push');

  if (info.isAndroid && info.androidVendor) {
    const adviceEl = document.getElementById('nh-battery-advice');
    if (adviceEl) {
      adviceEl.textContent = `${info.androidVendor} detected: disable battery optimization for Chrome/Edge in Android Settings so background pushes are not delayed.`;
    }
  }

  try {
    const health = await apiFetch('/api/push/health');
    setRow('sub', health.active_subscriptions > 0, `${health.active_subscriptions} active subscription(s)`);
    setRow('vapid', Boolean(health.vapid_configured), health.vapid_configured ? 'Configured on server' : 'Missing VAPID keys in .env');
    setRow('quiet', !health.quiet_hours_blocking, health.quiet_hours_blocking ? 'Quiet hours are currently active' : 'Notifications allowed now');
    setRow(
      'ack',
      health.unconfirmed_count === 0,
      health.unconfirmed_count === 0
        ? (health.last_success_at ? `Last success: ${health.last_success_at}` : 'No unconfirmed pushes')
        : `${health.unconfirmed_count} sent push(es) missing delivery ack`
    );
  } catch {
    setRow('sub', false, 'Sign in to verify server subscription');
    setRow('vapid', false, 'Server unreachable');
    setRow('quiet', true, 'Local check only');
    setRow('ack', true, 'Offline mode');
  }

  document.getElementById('nh-fix-perm')?.addEventListener('click', () => {
    openNotificationPrimer({ onGranted: () => openNotificationHealthCheck() });
  });

  document.getElementById('nh-test-10s')?.addEventListener('click', async () => {
    await ensurePushSubscription();
    showToast('Close the app now — test push arrives in 10 seconds');
    try {
      await apiFetch('/api/push/test', {
        method: 'POST',
        body: JSON.stringify({ delay_sec: 10 }),
      });
    } catch (err) {
      showToast(err.message || 'Could not schedule server test push');
    }
  });
}

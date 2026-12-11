/**
 * Veilnote Notification Center, Quiet Hours, Preferences & Realtime SSE/Polling
 */

import { apiFetch, getCurrentUser } from '../../core/auth.js';
import { iconSvg } from '../../ui/icons.js';
import { showToast, escapeHtml, openBottomSheet } from '../../ui/components.js';
import { getSocialCache, setSocialCache } from './queue.js';

let sseSource = null;
let pollTimer = null;

export function startRealtimeNotifications(onUpdate) {
  const user = getCurrentUser();
  if (!user || user.localOnly || !navigator.onLine) return;

  if (sseSource) {
    sseSource.close();
    sseSource = null;
  }
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }

  if (typeof EventSource !== 'undefined') {
    try {
      sseSource = new EventSource('/api/events/stream');
      sseSource.addEventListener('notifications', () => {
        onUpdate?.();
      });
      sseSource.onerror = () => {
        // Automatic fallback to polling on shared PHP hosting
        sseSource?.close();
        sseSource = null;
        startPollingFallback(onUpdate);
      };
      return;
    } catch {
      // Fall through to polling
    }
  }
  startPollingFallback(onUpdate);
}

function startPollingFallback(onUpdate) {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    if (!document.hidden && navigator.onLine) {
      onUpdate?.();
    }
  }, 30000);
}

export async function openNotificationCenter() {
  let notifications = [];
  let prefs = {
    toggles: {
      friend_request: true,
      friend_accepted: true,
      shared_item: true,
      like: true,
      comment: true,
      nudge: true,
      streak_milestone: true,
    },
    quiet_enabled: 0,
    quiet_start: '22:00',
    quiet_end: '07:00',
  };

  const user = getCurrentUser();
  if (user && !user.localOnly && navigator.onLine) {
    try {
      const res = await apiFetch('/api/notifications');
      notifications = res.notifications || [];
      prefs = res.preferences || prefs;
      await setSocialCache('notifications', notifications);
    } catch {
      const cached = await getSocialCache('notifications', []);
      notifications = cached.data || [];
    }
  } else {
    const cached = await getSocialCache('notifications', []);
    notifications = cached.data || [];
  }

  openBottomSheet(
    'Notifications',
    `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <span style="font-size:0.8rem;color:var(--text-muted);">${notifications.length} recent</span>
        <button type="button" id="btn-notif-mark-all" class="btn-secondary">Mark all read</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;max-height:42dvh;overflow-y:auto;margin-bottom:14px;">
        ${notifications.length === 0 ? `
          <div class="empty-line-art" style="padding:16px;">
            ${iconSvg('bell')}
            <p style="font-size:0.85rem;margin:0;">All caught up. Quiet notifications respect your focus.</p>
          </div>
        ` : notifications.map((n) => `
          <div class="setting-row" style="opacity:${n.read_at ? '0.68' : '1'};">
            <div>
              <div style="font-size:0.875rem;">${escapeHtml(n.payload?.text || n.type)}</div>
              <div class="font-mono" style="font-size:0.7rem;color:var(--text-muted);">${escapeHtml(n.created_at || '')}</div>
            </div>
          </div>
        `).join('')}
      </div>
      <details>
        <summary style="cursor:pointer;font-size:0.875rem;color:var(--text-muted);">Notification types &amp; quiet hours</summary>
        <div style="margin-top:10px;">
          ${Object.entries(prefs.toggles || {}).filter(([k]) => k !== 'system').map(([key, val]) => `
            <label class="setting-row" style="cursor:pointer;">
              <span style="font-size:0.85rem;">${escapeHtml(key.replace(/_/g, ' '))}</span>
              <input type="checkbox" class="notif-toggle" data-key="${escapeHtml(key)}" ${val ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent);">
            </label>
          `).join('')}
          <label class="setting-row" style="cursor:pointer;">
            <span style="font-size:0.85rem;">Quiet hours (${escapeHtml(prefs.quiet_start)} - ${escapeHtml(prefs.quiet_end)})</span>
            <input type="checkbox" id="notif-quiet-enabled" ${prefs.quiet_enabled ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent);">
          </label>
        </div>
      </details>
    `
  );

  document.getElementById('btn-notif-mark-all')?.addEventListener('click', async () => {
    try {
      await apiFetch('/api/notifications/read', { method: 'POST', body: '{}' });
      showToast('All notifications marked read');
    } catch {
      showToast('Marked locally');
    }
  });

  const savePrefs = async () => {
    const toggles = {};
    document.querySelectorAll('.notif-toggle').forEach((el) => {
      toggles[el.dataset.key] = el.checked;
    });
    const quietEnabled = Boolean(document.getElementById('notif-quiet-enabled')?.checked);
    try {
      await apiFetch('/api/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify({ toggles, quiet_enabled: quietEnabled }),
      });
      showToast('Notification preferences saved');
    } catch {
      // Offline
    }
  };
  document.querySelectorAll('.notif-toggle').forEach((el) => el.addEventListener('change', savePrefs));
  document.getElementById('notif-quiet-enabled')?.addEventListener('change', savePrefs);
}

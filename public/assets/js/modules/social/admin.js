/**
 * Veilnote Reporting, Community Guidelines, Legal Screens & Admin Moderation Panel
 */

import { apiFetch } from '../../core/auth.js';
import { showToast, escapeHtml, openBottomSheet, closeBottomSheet } from '../../ui/components.js';

export function openReportModal(targetType, targetId, onReported = null) {
  openBottomSheet(
    'Report Content',
    `
      <form id="form-report-content" style="display:flex;flex-direction:column;gap:10px;">
        <p style="font-size:0.8rem;color:var(--text-muted);margin:0;">
          Your identity stays private. Reported content is hidden from your view immediately.
        </p>
        <select id="rep-reason" class="text-input">
          <option value="spam">Spam or misleading</option>
          <option value="harassment">Harassment or abuse</option>
          <option value="nsfw">Inappropriate or NSFW imagery</option>
          <option value="hate">Hate speech</option>
          <option value="impersonation">Impersonation</option>
          <option value="other">Other</option>
        </select>
        <textarea id="rep-details" class="text-input" rows="3" maxlength="500" placeholder="Additional details (optional)"></textarea>
        <button type="submit" class="btn-primary" style="background:var(--danger);">Submit report</button>
      </form>
    `
  );

  document.getElementById('form-report-content')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          target_type: targetType,
          target_id: targetId,
          reason: document.getElementById('rep-reason').value,
          details: document.getElementById('rep-details').value.trim(),
        }),
      });
      closeBottomSheet();
      showToast('Report submitted. Content hidden from your view.');
      onReported?.();
    } catch (err) {
      showToast(err.message || 'Could not submit report');
    }
  });
}

export function openLegalScreen(section = 'guidelines') {
  const titles = {
    guidelines: 'Community Guidelines',
    terms: 'Terms of Service',
    privacy: 'Privacy Policy & Data Use',
  };
  const copy = {
    guidelines: 'Veilnote is a calm, private-first space. Treat friends with respect, publish only your own artwork, and never share private or harmful material. Harassment, spam, and NSFW content are not permitted.',
    terms: 'You retain ownership of your notes, boards, and artwork. By publishing to the gallery or sharing with friends, you grant Veilnote permission to store and display that specific item to your chosen audience. Safe Folder (vault) items remain client-side encrypted and are never shared.',
    privacy: 'Social features are opt-in. Your private notes, tasks, and habits stay on your device unless you enable sync or share them. You can export all social data as JSON or schedule account deletion with a 14-day recovery window.',
  };

  openBottomSheet(
    titles[section] || titles.guidelines,
    `
      <div style="font-size:0.9rem;line-height:1.6;">
        <p style="margin-top:0;">${escapeHtml(copy[section] || copy.guidelines)}</p>
        <p style="font-size:0.78rem;color:var(--text-muted);">
          Accounts under 13 are not permitted. Ages 13-17 default to Private mode with public gallery publishing disabled.
        </p>
      </div>
    `
  );
}

export async function openAdminPanel() {
  try {
    const [qRes, mRes] = await Promise.all([
      apiFetch('/admin/api/queue'),
      apiFetch('/admin/api/metrics'),
    ]);
    const queue = qRes.queue || [];
    openBottomSheet(
      'Admin Moderation',
      `
        <div class="profile-stats-grid" style="grid-template-columns:repeat(3,1fr);margin-top:0;margin-bottom:12px;">
          <div class="stat-tile"><div class="stat-val is-warm">${mRes.open_reports || 0}</div><div class="stat-lbl">Open reports</div></div>
          <div class="stat-tile"><div class="stat-val">${mRes.flagged_points_events || 0}</div><div class="stat-lbl">Flagged pts</div></div>
          <div class="stat-tile"><div class="stat-val">${mRes.live_paintings || 0}</div><div class="stat-lbl">Paintings</div></div>
        </div>
        <div style="max-height:46dvh;overflow-y:auto;">
          ${queue.length === 0 ? '<p style="font-size:0.85rem;color:var(--text-muted);">Moderation queue is clear.</p>' : queue.map((r) => `
            <div class="setting-row" style="align-items:flex-start;gap:8px;">
              <div>
                <div style="font-weight:600;font-size:0.85rem;">${escapeHtml(r.target_type)} &middot; ${escapeHtml(r.reason)}</div>
                <div style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(r.details || 'No details')}</div>
              </div>
              <div style="display:flex;gap:4px;">
                <button type="button" class="btn-secondary btn-adm-dismiss" data-id="${escapeHtml(r.id)}">Dismiss</button>
                <button type="button" class="btn-secondary btn-adm-takedown" data-id="${escapeHtml(r.id)}" data-tid="${escapeHtml(r.target_id)}" style="color:var(--danger);">Takedown</button>
              </div>
            </div>
          `).join('')}
        </div>
      `
    );

    document.querySelectorAll('.btn-adm-dismiss').forEach((b) => b.addEventListener('click', async () => {
      await apiFetch('/admin/api/action', { method: 'POST', body: JSON.stringify({ action_type: 'dismiss_report', report_id: b.dataset.id, reason: 'Dismissed by moderator' }) });
      showToast('Report dismissed');
      openAdminPanel();
    }));
    document.querySelectorAll('.btn-adm-takedown').forEach((b) => b.addEventListener('click', async () => {
      await apiFetch('/admin/api/action', { method: 'POST', body: JSON.stringify({ action_type: 'takedown', report_id: b.dataset.id, painting_id: b.dataset.tid, reason: 'Removed by moderator' }) });
      showToast('Content removed');
      openAdminPanel();
    }));
  } catch (err) {
    showToast(err.message || 'Admin access required');
  }
}

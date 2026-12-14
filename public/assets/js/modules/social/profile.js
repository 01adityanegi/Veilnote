/**
 * Veilnote Profile, Avatar Cropper, Privacy Dashboard & Account Controls
 */

import { apiFetch, getCurrentUser, checkUsernameAvailability, resendVerificationEmail } from '../../core/auth.js';
import { getSetting, setSetting } from '../../core/idb.js';
import { iconSvg } from '../../ui/icons.js';
import { showToast, escapeHtml, openBottomSheet, closeBottomSheet } from '../../ui/components.js';

const DEFAULT_PRIVACY = {
  streak_visibility: 'nobody',
  habit_visibility: 'nobody',
  ring_visibility: 'nobody',
  task_count_visibility: 'nobody',
  activity_visibility: 'nobody',
  show_online_status: 0,
  hide_from_leaderboards: 0,
  disable_gamification: 0,
  allow_nudges: 1,
};

async function loadProfileAndPrivacy() {
  const user = getCurrentUser();
  if (user && !user.localOnly && navigator.onLine) {
    try {
      const [profRes, privRes] = await Promise.all([
        apiFetch('/api/profile/me'),
        apiFetch('/api/privacy'),
      ]);
      await setSetting('localProfile', profRes.profile);
      await setSetting('localPrivacy', privRes.settings);
      return { profile: profRes.profile, privacy: privRes.settings, online: true };
    } catch {
      // Fall back to local cache
    }
  }

  const cachedProfile = await getSetting('localProfile', null);
  const cachedPrivacy = await getSetting('localPrivacy', DEFAULT_PRIVACY);
  return {
    profile: cachedProfile || {
      username: user?.email ? user.email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) : 'veiluser',
      display_name: user?.email || 'Local Profile',
      bio: '',
      privacy_mode: 'friends',
      age_band: '18_plus',
      is_minor_restricted: false,
      email_verified: false,
      joined_at: new Date().toISOString(),
      level: 1,
      total_points: 0,
      best_streak: 0,
      friend_count: 0,
      avatar_path: null,
      paintings: [],
      badges: [],
    },
    privacy: { ...DEFAULT_PRIVACY, ...(cachedPrivacy || {}) },
    online: false,
  };
}

async function compressAvatarSquare(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const side = Math.min(img.width, img.height);
        const sx = Math.floor((img.width - side) / 2);
        const sy = Math.floor((img.height - side) / 2);
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, sx, sy, side, side, 0, 0, 256, 256);
        let dataUrl = canvas.toDataURL('image/webp', 0.84);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        }
        URL.revokeObjectURL(url);
        resolve(dataUrl);
      } catch (e) {
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Invalid image file'));
    };
    img.src = url;
  });
}

export async function renderProfileScreen(container, hooks = {}) {
  const user = getCurrentUser();
  if (!user) {
    container.innerHTML = `
      <section class="card-panel empty-line-art">
        ${iconSvg('user')}
        <h2 style="font-size:1.2rem;color:var(--text);margin-bottom:6px;">Sign in to create your profile</h2>
        <p style="font-size:0.875rem;margin-bottom:14px;">Everything in Veilnote is private by default until you opt in.</p>
        <button type="button" id="btn-prof-go-settings" class="btn-primary">Sign in or Create Account</button>
      </section>
    `;
    document.getElementById('btn-prof-go-settings')?.addEventListener('click', () => hooks.onOpenSettings?.());
    return;
  }

  const { profile, privacy } = await loadProfileAndPrivacy();
  const initial = (profile.display_name || profile.username || 'V').charAt(0).toUpperCase();
  const joinLabel = profile.joined_at ? new Date(profile.joined_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : 'Recently';

  container.innerHTML = `
    ${user.localOnly ? `
      <div class="privacy-banner" role="status">
        <div>
          <strong>Local-only profile</strong>
          <div style="font-size:0.75rem;color:var(--text-muted);">Changes are saved on this device. Connect a PHP + MySQL host to sync and add friends.</div>
        </div>
      </div>
    ` : (!profile.email_verified ? `
      <div class="privacy-banner" role="status">
        <div>
          <strong>Verify your email</strong>
          <div style="font-size:0.75rem;color:var(--text-muted);">Required before adding friends or publishing to the gallery.</div>
        </div>
        <button type="button" id="btn-resend-verify" class="btn-secondary" style="white-space:nowrap;">Resend link</button>
      </div>
    ` : '')}

    ${profile.deletion_scheduled_at ? `
      <div class="privacy-banner" role="alert" style="border-color:var(--danger);">
        <div>
          <strong>Account scheduled for deletion</strong>
          <div style="font-size:0.75rem;color:var(--text-muted);">Scheduled: ${escapeHtml(profile.deletion_scheduled_at)}</div>
        </div>
        <button type="button" id="btn-cancel-delete" class="btn-secondary">Cancel deletion</button>
      </div>
    ` : ''}

    <section class="profile-hero">
      <div class="profile-top-row">
        <label style="cursor:pointer;position:relative;" aria-label="Change profile avatar">
          ${profile.avatar_path
            ? `<img src="${escapeHtml(profile.avatar_path)}" alt="${escapeHtml(profile.display_name)} avatar" class="avatar-circle">`
            : `<div class="avatar-circle" aria-hidden="true">${escapeHtml(initial)}</div>`}
          <input type="file" id="inp-avatar-file" accept="image/png,image/jpeg,image/webp" class="hidden">
        </label>
        <div style="min-width:0;flex:1;">
          <h2 class="font-serif" style="font-size:1.45rem;line-height:1.2;">${escapeHtml(profile.display_name)}</h2>
          <div class="font-mono" style="font-size:0.8rem;color:var(--text-muted);">@${escapeHtml(profile.username)} &middot; Joined ${escapeHtml(joinLabel)}</div>
          ${profile.bio ? `<p style="font-size:0.875rem;margin:6px 0 0;color:var(--text);">${escapeHtml(profile.bio)}</p>` : ''}
        </div>
      </div>

      <div class="profile-stats-grid">
        <div class="stat-tile">
          <div class="stat-val is-warm">${profile.level || 1}</div>
          <div class="stat-lbl">Level</div>
        </div>
        <div class="stat-tile">
          <div class="stat-val is-warm">${profile.total_points || 0}</div>
          <div class="stat-lbl">Points</div>
        </div>
        <div class="stat-tile">
          <div class="stat-val">${profile.best_streak || 0}d</div>
          <div class="stat-lbl">Best streak</div>
        </div>
        <div class="stat-tile">
          <div class="stat-val">${profile.friend_count || 0}</div>
          <div class="stat-lbl">Friends</div>
        </div>
      </div>
    </section>

    <section class="card-panel">
      <h3 style="font-size:1.05rem;margin-bottom:10px;">Edit Profile</h3>
      <form id="form-edit-profile" style="display:flex;flex-direction:column;gap:10px;">
        <div>
          <label for="prof-username" style="font-size:0.8rem;color:var(--text-muted);">Username (3-20 chars)</label>
          <input type="text" id="prof-username" class="text-input" value="${escapeHtml(profile.username)}" maxlength="20" required>
          <div id="prof-username-hint" class="field-hint"></div>
        </div>
        <div>
          <label for="prof-display-name" style="font-size:0.8rem;color:var(--text-muted);">Display name</label>
          <input type="text" id="prof-display-name" class="text-input" value="${escapeHtml(profile.display_name)}" maxlength="60" required>
        </div>
        <div>
          <label for="prof-bio" style="font-size:0.8rem;color:var(--text-muted);">Bio (160 chars)</label>
          <textarea id="prof-bio" class="text-input" rows="2" maxlength="160" placeholder="A calm note about you...">${escapeHtml(profile.bio || '')}</textarea>
        </div>
        <button type="submit" class="btn-primary">Save profile</button>
      </form>
    </section>

    <section class="card-panel">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
        <h3 style="font-size:1.05rem;">Privacy Dashboard</h3>
        <div style="display:flex;gap:6px;">
          <button type="button" id="btn-preview-friend" class="btn-secondary">${iconSvg('eye')}<span>View as friend</span></button>
          <button type="button" id="btn-preview-public" class="btn-secondary">${iconSvg('eye')}<span>View as public</span></button>
        </div>
      </div>

      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Profile visibility</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">
            ${profile.is_minor_restricted ? 'Public mode is disabled for ages 13-17' : 'Default is Friends only'}
          </div>
        </div>
        <select id="priv-mode" class="btn-secondary" aria-label="Profile visibility">
          <option value="private" ${profile.privacy_mode === 'private' ? 'selected' : ''}>Private</option>
          <option value="friends" ${profile.privacy_mode === 'friends' ? 'selected' : ''}>Friends only</option>
          ${profile.is_minor_restricted ? '' : `<option value="public" ${profile.privacy_mode === 'public' ? 'selected' : ''}>Public</option>`}
        </select>
      </div>

      ${renderVisRow('priv-streak', 'Overall streak & level', privacy.streak_visibility)}
      ${renderVisRow('priv-habit', 'Habit names & streaks', privacy.habit_visibility)}
      ${renderVisRow('priv-ring', 'Daily completion ring & heatmap', privacy.ring_visibility)}
      ${renderVisRow('priv-task', 'Task completion counts (numbers only)', privacy.task_count_visibility)}
      ${renderVisRow('priv-activity', 'Friends activity feed updates', privacy.activity_visibility)}

      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Show online-recently indicator</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Off by default</div>
        </div>
        <input type="checkbox" id="priv-online" ${privacy.show_online_status ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Show online status">
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Hide me from leaderboards</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Opt out of friend rankings</div>
        </div>
        <input type="checkbox" id="priv-hide-lb" ${privacy.hide_from_leaderboards ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Hide from leaderboards">
      </div>
      <div class="setting-row">
        <div>
          <div style="font-weight:500;">Turn off gamification visuals</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Hide points, levels, and badge animations</div>
        </div>
        <input type="checkbox" id="priv-no-game" ${privacy.disable_gamification ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent);" aria-label="Turn off gamification visuals">
      </div>
    </section>

    <section class="card-panel empty-line-art">
      ${iconSvg('award')}
      <h3 style="font-size:1rem;color:var(--text);margin-bottom:4px;">Badges Shelf &amp; Paintings Grid</h3>
      <p style="font-size:0.8rem;margin:0;">Your unlocked SVG badges and published paintings will appear here.</p>
    </section>

    <section class="card-panel">
      <h3 style="font-size:1.05rem;margin-bottom:10px;">Your Social Data</h3>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" id="btn-export-social" class="btn-secondary">${iconSvg('download')}<span>Export Social JSON</span></button>
        <button type="button" id="btn-request-delete" class="btn-secondary" style="color:var(--danger);border-color:color-mix(in srgb,var(--danger) 40%,var(--border));">
          ${iconSvg('trash-2')}<span>Delete Social Account (14-day window)</span>
        </button>
      </div>
    </section>
  `;

  bindProfileEvents(container, profile, privacy, hooks);
}

function renderVisRow(id, label, value) {
  return `
    <div class="setting-row">
      <div style="font-weight:500;font-size:0.9rem;">${label}</div>
      <select id="${id}" class="btn-secondary" aria-label="${label}">
        <option value="nobody" ${value === 'nobody' ? 'selected' : ''}>Nobody</option>
        <option value="close_friends" ${value === 'close_friends' ? 'selected' : ''}>Close friends</option>
        <option value="friends" ${value === 'friends' ? 'selected' : ''}>All friends</option>
      </select>
    </div>
  `;
}

function bindProfileEvents(container, profile, privacy, hooks) {
  document.getElementById('btn-resend-verify')?.addEventListener('click', async () => {
    try {
      await resendVerificationEmail();
      showToast('Verification link sent to your email');
    } catch (err) {
      showToast(err.message || 'Could not send verification email');
    }
  });

  document.getElementById('btn-cancel-delete')?.addEventListener('click', async () => {
    try {
      await apiFetch('/api/profile/delete-cancel', { method: 'POST', body: '{}' });
      showToast('Account deletion cancelled');
      renderProfileScreen(container, hooks);
    } catch (err) {
      showToast(err.message || 'Could not cancel deletion');
    }
  });

  document.getElementById('inp-avatar-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressAvatarSquare(file);
      const user = getCurrentUser();
      if (user && !user.localOnly && navigator.onLine) {
        const res = await apiFetch('/api/profile/avatar', {
          method: 'POST',
          body: JSON.stringify({ avatar_data_url: dataUrl }),
        });
        profile.avatar_path = res.avatar_path;
      } else {
        profile.avatar_path = dataUrl;
      }
      await setSetting('localProfile', profile);
      showToast('Avatar updated');
      renderProfileScreen(container, hooks);
    } catch (err) {
      showToast(err.message || 'Could not update avatar');
    }
  });

  const unameInput = document.getElementById('prof-username');
  const unameHint = document.getElementById('prof-username-hint');
  let unameTimer = null;
  unameInput?.addEventListener('input', () => {
    clearTimeout(unameTimer);
    unameTimer = setTimeout(async () => {
      const val = unameInput.value.trim();
      if (val.toLowerCase() === (profile.username || '').toLowerCase()) {
        unameHint.textContent = '';
        unameHint.className = 'field-hint';
        return;
      }
      const res = await checkUsernameAvailability(val);
      unameHint.textContent = res.available ? 'Username is available' : (res.reason || 'Unavailable');
      unameHint.className = `field-hint ${res.available ? 'is-ok' : 'is-err'}`;
    }, 260);
  });

  document.getElementById('form-edit-profile')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      username: document.getElementById('prof-username').value.trim(),
      display_name: document.getElementById('prof-display-name').value.trim(),
      bio: document.getElementById('prof-bio').value.trim(),
    };
    try {
      const user = getCurrentUser();
      if (user && !user.localOnly && navigator.onLine) {
        const res = await apiFetch('/api/profile/me', {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        await setSetting('localProfile', res.profile);
      } else {
        Object.assign(profile, payload);
        await setSetting('localProfile', profile);
      }
      showToast('Profile saved');
      renderProfileScreen(container, hooks);
    } catch (err) {
      showToast(err.message || 'Could not save profile');
    }
  });

  const savePrivacy = async () => {
    const next = {
      privacy_mode: document.getElementById('priv-mode').value,
      streak_visibility: document.getElementById('priv-streak').value,
      habit_visibility: document.getElementById('priv-habit').value,
      ring_visibility: document.getElementById('priv-ring').value,
      task_count_visibility: document.getElementById('priv-task').value,
      activity_visibility: document.getElementById('priv-activity').value,
      show_online_status: document.getElementById('priv-online').checked,
      hide_from_leaderboards: document.getElementById('priv-hide-lb').checked,
      disable_gamification: document.getElementById('priv-no-game').checked,
    };
    try {
      const user = getCurrentUser();
      if (user && !user.localOnly && navigator.onLine) {
        const res = await apiFetch('/api/privacy', {
          method: 'PUT',
          body: JSON.stringify(next),
        });
        await setSetting('localPrivacy', res.settings);
      } else {
        profile.privacy_mode = next.privacy_mode;
        await setSetting('localProfile', profile);
        await setSetting('localPrivacy', next);
      }
      showToast('Privacy settings updated');
    } catch (err) {
      showToast(err.message || 'Could not update privacy');
    }
  };

  ['priv-mode', 'priv-streak', 'priv-habit', 'priv-ring', 'priv-task', 'priv-activity', 'priv-online', 'priv-hide-lb', 'priv-no-game']
    .forEach((id) => document.getElementById(id)?.addEventListener('change', savePrivacy));

  const openPreview = async (asMode) => {
    const mode = document.getElementById('priv-mode')?.value || profile.privacy_mode;
    let info = {
      can_view_profile: asMode === 'public' ? (mode === 'public' && !profile.is_minor_restricted) : true,
      visible_sections: [],
    };
    const user = getCurrentUser();
    if (user && !user.localOnly && navigator.onLine) {
      try {
        info = await apiFetch(`/api/privacy/preview?as=${encodeURIComponent(asMode)}`);
      } catch {
        // Use local calculation
      }
    } else if (asMode === 'friend') {
      if (mode !== 'private') info.visible_sections.push('bio', 'level', 'points');
      if (document.getElementById('priv-streak')?.value === 'friends') info.visible_sections.push('streaks');
      if (document.getElementById('priv-habit')?.value === 'friends') info.visible_sections.push('habits');
      if (document.getElementById('priv-ring')?.value === 'friends') info.visible_sections.push('completion_ring');
      if (document.getElementById('priv-task')?.value === 'friends') info.visible_sections.push('task_counts');
    } else if (info.can_view_profile) {
      info.visible_sections.push('bio', 'level', 'points', 'public_paintings');
    }

    openBottomSheet(
      asMode === 'public' ? 'Preview: Public View' : 'Preview: Friend View',
      `
        <div style="font-size:0.9rem;">
          <p style="margin-top:0;"><strong>Profile visible:</strong> ${info.can_view_profile ? 'Yes' : 'No (Hidden)'}</p>
          <p><strong>Visible sections:</strong> ${info.visible_sections.length ? escapeHtml(info.visible_sections.join(', ')) : 'None (Fully private)'}</p>
        </div>
      `
    );
  };

  document.getElementById('btn-preview-friend')?.addEventListener('click', () => openPreview('friend'));
  document.getElementById('btn-preview-public')?.addEventListener('click', () => openPreview('public'));

  document.getElementById('btn-export-social')?.addEventListener('click', async () => {
    let payload = { exported_at: new Date().toISOString(), profile, privacy };
    const user = getCurrentUser();
    if (user && !user.localOnly && navigator.onLine) {
      try {
        payload = await apiFetch('/api/profile/export');
      } catch {
        // Fall back to local export
      }
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `veilnote-social-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Social data exported');
  });

  document.getElementById('btn-request-delete')?.addEventListener('click', () => {
    openBottomSheet(
      'Delete Account (14-day recovery)',
      `
        <form id="form-req-delete" style="display:flex;flex-direction:column;gap:10px;">
          <p style="font-size:0.85rem;color:var(--text-muted);margin:0;">
            Your profile, friendships, likes, comments, points, and paintings will be scheduled for removal in 14 days. You can cancel anytime during that window.
          </p>
          <input type="password" id="del-pw" class="text-input" placeholder="Confirm password" required>
          <input type="text" id="del-confirm" class="text-input" placeholder="Type DELETE to confirm" required>
          <button type="submit" class="btn-primary" style="background:var(--danger);">Schedule deletion</button>
        </form>
      `
    );
    document.getElementById('form-req-delete')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/profile/delete-request', {
          method: 'POST',
          body: JSON.stringify({
            password: document.getElementById('del-pw').value,
            confirm: document.getElementById('del-confirm').value,
          }),
        });
        closeBottomSheet();
        showToast('Deletion scheduled (14-day recovery window)');
        renderProfileScreen(container, hooks);
      } catch (err) {
        showToast(err.message || 'Could not schedule deletion');
      }
    });
  });
}

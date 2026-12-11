/**
 * Veilnote Consistency View, Calm Activity Feed, Shared Rituals & Challenges UI
 */

import { apiFetch, getCurrentUser } from '../../core/auth.js';
import { iconSvg } from '../../ui/icons.js';
import { showToast, escapeHtml, openBottomSheet, closeBottomSheet } from '../../ui/components.js';
import { getSocialCache, setSocialCache, formatUpdatedAgo } from './queue.js';

function renderRingSvg(pct) {
  const r = 28;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.max(0, Math.min(100, pct)) / 100) * c;
  return `
    <svg width="72" height="72" viewBox="0 0 72 72" aria-label="${pct}% daily completion">
      <circle cx="36" cy="36" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="6"></circle>
      <circle cx="36" cy="36" r="${r}" fill="none" stroke="var(--accent-warm)" stroke-width="6"
              stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
              stroke-linecap="round" transform="rotate(-90 36 36)"></circle>
      <text x="36" y="40" text-anchor="middle" fill="var(--text)" font-size="13" font-family="var(--font-mono)">${pct}%</text>
    </svg>
  `;
}

function renderHeatmap30d(rows) {
  const map = new Map((rows || []).map((r) => [r.log_date, Number(r.done_count || 0)]));
  const cells = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const cnt = map.get(d) || 0;
    const opacity = cnt === 0 ? 0.14 : Math.min(1, 0.35 + cnt * 0.25);
    cells.push(`<span title="${d}: ${cnt} done" style="width:12px;height:12px;border-radius:3px;background:var(--accent-warm);opacity:${opacity};display:inline-block;"></span>`);
  }
  return `<div style="display:grid;grid-template-columns:repeat(15,12px);gap:4px;">${cells.join('')}</div>`;
}

export async function openFriendConsistencyModal(friendId) {
  try {
    const res = await apiFetch(`/api/friends/${friendId}/consistency`);
    const p = res.profile;
    openBottomSheet(
      `${p.display_name} (@${p.username})`,
      `
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${res.streaks ? `
            <div class="profile-stats-grid" style="grid-template-columns:repeat(3,1fr);margin-top:0;">
              <div class="stat-tile"><div class="stat-val is-warm">${res.streaks.best_streak}d</div><div class="stat-lbl">Best streak</div></div>
              <div class="stat-tile"><div class="stat-val is-warm">Lv ${res.streaks.level}</div><div class="stat-lbl">Level</div></div>
              <div class="stat-tile"><div class="stat-val">${res.streaks.total_points}</div><div class="stat-lbl">Points</div></div>
            </div>
          ` : '<p style="font-size:0.85rem;color:var(--text-muted);margin:0;">Streaks &amp; level are private.</p>'}

          ${res.ring ? `
            <div class="setting-row">
              <div>
                <div style="font-weight:600;">Today's Rituals</div>
                <div class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">${res.ring.done} / ${res.ring.total} completed</div>
              </div>
              ${renderRingSvg(res.ring.pct)}
            </div>
          ` : ''}

          ${res.heatmap_30d ? `
            <div>
              <div style="font-size:0.85rem;font-weight:500;margin-bottom:6px;">Last 30 days</div>
              ${renderHeatmap30d(res.heatmap_30d)}
            </div>
          ` : ''}

          ${res.habits ? `
            <div>
              <div style="font-size:0.85rem;font-weight:500;margin-bottom:6px;">Visible Rituals</div>
              ${res.habits.length === 0 ? '<div style="font-size:0.8rem;color:var(--text-muted);">No visible rituals.</div>' : res.habits.map((h) => `
                <div class="setting-row">
                  <span>${escapeHtml(h.name || 'Ritual')}</span>
                  <span class="status-chip font-mono">${h.total_done} logs</span>
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${res.tasks_completed_week !== null ? `
            <div class="setting-row">
              <span>Tasks completed this week</span>
              <span class="status-chip font-mono">${res.tasks_completed_week}</span>
            </div>
          ` : ''}
        </div>
      `
    );
  } catch (err) {
    showToast(err.message || 'Consistency view unavailable offline');
  }
}

export async function renderFeedTab(container) {
  let items = [];
  let updatedAt = null;
  let nextCursor = null;

  const user = getCurrentUser();
  if (user && !user.localOnly && navigator.onLine) {
    try {
      const res = await apiFetch('/api/feed');
      items = res.items || [];
      nextCursor = res.next_cursor || null;
      updatedAt = await setSocialCache('feedItems', items);
    } catch {
      const c = await getSocialCache('feedItems', []);
      items = c.data || [];
      updatedAt = c.updatedAt;
    }
  } else {
    const c = await getSocialCache('feedItems', []);
    items = c.data || [];
    updatedAt = c.updatedAt;
  }

  container.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
      <span class="status-chip font-mono">${escapeHtml(formatUpdatedAgo(updatedAt))}</span>
      <span style="font-size:0.75rem;color:var(--text-muted);">Calm feed &middot; Opt-in only</span>
    </div>

    ${items.length === 0 ? `
      <section class="card-panel empty-line-art">
        ${iconSvg('sparkles')}
        <h2 style="font-size:1.1rem;color:var(--text);margin-bottom:6px;">A Quiet Feed</h2>
        <p style="font-size:0.875rem;max-width:320px;margin:0 auto;">When friends share milestones or paintings, they will appear calmly here.</p>
      </section>
    ` : items.map((it) => `
      <article class="card-panel" data-feed-id="${escapeHtml(it.id)}">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
          <div>
            <div style="font-weight:600;">${escapeHtml(it.actor_display_name)} <span class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">@${escapeHtml(it.actor_username)}</span></div>
            <p style="margin:4px 0 8px;font-size:0.9rem;">${escapeHtml(it.summary_text)}</p>
          </div>
          <button type="button" class="btn-secondary btn-hide-feed" data-id="${escapeHtml(it.id)}" aria-label="Hide feed item">${iconSvg('x')}</button>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <button type="button" class="btn-secondary btn-cheer-feed ${it.cheered_by_me ? 'is-cheered' : ''}" data-id="${escapeHtml(it.id)}" style="gap:6px;">
            ${iconSvg('sparkles')}
            <span>${it.cheered_by_me ? 'Cheered' : 'Cheer'} (${it.cheer_count || 0})</span>
          </button>
          <span class="font-mono" style="font-size:0.7rem;color:var(--text-muted);">${escapeHtml(it.created_at || '')}</span>
        </div>
      </article>
    `).join('')}

    ${nextCursor ? `<button type="button" id="btn-feed-more" class="btn-secondary" style="width:100%;">Load earlier updates</button>` : ''}
  `;

  container.querySelectorAll('.btn-cheer-feed').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiFetch('/api/feed/cheer', {
          method: 'POST',
          body: JSON.stringify({ feed_item_id: btn.dataset.id }),
        });
        showToast('Cheer sent');
        renderFeedTab(container);
      } catch (err) {
        showToast(err.message || 'Could not send cheer');
      }
    });
  });

  container.querySelectorAll('.btn-hide-feed').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiFetch(`/api/feed/${btn.dataset.id}/hide`, { method: 'POST', body: '{}' });
        btn.closest('article')?.remove();
        showToast('Hidden from your feed');
      } catch (err) {
        showToast(err.message || 'Could not hide');
      }
    });
  });
}

export async function renderChallengesTab(container) {
  let sharedHabits = [];
  let challenges = [];
  let friends = [];

  const user = getCurrentUser();
  if (user && !user.localOnly && navigator.onLine) {
    try {
      const [shRes, chRes, frRes] = await Promise.all([
        apiFetch('/api/habits/shared'),
        apiFetch('/api/challenges'),
        apiFetch('/api/friends'),
      ]);
      sharedHabits = shRes.shared_habits || [];
      challenges = chRes.challenges || [];
      friends = frRes.friends || [];
      await setSocialCache('challengesData', { sharedHabits, challenges });
    } catch {
      const c = await getSocialCache('challengesData', { sharedHabits: [], challenges: [] });
      sharedHabits = c.data.sharedHabits || [];
      challenges = c.data.challenges || [];
    }
  } else {
    const c = await getSocialCache('challengesData', { sharedHabits: [], challenges: [] });
    sharedHabits = c.data.sharedHabits || [];
    challenges = c.data.challenges || [];
  }

  container.innerHTML = `
    <section class="card-panel">
      <h2 style="font-size:1.05rem;margin-bottom:6px;">Accountability Partner</h2>
      <p style="font-size:0.78rem;color:var(--text-muted);margin:0 0 8px;">Optional: notify one trusted friend if your streak is about to break.</p>
      <div class="task-quick-row">
        <select id="sel-acct-partner" class="text-input" aria-label="Accountability partner">
          <option value="">None (Off)</option>
          ${friends.map((f) => `<option value="${escapeHtml(f.user_id)}">${escapeHtml(f.display_name)} (@${escapeHtml(f.username)})</option>`).join('')}
        </select>
        <button type="button" id="btn-save-acct-partner" class="btn-secondary">Save</button>
      </div>
    </section>

    <section class="card-panel">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
        <h2 style="font-size:1.05rem;">Shared Rituals</h2>
        <button type="button" id="btn-new-shared-habit" class="btn-secondary">${iconSvg('plus')}<span>New</span></button>
      </div>
      ${sharedHabits.length === 0 ? `
        <p style="font-size:0.85rem;color:var(--text-muted);margin:0;">Start a shared ritual to build a group streak with friends.</p>
      ` : sharedHabits.map((sh) => `
        <div style="padding:10px 0;border-bottom:1px solid var(--border);">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div>
              <div style="font-weight:600;">${escapeHtml(sh.title)}</div>
              <div class="font-mono" style="font-size:0.75rem;color:var(--accent-warm);">Group streak: ${sh.group_streak || 0}d &middot; Quorum ${sh.quorum_pct}%</div>
            </div>
            <button type="button" class="btn-primary btn-log-shared-habit" data-id="${escapeHtml(sh.id)}">Done today</button>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
            ${(sh.members || []).map((m) => `<span class="status-chip font-mono">${escapeHtml(m.display_name)}: ${m.week_count}d/wk</span>`).join('')}
          </div>
        </div>
      `).join('')}
    </section>

    <section class="card-panel">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
        <h2 style="font-size:1.05rem;">Friend Challenges</h2>
        <button type="button" id="btn-new-challenge" class="btn-secondary">${iconSvg('plus')}<span>Create</span></button>
      </div>
      ${challenges.length === 0 ? `
        <p style="font-size:0.85rem;color:var(--text-muted);margin:0;">Create a 7, 14, or 30-day challenge to stay consistent together.</p>
      ` : challenges.map((c) => {
        const dur = Number(c.duration_days || 7);
        const pct = Math.min(100, Math.round(((c.days_completed || 0) / dur) * 100));
        return `
          <div style="padding:10px 0;border-bottom:1px solid var(--border);">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <div>
                <div style="font-weight:600;">${escapeHtml(c.title)}</div>
                <div class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">${dur} days &middot; By ${escapeHtml(c.creator_name)}</div>
              </div>
              ${c.is_joined
                ? `<button type="button" class="btn-primary btn-log-chal" data-id="${escapeHtml(c.id)}">Log day</button>`
                : `<button type="button" class="btn-secondary btn-join-chal" data-id="${escapeHtml(c.id)}">Join</button>`}
            </div>
            <div class="strength-bar-track" style="margin-top:8px;">
              <div class="strength-bar-fill" style="width:${pct}%;background:var(--accent-warm);"></div>
            </div>
            <div class="font-mono" style="font-size:0.72rem;color:var(--text-muted);margin-top:4px;">${c.days_completed || 0} / ${dur} days (${pct}%)</div>
          </div>
        `;
      }).join('')}
    </section>
  `;

  document.getElementById('btn-save-acct-partner')?.addEventListener('click', async () => {
    const pid = document.getElementById('sel-acct-partner')?.value || null;
    try {
      await apiFetch('/api/privacy/accountability', { method: 'PUT', body: JSON.stringify({ partner_id: pid }) });
      showToast('Accountability partner updated');
    } catch (err) {
      showToast(err.message || 'Could not update partner');
    }
  });

  document.getElementById('btn-new-shared-habit')?.addEventListener('click', () => {
    openBottomSheet(
      'New Shared Ritual',
      `
        <form id="form-new-sh" style="display:flex;flex-direction:column;gap:10px;">
          <input type="text" id="sh-title" class="text-input" placeholder="e.g. Morning Walk" maxlength="120" required>
          <select id="sh-quorum" class="text-input">
            <option value="100">Everyone completes (100%)</option>
            <option value="50">Half quorum (50%)</option>
          </select>
          <button type="submit" class="btn-primary">Create Shared Ritual</button>
        </form>
      `
    );
    document.getElementById('form-new-sh')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/habits/shared', {
          method: 'POST',
          body: JSON.stringify({
            title: document.getElementById('sh-title').value.trim(),
            quorum_pct: Number(document.getElementById('sh-quorum').value),
          }),
        });
        closeBottomSheet();
        showToast('Shared ritual created');
        renderChallengesTab(container);
      } catch (err) {
        showToast(err.message || 'Could not create shared ritual');
      }
    });
  });

  document.getElementById('btn-new-challenge')?.addEventListener('click', () => {
    openBottomSheet(
      'Create Challenge',
      `
        <form id="form-new-chal" style="display:flex;flex-direction:column;gap:10px;">
          <input type="text" id="chal-title" class="text-input" placeholder="e.g. 30 days of reading" maxlength="120" required>
          <select id="chal-dur" class="text-input">
            <option value="7">7 days</option>
            <option value="14">14 days</option>
            <option value="30">30 days</option>
          </select>
          <button type="submit" class="btn-primary">Start Challenge</button>
        </form>
      `
    );
    document.getElementById('form-new-chal')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/challenges', {
          method: 'POST',
          body: JSON.stringify({
            title: document.getElementById('chal-title').value.trim(),
            duration_days: document.getElementById('chal-dur').value,
          }),
        });
        closeBottomSheet();
        showToast('Challenge created');
        renderChallengesTab(container);
      } catch (err) {
        showToast(err.message || 'Could not create challenge');
      }
    });
  });

  container.querySelectorAll('.btn-log-shared-habit').forEach((b) => b.addEventListener('click', async () => {
    try {
      await apiFetch(`/api/habits/shared/${b.dataset.id}/log`, { method: 'POST', body: '{}' });
      showToast('Logged for today');
      renderChallengesTab(container);
    } catch (err) {
      showToast(err.message || 'Could not log');
    }
  }));
  container.querySelectorAll('.btn-join-chal').forEach((b) => b.addEventListener('click', async () => {
    await apiFetch(`/api/challenges/${b.dataset.id}/join`, { method: 'POST', body: '{}' });
    showToast('Joined challenge');
    renderChallengesTab(container);
  }));
  container.querySelectorAll('.btn-log-chal').forEach((b) => b.addEventListener('click', async () => {
    const res = await apiFetch(`/api/challenges/${b.dataset.id}/progress`, { method: 'POST', body: '{}' });
    showToast(res.finished ? 'Challenge completed!' : 'Day logged');
    renderChallengesTab(container);
  }));
}

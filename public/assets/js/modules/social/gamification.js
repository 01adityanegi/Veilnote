/**
 * Veilnote Points History, Level Emblems, 30+ SVG Badges & Friends Leaderboard
 */

import { apiFetch, getCurrentUser } from '../../core/auth.js';
import { getSetting } from '../../core/idb.js';
import { iconSvg } from '../../ui/icons.js';
import { escapeHtml, openBottomSheet } from '../../ui/components.js';
import { getSocialCache, setSocialCache, formatUpdatedAgo } from './queue.js';

let activeScope = 'weekly';

export function animateCounter(el, targetVal) {
  if (!el) return;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    el.textContent = String(targetVal);
    return;
  }
  const start = 0;
  const dur = 450;
  const t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    el.textContent = String(Math.round(start + (targetVal - start) * p));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export async function renderLeaderboardTab(container) {
  const privacy = await getSetting('localPrivacy', {});
  if (privacy?.disable_gamification) {
    container.innerHTML = `
      <section class="card-panel empty-line-art">
        ${iconSvg('shield')}
        <h2 style="font-size:1.1rem;color:var(--text);margin-bottom:6px;">Gamification Visuals Paused</h2>
        <p style="font-size:0.875rem;margin:0;">You turned off points, levels, and leaderboards in your Privacy Dashboard.</p>
      </section>
    `;
    return;
  }

  let rows = [];
  let updatedAt = null;
  let summary = { total_points: 0, level: { level: 1, name: 'Seed' }, next_level: { level: 2, name: 'Sprout', min_points: 100 } };
  const user = getCurrentUser();

  if (user && !user.localOnly && navigator.onLine) {
    try {
      const [lbRes, sumRes] = await Promise.all([
        apiFetch(`/api/leaderboard?scope=${activeScope}`),
        apiFetch('/api/points/summary'),
      ]);
      rows = lbRes.rows || [];
      summary = sumRes;
      updatedAt = await setSocialCache(`leaderboard_${activeScope}`, { rows, summary });
    } catch {
      const c = await getSocialCache(`leaderboard_${activeScope}`, { rows: [], summary });
      rows = c.data.rows || [];
      summary = c.data.summary || summary;
      updatedAt = c.updatedAt;
    }
  } else {
    const c = await getSocialCache(`leaderboard_${activeScope}`, { rows: [], summary });
    rows = c.data.rows || [];
    summary = c.data.summary || summary;
    updatedAt = c.updatedAt;
  }

  // Kind tone encouragement message
  let encouragement = 'Every small ritual counts.';
  if (user && rows.length > 1) {
    const myIdx = rows.findIndex((r) => r.user_id === user.id);
    if (myIdx > 0) {
      const above = rows[myIdx - 1];
      const field = activeScope === 'all_time' ? 'total_points' : 'weekly_points';
      const gap = Math.max(1, Number(above[field] || 0) - Number(rows[myIdx][field] || 0));
      encouragement = `You are ${gap} points from ${above.display_name}`;
    } else if (myIdx === 0) {
      encouragement = 'Leading your circle with steady consistency.';
    }
  }

  const nextMin = summary.next_level?.min_points || 100;
  const curMin = summary.level?.min_points || 0;
  const lvlPct = nextMin > curMin ? Math.min(100, Math.round(((summary.total_points - curMin) / (nextMin - curMin)) * 100)) : 100;

  container.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
      <span class="status-chip font-mono">${escapeHtml(formatUpdatedAgo(updatedAt))}</span>
      <div style="display:flex;gap:6px;">
        <button type="button" id="btn-open-points-history" class="btn-secondary">Points History</button>
        <button type="button" id="btn-open-badges" class="btn-secondary">Badges</button>
      </div>
    </div>

    <section class="card-panel">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Current Level</div>
          <div class="font-serif" style="font-size:1.3rem;">Lv ${summary.level?.level || 1} &middot; ${escapeHtml(summary.level?.name || 'Seed')}</div>
        </div>
        <div style="text-align:right;">
          <div class="font-mono is-warm" id="lb-total-pts" style="font-size:1.4rem;font-weight:600;color:var(--accent-warm);">${summary.total_points || 0}</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">total points</div>
        </div>
      </div>
      <div class="strength-bar-track" style="margin-top:10px;">
        <div class="strength-bar-fill" style="width:${lvlPct}%;background:var(--accent-warm);"></div>
      </div>
      <div style="font-size:0.78rem;color:var(--text-muted);margin-top:6px;">${escapeHtml(encouragement)}</div>
    </section>

    <section class="card-panel">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
        <h2 style="font-size:1.05rem;">Friends Leaderboard</h2>
        <div style="display:flex;gap:6px;">
          <button type="button" class="seg-pill ${activeScope === 'weekly' ? 'is-active' : ''}" data-lb-scope="weekly">Weekly</button>
          <button type="button" class="seg-pill ${activeScope === 'all_time' ? 'is-active' : ''}" data-lb-scope="all_time">All-Time</button>
        </div>
      </div>

      ${rows.length === 0 ? `
        <div class="empty-line-art" style="padding:16px;">
          ${iconSvg('award')}
          <p style="font-size:0.85rem;margin:0;">Add friends to compare weekly consistency calmly.</p>
        </div>
      ` : `
        <div id="lb-rows-wrap" style="display:flex;flex-direction:column;gap:8px;">
          ${rows.map((r, i) => {
            const pts = activeScope === 'all_time' ? r.total_points : r.weekly_points;
            const isMe = user && r.user_id === user.id;
            return `
              <div class="lb-row ${isMe ? 'is-me' : ''}" data-uid="${escapeHtml(r.user_id)}">
                <span class="font-mono" style="width:24px;color:var(--text-muted);">#${i + 1}</span>
                <div style="flex:1;min-width:0;">
                  <div style="font-weight:${isMe ? '600' : '500'};">${escapeHtml(r.display_name)}${isMe ? ' (You)' : ''}</div>
                  <div class="font-mono" style="font-size:0.72rem;color:var(--text-muted);">@${escapeHtml(r.username)} &middot; ${r.best_streak || 0}d streak</div>
                </div>
                <span class="font-mono" style="color:var(--accent-warm);font-weight:600;">${pts} pts</span>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </section>
  `;

  animateCounter(document.getElementById('lb-total-pts'), summary.total_points || 0);

  container.querySelectorAll('button[data-lb-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeScope = btn.dataset.lbScope;
      renderLeaderboardTab(container);
    });
  });

  document.getElementById('btn-open-points-history')?.addEventListener('click', openPointsHistorySheet);
  document.getElementById('btn-open-badges')?.addEventListener('click', openBadgesSheet);
}

async function openPointsHistorySheet() {
  let entries = [];
  try {
    const res = await apiFetch('/api/points/ledger');
    entries = res.entries || [];
  } catch {
    entries = [];
  }
  openBottomSheet(
    'Points History',
    `
      <div style="max-height:52dvh;overflow-y:auto;">
        ${entries.length === 0 ? '<p style="font-size:0.85rem;color:var(--text-muted);">No points recorded yet.</p>' : entries.map((e) => `
          <div class="setting-row">
            <div>
              <div style="font-size:0.875rem;font-weight:500;">${escapeHtml(e.action.replace(/_/g, ' '))}</div>
              <div class="font-mono" style="font-size:0.7rem;color:var(--text-muted);">${escapeHtml(e.created_at)}</div>
            </div>
            <span class="font-mono" style="color:var(--accent-warm);font-weight:600;">+${e.points}</span>
          </div>
        `).join('')}
      </div>
    `
  );
}

export async function openBadgesSheet() {
  let badges = [];
  try {
    const res = await apiFetch('/api/badges');
    badges = res.badges || [];
  } catch {
    badges = [];
  }
  openBottomSheet(
    `Badges (${badges.filter((b) => b.unlocked_at).length}/${badges.length})`,
    `
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;max-height:58dvh;overflow-y:auto;">
        ${badges.map((b) => `
          <div class="badge-card ${b.unlocked_at ? 'is-unlocked' : ''}">
            <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;">
              ${iconSvg(b.svg_key || 'award')}
              <span style="font-weight:600;font-size:0.85rem;">${escapeHtml(b.name)}</span>
            </div>
            <div style="font-size:0.72rem;color:var(--text-muted);">${escapeHtml(b.description)}</div>
            <div class="font-mono" style="font-size:0.68rem;margin-top:4px;color:var(--accent-warm);">${escapeHtml(b.rarity)} &middot; ${b.unlocked_at ? 'Unlocked' : `${b.progress || 0}/${b.threshold}`}</div>
          </div>
        `).join('')}
      </div>
    `
  );
}

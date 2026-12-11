/**
 * Veilnote Social Hub (Lazy-loaded)
 * Segmented Tabs: Feed, Friends, Gallery, Challenges, Leaderboard
 */

import { iconSvg } from '../../ui/icons.js';
import { getCurrentUser } from '../../core/auth.js';
import { getSetting } from '../../core/idb.js';

let activeSocialTab = 'feed';

export async function renderSocialHub(container, hooks = {}) {
  const user = getCurrentUser();
  const profile = await getSetting('localProfile', null);
  const displayName = profile?.display_name || user?.email || 'Guest';
  const username = profile?.username ? `@${profile.username}` : 'Local mode';

  container.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;">
      <button type="button" id="btn-social-open-profile" class="btn-secondary" style="justify-content:flex-start;gap:8px;padding:6px 12px;border-radius:var(--radius-pill);">
        ${iconSvg('user')}
        <span style="font-weight:500;">${escapeSimple(displayName)}</span>
        <span class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">${escapeSimple(username)}</span>
      </button>
      <button type="button" id="btn-social-privacy" class="btn-secondary" style="gap:6px;padding:6px 12px;">
        ${iconSvg('shield')}
        <span>Privacy</span>
      </button>
    </div>

    <div class="social-segmented" role="tablist" aria-label="Social sections">
      ${[
        { id: 'feed', label: 'Feed' },
        { id: 'friends', label: 'Friends' },
        { id: 'shared', label: 'Shared' },
        { id: 'gallery', label: 'Gallery' },
        { id: 'challenges', label: 'Challenges' },
        { id: 'leaderboard', label: 'Leaderboard' },
      ].map((t) => `
        <button type="button" role="tab" class="seg-pill ${activeSocialTab === t.id ? 'is-active' : ''}" data-social-tab="${t.id}" aria-selected="${activeSocialTab === t.id ? 'true' : 'false'}">
          ${t.label}
        </button>
      `).join('')}
    </div>

    <div id="social-tab-body"></div>
  `;

  document.getElementById('btn-social-open-profile')?.addEventListener('click', () => {
    hooks.onOpenProfile?.();
  });
  document.getElementById('btn-social-privacy')?.addEventListener('click', () => {
    hooks.onOpenProfile?.();
  });

  container.querySelectorAll('.seg-pill[data-social-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeSocialTab = btn.dataset.socialTab;
      renderSocialHub(container, hooks);
    });
  });

  const body = document.getElementById('social-tab-body');
  if (!body) return;

  if (activeSocialTab === 'feed') {
    const { renderFeedTab } = await import('./consistency.js');
    await renderFeedTab(body);
    return;
  }
  if (activeSocialTab === 'friends') {
    const { renderFriendsTab } = await import('./friends.js');
    await renderFriendsTab(body);
    return;
  }
  if (activeSocialTab === 'shared') {
    const { renderSharedTab } = await import('./share.js');
    await renderSharedTab(body);
    return;
  }
  if (activeSocialTab === 'gallery') {
    const { renderGalleryTab } = await import('./gallery.js');
    await renderGalleryTab(body);
    return;
  }
  if (activeSocialTab === 'challenges') {
    const { renderChallengesTab } = await import('./consistency.js');
    await renderChallengesTab(body);
    return;
  }
  if (activeSocialTab === 'leaderboard') {
    const { renderLeaderboardTab } = await import('./gamification.js');
    await renderLeaderboardTab(body);
    return;
  }
  const info = emptyByTab[activeSocialTab] || emptyByTab.feed;
  body.innerHTML = `
    <section class="card-panel empty-line-art">
      ${iconSvg(info.icon)}
      <h2 style="font-size:1.1rem;color:var(--text);margin-bottom:6px;">${info.title}</h2>
      <p style="font-size:0.875rem;max-width:320px;margin:0 auto;">${info.desc}</p>
    </section>
  `;
}

function escapeSimple(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

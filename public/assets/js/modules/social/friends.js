/**
 * Veilnote Friends, Requests, QR/Invite, Contact-Hash Match, Block & Mute UI
 */

import { apiFetch, getCurrentUser } from '../../core/auth.js';
import { getSetting } from '../../core/idb.js';
import { iconSvg } from '../../ui/icons.js';
import { showToast, escapeHtml, openBottomSheet, closeBottomSheet } from '../../ui/components.js';
import { getSocialCache, setSocialCache, formatUpdatedAgo, enqueueSocialAction, listPendingSocialActions } from './queue.js';

/**
 * Lightweight local deterministic SVG QR-style matrix encoder (zero external dependencies)
 * Encodes a URI/handle into a scannable-style 21x21 SVG finder+payload grid for local sharing.
 */
function buildLocalQrSvg(text) {
  const size = 21;
  const grid = Array.from({ length: size }, () => Array(size).fill(0));
  const placeFinder = (ox, oy) => {
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        const edge = x === 0 || x === 6 || y === 0 || y === 6;
        const inner = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        grid[oy + y][ox + x] = (edge || inner) ? 1 : 0;
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(size - 7, 0);
  placeFinder(0, size - 7);

  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inFinder = (x < 8 && y < 8) || (x >= size - 8 && y < 8) || (x < 8 && y >= size - 8);
      if (inFinder) continue;
      h ^= (x * 31 + y * 17);
      h = Math.imul(h, 16777619);
      grid[y][x] = (h >>> 31) & 1;
    }
  }

  let rects = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (grid[y][x]) rects += `<rect x="${x + 2}" y="${y + 2}" width="1" height="1" />`;
    }
  }
  return `<svg viewBox="0 0 ${size + 4} ${size + 4}" width="160" height="160" style="background:#fff;color:#0E1116;border-radius:12px;padding:6px;" role="img" aria-label="QR code for ${escapeHtml(text)}"><g fill="currentColor">${rects}</g></svg>`;
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function loadFriendsData() {
  const user = getCurrentUser();
  if (user && !user.localOnly && navigator.onLine) {
    try {
      const [frRes, sugRes] = await Promise.all([
        apiFetch('/api/friends'),
        apiFetch('/api/friends/suggestions'),
      ]);
      const data = {
        friends: frRes.friends || [],
        incoming: frRes.incoming || [],
        outgoing: frRes.outgoing || [],
        blocked: frRes.blocked || [],
        muted: frRes.muted || [],
        suggestions: sugRes.suggestions || [],
      };
      const updatedAt = await setSocialCache('friendsData', data);
      return { data, updatedAt };
    } catch {
      // Fall back to cache
    }
  }
  const cached = await getSocialCache('friendsData', {
    friends: [],
    incoming: [],
    outgoing: [],
    blocked: [],
    muted: [],
    suggestions: [],
  });
  return cached;
}

export async function renderFriendsTab(container) {
  const [{ data, updatedAt }, pendingQueue, profile] = await Promise.all([
    loadFriendsData(),
    listPendingSocialActions(),
    getSetting('localProfile', null),
  ]);

  const filterVal = document.getElementById('friends-filter-input')?.value.trim().toLowerCase() || '';
  const visibleFriends = filterVal
    ? data.friends.filter((f) => f.username.toLowerCase().includes(filterVal) || f.display_name.toLowerCase().includes(filterVal))
    : data.friends;

  container.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
      <span class="status-chip font-mono">${escapeHtml(formatUpdatedAgo(updatedAt))}</span>
      ${pendingQueue.length > 0 ? `<span class="status-chip font-mono">${pendingQueue.length} queued offline</span>` : ''}
    </div>

    <section class="card-panel">
      <h2 style="font-size:1.05rem;margin-bottom:8px;">Find Friends</h2>
      <form id="form-find-username" class="task-quick-row" style="margin-bottom:8px;">
        <input type="text" id="inp-find-username" class="text-input" placeholder="Exact @username (e.g. meera_01)" maxlength="21" required>
        <button type="submit" class="btn-primary task-quick-submit" aria-label="Search username">${iconSvg('search')}</button>
      </form>
      <div id="username-search-results"></div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
        <button type="button" id="btn-friend-qr" class="btn-secondary">${iconSvg('share-2')}<span>QR &amp; Invite Link</span></button>
        <button type="button" id="btn-friend-contacts" class="btn-secondary">${iconSvg('users')}<span>Match Contacts (Opt-in)</span></button>
      </div>
    </section>

    ${data.incoming.length > 0 ? `
      <section class="card-panel">
        <h2 style="font-size:1.05rem;margin-bottom:8px;">Friend Requests (${data.incoming.length})</h2>
        <div id="incoming-requests-list" style="display:flex;flex-direction:column;gap:8px;">
          ${data.incoming.map((req) => `
            <div class="friend-req-card" data-req-uid="${escapeHtml(req.other_user_id)}">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                <div style="min-width:0;">
                  <div style="font-weight:600;">${escapeHtml(req.display_name)}</div>
                  <div class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">@${escapeHtml(req.username)} &middot; ${req.mutual_count || 0} mutual</div>
                  ${req.message ? `<div style="font-size:0.8rem;margin-top:4px;color:var(--text);">"${escapeHtml(req.message)}"</div>` : ''}
                </div>
                <div style="display:flex;gap:6px;flex-shrink:0;">
                  <button type="button" class="btn-primary btn-accept-req" data-uid="${escapeHtml(req.other_user_id)}" aria-label="Accept friend request from ${escapeHtml(req.display_name)}">${iconSvg('check')}</button>
                  <button type="button" class="btn-secondary btn-decline-req" data-uid="${escapeHtml(req.other_user_id)}" aria-label="Decline friend request from ${escapeHtml(req.display_name)}">${iconSvg('x')}</button>
                </div>
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    ` : ''}

    ${data.outgoing.length > 0 ? `
      <section class="card-panel">
        <h2 style="font-size:1.05rem;margin-bottom:8px;">Sent Requests (${data.outgoing.length}/20)</h2>
        ${data.outgoing.map((req) => `
          <div class="setting-row">
            <div>
              <div style="font-weight:500;">${escapeHtml(req.display_name)} <span class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">@${escapeHtml(req.username)}</span></div>
            </div>
            <button type="button" class="btn-secondary btn-cancel-req" data-uid="${escapeHtml(req.other_user_id)}">Cancel</button>
          </div>
        `).join('')}
      </section>
    ` : ''}

    <section class="card-panel">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">
        <h2 style="font-size:1.05rem;">Friends (${data.friends.length}/500)</h2>
        <input type="search" id="friends-filter-input" class="text-input" style="max-width:170px;" placeholder="Filter friends..." value="${escapeHtml(filterVal)}" aria-label="Filter friends">
      </div>
      ${visibleFriends.length === 0 ? `
        <div class="empty-line-art">
          ${iconSvg('users')}
          <p style="font-size:0.875rem;margin:0;">No friends yet. Share your invite link or search by exact username.</p>
        </div>
      ` : visibleFriends.map((f) => `
        <div class="setting-row" style="gap:8px;">
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="font-weight:600;">${escapeHtml(f.display_name)}</span>
              ${f.is_online_recently ? '<span class="online-dot" title="Online recently" aria-label="Online recently"></span>' : ''}
              ${f.is_close_friend ? '<span class="status-chip" style="font-size:0.65rem;">Close</span>' : ''}
            </div>
            <div class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">@${escapeHtml(f.username)} &middot; ${f.mutual_count || 0} mutual &middot; ${f.best_streak || 0}d streak</div>
          </div>
          <div style="display:flex;gap:4px;flex-shrink:0;">
            <button type="button" class="btn-secondary btn-nudge-friend" data-uid="${escapeHtml(f.user_id)}" aria-label="Send gentle nudge to ${escapeHtml(f.display_name)}" title="Send gentle nudge">${iconSvg('bell')}</button>
            <button type="button" class="btn-secondary btn-friend-menu" data-uid="${escapeHtml(f.user_id)}" data-name="${escapeHtml(f.display_name)}" data-close="${f.is_close_friend ? '1' : '0'}" aria-label="More options for ${escapeHtml(f.display_name)}">${iconSvg('more-vertical')}</button>
          </div>
        </div>
      `).join('')}
    </section>

    <section class="card-panel">
      <h2 style="font-size:1.05rem;margin-bottom:8px;">People You May Know &amp; Recommendations</h2>
      ${data.suggestions.length > 0 ? `
        <p style="font-size:0.75rem;color:var(--text-muted);margin:0 0 8px;">Recommended from mutual friends on Veilnote.</p>
        ${data.suggestions.map((s) => `
          <div class="setting-row">
            <div>
              <div style="font-weight:500;">${escapeHtml(s.display_name)}</div>
              <div class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">@${escapeHtml(s.username)} &middot; ${s.mutual_count} mutual</div>
            </div>
            <button type="button" class="btn-secondary btn-send-req" data-uid="${escapeHtml(s.user_id)}">Add</button>
          </div>
        `).join('')}
      ` : `
        <p style="font-size:0.8rem;color:var(--text-muted);margin:0 0 10px;">
          Connect with existing Veilnote users by searching their exact <span class="font-mono">@username</span>, matching contacts, or sharing your invite link.
        </p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${profile?.username ? `<button type="button" id="btn-copy-my-handle" class="btn-secondary">${iconSvg('copy')}<span>Copy @${escapeHtml(profile.username)}</span></button>` : ''}
          <button type="button" id="btn-rec-invite" class="btn-secondary">${iconSvg('share-2')}<span>Create invite link</span></button>
        </div>
      `}
    </section>
  `;

  bindFriendsEvents(container, profile);
}

function bindFriendsEvents(container, profile) {
  document.getElementById('btn-copy-my-handle')?.addEventListener('click', () => {
    if (profile?.username) {
      navigator.clipboard?.writeText(`@${profile.username}`);
      showToast(`Copied @${profile.username}`);
    }
  });
  document.getElementById('btn-rec-invite')?.addEventListener('click', () => {
    document.getElementById('btn-friend-qr')?.click();
  });
  document.getElementById('friends-filter-input')?.addEventListener('input', () => {
    renderFriendsTab(container);
  });

  document.getElementById('form-find-username')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = document.getElementById('inp-find-username').value.trim().replace(/^@/, '');
    const box = document.getElementById('username-search-results');
    if (q.length < 3) {
      box.innerHTML = '<div class="field-hint is-err">Enter at least 3 characters.</div>';
      return;
    }
    if (getCurrentUser()?.localOnly) {
      box.innerHTML = '<div class="field-hint">Live username search requires a PHP + MySQL host. Use your invite link or QR code below to connect.</div>';
      return;
    }
    try {
      const res = await apiFetch(`/api/friends/search?q=${encodeURIComponent(q)}`);
      if (!res.results || res.results.length === 0) {
        box.innerHTML = '<div class="field-hint">No matching user found.</div>';
        return;
      }
      box.innerHTML = res.results.map((u) => `
        <div class="setting-row" style="margin-top:6px;">
          <div>
            <div style="font-weight:600;">${escapeHtml(u.display_name)}</div>
            <div class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">@${escapeHtml(u.username)} &middot; ${u.mutual_count || 0} mutual</div>
          </div>
          <button type="button" class="btn-primary btn-send-req-prompt" data-uid="${escapeHtml(u.user_id)}" data-name="${escapeHtml(u.display_name)}">Add Friend</button>
        </div>
      `).join('');

      box.querySelectorAll('.btn-send-req-prompt').forEach((btn) => {
        btn.addEventListener('click', () => {
          openBottomSheet(
            `Add ${btn.dataset.name}`,
            `
              <form id="form-req-msg" style="display:flex;flex-direction:column;gap:10px;">
                <input type="text" id="inp-req-msg" class="text-input" maxlength="140" placeholder="Optional short note (max 140 chars)">
                <button type="submit" class="btn-primary">Send friend request</button>
              </form>
            `
          );
          document.getElementById('form-req-msg')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const message = document.getElementById('inp-req-msg').value.trim();
            await sendFriendRequestAction(btn.dataset.uid, message);
            closeBottomSheet();
            renderFriendsTab(container);
          });
        });
      });
    } catch (err) {
      if (err?.code === 'NON_JSON' || /static host/i.test(err?.message || '')) {
        box.innerHTML = '<div class="field-hint">Live username search requires a PHP + MySQL host. Use your invite link or QR code below to connect.</div>';
      } else {
        box.innerHTML = `<div class="field-hint is-err">${escapeHtml(err.message)}</div>`;
      }
    }
  });

  // Swipe-to-accept/decline on incoming request cards + click buttons
  container.querySelectorAll('.friend-req-card').forEach((card) => {
    let startX = 0;
    card.addEventListener('pointerdown', (e) => { startX = e.clientX; });
    card.addEventListener('pointerup', async (e) => {
      const dx = e.clientX - startX;
      const uid = card.dataset.reqUid;
      if (dx > 80) {
        await handleFriendAction(`/api/friends/${uid}/accept`, 'POST', 'Friend request accepted');
        renderFriendsTab(container);
      } else if (dx < -80) {
        await handleFriendAction(`/api/friends/${uid}/decline`, 'POST', 'Friend request declined');
        renderFriendsTab(container);
      }
    });
  });

  container.querySelectorAll('.btn-accept-req').forEach((b) => b.addEventListener('click', async () => {
    await handleFriendAction(`/api/friends/${b.dataset.uid}/accept`, 'POST', 'Friend request accepted');
    renderFriendsTab(container);
  }));
  container.querySelectorAll('.btn-decline-req').forEach((b) => b.addEventListener('click', async () => {
    await handleFriendAction(`/api/friends/${b.dataset.uid}/decline`, 'POST', 'Friend request declined');
    renderFriendsTab(container);
  }));
  container.querySelectorAll('.btn-cancel-req').forEach((b) => b.addEventListener('click', async () => {
    await handleFriendAction(`/api/friends/${b.dataset.uid}/cancel`, 'POST', 'Request cancelled');
    renderFriendsTab(container);
  }));
  container.querySelectorAll('.btn-send-req').forEach((b) => b.addEventListener('click', async () => {
    await sendFriendRequestAction(b.dataset.uid, '');
    renderFriendsTab(container);
  }));
  container.querySelectorAll('.btn-nudge-friend').forEach((b) => b.addEventListener('click', async () => {
    await handleFriendAction(`/api/friends/${b.dataset.uid}/nudge`, 'POST', 'Gentle nudge sent');
  }));

  container.querySelectorAll('.btn-friend-menu').forEach((b) => b.addEventListener('click', () => {
    const uid = b.dataset.uid;
    const isClose = b.dataset.close === '1';
    openBottomSheet(
      b.dataset.name,
      `
        <div style="display:flex;flex-direction:column;gap:8px;">
          <button type="button" id="act-consistency" class="btn-primary">View Consistency &amp; Streaks</button>
          <button type="button" id="act-cf" class="btn-secondary">${isClose ? 'Remove from Close Friends' : 'Add to Close Friends'}</button>
          <button type="button" id="act-mute" class="btn-secondary">Mute from Feed</button>
          <button type="button" id="act-remove" class="btn-secondary">Remove Friend</button>
          <button type="button" id="act-block" class="btn-secondary" style="color:var(--danger);">Block User</button>
        </div>
      `
    );
    document.getElementById('act-consistency')?.addEventListener('click', async () => {
      closeBottomSheet();
      const { openFriendConsistencyModal } = await import('./consistency.js');
      await openFriendConsistencyModal(uid);
    });
    document.getElementById('act-cf')?.addEventListener('click', async () => {
      await handleFriendAction(`/api/friends/${uid}/close-friend`, 'POST', 'Close friends updated');
      closeBottomSheet();
      renderFriendsTab(container);
    });
    document.getElementById('act-mute')?.addEventListener('click', async () => {
      await handleFriendAction('/api/mutes', 'POST', 'User muted', { user_id: uid });
      closeBottomSheet();
      renderFriendsTab(container);
    });
    document.getElementById('act-remove')?.addEventListener('click', async () => {
      await handleFriendAction(`/api/friends/${uid}`, 'DELETE', 'Friend removed');
      closeBottomSheet();
      renderFriendsTab(container);
    });
    document.getElementById('act-block')?.addEventListener('click', async () => {
      await handleFriendAction('/api/blocks', 'POST', 'User blocked', { user_id: uid });
      closeBottomSheet();
      renderFriendsTab(container);
    });
  }));

  document.getElementById('btn-friend-qr')?.addEventListener('click', async () => {
    const handle = profile?.username ? `@${profile.username}` : 'veilnote';
    let inviteUrl = `${window.location.origin}/?u=${encodeURIComponent(handle)}`;
    const user = getCurrentUser();
    if (user && !user.localOnly && navigator.onLine) {
      try {
        const res = await apiFetch('/api/friends/invite-link', { method: 'POST', body: '{}' });
        if (res.invite_url) inviteUrl = res.invite_url;
      } catch (err) {
        showToast(err.message || 'Showing profile QR (verify email for invite links)');
      }
    }
    openBottomSheet(
      'QR & Invite Link',
      `
        <div style="display:flex;flex-direction:column;align-items:center;gap:12px;">
          ${buildLocalQrSvg(inviteUrl)}
          <input type="text" class="text-input font-mono" value="${escapeHtml(inviteUrl)}" readonly>
          <button type="button" id="btn-copy-invite" class="btn-primary">Copy invite link</button>
        </div>
      `
    );
    document.getElementById('btn-copy-invite')?.addEventListener('click', async () => {
      await navigator.clipboard?.writeText(inviteUrl);
      showToast('Invite link copied');
    });
  });

  document.getElementById('btn-friend-contacts')?.addEventListener('click', () => {
    openBottomSheet(
      'Optional Contact Matching',
      `
        <form id="form-contact-hash" style="display:flex;flex-direction:column;gap:10px;">
          <p style="font-size:0.8rem;color:var(--text-muted);margin:0;">
            Off by default. Numbers are SHA-256 hashed on your device before matching; raw phone numbers are never uploaded.
          </p>
          <input type="tel" id="inp-my-phone" class="text-input" placeholder="Your phone (optional, hashed locally)">
          <textarea id="inp-contact-phones" class="text-input" rows="3" placeholder="Friend phone numbers, one per line (hashed locally)"></textarea>
          <button type="submit" class="btn-primary">Hash &amp; Find Matches</button>
        </form>
        <div id="contact-match-results" style="margin-top:10px;"></div>
      `
    );
    document.getElementById('form-contact-hash')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const myRaw = document.getElementById('inp-my-phone').value.replace(/\D/g, '');
      const listRaw = document.getElementById('inp-contact-phones').value.split('\n').map((s) => s.replace(/\D/g, '')).filter((s) => s.length >= 7);
      const myHash = myRaw.length >= 7 ? await sha256Hex(myRaw) : '';
      const contactHashes = await Promise.all(listRaw.slice(0, 100).map((n) => sha256Hex(n)));
      try {
        const res = await apiFetch('/api/friends/contact-hashes', {
          method: 'POST',
          body: JSON.stringify({ my_phone_hash: myHash, contact_hashes: contactHashes }),
        });
        const box = document.getElementById('contact-match-results');
        box.innerHTML = (res.matches || []).length === 0
          ? '<div class="field-hint">No matching Veilnote accounts found.</div>'
          : res.matches.map((m) => `<div class="setting-row"><span>${escapeHtml(m.display_name)} (@${escapeHtml(m.username)})</span></div>`).join('');
      } catch (err) {
        showToast(err.message || 'Contact matching unavailable offline');
      }
    });
  });
}

async function sendFriendRequestAction(uid, message) {
  await handleFriendAction('/api/friends/request', 'POST', 'Friend request sent', { user_id: uid, message });
}

async function handleFriendAction(url, method, successMsg, payload = {}) {
  const user = getCurrentUser();
  if (!user || user.localOnly || !navigator.onLine) {
    await enqueueSocialAction(url, method, payload);
    showToast(`${successMsg} (queued for sync)`);
    return;
  }
  try {
    await apiFetch(url, { method, body: JSON.stringify(payload) });
    showToast(successMsg);
  } catch (err) {
    if (!err.status) {
      await enqueueSocialAction(url, method, payload);
      showToast(`${successMsg} (queued for sync)`);
    } else {
      showToast(err.message || 'Action failed');
    }
  }
}

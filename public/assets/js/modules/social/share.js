/**
 * Veilnote Sharing, Permissions, Collab LWW, E2EE View-Only & Comments UI
 */

import { apiFetch, getCurrentUser } from '../../core/auth.js';
import { getSetting, setSetting } from '../../core/idb.js';
import { iconSvg } from '../../ui/icons.js';
import { showToast, escapeHtml, openBottomSheet, closeBottomSheet } from '../../ui/components.js';
import { getSocialCache, setSocialCache, enqueueSocialAction } from './queue.js';

async function encryptE2eePayload(plainObj) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const rawKey = new Uint8Array(await crypto.subtle.exportKey('raw', key));
  const data = new TextEncoder().encode(JSON.stringify(plainObj));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
  const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
  return {
    ciphertext: JSON.stringify({ iv: b64(iv), ct: b64(new Uint8Array(cipherBuf)) }),
    keyFragment: b64(rawKey),
  };
}

export async function openShareModal(itemType, item) {
  if (!item || item.vault_id) {
    showToast('Safe Folder (vault) items can never be shared.');
    return;
  }

  const seenNotice = await getSetting('seenShareNotice', false);
  let friends = [];
  const user = getCurrentUser();
  if (user && !user.localOnly && navigator.onLine) {
    try {
      const res = await apiFetch('/api/friends');
      friends = res.friends || [];
      await setSocialCache('friendsData', { ...(await getSocialCache('friendsData', {})).data, friends });
    } catch {
      friends = (await getSocialCache('friendsData', { friends: [] })).data?.friends || [];
    }
  } else {
    friends = (await getSocialCache('friendsData', { friends: [] })).data?.friends || [];
  }

  openBottomSheet(
    `Share ${itemType === 'board' ? 'Board' : 'Note'}`,
    `
      ${!seenNotice ? `
        <div class="privacy-banner" id="share-one-time-notice">
          <div>
            <strong>Privacy Notice</strong>
            <div style="font-size:0.78rem;color:var(--text-muted);">
              Shared notes can be read by the people you choose and are stored on the server. Use E2EE View-Only below for sensitive notes.
            </div>
          </div>
          <button type="button" id="btn-dismiss-share-notice" class="btn-secondary">Got it</button>
        </div>
      ` : ''}

      <form id="form-share-item" style="display:flex;flex-direction:column;gap:10px;">
        <div>
          <label class="field-label" for="share-friend-select">Friend</label>
          <select id="share-friend-select" class="text-input">
            <option value="">Select a friend...</option>
            ${friends.map((f) => `<option value="${escapeHtml(f.user_id)}">${escapeHtml(f.display_name)} (@${escapeHtml(f.username)})</option>`).join('')}
          </select>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <label class="field-label" for="share-perm">Permission</label>
            <select id="share-perm" class="text-input">
              <option value="view">View only</option>
              <option value="comment">Comment</option>
              <option value="edit">Edit</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="share-expiry">Expires</label>
            <select id="share-expiry" class="text-input">
              <option value="0">Never</option>
              <option value="7">7 days</option>
              <option value="30">30 days</option>
            </select>
          </div>
        </div>

        <label class="setting-row" style="cursor:pointer;">
          <div>
            <div style="font-size:0.875rem;font-weight:500;">E2EE View-Only mode</div>
            <div style="font-size:0.75rem;color:var(--text-muted);">Encrypted on your device; server cannot read it</div>
          </div>
          <input type="checkbox" id="share-e2ee" style="width:20px;height:20px;accent-color:var(--accent);">
        </label>

        <label class="setting-row" style="cursor:pointer;">
          <div>
            <div style="font-size:0.875rem;font-weight:500;">Copy-link sharing (view only)</div>
            <div style="font-size:0.75rem;color:var(--text-muted);">Off by default; requires expiry</div>
          </div>
          <input type="checkbox" id="share-copy-link" style="width:20px;height:20px;accent-color:var(--accent);">
        </label>

        <button type="submit" class="btn-primary">${iconSvg('share-2')}<span>Share</span></button>
      </form>
      <div id="share-link-output" style="margin-top:10px;"></div>
    `
  );

  document.getElementById('btn-dismiss-share-notice')?.addEventListener('click', async () => {
    await setSetting('seenShareNotice', true);
    document.getElementById('share-one-time-notice')?.remove();
  });

  document.getElementById('share-e2ee')?.addEventListener('change', (e) => {
    const perm = document.getElementById('share-perm');
    if (e.target.checked && perm) {
      perm.value = 'view';
      perm.disabled = true;
    } else if (perm) {
      perm.disabled = false;
    }
  });

  document.getElementById('form-share-item')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await setSetting('seenShareNotice', true);
    const copyLink = document.getElementById('share-copy-link').checked;
    const isE2ee = document.getElementById('share-e2ee').checked;
    const granteeId = document.getElementById('share-friend-select').value;
    let expiresDays = parseInt(document.getElementById('share-expiry').value, 10) || 0;
    const permission = isE2ee ? 'view' : document.getElementById('share-perm').value;

    if (copyLink && expiresDays === 0) {
      expiresDays = 7;
    }
    if (!copyLink && !granteeId) {
      showToast('Select a friend or enable Copy-link sharing');
      return;
    }

    let e2eeCiphertext = null;
    let keyFrag = '';
    if (isE2ee) {
      const enc = await encryptE2eePayload({ title: item.title || '', body: item.body || '' });
      e2eeCiphertext = enc.ciphertext;
      keyFrag = enc.keyFragment;
    }

    const payload = {
      item_type: itemType,
      item_id: item.id,
      grantee_id: copyLink ? null : granteeId,
      permission,
      is_e2ee: isE2ee,
      e2ee_ciphertext: e2eeCiphertext,
      copy_link: copyLink,
      expires_days: expiresDays,
    };

    if (!user || user.localOnly || !navigator.onLine) {
      await enqueueSocialAction('/api/shares', 'POST', payload);
      showToast('Share queued for sync');
      closeBottomSheet();
      return;
    }

    try {
      const res = await apiFetch('/api/shares', { method: 'POST', body: JSON.stringify(payload) });
      if (copyLink && res.share_url) {
        const fullUrl = keyFrag ? `${res.share_url}#k=${encodeURIComponent(keyFrag)}` : res.share_url;
        document.getElementById('share-link-output').innerHTML = `
          <input type="text" class="text-input font-mono" value="${escapeHtml(fullUrl)}" readonly>
        `;
        await navigator.clipboard?.writeText(fullUrl).catch(() => {});
        showToast('Share link created & copied');
      } else {
        showToast('Shared successfully');
        closeBottomSheet();
      }
    } catch (err) {
      showToast(err.message || 'Could not share item');
    }
  });
}

export async function renderSharedTab(container) {
  let withMe = [];
  let byMe = [];
  const user = getCurrentUser();
  if (user && !user.localOnly && navigator.onLine) {
    try {
      const [wRes, bRes] = await Promise.all([apiFetch('/api/shares/with-me'), apiFetch('/api/shares/by-me')]);
      withMe = wRes.items || [];
      byMe = bRes.items || [];
      await setSocialCache('sharedItems', { withMe, byMe });
    } catch {
      const c = await getSocialCache('sharedItems', { withMe: [], byMe: [] });
      withMe = c.data.withMe || [];
      byMe = c.data.byMe || [];
    }
  } else {
    const c = await getSocialCache('sharedItems', { withMe: [], byMe: [] });
    withMe = c.data.withMe || [];
    byMe = c.data.byMe || [];
  }

  container.innerHTML = `
    <section class="card-panel">
      <h2 style="font-size:1.05rem;margin-bottom:8px;">Shared with me (${withMe.length})</h2>
      ${withMe.length === 0 ? `
        <div class="empty-line-art" style="padding:16px;">
          ${iconSvg('share-2')}
          <p style="font-size:0.85rem;margin:0;">Items friends share with you will appear here.</p>
        </div>
      ` : withMe.map((it) => `
        <div class="setting-row shared-with-row" data-type="${escapeHtml(it.item_type)}" data-id="${escapeHtml(it.item_id)}" style="cursor:pointer;">
          <div style="min-width:0;">
            <div style="font-weight:600;">${escapeHtml(it.title || 'Untitled')}</div>
            <div class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">
              From ${escapeHtml(it.owner_display_name)} &middot; ${escapeHtml(it.item_updated_at || '')}
            </div>
          </div>
          <span class="status-chip">${escapeHtml(it.permission)}</span>
        </div>
      `).join('')}
    </section>

    <section class="card-panel">
      <h2 style="font-size:1.05rem;margin-bottom:8px;">Shared by me (${byMe.length})</h2>
      ${byMe.length === 0 ? `
        <p style="font-size:0.85rem;color:var(--text-muted);margin:0;">You have not shared any notes, checklists, or boards yet.</p>
      ` : byMe.map((g) => `
        <div class="setting-row" style="gap:8px;">
          <div style="min-width:0;flex:1;">
            <div style="font-weight:500;">${escapeHtml(g.title || 'Untitled')}</div>
            <div class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">
              ${g.is_link_share ? 'View-only link' : `${escapeHtml(g.grantee_display_name || '')} (@${escapeHtml(g.grantee_username || '')})`}
            </div>
          </div>
          ${!g.is_e2ee && !g.is_link_share ? `
            <select class="btn-secondary sel-grant-perm" data-grant="${escapeHtml(g.grant_id)}" aria-label="Permission">
              <option value="view" ${g.permission === 'view' ? 'selected' : ''}>View</option>
              <option value="comment" ${g.permission === 'comment' ? 'selected' : ''}>Comment</option>
              <option value="edit" ${g.permission === 'edit' ? 'selected' : ''}>Edit</option>
            </select>
          ` : ''}
          <button type="button" class="btn-secondary btn-revoke-grant" data-grant="${escapeHtml(g.grant_id)}" style="color:var(--danger);">Revoke</button>
        </div>
      `).join('')}
    </section>
  `;

  container.querySelectorAll('.shared-with-row').forEach((row) => {
    row.addEventListener('click', () => openSharedItemViewer(row.dataset.type, row.dataset.id));
  });

  container.querySelectorAll('.sel-grant-perm').forEach((sel) => {
    sel.addEventListener('change', async () => {
      try {
        await apiFetch(`/api/shares/${sel.dataset.grant}`, {
          method: 'PUT',
          body: JSON.stringify({ permission: sel.value }),
        });
        showToast('Permission updated');
      } catch (err) {
        showToast(err.message || 'Could not update permission');
      }
    });
  });

  container.querySelectorAll('.btn-revoke-grant').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiFetch(`/api/shares/${btn.dataset.grant}`, { method: 'DELETE' });
        showToast('Access revoked immediately');
        renderSharedTab(container);
      } catch (err) {
        showToast(err.message || 'Could not revoke');
      }
    });
  });
}

async function openSharedItemViewer(itemType, itemId) {
  try {
    const [itemRes, commRes] = await Promise.all([
      apiFetch(`/api/shares/item/${itemType}/${itemId}`),
      itemType === 'note' ? apiFetch(`/api/comments/note/${itemId}`).catch(() => ({ comments: [] })) : Promise.resolve({ comments: [] }),
    ]);
    const item = itemRes.item;
    const perm = itemRes.permission;
    const presence = itemRes.presence || [];
    const comments = commRes.comments || [];

    openBottomSheet(
      item.title || 'Shared Item',
      `
        ${presence.length > 0 ? `
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            ${presence.map((p) => `<span class="status-chip">${escapeHtml(p.display_name)} is viewing</span>`).join('')}
          </div>
        ` : ''}
        <div style="margin-bottom:12px;">
          ${perm === 'edit' ? `
            <textarea id="collab-edit-body" class="text-input" rows="5">${escapeHtml(item.body || '')}</textarea>
            <button type="button" id="btn-collab-save" class="btn-primary" style="margin-top:8px;">Save changes</button>
          ` : `
            <div style="white-space:pre-wrap;font-size:0.9rem;padding:10px;border-radius:var(--radius-md);background:var(--surface-2);">${escapeHtml(item.body || '')}</div>
          `}
        </div>
        ${itemType === 'note' ? `
          <div style="border-top:1px solid var(--border);padding-top:10px;">
            <h3 style="font-size:0.95rem;margin-bottom:8px;">Comments (${comments.length})</h3>
            <div style="display:flex;flex-direction:column;gap:6px;max-height:28dvh;overflow-y:auto;margin-bottom:8px;">
              ${comments.map((c) => `
                <div style="padding:6px 8px;border-radius:var(--radius-sm);background:var(--surface-2);margin-left:${c.parent_id ? '16px' : '0'};">
                  <div class="font-mono" style="font-size:0.7rem;color:var(--text-muted);">${escapeHtml(c.display_name)} (@${escapeHtml(c.username)})</div>
                  <div style="font-size:0.85rem;">${escapeHtml(c.body)}</div>
                </div>
              `).join('')}
            </div>
            ${perm === 'comment' || perm === 'edit' || perm === 'owner' ? `
              <form id="form-note-comment" class="task-quick-row">
                <input type="text" id="inp-note-comment" class="text-input" maxlength="500" placeholder="Add a comment..." required>
                <button type="submit" class="btn-primary task-quick-submit">Send</button>
              </form>
            ` : ''}
          </div>
        ` : ''}
      `
    );

    document.getElementById('btn-collab-save')?.addEventListener('click', async () => {
      const body = document.getElementById('collab-edit-body').value;
      try {
        await apiFetch(`/api/shares/item/${itemType}/${itemId}/collab`, {
          method: 'PUT',
          body: JSON.stringify({ body }),
        });
        showToast('Changes synced');
      } catch (err) {
        showToast(err.message || 'Sync failed');
      }
    });

    document.getElementById('form-note-comment')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = document.getElementById('inp-note-comment').value.trim();
      if (!text) return;
      try {
        await apiFetch(`/api/comments/note/${itemId}`, {
          method: 'POST',
          body: JSON.stringify({ body: text }),
        });
        showToast('Comment posted');
        openSharedItemViewer(itemType, itemId);
      } catch (err) {
        showToast(err.message || 'Could not post comment');
      }
    });
  } catch (err) {
    showToast(err.message || 'Could not open shared item');
  }
}

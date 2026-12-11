/**
 * Veilnote Painting Gallery, Publish Flow, Optimistic Heart Like, Collections, Remix & Analytics
 */

import { apiFetch, getCurrentUser } from '../../core/auth.js';
import { getSetting } from '../../core/idb.js';
import { iconSvg } from '../../ui/icons.js';
import { showToast, escapeHtml, openBottomSheet, closeBottomSheet } from '../../ui/components.js';
import { getSocialCache, setSocialCache, formatUpdatedAgo, enqueueSocialAction } from './queue.js';

let activeGalleryTab = 'friends';

export async function openPublishBoardSheet(canvas, board) {
  if (!board || board.vault_id) {
    showToast('Safe Folder boards cannot be published.');
    return;
  }
  const profile = await getSetting('localProfile', null);
  const isMinor = Boolean(profile?.is_minor_restricted);
  const previewUrl = canvas.toDataURL('image/png');

  openBottomSheet(
    'Publish to Gallery',
    `
      <div class="privacy-banner" style="margin-bottom:10px;">
        <div style="font-size:0.78rem;">
          <strong>Content Rules:</strong> Publish only your own artwork. Keep titles and descriptions respectful.
        </div>
      </div>
      <div style="text-align:center;margin-bottom:10px;">
        <img src="${previewUrl}" alt="Artwork preview" style="max-height:160px;border-radius:var(--radius-md);border:1px solid var(--border);">
      </div>
      <form id="form-publish-painting" style="display:flex;flex-direction:column;gap:10px;">
        <input type="text" id="pub-title" class="text-input" value="${escapeHtml(board.title || 'Untitled Painting')}" maxlength="120" placeholder="Painting title" required>
        <textarea id="pub-desc" class="text-input" rows="2" maxlength="500" placeholder="Short description (optional)"></textarea>
        <input type="text" id="pub-alt" class="text-input" maxlength="300" placeholder="Alt text for accessibility (auto-generated if blank)">
        <input type="text" id="pub-tags" class="text-input" placeholder="Tags comma-separated (e.g. landscape, ink)">
        <select id="pub-vis" class="text-input">
          <option value="friends">Friends only</option>
          ${isMinor ? '' : '<option value="public">Public gallery</option>'}
        </select>
        <label class="setting-row" style="cursor:pointer;"><span>Allow comments</span><input type="checkbox" id="pub-comments" checked style="width:20px;height:20px;accent-color:var(--accent);"></label>
        <label class="setting-row" style="cursor:pointer;"><span>Allow remix (copy board with credit)</span><input type="checkbox" id="pub-remix" style="width:20px;height:20px;accent-color:var(--accent);"></label>
        <label class="setting-row" style="cursor:pointer;"><span>Allow download</span><input type="checkbox" id="pub-download" style="width:20px;height:20px;accent-color:var(--accent);"></label>
        <label class="setting-row" style="cursor:pointer;"><span>Add subtle watermark</span><input type="checkbox" id="pub-watermark" checked style="width:20px;height:20px;accent-color:var(--accent);"></label>
        <label class="setting-row" style="cursor:pointer;"><span>Include stroke time-lapse</span><input type="checkbox" id="pub-timelapse" checked style="width:20px;height:20px;accent-color:var(--accent);"></label>
        <button type="submit" class="btn-primary">Publish painting</button>
      </form>
    `
  );

  document.getElementById('form-publish-painting')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      board_id: board.id,
      title: document.getElementById('pub-title').value.trim(),
      description: document.getElementById('pub-desc').value.trim(),
      alt_text: document.getElementById('pub-alt').value.trim(),
      tags: document.getElementById('pub-tags').value.split(',').map((s) => s.trim()).filter(Boolean),
      visibility: document.getElementById('pub-vis').value,
      allow_comments: document.getElementById('pub-comments').checked,
      allow_remix: document.getElementById('pub-remix').checked,
      allow_download: document.getElementById('pub-download').checked,
      watermark: document.getElementById('pub-watermark').checked,
      has_timelapse: document.getElementById('pub-timelapse').checked,
      timelapse_json: document.getElementById('pub-timelapse').checked ? JSON.stringify(board.layers || []) : null,
      image_data_url: previewUrl,
    };

    const user = getCurrentUser();
    if (!user || user.localOnly || !navigator.onLine) {
      await enqueueSocialAction('/api/paintings', 'POST', payload);
      closeBottomSheet();
      showToast('Painting queued to publish when online');
      return;
    }

    try {
      await apiFetch('/api/paintings', { method: 'POST', body: JSON.stringify(payload) });
      closeBottomSheet();
      showToast('Painting published to gallery (+15 pts)');
    } catch (err) {
      showToast(err.message || 'Could not publish painting');
    }
  });
}

export async function renderGalleryTab(container) {
  let paintings = [];
  let updatedAt = null;
  const user = getCurrentUser();

  if (user && !user.localOnly && navigator.onLine) {
    try {
      const res = await apiFetch(`/api/gallery?tab=${encodeURIComponent(activeGalleryTab)}`);
      paintings = res.paintings || [];
      updatedAt = await setSocialCache(`gallery_${activeGalleryTab}`, paintings);
    } catch {
      const c = await getSocialCache(`gallery_${activeGalleryTab}`, []);
      paintings = c.data || [];
      updatedAt = c.updatedAt;
    }
  } else {
    const c = await getSocialCache(`gallery_${activeGalleryTab}`, []);
    paintings = c.data || [];
    updatedAt = c.updatedAt;
  }

  container.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
      <span class="status-chip font-mono">${escapeHtml(formatUpdatedAgo(updatedAt))}</span>
    </div>

    <div class="social-segmented" role="tablist" aria-label="Gallery filters">
      ${[
        { id: 'friends', label: 'Friends' },
        { id: 'trending', label: 'Trending' },
        { id: 'new', label: 'New' },
        { id: 'following', label: 'Following' },
        { id: 'mine', label: 'My Paintings' },
      ].map((t) => `
        <button type="button" role="tab" class="seg-pill ${activeGalleryTab === t.id ? 'is-active' : ''}" data-gal-tab="${t.id}">
          ${t.label}
        </button>
      `).join('')}
    </div>

    ${paintings.length === 0 ? `
      <section class="card-panel empty-line-art">
        ${iconSvg('palette')}
        <h2 style="font-size:1.1rem;color:var(--text);margin-bottom:6px;">No Paintings Yet</h2>
        <p style="font-size:0.875rem;max-width:320px;margin:0 auto;">Open any non-vault Board and choose Publish to gallery to share your artwork.</p>
      </section>
    ` : `
      <div class="gallery-masonry" id="gallery-masonry">
        ${paintings.map((p, idx) => `
          <article class="gallery-card" data-pid="${escapeHtml(p.id)}" style="--stagger:${Math.min(idx, 12) * 30}ms;">
            <img src="${escapeHtml(p.image_paths?.sm || p.image_paths?.md || '')}" alt="${escapeHtml(p.alt_text || p.title)}" loading="lazy" class="gallery-thumb">
            <div class="gallery-card-meta">
              <div style="font-weight:600;font-size:0.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p.title)}</div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:4px;">
                <span class="font-mono" style="font-size:0.72rem;color:var(--text-muted);">@${escapeHtml(p.artist_username)}</span>
                <button type="button" class="heart-btn ${p.liked_by_me ? 'is-liked' : ''}" data-like-id="${escapeHtml(p.id)}" aria-label="Like painting by ${escapeHtml(p.artist_display_name)}, ${p.like_count || 0} likes">
                  ${iconSvg('heart')}
                  <span class="font-mono" style="font-size:0.75rem;">${p.like_count || 0}</span>
                </button>
              </div>
            </div>
          </article>
        `).join('')}
      </div>
    `}
  `;

  container.querySelectorAll('button[data-gal-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      activeGalleryTab = b.dataset.galTab;
      renderGalleryTab(container);
    });
  });

  container.querySelectorAll('.heart-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pid = btn.dataset.likeId;
      const p = paintings.find((x) => x.id === pid);
      if (p) toggleOptimisticLike(btn, p);
    });
  });

  container.querySelectorAll('.gallery-card').forEach((card) => {
    let lastTap = 0;
    card.addEventListener('click', () => {
      const now = Date.now();
      const pid = card.dataset.pid;
      const p = paintings.find((x) => x.id === pid);
      if (!p) return;
      if (now - lastTap < 280) {
        const btn = card.querySelector('.heart-btn');
        if (btn && !p.liked_by_me) toggleOptimisticLike(btn, p);
      } else {
        openPaintingViewer(p);
      }
      lastTap = now;
    });
  });
}

async function toggleOptimisticLike(btn, painting) {
  const nextLiked = !painting.liked_by_me;
  painting.liked_by_me = nextLiked;
  painting.like_count = Math.max(0, (painting.like_count || 0) + (nextLiked ? 1 : -1));
  btn.classList.toggle('is-liked', nextLiked);
  const countSpan = btn.querySelector('span');
  if (countSpan) countSpan.textContent = String(painting.like_count);

  const url = `/api/paintings/${painting.id}/like`;
  const method = nextLiked ? 'POST' : 'DELETE';
  const user = getCurrentUser();

  if (!user || user.localOnly || !navigator.onLine) {
    await enqueueSocialAction(url, method, {});
    return;
  }
  try {
    const res = await apiFetch(url, { method, body: '{}' });
    painting.like_count = res.like_count;
    if (countSpan) countSpan.textContent = String(res.like_count);
  } catch {
    await enqueueSocialAction(url, method, {});
  }
}

async function openPaintingViewer(p) {
  let detail = p;
  let comments = [];
  try {
    const [dRes, cRes] = await Promise.all([
      apiFetch(`/api/paintings/${p.id}`),
      p.allow_comments ? apiFetch(`/api/comments/painting/${p.id}`).catch(() => ({ comments: [] })) : Promise.resolve({ comments: [] }),
    ]);
    detail = dRes.painting || p;
    comments = cRes.comments || [];
  } catch {
    // Use cached card data
  }

  const user = getCurrentUser();
  const isOwner = user && user.id === detail.user_id;

  openBottomSheet(
    detail.title,
    `
      <div style="display:flex;flex-direction:column;gap:10px;">
        <img src="${escapeHtml(detail.image_paths?.lg || detail.image_paths?.md || detail.image_paths?.sm || '')}" alt="${escapeHtml(detail.alt_text || detail.title)}" style="width:100%;max-height:46dvh;object-fit:contain;border-radius:var(--radius-md);background:var(--surface-2);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <div>
            <div style="font-weight:600;">${escapeHtml(detail.artist_display_name)}</div>
            <div class="font-mono" style="font-size:0.75rem;color:var(--text-muted);">@${escapeHtml(detail.artist_username)} &middot; ${detail.view_count || 0} views</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${!isOwner ? `<button type="button" id="pv-follow" class="btn-secondary">Follow</button>` : ''}
            <button type="button" id="pv-save" class="btn-secondary">Save</button>
            ${detail.allow_download ? `<a href="${escapeHtml(detail.image_paths?.lg || '')}" download class="btn-secondary" style="text-decoration:none;">Download</a>` : ''}
            ${isOwner ? `<button type="button" id="pv-analytics" class="btn-secondary">Analytics</button>` : ''}
            <button type="button" id="pv-report" class="btn-secondary" aria-label="Report painting">${iconSvg('flag')}</button>
          </div>
        </div>
        ${detail.description ? `<p style="margin:0;font-size:0.875rem;">${escapeHtml(detail.description)}</p>` : ''}
        ${detail.allow_comments ? `
          <div style="border-top:1px solid var(--border);padding-top:10px;">
            <h3 style="font-size:0.95rem;margin-bottom:6px;">Comments (${comments.length})</h3>
            <div style="max-height:24dvh;overflow-y:auto;display:flex;flex-direction:column;gap:6px;margin-bottom:8px;">
              ${comments.map((c) => `
                <div style="padding:6px 8px;border-radius:var(--radius-sm);background:var(--surface-2);">
                  <div class="font-mono" style="font-size:0.7rem;color:var(--text-muted);">@${escapeHtml(c.username)}</div>
                  <div style="font-size:0.85rem;">${escapeHtml(c.body)}</div>
                </div>
              `).join('')}
            </div>
            <form id="form-paint-comment" class="task-quick-row">
              <input type="text" id="inp-paint-comment" class="text-input" maxlength="500" placeholder="Add a comment..." required>
              <button type="submit" class="btn-primary task-quick-submit">Post</button>
            </form>
          </div>
        ` : ''}
      </div>
    `
  );

  document.getElementById('pv-follow')?.addEventListener('click', async () => {
    await apiFetch(`/api/follows/${detail.user_id}`, { method: 'POST', body: '{}' });
    showToast(`Following @${detail.artist_username}`);
  });
  document.getElementById('pv-save')?.addEventListener('click', async () => {
    await apiFetch(`/api/paintings/${detail.id}/save`, { method: 'POST', body: JSON.stringify({ collection_name: 'Saved' }) });
    showToast('Saved to collection');
  });
  document.getElementById('pv-analytics')?.addEventListener('click', async () => {
    const res = await apiFetch(`/api/paintings/${detail.id}/analytics`);
    const t = res.totals;
    showToast(`Views: ${t.view_count}, Likes: ${t.like_count}, Saves: ${t.save_count}`);
  });
  document.getElementById('pv-report')?.addEventListener('click', async () => {
    const { openReportModal } = await import('./admin.js');
    openReportModal('painting', detail.id, () => closeBottomSheet());
  });
  document.getElementById('form-paint-comment')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = document.getElementById('inp-paint-comment').value.trim();
    if (!text) return;
    try {
      await apiFetch(`/api/comments/painting/${detail.id}`, { method: 'POST', body: JSON.stringify({ body: text }) });
      showToast('Comment posted');
      openPaintingViewer(detail);
    } catch (err) {
      showToast(err.message || 'Could not post comment');
    }
  });
}

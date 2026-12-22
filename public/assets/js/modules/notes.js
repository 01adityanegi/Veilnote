/**
 * Veilnote Notes Home Screen (Masonry, Fuzzy Search, Multi-Select, Trash/Archive)
 */

import { idbGetAll, idbPut, idbDelete, guardedDeleteUserRecord, belongsToUserNamespace, getSetting, uuid } from '../core/idb.js';
import { apiFetch, getCurrentUser, isSessionExpired } from '../core/auth.js';
import { isIosSafariBrowser } from '../core/offline.js';
import { enqueueChange } from '../core/sync.js';
import { isVaultUnlocked, getUnlockedVaultNotes, lockVault, getActiveVaultInfo } from '../core/vault.js';
import { iconSvg } from '../ui/icons.js';
import { showToast, emptyStateHtml, escapeHtml } from '../ui/components.js';
import { htmlToPlainText } from './clipboard.js';
import { semanticScore } from './ai.js';
import { openNoteEditor } from './editor.js';
import { getSocialOverview } from './social.js';
import { staggerChildren } from '../motion/lists.js';
import { animateVaultReveal } from '../motion/features.js';

let activeFilter = 'all'; // 'all' | 'archived' | 'trash' | 'tag:<name>'
let searchQuery = '';
const selectedIds = new Set();

export function setNotesSearchQuery(q) {
  searchQuery = (q || '').trim();
}

export async function recoverUnsavedDrafts() {
  const drafts = await idbGetAll('drafts').catch(() => []);
  if (drafts.length === 0) return 0;

  let recovered = 0;
  const user = getCurrentUser();
  for (const d of drafts) {
    if (!d || !d.id || d.vault_id) continue;
    const existing = (await idbGetAll('notes')).find((n) => n.id === d.id);
    const now = new Date().toISOString();
    const note = existing
      ? {
          ...existing,
          title: d.title || existing.title,
          body: d.body || existing.body,
          tags: Array.isArray(d.tags) ? d.tags : existing.tags,
          updated_at: d.updated_at || now,
          version: (existing.version || 1) + 1,
        }
      : {
          id: d.id,
          vault_id: null,
          owner_user_id: user?.id || null,
          title: d.title || '',
          body: d.body || '',
          tags: Array.isArray(d.tags) ? d.tags : [],
          pinned: 0,
          color: '',
          archived: 0,
          created_at: d.updated_at || now,
          updated_at: d.updated_at || now,
          deleted_at: null,
          version: 1,
        };
    await idbPut('notes', note);
    await enqueueChange('note', note.id, existing ? 'update' : 'create', note);
    await idbDelete('drafts', d.id).catch(() => {});
    recovered++;
  }
  if (recovered > 0) {
    showToast('Restored your unsaved note');
  }
  return recovered;
}

export async function ensureInitialLocalNotes() {
  const existing = await idbGetAll('notes');
  if (existing.length > 0) return;

  // Never seed starter notes if a previous user session existed or user is signed in
  const lastAuthUser = await getSetting('lastAuthUser', null);
  const user = getCurrentUser();

  // Try fetching from server if authenticated, else seed calm local starter notes only on first-ever launch
  if (user && navigator.onLine) {
    try {
      const res = await apiFetch('/api/notes');
      if (Array.isArray(res.notes) && res.notes.length > 0) {
        for (const n of res.notes) await idbPut('notes', n);
        return;
      }
    } catch {
      // Never overwrite with starter notes when authenticated
    }
    return;
  }

  if (lastAuthUser && lastAuthUser.id) {
    return;
  }

  const now = new Date().toISOString();
  const starters = [
    {
      id: uuid(),
      vault_id: null,
      title: 'Morning Pages & Reading List',
      body: '<p>Quiet twenty minutes before checking messages. Keep the focus on deep work and slow reading.</p><ul><li>The Design of Everyday Things — Chapter 4</li><li>Designing Data-Intensive Applications — Replication notes</li><li>Walk without headphones at 5:30 PM</li></ul>',
      tags: ['journal', 'reading'],
      pinned: 1,
      color: 'sage',
      archived: 0,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
    {
      id: uuid(),
      vault_id: null,
      title: 'Weekend Groceries',
      body: '<p>Local market list for Saturday morning.</p><div class="vn-checklist-item" data-done="true"><input type="checkbox" checked><span class="vn-check-text">Sourdough loaf from corner bakery</span></div><div class="vn-checklist-item" data-done="false"><input type="checkbox"><span class="vn-check-text">Fresh basil, tomatoes, and olive oil</span></div><div class="vn-checklist-item" data-done="false"><input type="checkbox"><span class="vn-check-text">Whole bean coffee (light roast)</span></div>',
      tags: ['errands'],
      pinned: 0,
      color: 'amber',
      archived: 0,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
    {
      id: uuid(),
      vault_id: null,
      title: 'Studio Desk Setup Notes',
      body: '<p>Measure desk depth before ordering the monitor arm. Keep cables routed behind the birch tray.</p><blockquote>Simplicity is about subtracting the obvious and adding the meaningful.</blockquote>',
      tags: ['workspace'],
      pinned: 0,
      color: 'mist',
      archived: 0,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
  ];
  for (const s of starters) await idbPut('notes', s);
}

export async function renderNotesScreen(container) {
  await recoverUnsavedDrafts();
  await ensureInitialLocalNotes();
  const vaultOpen = isVaultUnlocked();
  const activeUid = getCurrentUser()?.id || null;
  const allNotes = vaultOpen
    ? getUnlockedVaultNotes()
    : (await idbGetAll('notes')).filter((n) => !n.vault_id && belongsToUserNamespace(n, activeUid));

  // Collect tags from non-deleted notes
  const tagSet = new Set();
  for (const n of allNotes) {
    if (!n.deleted_at) {
      for (const t of n.tags || []) tagSet.add(t);
    }
  }

  let filtered = [];
  if (activeFilter === 'shared') {
    const social = await getSocialOverview();
    filtered = (social.shared_notes || []).map((s) => ({
      ...s,
      pinned: 0,
      archived: 0,
      deleted_at: null,
      shared_owner: s.owner_email,
    }));
  } else {
    filtered = allNotes.filter((n) => {
      if (activeFilter === 'trash') return Boolean(n.deleted_at);
      if (n.deleted_at) return false;
      if (activeFilter === 'archived') return Boolean(n.archived);
      if (n.archived) return false;
      if (activeFilter.startsWith('tag:')) {
        const tag = activeFilter.slice(4);
        return (n.tags || []).includes(tag);
      }
      return true;
    });
  }

  if (!vaultOpen && searchQuery) {
    filtered = filtered.filter((n) => fuzzyMatchNote(n, searchQuery));
  }

  filtered.sort((a, b) => {
    if (b.pinned !== a.pinned) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });

  const chipsHtml = `
    <div class="filter-row" role="tablist" aria-label="Note filters">
      <button type="button" class="chip ${activeFilter === 'all' ? 'is-active' : ''}" data-filter="all">All</button>
      ${[...tagSet].map((t) => `<button type="button" class="chip ${activeFilter === `tag:${t}` ? 'is-active' : ''}" data-filter="tag:${escapeHtml(t)}">#${escapeHtml(t)}</button>`).join('')}
      <button type="button" class="chip ${activeFilter === 'shared' ? 'is-active' : ''}" data-filter="shared">Shared</button>
      <button type="button" class="chip ${activeFilter === 'archived' ? 'is-active' : ''}" data-filter="archived">Archive</button>
      <button type="button" class="chip ${activeFilter === 'trash' ? 'is-active' : ''}" data-filter="trash">Recently removed</button>
    </div>
  `;

  let bodyHtml = '';
  if (filtered.length === 0) {
    bodyHtml = searchQuery
      ? emptyStateHtml('No matching notes', 'Try a different word or clear your search.')
      : emptyStateHtml('Quiet page', 'Tap + to start a new note.');
  } else {
    bodyHtml = `<div class="notes-masonry">${filtered.map(renderNoteCard).join('')}</div>`;
  }

  const sessionBannerHtml = isSessionExpired()
    ? `<div class="card-panel" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;margin-bottom:12px;border-color:var(--accent-warm);">
         <span style="font-size:0.85rem;">Sign in again to sync your notes. Your local notes remain safe on this device.</span>
         <button type="button" id="btn-reauth-banner" class="btn-secondary" style="min-height:34px;padding:4px 12px;font-size:0.78rem;">Sign in</button>
       </div>`
    : '';

  const iosBannerHtml = isIosSafariBrowser()
    ? `<div class="card-panel" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;margin-bottom:12px;">
         <span style="font-size:0.82rem;color:var(--text-muted);">Add Veilnote to your Home Screen to protect local notes from Safari's 7-day cleanup. Synced notes are also safe on the server.</span>
       </div>`
    : '';

  const vaultBannerHtml = vaultOpen
    ? `<div class="card-panel" style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;margin-bottom:12px;border-color:var(--accent-warm);">
         <span style="font-size:0.85rem;font-weight:600;color:var(--accent-warm);">Safe Folder: ${escapeHtml(getActiveVaultInfo()?.name || 'Private')}</span>
         <button type="button" id="btn-lock-vault" class="btn-secondary" style="min-height:34px;padding:4px 12px;font-size:0.75rem;">Lock</button>
       </div>`
    : '';

  const recoveryNoticeHtml = !vaultOpen && activeFilter === 'all' && (await getSetting('recoveryNoticePending', false))
    ? `<div class="card-panel" id="recovery-notice-banner" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;margin-bottom:12px;border-color:var(--success);">
         <span style="font-size:0.84rem;">Your notes were restored from backup on this device. Check Recently removed or Settings &gt; Backup &amp; Recovery if anything is still missing.</span>
         <button type="button" id="btn-dismiss-recovery-notice" class="btn-secondary" style="min-height:32px;padding:4px 10px;font-size:0.78rem;">Got it</button>
       </div>`
    : '';

  const trashRestoreBar = activeFilter === 'trash' && filtered.length > 0
    ? `<div style="display:flex;justify-content:flex-end;margin-bottom:10px;">
         <button type="button" id="btn-restore-all-trash" class="btn-secondary" style="min-height:34px;padding:4px 12px;font-size:0.8rem;">Restore all</button>
       </div>`
    : '';

  container.innerHTML = recoveryNoticeHtml + sessionBannerHtml + iosBannerHtml + vaultBannerHtml + chipsHtml + trashRestoreBar + bodyHtml;

  document.getElementById('btn-dismiss-recovery-notice')?.addEventListener('click', async () => {
    const { setSetting } = await import('../core/idb.js');
    await setSetting('recoveryNoticePending', false);
    document.getElementById('recovery-notice-banner')?.remove();
  });

  document.getElementById('btn-restore-all-trash')?.addEventListener('click', async () => {
    const { createPreUpgradeSnapshot } = await import('../core/idb.js');
    await createPreUpgradeSnapshot('pre-restore-all-trash').catch(() => {});
    for (const n of filtered) {
      n.deleted_at = null;
      n.version = (n.version || 1) + 1;
      n.updated_at = new Date().toISOString();
      await idbPut('notes', n);
      await enqueueChange('note', n.id, 'update', n);
    }
    showToast(`Restored ${filtered.length} note(s)`);
    renderNotesScreen(container);
  });

  document.getElementById('btn-reauth-banner')?.addEventListener('click', () => {
    document.getElementById('btn-header-settings')?.click();
  });

  document.getElementById('btn-lock-vault')?.addEventListener('click', () => {
    lockVault('manual');
    showToast('Safe Folder locked');
  });

  // Filter clicks
  container.querySelector('.filter-row')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-filter]');
    if (!btn) return;
    activeFilter = btn.dataset.filter;
    renderNotesScreen(container);
  });

  // Card tap & long-press multi-select
  const grid = container.querySelector('.notes-masonry');
  if (grid) {
    // Apply solid custom hex label colors with automatic contrast text
    grid.querySelectorAll('.note-card[data-color^="#"]').forEach((card) => {
      const hex = card.dataset.color;
      card.style.backgroundColor = hex;
      card.style.borderColor = hex;
      const r = parseInt(hex.slice(1, 3), 16) || 0;
      const g = parseInt(hex.slice(3, 5), 16) || 0;
      const b = parseInt(hex.slice(5, 7), 16) || 0;
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const fg = lum > 0.62 ? '#111827' : '#FFFFFF';
      const muted = lum > 0.62 ? 'rgba(17, 24, 39, 0.72)' : 'rgba(255, 255, 255, 0.84)';
      card.style.color = fg;
      card.querySelectorAll('.note-card-excerpt, .note-card-meta').forEach((el) => {
        el.style.color = muted;
      });
    });
    staggerChildren(grid, '.note-card');
    if (isVaultUnlocked()) {
      animateVaultReveal(grid, true);
    }
    let pressTimer = null;
    let longPressed = false;

    grid.addEventListener('pointerdown', (e) => {
      const card = e.target.closest('.note-card');
      if (!card) return;
      longPressed = false;
      pressTimer = setTimeout(() => {
        longPressed = true;
        toggleSelect(card.dataset.id, container);
      }, 420);
    });

    const cancelPress = () => clearTimeout(pressTimer);
    grid.addEventListener('pointerup', cancelPress);
    grid.addEventListener('pointermove', cancelPress);
    grid.addEventListener('pointercancel', cancelPress);

    grid.addEventListener('click', (e) => {
      if (longPressed) return;
      const card = e.target.closest('.note-card');
      if (!card) return;
      const id = card.dataset.id;

      if (selectedIds.size > 0) {
        toggleSelect(id, container);
        return;
      }

      const note = allNotes.find((n) => n.id === id);
      if (!note) return;

      if (note.deleted_at) {
        note.deleted_at = null;
        note.version = (note.version || 1) + 1;
        note.updated_at = new Date().toISOString();
        idbPut('notes', note)
          .then(() => enqueueChange('note', note.id, 'update', note))
          .then(() => {
            showToast('Restored from trash');
            renderNotesScreen(container);
          });
        return;
      }

      openNoteEditor(note, () => renderNotesScreen(container));
    });
  }

  bindSelectionBar(container, allNotes);
}

function countChecklistProgress(html) {
  if (!html || !html.includes('vn-checklist-item')) return null;
  const total = (html.match(/class="vn-checklist-item"/g) || []).length;
  if (total === 0) return null;
  const done = (html.match(/data-done="true"/g) || []).length;
  return { total, done };
}

function renderNoteCard(n) {
  const plain = htmlToPlainText(n.body || '');
  const progress = countChecklistProgress(n.body || '');
  const selected = selectedIds.has(n.id);
  const colorAttr = n.color ? `data-color="${escapeHtml(n.color)}"` : '';
  const tagsHtml = (n.tags || []).length
    ? `<div class="note-card-tags">${n.tags.map((t) => `<span class="note-tag">#${escapeHtml(t)}</span>`).join('')}</div>`
    : '';
  const progressHtml = progress
    ? `<div style="margin-top:8px;">
         <div style="font-size:0.6875rem;color:var(--text-muted);margin-bottom:4px;">${progress.done} of ${progress.total} done</div>
         <div style="height:4px;border-radius:2px;background:var(--surface-2);overflow:hidden;">
           <div style="height:100%;width:${Math.round((progress.done / progress.total) * 100)}%;background:var(--success);"></div>
         </div>
       </div>`
    : '';

  const coverHtml = n.cover_image
    ? `<img class="note-card-cover" src="${escapeHtml(n.cover_image)}" alt="" loading="lazy">`
    : '';

  return `
    <article class="note-card ${selected ? 'is-selected' : ''} ${n.vault_id ? 'is-vault-card' : ''}" data-id="${escapeHtml(n.id)}" ${colorAttr} tabindex="0" role="button" aria-label="${escapeHtml(n.title || 'Untitled note')}">
      ${tagsHtml}
      <div class="note-card-header">
        <h3 class="note-card-title">${escapeHtml(n.title || 'Untitled')}</h3>
        ${n.pinned ? `<span class="note-pin-mark" aria-label="Pinned">${iconSvg('pin')}</span>` : ''}
      </div>
      ${coverHtml}
      ${plain ? `<div class="note-card-excerpt">${escapeHtml(plain)}</div>` : ''}
      ${progressHtml}
      <div class="note-card-meta">
        <span>${n.deleted_at ? 'Tap to restore' : formatShortDate(n.updated_at)}</span>
        <span class="note-edit-badge" aria-hidden="true">${iconSvg('pen-tool')}</span>
      </div>
    </article>
  `;
}

function toggleSelect(id, container) {
  if (selectedIds.has(id)) selectedIds.delete(id);
  else selectedIds.add(id);
  updateSelectionBarUI();
  const card = container.querySelector(`.note-card[data-id="${id}"]`);
  card?.classList.toggle('is-selected', selectedIds.has(id));
}

function updateSelectionBarUI() {
  const bar = document.getElementById('selection-bar');
  const countEl = document.getElementById('sel-count');
  if (!bar || !countEl) return;
  if (selectedIds.size > 0) {
    bar.classList.remove('hidden');
    countEl.textContent = `${selectedIds.size} selected`;
  } else {
    bar.classList.add('hidden');
  }
}

function bindSelectionBar(container, allNotes) {
  const clearSel = () => {
    selectedIds.clear();
    updateSelectionBarUI();
    renderNotesScreen(container);
  };

  document.getElementById('sel-cancel').onclick = clearSel;

  document.getElementById('sel-pin').onclick = async () => {
    for (const id of selectedIds) {
      const n = allNotes.find((x) => x.id === id);
      if (n) {
        n.pinned = n.pinned ? 0 : 1;
        n.updated_at = new Date().toISOString();
        await idbPut('notes', n);
      }
    }
    showToast('Updated pin state');
    clearSel();
  };

  document.getElementById('sel-copy').onclick = async () => {
    for (const id of selectedIds) {
      const n = allNotes.find((x) => x.id === id);
      if (n) {
        const now = new Date().toISOString();
        await idbPut('notes', {
          ...n,
          id: uuid(),
          title: n.title ? `${n.title} (Copy)` : 'Untitled (Copy)',
          pinned: 0,
          created_at: now,
          updated_at: now,
          version: 1,
        });
      }
    }
    showToast('Duplicated selected notes');
    clearSel();
  };

  document.getElementById('sel-merge').onclick = async () => {
    const picked = [...selectedIds].map((id) => allNotes.find((x) => x.id === id)).filter(Boolean);
    if (picked.length < 2) {
      showToast('Select at least 2 notes to merge');
      return;
    }
    const now = new Date().toISOString();
    const mergedTitle = picked.map((p) => p.title || 'Untitled').join(' + ');
    const mergedBody = picked.map((p) => `<h3>${escapeHtml(p.title || 'Untitled')}</h3>${p.body || ''}`).join('<hr>');
    const mergedTags = [...new Set(picked.flatMap((p) => p.tags || []))];
    await idbPut('notes', {
      id: uuid(),
      vault_id: null,
      title: mergedTitle,
      body: mergedBody,
      tags: mergedTags,
      pinned: 0,
      color: picked[0].color || '',
      archived: 0,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    });
    showToast(`Merged ${picked.length} notes`);
    clearSel();
  };

  document.getElementById('sel-archive').onclick = async () => {
    for (const id of selectedIds) {
      const n = allNotes.find((x) => x.id === id);
      if (n) {
        n.archived = n.archived ? 0 : 1;
        n.updated_at = new Date().toISOString();
        await idbPut('notes', n);
      }
    }
    showToast('Updated archive');
    clearSel();
  };

  document.getElementById('sel-delete').onclick = async () => {
    const ids = [...selectedIds];
    for (const id of ids) {
      const n = allNotes.find((x) => x.id === id);
      if (n) {
        if (n.deleted_at) {
          await guardedDeleteUserRecord('notes', n.id, { confirmed: true, reason: 'trash-permanent-delete' });
          await enqueueChange('note', n.id, 'delete', n);
        } else {
          n.deleted_at = new Date().toISOString();
          n.pinned = 0;
          n.version = (n.version || 1) + 1;
          n.updated_at = n.deleted_at;
          await idbPut('notes', n);
          await enqueueChange('note', n.id, 'update', n);
        }
      }
    }
    showToast(`Moved ${ids.length} note(s) to trash`);
    clearSel();
  };
}

function fuzzyMatchNote(note, query) {
  const q = query.toLowerCase();
  const plain = `${note.title || ''} ${htmlToPlainText(note.body || '')} ${(note.tags || []).join(' ')}`;
  const hay = plain.toLowerCase();
  if (hay.includes(q)) return true;
  if (semanticScore(query, plain) >= 0.25) return true;
  // Subsequence fuzzy match for short typos/abbreviations
  let qi = 0;
  for (let i = 0; i < hay.length && qi < q.length; i++) {
    if (hay[i] === q[qi]) qi++;
  }
  return qi === q.length;
}

function formatShortDate(iso) {
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(iso));
  } catch {
    return '';
  }
}

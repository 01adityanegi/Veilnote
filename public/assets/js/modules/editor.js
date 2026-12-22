/**
 * Veilnote Custom Rich Text Editor
 */

import { idbPut, idbGet, idbDelete, getSetting, setSetting, uuid } from '../core/idb.js';
import { requestPersistentStorage } from '../core/offline.js';
import { getCurrentUser } from '../core/auth.js';
import { enqueueChange } from '../core/sync.js';
import { saveVaultNote, moveNoteToVault, moveNoteToActiveVault, isVaultUnlocked, listVaultRecords, createVault } from '../core/vault.js';
import { attachEdgeSwipeBack } from '../motion/nav.js';
import { openReminderSheet } from './reminders.js';
import { mountVoiceFlowPill, hideVoiceFlowPill, startFlowListening, stopFlowListening, isFlowListening } from './voice_flow.js';
import { getRandomCover } from './media.js';
import { shareNoteWithFriend, awardPoints } from './social.js';
import {
  suggestTitle,
  summarizeText,
  suggestTags,
  rewriteText,
  extractActionItems,
  startVoiceDictation,
  isAiFeatureEnabled,
} from './ai.js';
import { iconSvg } from '../ui/icons.js';
import { showToast, openBottomSheet, closeBottomSheet, escapeHtml } from '../ui/components.js';
import {
  sanitizeHtml,
  compressImageFile,
  writeClipboardText,
  writeClipboardRich,
  readClipboardText,
  htmlToPlainText,
  htmlToMarkdown,
  attachSelectionToolbar,
} from './clipboard.js';

const LABEL_COLORS = [
  { id: '', label: 'Default', swatch: 'var(--surface)' },
  { id: 'pure-dark', label: 'Pure Dark', swatch: '#07090C' },
  { id: 'pure-red', label: 'Pure Red', swatch: '#D92D20' },
  { id: 'sage', label: 'Sage', swatch: '#4CC38A' },
  { id: 'mint', label: 'Mint', swatch: '#6EE7B7' },
  { id: 'teal', label: 'Teal', swatch: '#38BDB8' },
  { id: 'mist', label: 'Mist', swatch: '#7C8CFF' },
  { id: 'indigo', label: 'Indigo', swatch: '#6366F1' },
  { id: 'lavender', label: 'Lavender', swatch: '#B48EEB' },
  { id: 'rose', label: 'Rose', swatch: '#EB8094' },
  { id: 'coral', label: 'Coral', swatch: '#FF7F6B' },
  { id: 'amber', label: 'Amber', swatch: '#E6B87A' },
  { id: 'butter', label: 'Butter', swatch: '#F5D061' },
  { id: 'clay', label: 'Clay', swatch: '#CD9173' },
  { id: 'slate', label: 'Slate', swatch: '#8A96A6' },
];

export async function openNoteEditor(noteOrNull, onSavedOrClosed) {
  const overlay = document.getElementById('editor-view');
  if (!overlay) return;

  const isNew = !noteOrNull;
  const nowIso = new Date().toISOString();
  const note = noteOrNull
    ? { ...noteOrNull, tags: [...(noteOrNull.tags || [])] }
    : {
        id: uuid(),
        vault_id: null,
        title: '',
        body: '',
        tags: [],
        pinned: 0,
        color: '',
        archived: 0,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
        version: 1,
      };

  const undoStack = [note.body || ''];
  const redoStack = [];
  let saveTimer = null;
  let draftTimer = null;
  let retryTimer = null;
  let isPersisting = false;
  let detachToolbar = () => {};

  overlay.innerHTML = `
    <div class="editor-topbar">
      <button type="button" id="ed-back" aria-label="Back to notes">${iconSvg('arrow-left')}</button>
      <div class="editor-topbar-actions">
        <span class="save-indicator" id="ed-save-state">Saved</span>
        <button type="button" id="ed-undo" aria-label="Undo">${iconSvg('undo-2')}</button>
        <button type="button" id="ed-redo" aria-label="Redo">${iconSvg('redo-2')}</button>
        <button type="button" id="ed-voice" aria-label="Voice dictation">${iconSvg('mic')}</button>
        <button type="button" id="ed-ai" aria-label="AI tools">${iconSvg('sparkles')}</button>
        <button type="button" id="ed-pin" aria-label="Pin note" style="color:${note.pinned ? 'var(--accent-warm)' : 'var(--text-muted)'}">
          ${iconSvg(note.pinned ? 'pin' : 'pin-off')}
        </button>
        <button type="button" id="ed-menu" aria-label="Note options">${iconSvg('more-vertical')}</button>
      </div>
    </div>

    <div class="editor-scroll">
      <input type="text" id="ed-title" class="editor-title" placeholder="Title" value="${escapeHtml(note.title || '')}" aria-label="Note title">
      <div class="editor-tags-row" id="ed-tags-row">
        ${renderTagChips(note.tags)}
        <input type="text" id="ed-tag-input" class="editor-tag-input" placeholder="+ Add tag" aria-label="Add tag">
      </div>
      <div id="ed-surface" class="editor-surface" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Note content" data-placeholder="Write openly..."></div>
    </div>

    <div class="editor-toolbar" id="ed-toolbar" role="toolbar" aria-label="Formatting">
      <button type="button" data-fmt="bold" aria-label="Bold">${iconSvg('bold')}</button>
      <button type="button" data-fmt="italic" aria-label="Italic">${iconSvg('italic')}</button>
      <button type="button" data-fmt="underline" aria-label="Underline">${iconSvg('underline')}</button>
      <button type="button" data-fmt="strikeThrough" aria-label="Strikethrough">${iconSvg('strikethrough')}</button>
      <button type="button" data-fmt="h2" aria-label="Heading">${iconSvg('heading-2')}</button>
      <button type="button" data-fmt="insertUnorderedList" aria-label="Bullet list">${iconSvg('list')}</button>
      <button type="button" data-fmt="insertOrderedList" aria-label="Numbered list">${iconSvg('list-ordered')}</button>
      <button type="button" data-fmt="checklist" aria-label="Checklist">${iconSvg('list-todo')}</button>
      <button type="button" data-fmt="blockquote" aria-label="Quote">${iconSvg('quote')}</button>
      <button type="button" data-fmt="code" aria-label="Inline code">${iconSvg('code')}</button>
      <button type="button" data-fmt="pre" aria-label="Code block">Pre</button>
      <button type="button" data-fmt="link" aria-label="Insert link">${iconSvg('link')}</button>
      <button type="button" data-fmt="hr" aria-label="Divider">${iconSvg('minus')}</button>
      <button type="button" data-fmt="image" aria-label="Insert image">${iconSvg('image')}</button>
      <button type="button" data-fmt="voice" aria-label="Voice dictation">${iconSvg('mic')}</button>
    </div>
    <input type="file" id="ed-img-input" accept="image/*" class="hidden">
  `;

  overlay.classList.remove('hidden');
  if (!isNew && note.id && !note.vault_id) {
    setSetting('lastNoteId', note.id).catch(() => {});
    try { localStorage.setItem('veilnote_ui_lastNoteId', JSON.stringify(note.id)); } catch {}
  }

  const titleEl = document.getElementById('ed-title');
  const surfaceEl = document.getElementById('ed-surface');
  const saveEl = document.getElementById('ed-save-state');
  const tagsRow = document.getElementById('ed-tags-row');
  const tagInput = document.getElementById('ed-tag-input');
  const toolbarEl = document.getElementById('ed-toolbar');
  const imgInput = document.getElementById('ed-img-input');

  surfaceEl.innerHTML = sanitizeHtml(note.body || '');

  const pushUndo = () => {
    const html = surfaceEl.innerHTML;
    if (undoStack[undoStack.length - 1] !== html) {
      undoStack.push(html);
      redoStack.length = 0;
    }
  };

  const commitPendingTag = () => {
    const raw = (tagInput.value || '').trim().toLowerCase().replace(/[^a-z0-9 _-]/g, '').replace(/\s+/g, '-');
    if (raw && !note.tags.includes(raw)) {
      note.tags.push(raw);
      refreshTags();
    }
    tagInput.value = '';
  };

  const saveDraftBuffer = async () => {
    try {
      const title = titleEl.value.trim();
      const body = sanitizeHtml(surfaceEl.innerHTML);
      if (!title && !htmlToPlainText(body) && !surfaceEl.querySelector('img')) return;
      await idbPut('drafts', {
        id: note.id,
        vault_id: note.vault_id || null,
        title,
        body,
        tags: [...(note.tags || [])],
        updated_at: new Date().toISOString(),
      });
    } catch {
      // Keep in memory if IDB draft write fails
    }
  };

  const persistNote = async () => {
    if (isPersisting) return;
    isPersisting = true;
    clearTimeout(retryTimer);
    try {
      commitPendingTag();
      note.title = titleEl.value.trim();
      note.body = sanitizeHtml(surfaceEl.innerHTML);
      note.updated_at = new Date().toISOString();

      const hasContent = Boolean(note.title || htmlToPlainText(note.body) || surfaceEl.querySelector('img') || note.tags.length > 0);
      if (isNew && !hasContent) {
        return;
      }

      saveEl.textContent = 'Saving...';
      const existing = await idbGet('notes', note.id);
      if (existing && !isNew) {
        note.version = (existing.version || 1) + 1;
      }
      const user = getCurrentUser();
      if (user?.id && !note.owner_user_id) {
        note.owner_user_id = user.id;
      }
      if (note.vault_id) {
        await saveVaultNote(note);
      } else {
        await idbPut('notes', note);
        await enqueueChange('note', note.id, existing ? 'update' : 'create', note);
        if (!existing) {
          await awardPoints(10);
          requestPersistentStorage().catch(() => {});
        }
      }
      await idbDelete('drafts', note.id).catch(() => {});
      if (!note.vault_id) {
        setSetting('lastNoteId', note.id).catch(() => {});
        try { localStorage.setItem('veilnote_ui_lastNoteId', JSON.stringify(note.id)); } catch {}
      }
      saveEl.textContent = navigator.onLine && user && !user.localOnly
        ? 'Saved and backed up'
        : 'Saved on this device';
    } catch {
      saveEl.textContent = 'Could not save, retrying';
      await saveDraftBuffer();
      retryTimer = setTimeout(() => {
        persistNote();
      }, 1500);
    } finally {
      isPersisting = false;
    }
  };

  const scheduleSave = () => {
    saveEl.textContent = 'Editing';
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      saveDraftBuffer();
    }, 300);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      pushUndo();
      persistNote();
    }, 450);
  };

  const applyFormat = (cmd) => {
    surfaceEl.focus();
    pushUndo();
    if (cmd === 'h2') {
      document.execCommand('formatBlock', false, 'h2');
    } else if (cmd === 'blockquote') {
      document.execCommand('formatBlock', false, 'blockquote');
    } else if (cmd === 'pre') {
      document.execCommand('formatBlock', false, 'pre');
    } else if (cmd === 'code') {
      const sel = window.getSelection();
      const text = sel ? sel.toString() : '';
      document.execCommand('insertHTML', false, `<code>${escapeHtml(text || 'code')}</code>`);
    } else if (cmd === 'hr') {
      document.execCommand('insertHorizontalRule');
    } else if (cmd === 'link') {
      const url = prompt('Enter URL (https://...)');
      if (url && /^https?:\/\//i.test(url.trim())) {
        document.execCommand('createLink', false, url.trim());
      }
    } else if (cmd === 'checklist') {
      insertChecklistItem('', false);
    } else if (cmd === 'image') {
      imgInput.click();
      return;
    } else {
      document.execCommand(cmd, false, null);
    }
    scheduleSave();
  };

  function insertChecklistItem(text = '', done = false) {
    const html = `<div class="vn-checklist-item" data-done="${done ? 'true' : 'false'}"><input type="checkbox" ${done ? 'checked' : ''}><span class="vn-check-text">${escapeHtml(text) || 'To-do item'}</span></div><div><br></div>`;
    document.execCommand('insertHTML', false, html);
  }

  // Checklist checkbox toggle inside editor
  surfaceEl.addEventListener('change', (e) => {
    if (e.target.matches('.vn-checklist-item input[type="checkbox"]')) {
      const item = e.target.closest('.vn-checklist-item');
      if (item) {
        item.setAttribute('data-done', e.target.checked ? 'true' : 'false');
        scheduleSave();
      }
    }
  });

  const toggleVoiceDictation = () => {
    if (isFlowListening()) {
      stopFlowListening();
    } else {
      startFlowListening();
    }
  };

  document.getElementById('ed-voice')?.addEventListener('click', toggleVoiceDictation);

  mountVoiceFlowPill({
    getTarget: () => surfaceEl,
    onInsert: (cleanedText) => {
      pushUndo();
      surfaceEl.focus();
      document.execCommand('insertText', false, `${cleanedText} `);
      scheduleSave();
    },
    onCommand: (cmd) => {
      if (cmd.type === 'format') {
        if (cmd.format === 'new_line') document.execCommand('insertLineBreak');
        else if (cmd.format === 'new_paragraph') document.execCommand('insertParagraph');
        else if (cmd.format === 'bullet') applyFormat('ul');
        else if (cmd.format === 'ordered') applyFormat('ol');
        else if (cmd.format === 'heading') applyFormat('h2');
        else if (cmd.format === 'bold') applyFormat('bold');
        else if (cmd.format === 'checklist') applyFormat('checklist');
        else if (cmd.format === 'quote') applyFormat('quote');
        scheduleSave();
      } else if (cmd.type === 'edit') {
        if (cmd.edit === 'undo') document.execCommand('undo');
        else if (cmd.edit === 'redo') document.execCommand('redo');
        else if (cmd.edit === 'replace' && cmd.find) {
          pushUndo();
          surfaceEl.innerHTML = surfaceEl.innerHTML.split(cmd.find).join(cmd.replaceWith || '');
          scheduleSave();
        }
      } else if (cmd.type === 'action') {
        if (cmd.action === 'pin_note') {
          document.getElementById('ed-pin')?.click();
        } else if (cmd.action === 'read_aloud') {
          document.getElementById('ed-listen')?.click();
        } else if (cmd.action === 'add_tag' && cmd.tag && !note.tags.includes(cmd.tag)) {
          note.tags.push(cmd.tag);
          scheduleSave();
        }
      }
    },
  });

  // Toolbar formatting
  toolbarEl.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('button[data-fmt]');
    if (!btn) return;
    e.preventDefault();
    if (btn.dataset.fmt === 'voice') {
      toggleVoiceDictation();
      return;
    }
    applyFormat(btn.dataset.fmt);
  });

  // Image file picker
  imgInput.addEventListener('change', async () => {
    const file = imgInput.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file);
      surfaceEl.focus();
      pushUndo();
      document.execCommand('insertHTML', false, `<img src="${dataUrl}" alt="Note attachment">`);
      scheduleSave();
    } catch {
      showToast('Could not process image.');
    }
    imgInput.value = '';
  });

  // Smart paste, plain-text preference, image paste, multi-line checklist offer
  surfaceEl.addEventListener('paste', async (e) => {
    const items = [...(e.clipboardData?.items || [])];
    const imageItem = items.find((i) => i.type.startsWith('image/'));
    if (imageItem) {
      e.preventDefault();
      const file = imageItem.getAsFile();
      if (file) {
        const dataUrl = await compressImageFile(file);
        pushUndo();
        document.execCommand('insertHTML', false, `<img src="${dataUrl}" alt="Pasted image">`);
        scheduleSave();
      }
      return;
    }

    e.preventDefault();
    pushUndo();
    const plainOnly = await getSetting('pastePlainText', false);
    const html = e.clipboardData?.getData('text/html') || '';
    const text = e.clipboardData?.getData('text/plain') || '';

    if (!plainOnly && html) {
      document.execCommand('insertHTML', false, sanitizeHtml(html));
    } else {
      document.execCommand('insertText', false, text);
    }

    // Offer multi-line list conversion to checklist
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length >= 2 && lines.length <= 20) {
      showToast('Convert pasted lines to checklist?', 'Convert', () => {
        pushUndo();
        const checklistHtml = lines
          .map((l) => {
            const clean = l.replace(/^[-*•]\s*(\[[ xX]\]\s*)?/, '');
            const done = /^[-*•]\s*\[[xX]\]/.test(l);
            return `<div class="vn-checklist-item" data-done="${done ? 'true' : 'false'}"><input type="checkbox" ${done ? 'checked' : ''}><span class="vn-check-text">${escapeHtml(clean)}</span></div>`;
          })
          .join('');
        document.execCommand('insertHTML', false, checklistHtml);
        scheduleSave();
      });
    }
    scheduleSave();
  });

  // Undo / Redo buttons
  document.getElementById('ed-undo').addEventListener('click', () => {
    if (undoStack.length > 1) {
      const current = undoStack.pop();
      redoStack.push(current);
      surfaceEl.innerHTML = undoStack[undoStack.length - 1];
      persistNote();
    }
  });

  document.getElementById('ed-redo').addEventListener('click', () => {
    if (redoStack.length > 0) {
      const next = redoStack.pop();
      undoStack.push(next);
      surfaceEl.innerHTML = next;
      persistNote();
    }
  });

  // Pin toggle
  document.getElementById('ed-pin').addEventListener('click', async (e) => {
    note.pinned = note.pinned ? 0 : 1;
    e.currentTarget.innerHTML = iconSvg(note.pinned ? 'pin' : 'pin-off');
    e.currentTarget.style.color = note.pinned ? 'var(--accent-warm)' : 'var(--text-muted)';
    await persistNote();
    showToast(note.pinned ? 'Note pinned' : 'Note unpinned');
  });

  // Tags input
  const refreshTags = () => {
    const chips = renderTagChips(note.tags);
    const input = document.getElementById('ed-tag-input');
    tagsRow.innerHTML = chips;
    tagsRow.appendChild(input);
  };

  tagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commitPendingTag();
      scheduleSave();
    }
  });

  tagInput.addEventListener('blur', () => {
    if (tagInput.value.trim()) {
      commitPendingTag();
      scheduleSave();
    }
  });

  tagsRow.addEventListener('click', (e) => {
    const rm = e.target.closest('button[data-rm-tag]');
    if (rm) {
      note.tags = note.tags.filter((t) => t !== rm.dataset.rmTag);
      refreshTags();
      scheduleSave();
    }
  });

  titleEl.addEventListener('input', scheduleSave);
  surfaceEl.addEventListener('input', scheduleSave);

  // visualViewport floating selection toolbar + sticky toolbar offset
  detachToolbar = attachSelectionToolbar(surfaceEl, applyFormat, pushUndo);
  const onViewportResize = () => {
    const vv = window.visualViewport;
    if (!vv) return;
    const kbOffset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    toolbarEl.style.bottom = `calc(env(safe-area-inset-bottom) + ${kbOffset}px)`;
  };
  window.visualViewport?.addEventListener('resize', onViewportResize);

  // AI Assistant Bottom Sheet (100% local)
  document.getElementById('ed-ai')?.addEventListener('click', async () => {
    if (!(await isAiFeatureEnabled('aiEnabled'))) {
      showToast('On-device AI is disabled in Settings');
      return;
    }
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="sheet-list">
        <button type="button" class="sheet-action" data-ai="title">${iconSvg('sparkles')}<span>Smart title</span></button>
        <button type="button" class="sheet-action" data-ai="summary">${iconSvg('file-text')}<span>One-tap summary</span></button>
        <button type="button" class="sheet-action" data-ai="tags">${iconSvg('tag')}<span>Auto-tags</span></button>
        <button type="button" class="sheet-action" data-ai="actions">${iconSvg('check-square')}<span>Extract action items to tasks</span></button>
        <button type="button" class="sheet-action" data-ai="rw-grammar">${iconSvg('sparkles')}<span>Rewrite: Fix grammar & spacing</span></button>
        <button type="button" class="sheet-action" data-ai="rw-shorter">${iconSvg('sparkles')}<span>Rewrite: Shorter</span></button>
        <button type="button" class="sheet-action" data-ai="rw-calm">${iconSvg('sparkles')}<span>Rewrite: Calm tone</span></button>
        <button type="button" class="sheet-action" data-ai="dictate">${iconSvg('sparkles')}<span>Voice dictation (browser speech)</span></button>
      </div>
      <div id="ai-output" style="margin-top:10px;font-size:0.85rem;color:var(--accent-warm);"></div>
    `;

    wrap.addEventListener('click', async (ev) => {
      const btn = ev.target.closest('button[data-ai]');
      if (!btn) return;
      const act = btn.dataset.ai;
      const out = wrap.querySelector('#ai-output');

      if (act === 'title') {
        titleEl.value = suggestTitle(surfaceEl.innerHTML);
        scheduleSave();
        closeBottomSheet();
        showToast('Applied smart title');
      } else if (act === 'summary') {
        out.textContent = summarizeText(surfaceEl.innerHTML);
      } else if (act === 'tags') {
        const tags = suggestTags(titleEl.value, surfaceEl.innerHTML);
        for (const t of tags) {
          if (!note.tags.includes(t)) note.tags.push(t);
        }
        refreshTags();
        scheduleSave();
        closeBottomSheet();
        showToast(tags.length ? `Added tags: ${tags.join(', ')}` : 'No new tags found');
      } else if (act === 'actions') {
        const items = extractActionItems(surfaceEl.innerHTML);
        for (const item of items) {
          const t = {
            id: uuid(),
            note_id: note.id,
            parent_task_id: null,
            text: item.text,
            done: 0,
            done_at: null,
            sort_order: 0,
            due_at: item.dueAt,
            priority: 'medium',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            deleted_at: null,
            version: 1,
          };
          await idbPut('tasks', t);
        }
        closeBottomSheet();
        showToast(items.length ? `Extracted ${items.length} task(s)` : 'No action items detected');
      } else if (act.startsWith('rw-')) {
        const mode = act.slice(3);
        pushUndo();
        const plain = htmlToPlainText(surfaceEl.innerHTML);
        surfaceEl.innerText = rewriteText(plain, mode);
        scheduleSave();
        closeBottomSheet();
        showToast('Rewritten locally');
      } else if (act === 'dictate') {
        out.textContent = 'Listening... (Note: browser speech recognition may require internet)';
        startVoiceDictation({
          onResult: (txt) => {
            pushUndo();
            surfaceEl.focus();
            document.execCommand('insertText', false, `${txt} `);
            scheduleSave();
            closeBottomSheet();
          },
          onError: (err) => {
            out.textContent = String(err);
          },
        });
      }
    });

    openBottomSheet('On-device AI', wrap);
  });

  // Note options bottom sheet
  document.getElementById('ed-menu').addEventListener('click', () => {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div style="margin-bottom:14px;">
        <div class="field-label" style="margin-bottom:8px;">Label color</div>
        <div class="color-dots">
          ${LABEL_COLORS.map((c) => `
            <button type="button" class="color-dot ${note.color === c.id ? 'is-active' : ''}" data-color="${c.id}" aria-label="${c.label}"></button>
          `).join('')}
          <input type="color" id="ed-custom-color" class="color-custom-input" value="${note.color?.startsWith('#') ? escapeHtml(note.color) : '#3B82F6'}" title="Custom color" aria-label="Custom label color">
        </div>
      </div>
      <div style="margin-bottom:14px;">
        <div class="field-label" style="margin-bottom:8px;">Cover image</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <label class="btn-secondary" style="cursor:pointer;">
            ${iconSvg('image')}<span>Upload photo</span>
            <input type="file" id="ed-cover-upload" accept="image/*" class="hidden">
          </label>
          <button type="button" class="btn-secondary" data-cover-cat="mountains">Mountains</button>
          <button type="button" class="btn-secondary" data-cover-cat="cars">Cars</button>
          <button type="button" class="btn-secondary" data-cover-cat="programming">Programming</button>
          ${note.cover_image ? `<button type="button" class="btn-secondary" data-act="clear-cover">Remove</button>` : ''}
        </div>
      </div>
      <div class="sheet-list">
        ${!note.vault_id ? `<button type="button" class="sheet-action" data-act="share-friend">${iconSvg('share-2')}<span>Share with Friend</span></button>` : ''}
        ${!note.vault_id && typeof navigator.share === 'function' ? `<button type="button" class="sheet-action" data-act="share-native">${iconSvg('share-2')}<span>Share via device sheet</span></button>` : ''}
        ${!note.vault_id ? `<button type="button" class="sheet-action" data-act="move-vault">${iconSvg('eye-off')}<span>Move to Safe Folder (Password)</span></button>` : ''}
        <button type="button" class="sheet-action" data-act="remind">${iconSvg('bell')}<span>Set reminder</span></button>
        <button type="button" class="sheet-action" data-act="copy-plain">${iconSvg('copy')}<span>Copy as plain text</span></button>
        <button type="button" class="sheet-action" data-act="copy-md">${iconSvg('file-text')}<span>Copy as Markdown</span></button>
        <button type="button" class="sheet-action" data-act="copy-rich">${iconSvg('sparkles')}<span>Copy as rich text</span></button>
        <button type="button" class="sheet-action" data-act="paste-plain">${iconSvg('clipboard-paste')}<span>Paste as plain text</span></button>
        <button type="button" class="sheet-action" data-act="duplicate">${iconSvg('copy')}<span>Duplicate note</span></button>
        <button type="button" class="sheet-action" data-act="export-md">${iconSvg('download')}<span>Export Markdown (.md)</span></button>
        <button type="button" class="sheet-action" data-act="print-pdf">${iconSvg('printer')}<span>Export PDF (Print)</span></button>
        <button type="button" class="sheet-action" data-act="archive">${iconSvg('archive')}<span>${note.archived ? 'Unarchive' : 'Archive'}</span></button>
        <button type="button" class="sheet-action is-danger" data-act="delete">${iconSvg('trash-2')}<span>Move to trash</span></button>
      </div>
    `;

    wrap.querySelector('#ed-custom-color')?.addEventListener('change', async (ev) => {
      note.color = ev.target.value;
      await persistNote();
      closeBottomSheet();
      showToast(`Color set: ${note.color}`);
    });

    wrap.querySelector('#ed-cover-upload')?.addEventListener('change', async (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        note.cover_image = await compressImageFile(file, 900, 0.78);
        await persistNote();
        closeBottomSheet();
        showToast('Cover photo updated');
      } catch {
        showToast('Could not process cover photo');
      }
    });

    wrap.addEventListener('click', async (ev) => {
      const catBtn = ev.target.closest('button[data-cover-cat]');
      if (catBtn) {
        const picked = getRandomCover(catBtn.dataset.coverCat);
        note.cover_image = picked.url;
        await persistNote();
        closeBottomSheet();
        showToast(`Cover set: ${picked.label}`);
        return;
      }

      const colorBtn = ev.target.closest('button[data-color]');
      if (colorBtn) {
        note.color = colorBtn.dataset.color;
        await persistNote();
        closeBottomSheet();
        showToast('Color updated');
        return;
      }

      const actBtn = ev.target.closest('button[data-act]');
      if (!actBtn) return;
      const act = actBtn.dataset.act;
      const currentTitle = titleEl.value.trim();
      const currentHtml = surfaceEl.innerHTML;
      const currentPlain = (currentTitle ? currentTitle + '\n\n' : '') + htmlToPlainText(currentHtml);

      if (act === 'clear-cover') {
        note.cover_image = null;
        await persistNote();
        closeBottomSheet();
        showToast('Cover removed');
        return;
      } else if (act === 'share-friend') {
        if (note.vault_id) {
          showToast('Safe Folder notes cannot be shared.');
          return;
        }
        await persistNote();
        closeBottomSheet();
        const { openShareModal } = await import('./social/share.js');
        await openShareModal('note', note);
        return;
      } else if (act === 'share-native') {
        try {
          await navigator.share({ title: currentTitle || 'Veilnote', text: currentPlain });
          closeBottomSheet();
        } catch {}
        return;
      } else if (act === 'move-vault') {
        clearTimeout(saveTimer);
        note.title = currentTitle;
        note.body = sanitizeHtml(currentHtml);
        if (isVaultUnlocked()) {
          try {
            const moved = await moveNoteToActiveVault(note);
            note.vault_id = moved.vault_id;
            closeBottomSheet();
            await closeEditor({ skipPersist: true });
            showToast('Moved to Safe Folder');
          } catch (err) {
            showToast(err.message);
          }
          return;
        }
        const vaults = await listVaultRecords();
        const needsCreate = vaults.length === 0;
        const form = document.createElement('form');
        form.style.cssText = 'display:grid;gap:12px;';
        form.innerHTML = `
          <p style="margin:0;font-size:var(--text-sm);color:var(--text-muted);">
            ${needsCreate ? 'Create a Safe Folder password to protect this note:' : 'Enter your Safe Folder password to move this note:'}
          </p>
          <input type="password" id="mv-vault-pw" class="search-input" placeholder="${needsCreate ? 'Choose Safe Folder password' : 'Safe Folder password'}" required autocomplete="off">
          <button type="submit" class="btn btn-primary">${needsCreate ? 'Create & Move' : 'Move to Safe Folder'}</button>
        `;
        openBottomSheet('Move to Safe Folder', form);
        form.querySelector('#mv-vault-pw')?.focus();
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const pw = form.querySelector('#mv-vault-pw')?.value?.trim() || '';
          if (!pw) return;
          try {
            if (needsCreate) {
              await createVault('Safe Folder', pw);
            }
            const moved = await moveNoteToVault(note, pw);
            note.vault_id = moved.vault_id;
            closeBottomSheet();
            await closeEditor({ skipPersist: true });
            showToast('Moved to Safe Folder');
          } catch (err) {
            showToast(err.message || 'Could not move to Safe Folder');
          }
        });
        return;
      } else if (act === 'remind') {
        closeBottomSheet();
        openReminderSheet({
          targetType: 'note',
          targetId: note.id,
          vaultId: note.vault_id || null,
          defaultMessage: currentTitle || 'Check note',
        });
        return;
      } else if (act === 'copy-plain') {
        if (await writeClipboardText(currentPlain)) showToast('Copied as plain text');
      } else if (act === 'copy-md') {
        if (await writeClipboardText(htmlToMarkdown(currentTitle, currentHtml))) showToast('Copied as Markdown');
      } else if (act === 'copy-rich') {
        if (await writeClipboardRich(currentHtml, currentPlain)) showToast('Copied as rich text');
      } else if (act === 'paste-plain') {
        const txt = await readClipboardText();
        if (txt !== null) {
          surfaceEl.focus();
          pushUndo();
          document.execCommand('insertText', false, txt);
          scheduleSave();
        }
      } else if (act === 'duplicate') {
        const copy = {
          ...note,
          id: uuid(),
          title: currentTitle ? `${currentTitle} (Copy)` : 'Untitled (Copy)',
          body: sanitizeHtml(currentHtml),
          pinned: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          version: 1,
        };
        await idbPut('notes', copy);
        showToast('Note duplicated');
      } else if (act === 'export-md') {
        downloadFile(`${(currentTitle || 'veilnote').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`, htmlToMarkdown(currentTitle, currentHtml), 'text/markdown');
      } else if (act === 'print-pdf') {
        closeBottomSheet();
        window.print();
        return;
      } else if (act === 'archive') {
        note.archived = note.archived ? 0 : 1;
        await persistNote();
        closeBottomSheet();
        closeEditor();
        showToast(note.archived ? 'Note archived' : 'Note unarchived');
        return;
      } else if (act === 'delete') {
        note.deleted_at = new Date().toISOString();
        note.pinned = 0;
        await persistNote();
        closeBottomSheet();
        closeEditor();
        showToast('Moved to trash', 'Undo', async () => {
          note.deleted_at = null;
          await idbPut('notes', note);
          onSavedOrClosed?.();
        });
        return;
      }
      closeBottomSheet();
    });

    openBottomSheet('Note options', wrap);
  });

  const flushOnLifecycle = () => {
    clearTimeout(saveTimer);
    clearTimeout(draftTimer);
    saveDraftBuffer();
    persistNote();
  };
  const onVisibilityChange = () => {
    if (document.hidden) flushOnLifecycle();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', flushOnLifecycle);
  window.addEventListener('beforeunload', flushOnLifecycle);
  document.addEventListener('freeze', flushOnLifecycle);

  const detachEdgeSwipe = attachEdgeSwipeBack(overlay, {
    onBack: () => closeEditor(),
  });

  const closeEditor = async ({ skipPersist = false } = {}) => {
    clearTimeout(saveTimer);
    clearTimeout(draftTimer);
    clearTimeout(retryTimer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', flushOnLifecycle);
    window.removeEventListener('beforeunload', flushOnLifecycle);
    document.removeEventListener('freeze', flushOnLifecycle);
    detachEdgeSwipe();
    if (!skipPersist) {
      await persistNote();
    }
    setSetting('lastNoteId', null).catch(() => {});
    try { localStorage.removeItem('veilnote_ui_lastNoteId'); } catch {}
    hideVoiceFlowPill();
    detachToolbar();
    window.visualViewport?.removeEventListener('resize', onViewportResize);
    overlay.classList.add('hidden');
    overlay.innerHTML = '';
    onSavedOrClosed?.();
  };

  document.getElementById('ed-back').addEventListener('click', () => closeEditor());
}

function renderTagChips(tags) {
  return (tags || [])
    .map(
      (t) => `<span class="note-tag">${escapeHtml(t)} <button type="button" data-rm-tag="${escapeHtml(t)}" aria-label="Remove tag ${escapeHtml(t)}" style="min-width:18px;min-height:18px;margin-left:4px;">&times;</button></span>`
    )
    .join('');
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

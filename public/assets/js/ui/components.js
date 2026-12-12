/**
 * Shared UI components: Bottom Sheets, Toasts with Undo, Empty States
 */

import { enhanceBottomSheet } from '../motion/sheet.js';

const backdrop = () => document.getElementById('sheet-backdrop');
const sheetTitle = () => document.getElementById('sheet-title');
const sheetBody = () => document.getElementById('sheet-body');
let activeSheetDetach = null;

export function openBottomSheet(title, content) {
  const bd = backdrop();
  const titleEl = sheetTitle();
  const bodyEl = sheetBody();
  if (!bd || !titleEl || !bodyEl) return;

  titleEl.textContent = title;
  if (typeof content === 'string') {
    bodyEl.innerHTML = content;
  } else {
    bodyEl.innerHTML = '';
    bodyEl.appendChild(content);
  }

  bd.setAttribute('aria-hidden', 'false');
  bd.classList.add('is-open');
  activeSheetDetach?.();
  activeSheetDetach = enhanceBottomSheet(bd, {
    onDismiss: () => {
      bd.classList.remove('is-open');
      bd.setAttribute('aria-hidden', 'true');
    },
  });

  bd.onclick = (e) => {
    if (e.target === bd) closeBottomSheet();
  };
}

export function closeBottomSheet() {
  const bd = backdrop();
  if (!bd) return;
  activeSheetDetach?.();
  activeSheetDetach = null;
  bd.classList.remove('is-open');
  bd.setAttribute('aria-hidden', 'true');
}

export function showToast(message, undoLabel = '', onUndo = null, durationMs = 4200) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'toast';

  const text = document.createElement('span');
  text.textContent = message;
  toast.appendChild(text);

  if (undoLabel && typeof onUndo === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo';
    btn.textContent = undoLabel;
    btn.addEventListener('click', () => {
      onUndo();
      toast.remove();
    });
    toast.appendChild(btn);
  }

  container.appendChild(toast);
  setTimeout(() => {
    if (toast.isConnected) toast.remove();
  }, durationMs);
}

export function emptyStateHtml(title, subtitle) {
  return `
    <div class="empty-state">
      <svg viewBox="0 0 96 96" fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="20" y="14" width="56" height="68" rx="10"></rect>
        <line x1="32" y1="34" x2="64" y2="34"></line>
        <line x1="32" y1="48" x2="58" y2="48"></line>
        <line x1="32" y1="62" x2="48" y2="62"></line>
      </svg>
      <h2>${escapeHtml(title)}</h2>
      <p style="margin:0;font-size:0.875rem;">${escapeHtml(subtitle)}</p>
    </div>
  `;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

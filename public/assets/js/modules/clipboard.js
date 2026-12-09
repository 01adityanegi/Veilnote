/**
 * Veilnote Mobile-First Clipboard, HTML Sanitizer & Floating Selection Toolbar
 */

import { showToast, escapeHtml } from '../ui/components.js';
import { iconSvg } from '../ui/icons.js';

const ALLOWED_TAGS = new Set([
  'B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'H1', 'H2', 'H3', 'H4',
  'P', 'BR', 'DIV', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'CODE', 'PRE', 'A', 'HR', 'SPAN', 'INPUT'
]);

/**
 * Sanitizes pasted or imported HTML to prevent XSS while preserving safe formatting.
 */
export function sanitizeHtml(dirtyHtml) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${dirtyHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const cleanNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }

    const tag = node.tagName.toUpperCase();
    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH'].includes(tag)) {
      return null;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      const frag = document.createDocumentFragment();
      for (const child of [...node.childNodes]) {
        const cleaned = cleanNode(child);
        if (cleaned) frag.appendChild(cleaned);
      }
      return frag;
    }

    const el = document.createElement(tag.toLowerCase());

    if (tag === 'A') {
      const href = (node.getAttribute('href') || '').trim();
      if (/^(https?:|mailto:|tel:)/i.test(href)) {
        el.setAttribute('href', href);
        el.setAttribute('rel', 'noopener noreferrer');
        el.setAttribute('target', '_blank');
      }
    }

    if (tag === 'DIV' && node.classList.contains('vn-checklist-item')) {
      el.className = 'vn-checklist-item';
      const done = node.getAttribute('data-done') === 'true' ? 'true' : 'false';
      el.setAttribute('data-done', done);
    }

    if (tag === 'SPAN' && node.classList.contains('vn-check-text')) {
      el.className = 'vn-check-text';
    }

    if (tag === 'INPUT' && node.getAttribute('type') === 'checkbox') {
      el.setAttribute('type', 'checkbox');
      if (node.hasAttribute('checked') || node.closest('.vn-checklist-item')?.getAttribute('data-done') === 'true') {
        el.setAttribute('checked', 'checked');
      }
    }

    for (const child of [...node.childNodes]) {
      const cleaned = cleanNode(child);
      if (cleaned) el.appendChild(cleaned);
    }
    return el;
  };

  const out = document.createElement('div');
  for (const child of [...root.childNodes]) {
    const cleaned = cleanNode(child);
    if (cleaned) out.appendChild(cleaned);
  }
  return out.innerHTML;
}

/**
 * Compresses an image File/Blob locally to JPEG/WebP Data URL.
 */
export function compressImageFile(file, maxDim = 1200, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/webp', quality));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function writeClipboardText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    showToast('Clipboard access was blocked by the browser.');
    return false;
  }
}

export async function writeClipboardRich(html, plainText) {
  if (navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem !== 'undefined') {
    try {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plainText], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    } catch {
      // Fallback to plain text
    }
  }
  return writeClipboardText(plainText);
}

export async function readClipboardText() {
  if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
    try {
      return await navigator.clipboard.readText();
    } catch {
      showToast('Paste permission blocked. Use your keyboard or long-press menu to paste.');
      return null;
    }
  }
  showToast('Use your device long-press menu to paste.');
  return null;
}

export function htmlToPlainText(html) {
  const div = document.createElement('div');
  div.innerHTML = html || '';
  return (div.innerText || div.textContent || '').trim();
}

export function htmlToMarkdown(title, html) {
  const div = document.createElement('div');
  div.innerHTML = html || '';

  const walk = (node) => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const tag = node.tagName.toUpperCase();
    if (tag === 'DIV' && node.classList.contains('vn-checklist-item')) {
      const done = node.getAttribute('data-done') === 'true';
      const txt = node.querySelector('.vn-check-text')?.textContent || '';
      return `- [${done ? 'x' : ' '}] ${txt.trim()}\n`;
    }

    const inner = [...node.childNodes].map(walk).join('');
    switch (tag) {
      case 'H1': return `# ${inner.trim()}\n\n`;
      case 'H2': return `## ${inner.trim()}\n\n`;
      case 'H3': return `### ${inner.trim()}\n\n`;
      case 'P':
      case 'DIV': return `${inner.trim()}\n\n`;
      case 'BR': return '\n';
      case 'STRONG':
      case 'B': return `**${inner}**`;
      case 'EM':
      case 'I': return `*${inner}*`;
      case 'S':
      case 'DEL': return `~~${inner}~~`;
      case 'CODE': return node.parentElement?.tagName === 'PRE' ? inner : `\`${inner}\``;
      case 'PRE': return `\`\`\`\n${inner.trim()}\n\`\`\`\n\n`;
      case 'BLOCKQUOTE': return `> ${inner.trim().replace(/\n/g, '\n> ')}\n\n`;
      case 'LI': return `- ${inner.trim()}\n`;
      case 'UL':
      case 'OL': return `${inner}\n`;
      case 'HR': return `---\n\n`;
      case 'A': return `[${inner}](${node.getAttribute('href') || ''})`;
      default: return inner;
    }
  };

  const bodyMd = [...div.childNodes].map(walk).join('').replace(/\n{3,}/g, '\n\n').trim();
  return title ? `# ${title}\n\n${bodyMd}` : bodyMd;
}

/**
 * Attaches the floating selection toolbar to an editor surface, positioned using visualViewport.
 */
export function attachSelectionToolbar(surfaceEl, onFormat, onPushUndo) {
  const bar = document.getElementById('floating-toolbar');
  if (!bar) return () => {};

  bar.innerHTML = `
    <button type="button" data-cmd="bold" aria-label="Bold">${iconSvg('bold')}</button>
    <button type="button" data-cmd="italic" aria-label="Italic">${iconSvg('italic')}</button>
    <button type="button" data-cmd="link" aria-label="Link">${iconSvg('link')}</button>
    <button type="button" data-cmd="cut" aria-label="Cut">${iconSvg('scissors')}</button>
    <button type="button" data-cmd="copy" aria-label="Copy">${iconSvg('copy')}</button>
    <button type="button" data-cmd="paste" aria-label="Paste">${iconSvg('clipboard-paste')}</button>
    <button type="button" data-cmd="selectAll" aria-label="Select all">All</button>
  `;

  const positionToolbar = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      bar.classList.add('hidden');
      return;
    }
    const range = sel.getRangeAt(0);
    if (!surfaceEl.contains(range.commonAncestorContainer)) {
      bar.classList.add('hidden');
      return;
    }

    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    const vv = window.visualViewport;
    const vpTop = vv ? vv.offsetTop : 0;
    const vpLeft = vv ? vv.offsetLeft : 0;
    const vpWidth = vv ? vv.width : window.innerWidth;

    const barRect = bar.getBoundingClientRect();
    const top = Math.max(vpTop + 8, rect.top + vpTop - barRect.height - 10);
    const left = Math.min(
      vpLeft + vpWidth - barRect.width - 8,
      Math.max(vpLeft + 8, rect.left + vpLeft + rect.width / 2 - barRect.width / 2)
    );

    bar.style.top = `${Math.round(top)}px`;
    bar.style.left = `${Math.round(left)}px`;
  };

  const onBarPointerDown = async (e) => {
    const btn = e.target.closest('button[data-cmd]');
    if (!btn) return;
    e.preventDefault();
    const cmd = btn.dataset.cmd;

    if (cmd === 'cut' || cmd === 'copy') {
      const sel = window.getSelection();
      const text = sel ? sel.toString() : '';
      if (text) {
        await writeClipboardText(text);
        if (cmd === 'cut') {
          onPushUndo();
          document.execCommand('delete');
          showToast('Cut to clipboard');
        } else {
          showToast('Copied to clipboard');
        }
      }
      bar.classList.add('hidden');
      return;
    }

    if (cmd === 'paste') {
      const text = await readClipboardText();
      if (text !== null) {
        onPushUndo();
        document.execCommand('insertText', false, text);
      }
      bar.classList.add('hidden');
      return;
    }

    if (cmd === 'selectAll') {
      const range = document.createRange();
      range.selectNodeContents(surfaceEl);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      positionToolbar();
      return;
    }

    onFormat(cmd);
    positionToolbar();
  };

  bar.addEventListener('pointerdown', onBarPointerDown);
  document.addEventListener('selectionchange', positionToolbar);
  window.visualViewport?.addEventListener('resize', positionToolbar);
  window.visualViewport?.addEventListener('scroll', positionToolbar);

  return () => {
    bar.classList.add('hidden');
    bar.removeEventListener('pointerdown', onBarPointerDown);
    document.removeEventListener('selectionchange', positionToolbar);
    window.visualViewport?.removeEventListener('resize', positionToolbar);
    window.visualViewport?.removeEventListener('scroll', positionToolbar);
  };
}

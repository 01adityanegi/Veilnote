/**
 * Veilnote Loader Kit (Section 4)
 * 12-tick iOS spinner, brand arc spinner, screen skeletons, spring-smoothed
 * progress ring/bar, 200ms/400ms anti-flicker timing, error/retry, and Loader Gallery.
 */

import { isReducedMotion } from './tokens.js';
import { animateProgressRing } from './features.js';

let liveRegionEl = null;

export function announceStatus(message) {
  if (typeof document === 'undefined' || !message) return;
  if (!liveRegionEl) {
    liveRegionEl = document.createElement('div');
    liveRegionEl.className = 'sr-only';
    liveRegionEl.setAttribute('role', 'status');
    liveRegionEl.setAttribute('aria-live', 'polite');
    document.body?.appendChild(liveRegionEl);
  }
  liveRegionEl.textContent = message;
}

export function spinner12Html(size = 'md', label = 'Loading') {
  const cls = size === 'sm' ? 'is-sm' : size === 'lg' ? 'is-lg' : '';
  return `<span class="vn-loader-wrap" role="status" aria-label="${label}">
    <svg class="vn-spinner-12 ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
      <line x1="12" y1="2" x2="12" y2="5.5" opacity="1"/>
      <line x1="17" y1="3.3" x2="15.2" y2="6.4" opacity="0.9"/>
      <line x1="20.7" y1="7" x2="17.6" y2="8.8" opacity="0.8"/>
      <line x1="22" y1="12" x2="18.5" y2="12" opacity="0.7"/>
      <line x1="20.7" y1="17" x2="17.6" y2="15.2" opacity="0.6"/>
      <line x1="17" y1="20.7" x2="15.2" y2="17.6" opacity="0.5"/>
      <line x1="12" y1="22" x2="12" y2="18.5" opacity="0.4"/>
      <line x1="7" y1="20.7" x2="8.8" y2="17.6" opacity="0.32"/>
      <line x1="3.3" y1="17" x2="6.4" y2="15.2" opacity="0.25"/>
      <line x1="2" y1="12" x2="5.5" y2="12" opacity="0.18"/>
      <line x1="3.3" y1="7" x2="6.4" y2="8.8" opacity="0.12"/>
      <line x1="7" y1="3.3" x2="8.8" y2="6.4" opacity="0.08"/>
    </svg>
  </span>`;
}

export function brandArcSpinnerHtml(size = 32, label = 'Loading') {
  return `<span class="vn-loader-wrap" role="status" aria-label="${label}">
    <svg class="vn-arc-spinner" width="${size}" height="${size}" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle cx="18" cy="18" r="14" stroke="var(--border)" stroke-width="3"/>
      <circle cx="18" cy="18" r="14" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-dasharray="56 32"/>
    </svg>
  </span>`;
}

export function skeletonScreenHtml(screen = 'notes', count = 4) {
  const cards = Array.from({ length: count }).map((_, i) => {
    if (screen === 'tasks') {
      return `<div class="vn-skel-row"><div class="vn-skel-box vn-skel-circle"></div><div class="vn-skel-lines"><div class="vn-skel-box" style="width:${70 - (i % 3) * 12}%;height:14px;"></div><div class="vn-skel-box" style="width:40%;height:10px;"></div></div></div>`;
    }
    if (screen === 'habits') {
      return `<div class="vn-skel-card"><div style="display:flex;justify-content:space-between;align-items:center;"><div class="vn-skel-box" style="width:48%;height:16px;"></div><div class="vn-skel-box vn-skel-circle" style="width:36px;height:36px;"></div></div><div class="vn-skel-box" style="width:100%;height:44px;margin-top:12px;"></div></div>`;
    }
    if (screen === 'leaderboard') {
      return `<div class="vn-skel-row"><div class="vn-skel-box" style="width:24px;height:14px;"></div><div class="vn-skel-box vn-skel-circle"></div><div class="vn-skel-box" style="width:52%;height:14px;"></div><div class="vn-skel-box" style="width:40px;height:14px;margin-left:auto;"></div></div>`;
    }
    if (screen === 'profile') {
      return i === 0
        ? `<div class="vn-skel-card" style="display:flex;gap:14px;align-items:center;"><div class="vn-skel-box vn-skel-circle" style="width:64px;height:64px;"></div><div class="vn-skel-lines" style="flex:1;"><div class="vn-skel-box" style="width:55%;height:18px;"></div><div class="vn-skel-box" style="width:35%;height:12px;"></div></div></div>`
        : `<div class="vn-skel-card"><div class="vn-skel-box" style="width:60%;height:14px;"></div><div class="vn-skel-box" style="width:90%;height:12px;margin-top:8px;"></div></div>`;
    }
    // notes, boards, gallery, feed
    return `<div class="vn-skel-card"><div class="vn-skel-box" style="width:${64 - (i % 2) * 16}%;height:16px;"></div><div class="vn-skel-box" style="width:92%;height:12px;margin-top:10px;"></div><div class="vn-skel-box" style="width:76%;height:12px;margin-top:6px;"></div></div>`;
  }).join('');

  return `<div class="vn-skeleton-group" role="status" aria-busy="true" aria-label="Loading ${screen}">${cards}</div>`;
}

/**
 * Pause shimmer animations when skeletons are scrolled offscreen.
 */
export function observeSkeletons(root = document) {
  if (typeof IntersectionObserver === 'undefined') return;
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      entry.target.classList.toggle('is-offscreen', !entry.isIntersecting);
    }
  });
  root.querySelectorAll('.vn-skeleton-group').forEach((el) => io.observe(el));
}

/**
 * Anti-flicker loader timing rule:
 * - Only show skeleton/loader if wait > 200ms.
 * - Once shown, keep visible for at least 400ms.
 */
export async function withLoaderTiming(container, asyncTask, skeletonHtmlStr, onRenderResult) {
  if (!container) return asyncTask();
  let shownAt = 0;
  let shown = false;
  const delayTimer = setTimeout(() => {
    shown = true;
    shownAt = performance.now();
    container.setAttribute('aria-busy', 'true');
    container.innerHTML = skeletonHtmlStr;
    observeSkeletons(container);
    announceStatus('Loading content');
  }, 200);

  try {
    const result = await asyncTask();
    clearTimeout(delayTimer);
    if (shown) {
      const elapsed = performance.now() - shownAt;
      if (elapsed < 400) await new Promise((r) => setTimeout(r, 400 - elapsed));
    }
    container.removeAttribute('aria-busy');
    await onRenderResult?.(result);
    if (shown) announceStatus('Content loaded');
    return result;
  } catch (err) {
    clearTimeout(delayTimer);
    container.removeAttribute('aria-busy');
    renderErrorRetry(container, err?.message || 'Something went wrong.', () => {
      withLoaderTiming(container, asyncTask, skeletonHtmlStr, onRenderResult);
    });
    throw err;
  }
}

export function renderErrorRetry(container, message, onRetry) {
  if (!container) return;
  container.innerHTML = `
    <div class="vn-error-state" role="alert">
      <p class="vn-error-msg"></p>
      <button type="button" class="btn btn-secondary vn-retry-btn">Retry</button>
    </div>
  `;
  container.querySelector('.vn-error-msg').textContent = message;
  container.querySelector('.vn-retry-btn').addEventListener('click', () => onRetry?.());
}

export function createLinearProgress({ label = 'Downloading', onCancel = null } = {}) {
  const el = document.createElement('div');
  el.className = 'vn-progress-card';
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
      <span class="vn-prog-label" style="font-size:var(--text-sm);font-weight:500;"></span>
      <span class="vn-prog-meta font-mono" style="font-size:var(--text-xs);color:var(--text-muted);">0%</span>
    </div>
    <div class="vn-prog-track"><div class="vn-prog-fill"></div></div>
    ${onCancel ? '<div style="display:flex;justify-content:flex-end;margin-top:8px;"><button type="button" class="btn btn-secondary vn-prog-cancel" style="padding:4px 10px;font-size:var(--text-xs);">Cancel</button></div>' : ''}
  `;
  el.querySelector('.vn-prog-label').textContent = label;
  const meta = el.querySelector('.vn-prog-meta');
  const fill = el.querySelector('.vn-prog-fill');
  if (onCancel) el.querySelector('.vn-prog-cancel').addEventListener('click', onCancel);

  return {
    el,
    update({ loaded = 0, total = 0, etaSec = null } = {}) {
      const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
      fill.style.transform = `scaleX(${(pct / 100).toFixed(3)})`;
      const mb = total > 0 ? ` · ${(loaded / 1048576).toFixed(1)}/${(total / 1048576).toFixed(1)} MB` : '';
      const eta = etaSec !== null ? ` · ${Math.ceil(etaSec)}s` : '';
      meta.textContent = `${pct}%${mb}${eta}`;
    },
  };
}

export function renderLoaderGallery(container) {
  if (!container) return;
  container.innerHTML = `
    <section class="vn-loader-gallery" aria-label="Loader Kit Developer Gallery">
      <div class="card" style="padding:16px;margin-bottom:14px;">
        <h2 style="font-family:var(--font-serif);margin:0 0 12px;">Loader Kit Gallery</h2>
        <div style="display:flex;align-items:center;gap:18px;margin-bottom:16px;">
          ${spinner12Html('sm')} ${spinner12Html('md')} ${spinner12Html('lg')} ${brandArcSpinnerHtml(32)}
        </div>
        <div id="lg-progress-host" style="margin-bottom:16px;"></div>
        <h3 style="font-size:var(--text-sm);color:var(--text-muted);margin:14px 0 8px;">Notes / Boards / Gallery Skeleton</h3>
        ${skeletonScreenHtml('notes', 2)}
        <h3 style="font-size:var(--text-sm);color:var(--text-muted);margin:14px 0 8px;">Tasks Skeleton</h3>
        ${skeletonScreenHtml('tasks', 2)}
        <h3 style="font-size:var(--text-sm);color:var(--text-muted);margin:14px 0 8px;">Habits Skeleton</h3>
        ${skeletonScreenHtml('habits', 1)}
        <h3 style="font-size:var(--text-sm);color:var(--text-muted);margin:14px 0 8px;">Profile &amp; Leaderboard Skeleton</h3>
        ${skeletonScreenHtml('profile', 1)}
        ${skeletonScreenHtml('leaderboard', 2)}
      </div>
    </section>
  `;
  const prog = createLinearProgress({ label: 'Whisper model (demo)' });
  container.querySelector('#lg-progress-host').appendChild(prog.el);
  prog.update({ loaded: 24 * 1048576, total: 39 * 1048576, etaSec: 4 });
  observeSkeletons(container);
}

/**
 * Controls & Overlays:
 * Segmented control sliding thumb, slider value bubble + haptic ticks,
 * Dynamic Island style pill toast/banner, and keyboard-tracking toolbar.
 */

import { isReducedMotion } from './tokens.js';
import { attachDrag } from './gestures.js';
import { haptic } from './haptics.js';

export function initSegmentedControl(segEl, onChange) {
  if (!segEl) return;
  let thumb = segEl.querySelector('.vn-seg-thumb');
  if (!thumb) {
    thumb = document.createElement('div');
    thumb.className = 'vn-seg-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    segEl.prepend(thumb);
  }

  function moveThumb(btn) {
    if (!btn) return;
    thumb.style.width = `${btn.offsetWidth}px`;
    thumb.style.transform = `translate3d(${btn.offsetLeft}px, 0, 0)`;
  }

  moveThumb(segEl.querySelector('.is-active') || segEl.querySelector('button'));

  segEl.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    segEl.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b === btn));
    moveThumb(btn);
    haptic('selection');
    onChange?.(btn.dataset.value ?? btn.textContent.trim(), btn);
  });
}

export function enhanceSlider(inputEl, formatFn = (v) => String(v)) {
  if (!inputEl) return;
  const wrap = document.createElement('div');
  wrap.className = 'vn-slider-wrap';
  inputEl.parentNode.insertBefore(wrap, inputEl);
  wrap.appendChild(inputEl);

  const bubble = document.createElement('div');
  bubble.className = 'vn-slider-bubble';
  bubble.setAttribute('aria-hidden', 'true');
  wrap.appendChild(bubble);

  let lastStep = inputEl.value;
  function updateBubble(show) {
    const min = Number(inputEl.min || 0);
    const max = Number(inputEl.max || 100);
    const val = Number(inputEl.value);
    const pct = max > min ? (val - min) / (max - min) : 0;
    bubble.textContent = formatFn(val);
    bubble.style.left = `${(pct * 100).toFixed(1)}%`;
    bubble.classList.toggle('is-visible', show);
    if (show && inputEl.value !== lastStep) {
      lastStep = inputEl.value;
      haptic('selection');
    }
  }

  inputEl.addEventListener('pointerdown', () => updateBubble(true), { passive: true });
  inputEl.addEventListener('input', () => updateBubble(true), { passive: true });
  inputEl.addEventListener('pointerup', () => updateBubble(false), { passive: true });
  inputEl.addEventListener('pointercancel', () => updateBubble(false), { passive: true });
}

export function showPillToast({ title, subtitle = '', actions = [], durationMs = 4500, onTap } = {}) {
  const pill = document.createElement('div');
  pill.className = 'vn-pill-toast glass-surface';
  pill.setAttribute('role', 'status');
  pill.innerHTML = `
    <div class="vn-pill-content">
      <div class="vn-pill-title"></div>
      ${subtitle ? '<div class="vn-pill-sub"></div>' : ''}
    </div>
    <div class="vn-pill-actions"></div>
  `;
  pill.querySelector('.vn-pill-title').textContent = title;
  if (subtitle) pill.querySelector('.vn-pill-sub').textContent = subtitle;

  const actionsEl = pill.querySelector('.vn-pill-actions');
  for (const act of actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vn-pill-btn';
    btn.textContent = act.label;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      act.onClick?.();
      dismiss();
    });
    actionsEl.appendChild(btn);
  }

  document.body.appendChild(pill);
  requestAnimationFrame(() => pill.classList.add('is-visible'));

  let timer = durationMs > 0 ? setTimeout(dismiss, durationMs) : 0;
  function dismiss() {
    if (timer) clearTimeout(timer);
    pill.classList.remove('is-visible');
    setTimeout(() => pill.remove(), isReducedMotion() ? 100 : 260);
  }

  if (onTap) {
    pill.addEventListener('click', () => {
      onTap();
      dismiss();
    });
  }

  attachDrag(pill, {
    axis: 'y',
    onMove: ({ dy }) => {
      if (dy < 0) pill.style.transform = `translate3d(-50%, ${dy.toFixed(1)}px, 0)`;
    },
    onEnd: ({ dy, vy }) => {
      if (dy < -28 || vy < -300) dismiss();
      else pill.style.transform = '';
    },
  });

  return dismiss;
}

export function bindKeyboardToolbar(toolbarEl) {
  if (!toolbarEl || !window.visualViewport) return () => {};
  const vv = window.visualViewport;
  let raf = 0;

  function sync() {
    raf = 0;
    const keyboardHeight = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    toolbarEl.style.transform = `translate3d(0, ${(-keyboardHeight).toFixed(1)}px, 0)`;
  }

  function onViewportChange() {
    if (!raf) raf = requestAnimationFrame(sync);
  }

  vv.addEventListener('resize', onViewportChange);
  vv.addEventListener('scroll', onViewportChange);
  return () => {
    if (raf) cancelAnimationFrame(raf);
    vv.removeEventListener('resize', onViewportChange);
    vv.removeEventListener('scroll', onViewportChange);
  };
}

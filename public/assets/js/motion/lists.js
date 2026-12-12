/**
 * List Gestures & Transitions:
 * Swipe actions, long-press context menu, drag-to-reorder (FLIP),
 * insert/remove FLIP, pull-to-refresh, and overscroll bounce.
 */

import { SPRING, STAGGER, isReducedMotion } from './tokens.js';
import { animateSpring } from './spring.js';
import { attachDrag, rubberBand } from './gestures.js';
import { captureFlip, playFlip } from './flip.js';
import { haptic } from './haptics.js';

export function attachRowSwipe(rowEl, { onLeftAction, onRightAction, threshold = 88 } = {}) {
  if (!rowEl) return () => {};
  let currentX = 0;
  let activeAnim = null;

  return attachDrag(rowEl, {
    axis: 'x',
    onStart: () => { activeAnim?.cancel(); },
    onMove: ({ dx }) => {
      const resisted = Math.abs(dx) > threshold ? Math.sign(dx) * (threshold + rubberBand(Math.abs(dx) - threshold, 140)) : dx;
      currentX = resisted;
      rowEl.style.transform = `translate3d(${resisted.toFixed(1)}px, 0, 0)`;
    },
    onEnd: ({ vx }) => {
      if (currentX >= threshold && onRightAction) {
        haptic('medium');
        onRightAction(rowEl);
      } else if (currentX <= -threshold && onLeftAction) {
        haptic('medium');
        onLeftAction(rowEl);
      }
      activeAnim = animateSpring({
        from: currentX,
        to: 0,
        velocity: vx,
        spring: SPRING.snappy,
        element: rowEl,
        onUpdate: (x) => {
          currentX = x;
          rowEl.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
        },
        onComplete: () => { rowEl.style.transform = ''; },
      });
    },
  });
}

export function attachLongPressMenu(rowEl, { items = [], onSelect } = {}) {
  if (!rowEl) return () => {};
  let timer = 0;
  let startX = 0;
  let startY = 0;

  function clear() {
    if (timer) { clearTimeout(timer); timer = 0; }
    rowEl.classList.remove('is-lifted');
  }

  function showMenu(x, y) {
    haptic('medium');
    rowEl.classList.add('is-lifted');
    const backdrop = document.createElement('div');
    backdrop.className = 'vn-context-backdrop glass-surface';
    const menu = document.createElement('div');
    menu.className = 'vn-context-menu glass-surface';
    menu.setAttribute('role', 'menu');
    menu.style.left = `${Math.min(window.innerWidth - 200, Math.max(12, x - 80))}px`;
    menu.style.top = `${Math.min(window.innerHeight - 220, Math.max(12, y + 12))}px`;

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vn-context-item${item.destructive ? ' is-destructive' : ''}`;
      btn.setAttribute('role', 'menuitem');
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        close();
        onSelect?.(item.id);
      });
      menu.appendChild(btn);
    }

    backdrop.appendChild(menu);
    document.body.appendChild(backdrop);

    function close() {
      rowEl.classList.remove('is-lifted');
      backdrop.remove();
    }
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  }

  function onDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    startX = e.clientX;
    startY = e.clientY;
    timer = setTimeout(() => showMenu(startX, startY), 440);
  }
  function onMove(e) {
    if (timer && Math.hypot(e.clientX - startX, e.clientY - startY) > 10) clear();
  }

  rowEl.addEventListener('pointerdown', onDown, { passive: true });
  rowEl.addEventListener('pointermove', onMove, { passive: true });
  rowEl.addEventListener('pointerup', clear, { passive: true });
  rowEl.addEventListener('pointercancel', clear, { passive: true });

  return () => {
    clear();
    rowEl.removeEventListener('pointerdown', onDown);
    rowEl.removeEventListener('pointermove', onMove);
    rowEl.removeEventListener('pointerup', clear);
    rowEl.removeEventListener('pointercancel', clear);
  };
}

export async function animateListInsert(containerEl, newEl, index = null) {
  const siblings = Array.from(containerEl.children);
  const snap = captureFlip(siblings);
  if (index !== null && index < siblings.length) {
    containerEl.insertBefore(newEl, siblings[index]);
  } else {
    containerEl.appendChild(newEl);
  }
  if (!isReducedMotion()) {
    newEl.style.opacity = '0';
    newEl.style.transform = 'scale(0.94)';
    requestAnimationFrame(() => {
      newEl.style.transition = `transform var(--dur-spring-snappy) var(--spring-snappy), opacity var(--dur-fast) var(--ease-out-quick)`;
      newEl.style.opacity = '1';
      newEl.style.transform = 'scale(1)';
    });
  }
  await playFlip(snap);
}

export async function animateListRemove(containerEl, targetEl) {
  const siblings = Array.from(containerEl.children).filter((el) => el !== targetEl);
  const snap = captureFlip(siblings);
  if (!isReducedMotion()) {
    await targetEl.animate(
      [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.92)' }],
      { duration: 150, easing: 'var(--ease-out-quick)' }
    ).finished.catch(() => {});
  }
  targetEl.remove();
  await playFlip(snap);
}

export function staggerChildren(containerEl, selector = ':scope > *') {
  if (isReducedMotion()) return;
  const items = Array.from(containerEl.querySelectorAll(selector));
  items.forEach((el, idx) => {
    const delay = Math.min(idx, STAGGER.maxItems) * STAGGER.stepMs;
    el.style.opacity = '0';
    el.style.transform = 'translate3d(0, 10px, 0)';
    requestAnimationFrame(() => {
      el.style.transition = `transform var(--dur-spring-smooth) var(--spring-smooth) ${delay}ms, opacity var(--dur-base) var(--ease-out-quick) ${delay}ms`;
      el.style.opacity = '1';
      el.style.transform = 'translate3d(0, 0, 0)';
    });
  });
}

export function attachPullToRefresh(scrollEl, { onRefresh, threshold = 72 } = {}) {
  if (!scrollEl) return () => {};
  const indicator = document.createElement('div');
  indicator.className = 'vn-ptr-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  indicator.innerHTML = `<svg class="vn-spinner-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"/><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"/><line x1="16.24" y1="7.76" x2="19.07" y2="4.93"/></svg>`;
  scrollEl.prepend(indicator);

  let pullY = 0;
  let refreshing = false;

  return attachDrag(scrollEl, {
    axis: 'y',
    preserveTouchAction: true,
    onStart: () => {
      const topY = window.scrollY || document.documentElement.scrollTop || scrollEl.scrollTop || 0;
      if (refreshing || topY > 2) return false;
      return true;
    },
    onMove: ({ dy }) => {
      if (dy <= 0) return;
      pullY = rubberBand(dy, 180);
      indicator.style.opacity = String(Math.min(1, pullY / threshold));
      indicator.style.transform = `translate3d(0, ${(pullY * 0.6).toFixed(1)}px, 0) scale(${Math.min(1, 0.6 + (pullY / threshold) * 0.4).toFixed(2)})`;
    },
    onEnd: async () => {
      if (pullY >= threshold && onRefresh) {
        refreshing = true;
        haptic('light');
        try { await onRefresh(); haptic('success'); } finally { refreshing = false; }
      }
      pullY = 0;
      indicator.style.opacity = '0';
      indicator.style.transform = 'translate3d(0, 0, 0) scale(0.6)';
    },
  });
}

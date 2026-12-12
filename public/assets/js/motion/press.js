/**
 * Universal Press Feedback & Primary Button State Transitions
 * Delegated Pointer Events; zero Material ripple; iOS-style scale + brightness.
 */

import { PRESS_SCALE, isReducedMotion } from './tokens.js';
import { animateSpring } from './spring.js';
import { haptic } from './haptics.js';

const PRESS_SELECTOR = [
  'button',
  'a[href]',
  '[role="button"]',
  '.note-card',
  '.task-row',
  '.habit-card',
  '.nav-item',
  '.fab-main',
  '.fab-sub',
  '.icon-btn',
  '.chip',
  '.swatch',
  '.menu-item',
  '[data-pressable]',
].join(',');

function resolveScale(el) {
  if (el.dataset.pressScale) return Number(el.dataset.pressScale) || PRESS_SCALE.default;
  if (el.matches('.note-card, .habit-card, .card, [data-press="card"]')) return PRESS_SCALE.card;
  if (el.matches('.icon-btn, .swatch, .fab-sub, [data-press="icon"]')) return PRESS_SCALE.icon;
  return PRESS_SCALE.default;
}

export function installUniversalPress(root = document) {
  let activeEl = null;
  let activePointerId = null;

  function release(el) {
    if (!el) return;
    delete el.dataset.pressed;
    el.style.transform = '';
    activeEl = null;
    activePointerId = null;
  }

  function onDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target?.closest?.(PRESS_SELECTOR);
    if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;

    activeEl = target;
    activePointerId = e.pointerId;
    target.dataset.pressed = 'true';
    target.classList.add('vn-press-target');

    if (!isReducedMotion()) {
      const s = resolveScale(target);
      target.style.transform = `scale(${s})`;
    }

    const hapticKind = target.dataset.haptic || (target.matches('.fab-main, .btn-primary') ? 'light' : 'selection');
    haptic(hapticKind);
  }

  function onUp(e) {
    if (activeEl && e.pointerId === activePointerId) {
      release(activeEl);
    }
  }

  function onMove(e) {
    if (!activeEl || e.pointerId !== activePointerId) return;
    const rect = activeEl.getBoundingClientRect();
    const slop = 14;
    if (
      e.clientX < rect.left - slop ||
      e.clientX > rect.right + slop ||
      e.clientY < rect.top - slop ||
      e.clientY > rect.bottom + slop
    ) {
      release(activeEl);
    }
  }

  root.addEventListener('pointerdown', onDown, { passive: true });
  root.addEventListener('pointerup', onUp, { passive: true });
  root.addEventListener('pointercancel', onUp, { passive: true });
  root.addEventListener('pointermove', onMove, { passive: true });

  return () => {
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointerup', onUp);
    root.removeEventListener('pointercancel', onUp);
    root.removeEventListener('pointermove', onMove);
  };
}

export async function withButtonLoading(btn, asyncTask) {
  if (!btn) return asyncTask();
  const prevWidth = btn.getBoundingClientRect().width;
  if (prevWidth > 0) btn.style.minWidth = `${Math.ceil(prevWidth)}px`;
  btn.classList.add('vn-btn-state', 'is-loading');
  btn.disabled = true;

  try {
    const result = await asyncTask();
    btn.classList.remove('is-loading');
    btn.classList.add('is-success');
    haptic('success');
    await new Promise((r) => setTimeout(r, 450));
    btn.classList.remove('is-success');
    return result;
  } catch (err) {
    btn.classList.remove('is-loading');
    haptic('error');
    if (!isReducedMotion()) {
      animateSpring({
        from: 10,
        to: 0,
        velocity: -180,
        spring: { response: 0.28, dampingFraction: 0.35 },
        element: btn,
        onUpdate: (x) => { btn.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`; },
        onComplete: () => { btn.style.transform = ''; },
      });
    }
    throw err;
  } finally {
    btn.disabled = false;
    btn.style.minWidth = '';
  }
}

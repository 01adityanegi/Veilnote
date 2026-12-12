/**
 * FLIP (First, Last, Invert, Play) Layout Transition Helper
 * Animates transform & opacity only; cleans up will-change on completion.
 */

import { SPRING, isReducedMotion } from './tokens.js';
import { scheduler } from './scheduler.js';

export function captureFlip(elements) {
  const map = new Map();
  for (const el of elements) {
    if (!el || !el.isConnected) continue;
    map.set(el, el.getBoundingClientRect());
  }
  return map;
}

export function playFlip(snapshot, opts = {}) {
  if (isReducedMotion() || scheduler.isWeakDevice()) return Promise.resolve();
  const duration = opts.duration ?? SPRING.smooth.durMs;
  const easing = opts.easing ?? 'var(--spring-smooth)';
  const animations = [];

  for (const [el, first] of snapshot.entries()) {
    if (!el || !el.isConnected) continue;
    const last = el.getBoundingClientRect();
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    const sx = last.width > 0 ? first.width / last.width : 1;
    const sy = last.height > 0 ? first.height / last.height : 1;

    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) {
      continue;
    }

    el.style.willChange = 'transform';
    const anim = el.animate(
      [
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})` },
        { transform: 'translate3d(0, 0, 0) scale(1, 1)' },
      ],
      { duration, easing, fill: 'none' }
    );
    animations.push(
      anim.finished.catch(() => {}).finally(() => {
        el.style.willChange = '';
      })
    );
  }

  return Promise.all(animations);
}

/**
 * Feature-Specific Motion Helpers (Section 3.4b)
 * Lazy-loaded per feature; respects prefers-reduced-motion and weak-device checks.
 */

import { SPRING, STAGGER, isReducedMotion } from './tokens.js';
import { animateSpring } from './spring.js';
import { captureFlip, playFlip } from './flip.js';
import { haptic } from './haptics.js';

export function animateDigitRoll(el, fromVal, toVal, durationMs = 420) {
  if (!el) return;
  const from = Number(fromVal) || 0;
  const to = Number(toVal) || 0;
  if (isReducedMotion() || from === to) {
    el.textContent = String(to);
    return;
  }
  animateSpring({
    from,
    to,
    spring: SPRING.smooth,
    onUpdate: (v) => { el.textContent = String(Math.round(v)); },
    onComplete: () => { el.textContent = String(to); },
  });
}

export function animateProgressRing(circleEl, pct, { bouncy = false } = {}) {
  if (!circleEl) return;
  const r = Number(circleEl.getAttribute('r')) || 20;
  const circ = 2 * Math.PI * r;
  circleEl.style.strokeDasharray = `${circ.toFixed(2)}`;
  const targetOffset = circ * (1 - Math.max(0, Math.min(1, pct)));
  if (isReducedMotion()) {
    circleEl.style.strokeDashoffset = `${targetOffset.toFixed(2)}`;
    return;
  }
  const current = parseFloat(circleEl.style.strokeDashoffset || String(circ));
  animateSpring({
    from: Number.isFinite(current) ? current : circ,
    to: targetOffset,
    spring: bouncy ? SPRING.bouncy : SPRING.smooth,
    element: circleEl,
    willChange: 'stroke-dashoffset',
    onUpdate: (v) => { circleEl.style.strokeDashoffset = `${v.toFixed(2)}`; },
  });
}

export function triggerLineBurst(anchorEl, color = 'var(--accent)') {
  if (!anchorEl || isReducedMotion()) return;
  const burst = document.createElement('span');
  burst.className = 'vn-line-burst';
  burst.setAttribute('aria-hidden', 'true');
  burst.style.borderColor = color;
  anchorEl.style.position = anchorEl.style.position || 'relative';
  anchorEl.appendChild(burst);
  burst.addEventListener('animationend', () => burst.remove(), { once: true });
}

export function triggerHeartLike(btnEl) {
  if (!btnEl) return;
  haptic('light');
  if (isReducedMotion()) return;
  btnEl.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }],
    { duration: SPRING.bouncy.durMs, easing: 'var(--spring-bouncy)' }
  );
  triggerLineBurst(btnEl, 'var(--danger)');
}

export function swingBellIcon(bellEl) {
  if (!bellEl || isReducedMotion()) return;
  bellEl.animate(
    [
      { transform: 'rotate(0deg)' },
      { transform: 'rotate(18deg)' },
      { transform: 'rotate(-14deg)' },
      { transform: 'rotate(8deg)' },
      { transform: 'rotate(-4deg)' },
      { transform: 'rotate(0deg)' },
    ],
    { duration: 680, easing: 'var(--ease-out-quick)' }
  );
}

export function nudgeButton(btnEl, dir = -1) {
  if (!btnEl || isReducedMotion()) return;
  btnEl.animate(
    [{ transform: 'translate3d(0,0,0)' }, { transform: `translate3d(${dir * 4}px,0,0)` }, { transform: 'translate3d(0,0,0)' }],
    { duration: 220, easing: 'var(--spring-snappy)' }
  );
}

export function pulseSavedIndicator(el) {
  if (!el) return;
  el.textContent = 'Saved';
  if (isReducedMotion()) return;
  el.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 220, easing: 'var(--ease-out-quick)' });
}

export function animateVaultReveal(containerEl, unlocked) {
  if (!containerEl) return;
  const nonVault = containerEl.querySelectorAll('.note-card:not(.is-vault)');
  const vaultCards = containerEl.querySelectorAll('.note-card.is-vault');
  if (isReducedMotion()) {
    nonVault.forEach((el) => el.classList.toggle('is-vault-dimmed', unlocked));
    return;
  }
  nonVault.forEach((el) => el.classList.toggle('is-vault-dimmed', unlocked));
  vaultCards.forEach((el, idx) => {
    const delay = Math.min(idx, STAGGER.maxItems) * STAGGER.stepMs;
    el.animate(
      unlocked
        ? [{ opacity: 0, transform: 'translate3d(0, 14px, 0) scale(0.97)' }, { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }]
        : [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.96)' }],
      { duration: SPRING.smooth.durMs, delay, easing: 'var(--spring-smooth)', fill: 'both' }
    );
  });
}

export function staggerHeatmapDiagonal(gridEl, cols = 7) {
  if (!gridEl || isReducedMotion()) return;
  const cells = Array.from(gridEl.children);
  cells.forEach((cell, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const delay = Math.min(row + col, 12) * 20;
    cell.style.opacity = '0';
    requestAnimationFrame(() => {
      cell.style.transition = `opacity var(--dur-base) var(--ease-out-quick) ${delay}ms`;
      cell.style.opacity = '1';
    });
  });
}

export async function animateTaskToggle(rowEl, listContainer, onToggleDom) {
  if (!rowEl || !listContainer) return onToggleDom?.();
  haptic('success');
  rowEl.classList.add('is-completing');
  const rows = Array.from(listContainer.children);
  const snap = captureFlip(rows);
  await onToggleDom?.();
  await playFlip(snap);
}

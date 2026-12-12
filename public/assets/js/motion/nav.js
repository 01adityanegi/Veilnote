/**
 * Navigation, Tab Bar Indicator, Collapsing Header, Edge-Swipe Back & Shared Transitions
 */

import { SPRING, STAGGER, isReducedMotion } from './tokens.js';
import { animateSpring } from './spring.js';
import { attachDrag } from './gestures.js';
import { captureFlip, playFlip } from './flip.js';
import { haptic } from './haptics.js';

export function initTabBarMotion(navEl) {
  if (!navEl) return;
  let pill = navEl.querySelector('.nav-pill-indicator');
  if (!pill) {
    pill = document.createElement('div');
    pill.className = 'nav-pill-indicator';
    pill.setAttribute('aria-hidden', 'true');
    navEl.prepend(pill);
  }

  function positionPill(activeBtn, animate = true) {
    if (!activeBtn) return;
    const navRect = navEl.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const x = btnRect.left - navRect.left + btnRect.width / 2 - 22;
    if (!animate || isReducedMotion()) {
      pill.style.transition = 'none';
      pill.style.transform = `translate3d(${x}px, 0, 0)`;
      return;
    }
    pill.style.transition = `transform var(--dur-spring-snappy) var(--spring-snappy)`;
    pill.style.transform = `translate3d(${x}px, 0, 0)`;
  }

  requestAnimationFrame(() => positionPill(navEl.querySelector('.nav-item.is-active'), false));

  navEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-item[data-tab]');
    if (!btn) return;
    if (btn.classList.contains('is-active')) {
      window.scrollTo({ top: 0, behavior: isReducedMotion() ? 'auto' : 'smooth' });
      haptic('selection');
      return;
    }
    requestAnimationFrame(() => positionPill(btn, true));
  });

  window.addEventListener('resize', () => {
    positionPill(navEl.querySelector('.nav-item.is-active'), false);
  });
}

export function initFabMotion(containerEl) {
  if (!containerEl) return;
  const items = Array.from(containerEl.querySelectorAll('.fab-sub'));
  const observer = new MutationObserver(() => {
    const open = containerEl.classList.contains('is-open');
    items.forEach((item, idx) => {
      const delay = isReducedMotion() ? 0 : (open ? idx : items.length - 1 - idx) * STAGGER.stepMs;
      item.style.transitionDelay = `${delay}ms`;
    });
  });
  observer.observe(containerEl, { attributes: true, attributeFilter: ['class'] });
}

export function initCollapsingHeader(headerEl) {
  if (!headerEl) return;
  let ticked = false;
  const onScroll = () => {
    if (ticked) return;
    ticked = true;
    requestAnimationFrame(() => {
      ticked = false;
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      headerEl.classList.toggle('is-scrolled', y > 24);
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
}

export function attachEdgeSwipeBack(screenEl, { onBack, backgroundEl = null } = {}) {
  if (!screenEl) return () => {};
  let activeAnim = null;
  let dxCurrent = 0;

  return attachDrag(screenEl, {
    axis: 'x',
    edgeOnly: true,
    edgeWidth: 26,
    onStart: () => { activeAnim?.cancel(); },
    onMove: ({ dx }) => {
      if (dx < 0) return;
      dxCurrent = dx;
      screenEl.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0)`;
      if (backgroundEl && !isReducedMotion()) {
        const progress = Math.min(1, dx / Math.max(240, window.innerWidth));
        const bgX = -30 + 30 * progress;
        backgroundEl.style.transform = `translate3d(${bgX.toFixed(1)}%, 0, 0)`;
      }
    },
    onEnd: ({ vx }) => {
      const width = window.innerWidth || 390;
      const shouldCommit = dxCurrent > width * 0.35 || vx > 650;
      activeAnim = animateSpring({
        from: dxCurrent,
        to: shouldCommit ? width : 0,
        velocity: vx,
        spring: SPRING.smooth,
        element: screenEl,
        onUpdate: (x) => {
          screenEl.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
        },
        onComplete: () => {
          screenEl.style.transform = '';
          if (backgroundEl) backgroundEl.style.transform = '';
          if (shouldCommit) {
            haptic('light');
            onBack?.();
          }
        },
      });
    },
  });
}

export async function runSharedTransition(elements, mutateFn) {
  if (!isReducedMotion() && typeof document.startViewTransition === 'function') {
    const vt = document.startViewTransition(mutateFn);
    try { await vt.finished; } catch {}
    return;
  }
  const snap = captureFlip(elements || []);
  await mutateFn();
  await playFlip(snap);
}

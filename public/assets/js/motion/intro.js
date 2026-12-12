/**
 * Veilnote Launch Intro (Section 5.1)
 * First launch: ~2.4s (stroke draw, fold settle, veil sweep, letter stagger), skippable by tap.
 * Returning launch: ~650ms fade & settle. Reduced motion: 200ms crossfade.
 */

import { isReducedMotion } from './tokens.js';

const WORDMARK = 'Veilnote';

export function playLaunchIntro({ isFirstLaunch = false, forceFull = false, onComplete } = {}) {
  const full = forceFull || isFirstLaunch;
  const reduced = isReducedMotion();
  const durationMs = reduced ? 200 : full ? 2400 : 680;

  const overlay = document.createElement('div');
  overlay.className = `vn-intro-overlay ${full ? 'is-full' : 'is-returning'}`;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Veilnote launch');

  const letters = WORDMARK.split('').map(
    (ch, i) => `<span class="vn-intro-letter" style="--i:${i}">${ch}</span>`
  ).join('');

  overlay.innerHTML = `
    <div class="vn-intro-bg"></div>
    <button type="button" class="vn-intro-skip" aria-label="Skip intro">Skip</button>
    <div class="vn-intro-center">
      <svg class="vn-intro-svg" width="88" height="88" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="vn-i-ind" x1="16" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#7C8CFF"/>
            <stop offset="100%" stop-color="#5B6CFF"/>
          </linearGradient>
        </defs>
        <path class="vn-i-page" pathLength="1" d="M18 14C18 12.8954 18.8954 12 20 12H37L46 21V50C46 51.1046 45.1046 52 44 52H20C18.8954 52 18 51.1046 18 50V14Z" stroke="url(#vn-i-ind)" stroke-width="3.2" stroke-linejoin="round"/>
        <path class="vn-i-fold" pathLength="1" d="M37 12V19C37 20.1046 37.8954 21 39 21H46" stroke="#E6B87A" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
        <path class="vn-i-veil-fill" d="M18 35C25 30 39 40 46 33V50C46 51.1046 45.1046 52 44 52H20C18.8954 52 18 51.1046 18 50V35Z" fill="url(#vn-i-ind)"/>
        <path class="vn-i-veil-line" pathLength="1" d="M18 35C25 30 39 40 46 33" stroke="#E6B87A" stroke-width="2.4" stroke-linecap="round"/>
      </svg>
      <div class="vn-intro-wordmark" aria-label="Veilnote">${letters}</div>
      <div class="vn-intro-tagline">Write openly. Hide quietly.</div>
    </div>
  `;

  document.body.appendChild(overlay);
  const skipBtn = overlay.querySelector('.vn-intro-skip');
  skipBtn.focus();

  let done = false;
  let timer = 0;

  function finish() {
    if (done) return;
    done = true;
    clearTimeout(timer);
    overlay.classList.add('is-exiting');
    setTimeout(() => {
      overlay.remove();
      onComplete?.();
    }, reduced ? 140 : 340);
  }

  skipBtn.addEventListener('click', finish);
  overlay.addEventListener('click', (e) => {
    if (e.target !== skipBtn) finish();
  });

  timer = setTimeout(finish, durationMs);
  return finish;
}

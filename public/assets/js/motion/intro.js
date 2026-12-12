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
          <linearGradient id="vn-i-ind" x1="14" y1="10" x2="50" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#8B9BFF"/>
            <stop offset="100%" stop-color="#4D5EFF"/>
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="15" fill="#0E1116" stroke="rgba(255,255,255,0.09)" stroke-width="1.5"/>
        <path class="vn-i-page" pathLength="1" d="M14 16C14 12.6863 16.6863 10 20 10H23.5L32 28.5L40.5 10H44C47.3137 10 50 12.6863 50 16V31.5C43 28 37.5 37.5 32 39.5C26.5 37.5 21 28 14 31.5V16Z" fill="url(#vn-i-ind)" fill-opacity="0.20" stroke="url(#vn-i-ind)" stroke-width="2.8" stroke-linejoin="round"/>
        <path class="vn-i-veil-fill" d="M14 35.5C21 31 26.5 41.5 32 43.5C37.5 41.5 43 31 50 35.5V48C50 51.3137 47.3137 54 44 54H20C16.6863 54 14 51.3137 14 48V35.5Z" fill="url(#vn-i-ind)"/>
        <path class="vn-i-veil-line" pathLength="1" d="M14 35.5C21 31 26.5 41.5 32 43.5C37.5 41.5 43 31 50 35.5" stroke="#E6B87A" stroke-width="2.8" stroke-linecap="round"/>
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

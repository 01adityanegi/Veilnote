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
          <linearGradient id="vn-i-bg" x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#181E2C"/>
            <stop offset="100%" stop-color="#0B0E14"/>
          </linearGradient>
          <linearGradient id="vn-i-ind" x1="17" y1="28" x2="47" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#8B9BFF"/>
            <stop offset="100%" stop-color="#4D5EFF"/>
          </linearGradient>
          <linearGradient id="vn-i-amb" x1="37" y1="10" x2="47" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#F0C78E"/>
            <stop offset="100%" stop-color="#D49B54"/>
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="url(#vn-i-bg)" stroke="rgba(255,255,255,0.09)" stroke-width="1.5"/>
        <path class="vn-i-page" pathLength="1" d="M17 13.5C17 11.567 18.567 10 20.5 10H37.5L47 19.5V50.5C47 52.433 45.433 54 43.5 54H20.5C18.567 54 17 52.433 17 50.5V13.5Z" fill="#212838" stroke="url(#vn-i-ind)" stroke-width="1.8" stroke-linejoin="round"/>
        <path class="vn-i-fold" pathLength="1" d="M37.5 10V17.5C37.5 18.6046 38.3954 19.5 39.5 19.5H47L37.5 10Z" fill="url(#vn-i-amb)" stroke="url(#vn-i-amb)" stroke-width="1"/>
        <path class="vn-i-veil-fill" d="M17 34.5C23.5 29.5 29 41.5 34.5 38C40 34.5 42.5 30 47 32V50.5C47 52.433 45.433 54 43.5 54H20.5C18.567 54 17 52.433 17 50.5V34.5Z" fill="url(#vn-i-ind)"/>
        <path class="vn-i-veil-line" pathLength="1" d="M17 34.5C23.5 29.5 29 41.5 34.5 38C40 34.5 42.5 30 47 32" stroke="url(#vn-i-amb)" stroke-width="2.2" stroke-linecap="round"/>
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

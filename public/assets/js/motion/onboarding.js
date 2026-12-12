/**
 * Veilnote First-Run Onboarding (Section 5.2)
 * 4 screens, skippable, horizontal swipe with parallax, stretching dot indicator,
 * self-drawing line-art illustrations, zero emoji.
 */

import { SPRING, isReducedMotion } from './tokens.js';
import { attachDrag } from './gestures.js';
import { animateSpring } from './spring.js';
import { haptic } from './haptics.js';

const SLIDES = [
  {
    title: 'Write and organize',
    body: 'Capture notes, structure tasks, and set timely reminders that stay with you offline.',
    svg: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" class="vn-ob-art">
      <rect x="24" y="18" width="72" height="84" rx="12" stroke="var(--accent)"/>
      <line x1="38" y1="42" x2="82" y2="42"/>
      <line x1="38" y1="58" x2="74" y2="58"/>
      <line x1="38" y1="74" x2="62" y2="74" stroke="var(--accent-warm)"/>
    </svg>`,
  },
  {
    title: 'Build habits',
    body: 'Track daily rituals with calm streaks, flexible freezes, and clear progress rings.',
    svg: `<svg viewBox="0 0 120 120" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" class="vn-ob-art">
      <circle cx="60" cy="60" r="36" stroke="var(--border)"/>
      <circle cx="60" cy="60" r="36" stroke="var(--success)" stroke-dasharray="170 226"/>
      <path d="M44 61l11 11 22-24" stroke="var(--accent-warm)" stroke-width="3"/>
    </svg>`,
  },
  {
    title: 'Draw and speak',
    body: 'Sketch ideas on an infinite whiteboard or record voice notes transcribed on-device.',
    svg: `<svg viewBox="0 0 120 120" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" class="vn-ob-art">
      <path d="M24 78c14-28 28 12 42-18s20-10 30-22" stroke="var(--accent)"/>
      <rect x="48" y="24" width="24" height="38" rx="12" stroke="var(--accent-warm)"/>
      <path d="M38 50a22 22 0 0 0 44 0" stroke="var(--text-muted)"/>
    </svg>`,
  },
  {
    title: 'Share with friends',
    body: 'Collaborate on notes, cheer consistency, earn points, and explore the gallery.',
    svg: `<svg viewBox="0 0 120 120" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" class="vn-ob-art">
      <circle cx="44" cy="48" r="14" stroke="var(--accent)"/>
      <circle cx="78" cy="52" r="12" stroke="var(--accent-warm)"/>
      <path d="M22 90c4-14 40-14 44 0" stroke="var(--accent)"/>
      <path d="M62 90c3-11 30-11 34 0" stroke="var(--accent-warm)"/>
    </svg>`,
  },
];

export function showOnboarding({ onComplete } = {}) {
  let index = 0;
  let offsetX = 0;
  let activeAnim = null;

  const root = document.createElement('div');
  root.className = 'vn-ob-overlay';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Welcome to Veilnote');

  root.innerHTML = `
    <div class="vn-ob-top">
      <button type="button" class="vn-ob-skip">Skip</button>
    </div>
    <div class="vn-ob-viewport">
      <div class="vn-ob-track">
        ${SLIDES.map((s) => `
          <div class="vn-ob-slide">
            <div class="vn-ob-illus">${s.svg}</div>
            <h2 class="vn-ob-title">${s.title}</h2>
            <p class="vn-ob-body">${s.body}</p>
          </div>
        `).join('')}
      </div>
    </div>
    <div class="vn-ob-footer">
      <div class="vn-ob-dots" aria-hidden="true">
        ${SLIDES.map((_, i) => `<span class="vn-ob-dot ${i === 0 ? 'is-active' : ''}"></span>`).join('')}
      </div>
      <button type="button" class="btn btn-primary vn-ob-next">Next</button>
    </div>
  `;

  document.body.appendChild(root);

  const track = root.querySelector('.vn-ob-track');
  const nextBtn = root.querySelector('.vn-ob-next');
  const skipBtn = root.querySelector('.vn-ob-skip');
  const dots = Array.from(root.querySelectorAll('.vn-ob-dot'));
  const illus = Array.from(root.querySelectorAll('.vn-ob-illus'));

  function updateUi() {
    dots.forEach((d, i) => d.classList.toggle('is-active', i === index));
    nextBtn.textContent = index === SLIDES.length - 1 ? 'Get started' : 'Next';
  }

  function setTrackX(x) {
    offsetX = x;
    track.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
    if (!isReducedMotion()) {
      const w = root.clientWidth || 390;
      illus.forEach((el, i) => {
        const dist = x + i * w;
        el.style.transform = `translate3d(${(dist * 0.16).toFixed(1)}px, 0, 0)`;
      });
    }
  }

  function goTo(nextIdx, vel = 0) {
    index = Math.max(0, Math.min(SLIDES.length - 1, nextIdx));
    updateUi();
    const targetX = -index * (root.clientWidth || 390);
    activeAnim?.cancel();
    activeAnim = animateSpring({
      from: offsetX,
      to: targetX,
      velocity: vel,
      spring: SPRING.gentle,
      element: track,
      onUpdate: setTrackX,
    });
  }

  function finish() {
    activeAnim?.cancel();
    root.remove();
    onComplete?.();
  }

  attachDrag(root.querySelector('.vn-ob-viewport'), {
    axis: 'x',
    onStart: () => { activeAnim?.cancel(); },
    onMove: ({ dx }) => {
      const base = -index * (root.clientWidth || 390);
      setTrackX(base + dx);
    },
    onEnd: ({ dx, vx }) => {
      const w = root.clientWidth || 390;
      if (dx < -w * 0.25 || vx < -450) {
        haptic('selection');
        goTo(index + 1, vx);
      } else if (dx > w * 0.25 || vx > 450) {
        haptic('selection');
        goTo(index - 1, vx);
      } else {
        goTo(index, vx);
      }
    },
  });

  nextBtn.addEventListener('click', () => {
    haptic('light');
    if (index < SLIDES.length - 1) goTo(index + 1);
    else finish();
  });
  skipBtn.addEventListener('click', finish);
  nextBtn.focus();

  return finish;
}

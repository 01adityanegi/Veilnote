/**
 * Veilnote Motion Tokens & Accessibility Preferences
 */

export const SPRING = {
  snappy: { response: 0.30, dampingFraction: 0.85, css: 'var(--spring-snappy)', durMs: 420 },
  smooth: { response: 0.45, dampingFraction: 0.88, css: 'var(--spring-smooth)', durMs: 560 },
  bouncy: { response: 0.50, dampingFraction: 0.62, css: 'var(--spring-bouncy)', durMs: 640 },
  gentle: { response: 0.65, dampingFraction: 0.95, css: 'var(--spring-gentle)', durMs: 760 },
};

export const EASE = {
  outQuick: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  standard: 'cubic-bezier(0.32, 0.72, 0, 1)',
};

export const PRESS_SCALE = {
  default: 0.96,
  card: 0.98,
  icon: 0.90,
};

export const STAGGER = {
  stepMs: 35,
  maxItems: 8,
};

export const DUR = {
  fast: 120,
  base: 220,
  slow: 360,
};

let timeScale = 1;
let reduceMotionOverride = null; // null = follow OS, true/false = override
let reduceTransparencyOverride = null;

export function getTimeScale() {
  return timeScale;
}

export function setTimeScale(scale) {
  timeScale = Math.max(0.05, Math.min(2, Number(scale) || 1));
}

export function isReducedMotion() {
  if (reduceMotionOverride !== null) return reduceMotionOverride;
  return typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function setReducedMotionOverride(val) {
  reduceMotionOverride = val === null ? null : Boolean(val);
  if (typeof document !== 'undefined') {
    if (reduceMotionOverride === null) {
      delete document.documentElement.dataset.reduceMotion;
    } else {
      document.documentElement.dataset.reduceMotion = String(reduceMotionOverride);
    }
  }
}

export function isReducedTransparency() {
  if (reduceTransparencyOverride !== null) return reduceTransparencyOverride;
  return typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
}

export function setReducedTransparencyOverride(val) {
  reduceTransparencyOverride = val === null ? null : Boolean(val);
  if (typeof document !== 'undefined') {
    if (reduceTransparencyOverride === null) {
      delete document.documentElement.dataset.reduceTransparency;
    } else {
      document.documentElement.dataset.reduceTransparency = String(reduceTransparencyOverride);
    }
  }
}

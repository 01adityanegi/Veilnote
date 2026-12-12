/**
 * Adaptive 60/120 Hz Animation Scheduler
 * Pauses when tab is hidden; stops rAF when idle; detects weak devices via frame-time sampling.
 */

import { getTimeScale } from './tokens.js';

const tasks = new Set();
let rafId = 0;
let lastTs = 0;
let slowFrames = 0;
let weakDevice = false;
let lastFrameMs = 16.67;

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastTs = 0;
    } else if (tasks.size > 0 && !rafId) {
      lastTs = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  });
}

function tick(now) {
  rafId = 0;
  if (typeof document !== 'undefined' && document.hidden) return;

  const rawDt = lastTs ? Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000)) : 1 / 60;
  lastTs = now;
  lastFrameMs = rawDt * 1000;

  if (lastFrameMs > 26) {
    slowFrames++;
    if (slowFrames >= 8) weakDevice = true;
  } else if (slowFrames > 0) {
    slowFrames--;
  }

  const dt = rawDt * getTimeScale();
  for (const task of Array.from(tasks)) {
    const keep = task(dt, now);
    if (keep === false) tasks.delete(task);
  }

  if (tasks.size > 0) {
    rafId = requestAnimationFrame(tick);
  } else {
    lastTs = 0;
  }
}

export const scheduler = {
  add(fn) {
    tasks.add(fn);
    if (!rafId && (typeof document === 'undefined' || !document.hidden)) {
      lastTs = performance.now();
      rafId = requestAnimationFrame(tick);
    }
    return () => tasks.delete(fn);
  },
  remove(fn) {
    tasks.delete(fn);
  },
  isWeakDevice() {
    return weakDevice;
  },
  getLastFrameMs() {
    return lastFrameMs;
  },
  activeCount() {
    return tasks.size;
  },
};

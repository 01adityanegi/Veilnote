/**
 * Spring Physics Solver & CSS linear() Generator
 * Supports (response, dampingFraction) or (stiffness, damping, mass),
 * initial velocity, live retargeting, and settle threshold.
 */

import { scheduler } from './scheduler.js';
import { isReducedMotion } from './tokens.js';

export function createSpring(opts = {}) {
  const mass = opts.mass ?? 1;
  let omega;
  let zeta;

  if (opts.stiffness !== undefined) {
    const k = opts.stiffness;
    const c = opts.damping ?? 2 * Math.sqrt(k * mass);
    omega = Math.sqrt(k / mass);
    zeta = c / (2 * Math.sqrt(k * mass));
  } else {
    const response = Math.max(0.08, opts.response ?? 0.45);
    omega = (2 * Math.PI) / response;
    zeta = Math.max(0.1, opts.dampingFraction ?? 0.88);
  }

  let value = opts.from ?? 0;
  let target = opts.to ?? 1;
  let velocity = opts.velocity ?? 0;
  const precision = opts.precision ?? 0.001;

  return {
    get value() { return value; },
    get target() { return target; },
    get velocity() { return velocity; },
    retarget(newTarget, newVelocity) {
      target = newTarget;
      if (newVelocity !== undefined) velocity = newVelocity;
    },
    step(dt) {
      const subSteps = 4;
      const h = Math.min(dt, 0.05) / subSteps;
      for (let i = 0; i < subSteps; i++) {
        const accel = -omega * omega * (value - target) - 2 * zeta * omega * velocity;
        velocity += accel * h;
        value += velocity * h;
      }
      const done = Math.abs(value - target) < precision && Math.abs(velocity) < precision * 4;
      if (done) {
        value = target;
        velocity = 0;
      }
      return { value, velocity, done };
    },
  };
}

export function springToLinearCss(preset = {}, steps = 20) {
  const spring = createSpring({ ...preset, from: 0, to: 1, velocity: 0, precision: 0.0005 });
  const totalTime = (preset.response ?? 0.45) * 1.45;
  const dt = 1 / 240;
  const samples = [];
  for (let t = 0; t <= totalTime; t += dt) {
    samples.push(spring.step(dt).value);
  }
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const idx = Math.min(samples.length - 1, Math.round((i / steps) * (samples.length - 1)));
    out.push(i === 0 ? '0' : i === steps ? '1' : samples[idx].toFixed(4));
  }
  return {
    easing: `linear(${out.join(', ')})`,
    durationMs: Math.round(totalTime * 1000),
  };
}

export function animateSpring(opts) {
  const {
    from = 0,
    to = 1,
    velocity = 0,
    spring: preset = {},
    element = null,
    willChange = 'transform',
    onUpdate,
    onComplete,
  } = opts;

  if (isReducedMotion() || scheduler.isWeakDevice()) {
    onUpdate?.(to);
    onComplete?.();
    return { cancel() {}, retarget() {} };
  }

  if (element && willChange) element.style.willChange = willChange;
  const sim = createSpring({ ...preset, from, to, velocity });
  let cancelled = false;

  const stop = scheduler.add((dt) => {
    if (cancelled) return false;
    const res = sim.step(dt);
    onUpdate?.(res.value, res.velocity);
    if (res.done) {
      if (element && willChange) element.style.willChange = '';
      onComplete?.();
      return false;
    }
    return true;
  });

  return {
    retarget(nextTo, nextVel) {
      sim.retarget(nextTo, nextVel);
    },
    cancel() {
      cancelled = true;
      stop();
      if (element && willChange) element.style.willChange = '';
    },
  };
}

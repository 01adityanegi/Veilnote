/**
 * Veilnote Motion Lab (Hidden Developer Route: #motion-lab or ?dev=motion-lab)
 * Preview and tune tokens, springs, slow-motion speed, haptics, and button states.
 */

import {
  SPRING,
  getTimeScale,
  setTimeScale,
  isReducedMotion,
  setReducedMotionOverride,
  isReducedTransparency,
  setReducedTransparencyOverride,
  animateSpring,
  springToLinearCss,
  attachDrag,
  rubberBand,
  haptic,
  withButtonLoading,
  scheduler,
} from './index.js';

export function renderMotionLab(container) {
  if (!container) return;
  let activePreset = 'smooth';
  let responseVal = SPRING[activePreset].response;
  let dampingVal = SPRING[activePreset].dampingFraction;

  container.innerHTML = `
    <section class="motion-lab" aria-label="Motion Lab Developer Tool">
      <div class="card" style="padding:16px;margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px;">
          <h2 style="font-family:var(--font-serif);font-size:var(--text-lg);margin:0;">Motion Lab</h2>
          <span class="font-mono" id="ml-fps" style="font-size:var(--text-xs);color:var(--text-muted);">16.7 ms | idle</span>
        </div>
        <p style="font-size:var(--text-sm);color:var(--text-muted);margin:0 0 12px;">
          Tune spring response, damping, and global time scale. Drag or tap the puck to test interruptible retargeting.
        </p>

        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;" id="ml-presets">
          ${Object.keys(SPRING).map((k) => `<button type="button" class="chip ${k === activePreset ? 'is-active' : ''}" data-preset="${k}">${k}</button>`).join('')}
        </div>

        <div style="display:grid;gap:10px;margin-bottom:14px;">
          <label style="display:flex;justify-content:space-between;font-size:var(--text-xs);">
            <span>Slow-motion scale: <strong id="ml-scale-val">${getTimeScale().toFixed(2)}x</strong></span>
            <input type="range" id="ml-scale" min="0.1" max="1.0" step="0.05" value="${getTimeScale()}">
          </label>
          <label style="display:flex;justify-content:space-between;font-size:var(--text-xs);">
            <span>Response (s): <strong id="ml-resp-val">${responseVal.toFixed(2)}</strong></span>
            <input type="range" id="ml-resp" min="0.15" max="1.0" step="0.01" value="${responseVal}">
          </label>
          <label style="display:flex;justify-content:space-between;font-size:var(--text-xs);">
            <span>Damping: <strong id="ml-damp-val">${dampingVal.toFixed(2)}</strong></span>
            <input type="range" id="ml-damp" min="0.30" max="1.20" step="0.01" value="${dampingVal}">
          </label>
        </div>

        <div id="ml-stage" style="position:relative;height:120px;border-radius:var(--radius-card);background:var(--surface-2);border:1px solid var(--border);overflow:hidden;touch-action:none;display:flex;align-items:center;padding:16px;">
          <div id="ml-puck" style="width:52px;height:52px;border-radius:14px;background:var(--accent);box-shadow:var(--shadow-md);cursor:grab;display:flex;align-items:center;justify-content:center;color:#fff;font-size:var(--text-xs);font-weight:600;user-select:none;">Drag</div>
        </div>
        <div style="display:flex;gap:8px;margin-top:10px;">
          <button type="button" class="btn btn-primary" id="ml-spring-toggle">Animate Puck</button>
          <button type="button" class="btn btn-secondary" id="ml-btn-ok">Test Success</button>
          <button type="button" class="btn btn-secondary" id="ml-btn-err">Test Error Shake</button>
        </div>
        <pre id="ml-linear-out" class="font-mono" style="margin-top:10px;padding:10px;border-radius:var(--radius-sm);background:var(--bg);font-size:11px;overflow-x:auto;color:var(--text-muted);"></pre>
      </div>

      <div class="card" style="padding:16px;margin-bottom:14px;">
        <h3 style="font-size:var(--text-md);margin:0 0 10px;">Accessibility &amp; Haptics</h3>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <button type="button" class="chip ${isReducedMotion() ? 'is-active' : ''}" id="ml-rm-toggle">Reduce Motion: ${isReducedMotion() ? 'ON' : 'OFF'}</button>
          <button type="button" class="chip ${isReducedTransparency() ? 'is-active' : ''}" id="ml-rt-toggle">Reduce Transparency: ${isReducedTransparency() ? 'ON' : 'OFF'}</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${['selection', 'light', 'medium', 'success', 'warning', 'error'].map((h) => `<button type="button" class="btn btn-secondary" data-haptic-test="${h}">${h}</button>`).join('')}
        </div>
      </div>
    </section>
  `;

  const puck = container.querySelector('#ml-puck');
  const stage = container.querySelector('#ml-stage');
  const linearOut = container.querySelector('#ml-linear-out');
  const fpsEl = container.querySelector('#ml-fps');
  let targetRight = false;
  let currentX = 0;
  let activeSpring = null;

  function updateLinearPreview() {
    const { easing, durationMs } = springToLinearCss({ response: responseVal, dampingFraction: dampingVal });
    linearOut.textContent = `duration: ${durationMs}ms\n${easing}`;
  }
  updateLinearPreview();

  function springTo(toX, vel = 0) {
    activeSpring?.cancel();
    activeSpring = animateSpring({
      from: currentX,
      to: toX,
      velocity: vel,
      spring: { response: responseVal, dampingFraction: dampingVal },
      element: puck,
      onUpdate: (x) => {
        currentX = x;
        puck.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
        fpsEl.textContent = `${scheduler.getLastFrameMs().toFixed(1)} ms | ${scheduler.isWeakDevice() ? 'weak' : '60/120Hz'}`;
      },
      onComplete: () => {
        fpsEl.textContent = `${scheduler.getLastFrameMs().toFixed(1)} ms | idle`;
      },
    });
  }

  attachDrag(puck, {
    axis: 'x',
    onStart: () => { activeSpring?.cancel(); },
    onMove: ({ dx }) => {
      const max = Math.max(40, stage.clientWidth - 84);
      const raw = (targetRight ? max : 0) + dx;
      const clamped = raw < 0 ? rubberBand(raw, 120) : raw > max ? max + rubberBand(raw - max, 120) : raw;
      currentX = clamped;
      puck.style.transform = `translate3d(${clamped.toFixed(2)}px, 0, 0)`;
    },
    onEnd: ({ vx }) => {
      const max = Math.max(40, stage.clientWidth - 84);
      targetRight = currentX + vx * 0.12 > max / 2;
      springTo(targetRight ? max : 0, vx);
    },
  });

  container.querySelector('#ml-spring-toggle').addEventListener('click', () => {
    const max = Math.max(40, stage.clientWidth - 84);
    targetRight = !targetRight;
    springTo(targetRight ? max : 0, 0);
  });

  container.querySelector('#ml-presets').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (!btn) return;
    activePreset = btn.dataset.preset;
    responseVal = SPRING[activePreset].response;
    dampingVal = SPRING[activePreset].dampingFraction;
    container.querySelector('#ml-resp').value = responseVal;
    container.querySelector('#ml-damp').value = dampingVal;
    container.querySelector('#ml-resp-val').textContent = responseVal.toFixed(2);
    container.querySelector('#ml-damp-val').textContent = dampingVal.toFixed(2);
    container.querySelectorAll('#ml-presets .chip').forEach((c) => c.classList.toggle('is-active', c === btn));
    updateLinearPreview();
  });

  container.querySelector('#ml-scale').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    setTimeScale(v);
    container.querySelector('#ml-scale-val').textContent = `${v.toFixed(2)}x`;
  });

  container.querySelector('#ml-resp').addEventListener('input', (e) => {
    responseVal = Number(e.target.value);
    container.querySelector('#ml-resp-val').textContent = responseVal.toFixed(2);
    updateLinearPreview();
  });

  container.querySelector('#ml-damp').addEventListener('input', (e) => {
    dampingVal = Number(e.target.value);
    container.querySelector('#ml-damp-val').textContent = dampingVal.toFixed(2);
    updateLinearPreview();
  });

  container.querySelector('#ml-btn-ok').addEventListener('click', (e) => {
    withButtonLoading(e.currentTarget, () => new Promise((r) => setTimeout(r, 600))).catch(() => {});
  });

  container.querySelector('#ml-btn-err').addEventListener('click', (e) => {
    withButtonLoading(e.currentTarget, () => new Promise((_, rej) => setTimeout(() => rej(new Error('Demo error')), 500))).catch(() => {});
  });

  container.querySelector('#ml-rm-toggle').addEventListener('click', (e) => {
    const next = !isReducedMotion();
    setReducedMotionOverride(next);
    e.currentTarget.textContent = `Reduce Motion: ${next ? 'ON' : 'OFF'}`;
    e.currentTarget.classList.toggle('is-active', next);
  });

  container.querySelector('#ml-rt-toggle').addEventListener('click', (e) => {
    const next = !isReducedTransparency();
    setReducedTransparencyOverride(next);
    e.currentTarget.textContent = `Reduce Transparency: ${next ? 'ON' : 'OFF'}`;
    e.currentTarget.classList.toggle('is-active', next);
  });

  container.querySelectorAll('[data-haptic-test]').forEach((btn) => {
    btn.addEventListener('click', () => haptic(btn.dataset.hapticTest));
  });
}

/**
 * Pointer Events Gesture Layer
 * Velocity tracking, iOS rubber-band resistance, axis locking, and edge detection.
 */

export function rubberBand(offset, dimension = 300, coeff = 0.55) {
  const abs = Math.abs(offset);
  const res = (abs * coeff * dimension) / (dimension + coeff * abs);
  return offset < 0 ? -res : res;
}

export function attachDrag(el, opts = {}) {
  const {
    axis = 'both', // 'x' | 'y' | 'both'
    edgeOnly = false,
    edgeWidth = 24,
    lockThreshold = 8,
    preserveTouchAction = false,
    onStart,
    onMove,
    onEnd,
  } = opts;

  if (!preserveTouchAction) {
    if (axis === 'x') el.style.touchAction = 'pan-y';
    else if (axis === 'y') el.style.touchAction = 'pan-x';
  }

  let activeId = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let lastT = 0;
  let vx = 0;
  let vy = 0;
  let lockedAxis = null;
  let started = false;

  function onDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (edgeOnly && e.clientX > edgeWidth) return;
    activeId = e.pointerId;
    startX = lastX = e.clientX;
    startY = lastY = e.clientY;
    lastT = performance.now();
    vx = 0;
    vy = 0;
    lockedAxis = null;
    started = false;
  }

  function onPointerMove(e) {
    if (e.pointerId !== activeId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!started) {
      if (Math.hypot(dx, dy) < lockThreshold) return;
      if (axis === 'x' && Math.abs(dy) > Math.abs(dx)) {
        activeId = null;
        return;
      }
      if (axis === 'y' && Math.abs(dx) > Math.abs(dy)) {
        activeId = null;
        return;
      }
      lockedAxis = axis === 'both' ? (Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y') : axis;
      started = true;
      try { el.setPointerCapture(e.pointerId); } catch {}
      if (onStart?.({ x: e.clientX, y: e.clientY, axis: lockedAxis, event: e }) === false) {
        activeId = null;
        return;
      }
    }

    const now = performance.now();
    const dt = Math.max(1, now - lastT) / 1000;
    const instVx = (e.clientX - lastX) / dt;
    const instVy = (e.clientY - lastY) / dt;
    vx = vx * 0.4 + instVx * 0.6;
    vy = vy * 0.4 + instVy * 0.6;
    lastX = e.clientX;
    lastY = e.clientY;
    lastT = now;

    onMove?.({ dx, dy, vx, vy, axis: lockedAxis, event: e });
  }

  function onUp(e) {
    if (e.pointerId !== activeId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (started) {
      try { el.releasePointerCapture(e.pointerId); } catch {}
      onEnd?.({ dx, dy, vx, vy, axis: lockedAxis, cancelled: e.type === 'pointercancel', event: e });
    }
    activeId = null;
    started = false;
  }

  el.addEventListener('pointerdown', onDown, { passive: true });
  el.addEventListener('pointermove', onPointerMove, { passive: true });
  el.addEventListener('pointerup', onUp, { passive: true });
  el.addEventListener('pointercancel', onUp, { passive: true });

  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onPointerMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
  };
}

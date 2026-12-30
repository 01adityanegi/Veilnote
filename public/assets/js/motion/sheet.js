/**
 * iOS-style Detent Bottom Sheet & Alert Dialog Motion
 * Supports medium/large detents, drag handle, velocity snapping,
 * rubber-banding beyond limits, drag-to-dismiss, scroll hand-off,
 * and background card-stack scale (0.94).
 */

import { SPRING, isReducedMotion } from './tokens.js';
import { animateSpring } from './spring.js';
import { attachDrag, rubberBand } from './gestures.js';
import { haptic } from './haptics.js';

let activeSheetCleanup = null;

export function enhanceBottomSheet(backdropEl, opts = {}) {
  if (!backdropEl) return () => {};
  const sheet = backdropEl.querySelector('.bottom-sheet, .sheet') || backdropEl.firstElementChild;
  if (!sheet) return () => {};

  const appShell = document.getElementById('app');
  const body = sheet.querySelector('.sheet-body, #sheet-body');
  let handle = sheet.querySelector('.sheet-handle');
  if (!handle) {
    handle = document.createElement('div');
    handle.className = 'sheet-handle';
    handle.setAttribute('aria-hidden', 'true');
    sheet.prepend(handle);
  }

  let currentY = 0;
  let detent = 'medium'; // 'medium' | 'large'
  let activeAnim = null;

  const getMediumOffset = () => {
    const h = sheet.offsetHeight || 0;
    const maxVisible = Math.round(window.innerHeight * 0.72);
    return h > maxVisible ? h - maxVisible : 0;
  };

  function setSheetOffset(y) {
    currentY = y;
    sheet.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
    if (appShell && !isReducedMotion()) {
      const progress = Math.max(0, Math.min(1, 1 - y / Math.max(200, window.innerHeight * 0.6)));
      const scale = 1 - 0.06 * progress;
      appShell.style.transform = `scale(${scale.toFixed(4)})`;
      appShell.style.borderRadius = `${(16 * progress).toFixed(1)}px`;
    }
    if (body) {
      body.style.overflowY = y <= 8 ? 'auto' : 'hidden';
    }
  }

  function springToOffset(targetY, velocity = 0, onDone) {
    activeAnim?.cancel();
    activeAnim = animateSpring({
      from: currentY,
      to: targetY,
      velocity,
      spring: SPRING.smooth,
      element: sheet,
      onUpdate: setSheetOffset,
      onComplete: onDone,
    });
  }

  function open() {
    currentY = window.innerHeight * 0.65;
    detent = opts.initialDetent || 'medium';
    const target = detent === 'large' ? 0 : getMediumOffset();
    if (appShell && !isReducedMotion()) appShell.classList.add('is-card-stacked');
    springToOffset(target, 0);
  }

  function dismiss(vel = 0) {
    activeAnim?.cancel();
    if (appShell) {
      appShell.style.transform = '';
      appShell.style.borderRadius = '';
      appShell.classList.remove('is-card-stacked');
    }
    opts.onDismiss?.();
    if (isReducedMotion()) {
      sheet.style.transform = '';
      return;
    }
    springToOffset(window.innerHeight * 0.75, vel, () => {
      sheet.style.transform = '';
    });
  }

  const detach = attachDrag(sheet, {
    axis: 'y',
    onStart: ({ event }) => {
      // Scroll hand-off: only drag sheet if handle is grabbed or body is at scrollTop === 0
      if (body && body.contains(event.target) && body.scrollTop > 0 && detent === 'large') {
        return false;
      }
      activeAnim?.cancel();
      return true;
    },
    onMove: ({ dy }) => {
      const base = detent === 'large' ? 0 : getMediumOffset();
      const raw = base + dy;
      const y = raw < 0 ? rubberBand(raw, 160) : raw;
      setSheetOffset(y);
    },
    onEnd: ({ vy }) => {
      const dismissThreshold = window.innerHeight * 0.52;
      if (currentY > dismissThreshold || vy > 750) {
        haptic('light');
        dismiss(vy);
        return;
      }
      const mid = getMediumOffset();
      if (currentY < mid * 0.55 || vy < -500) {
        detent = 'large';
        haptic('selection');
        springToOffset(0, vy);
      } else {
        detent = 'medium';
        haptic('selection');
        springToOffset(mid, vy);
      }
    },
  });

  open();
  activeSheetCleanup = () => {
    detach();
    dismiss(0);
  };
  return activeSheetCleanup;
}

export function openAlertDialog({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', destructive = false, onConfirm }) {
  const overlay = document.createElement('div');
  overlay.className = 'vn-dialog-backdrop';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="vn-dialog glass-surface">
      <h3 class="vn-dialog-title"></h3>
      <p class="vn-dialog-msg"></p>
      <div class="vn-dialog-actions">
        <button type="button" class="btn btn-secondary vn-dialog-cancel"></button>
        <button type="button" class="btn ${destructive ? 'btn-danger' : 'btn-primary'} vn-dialog-confirm"></button>
      </div>
    </div>
  `;
  overlay.querySelector('.vn-dialog-title').textContent = title;
  overlay.querySelector('.vn-dialog-msg').textContent = message;
  overlay.querySelector('.vn-dialog-cancel').textContent = cancelLabel;
  overlay.querySelector('.vn-dialog-confirm').textContent = confirmLabel;

  document.body.appendChild(overlay);
  const dialog = overlay.querySelector('.vn-dialog');

  if (!isReducedMotion()) {
    dialog.style.opacity = '0';
    dialog.style.transform = 'scale(0.9)';
    requestAnimationFrame(() => {
      dialog.style.transition = `transform var(--dur-spring-smooth) var(--spring-smooth), opacity var(--dur-fast) var(--ease-out-quick)`;
      dialog.style.opacity = '1';
      dialog.style.transform = 'scale(1)';
    });
  }

  function close() {
    overlay.remove();
  }

  overlay.querySelector('.vn-dialog-cancel').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  overlay.querySelector('.vn-dialog-confirm').addEventListener('click', () => {
    haptic(destructive ? 'warning' : 'light');
    close();
    onConfirm?.();
  });
  return close;
}

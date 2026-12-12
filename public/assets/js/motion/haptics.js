/**
 * Veilnote Haptics Hook
 * Android: navigator.vibrate patterns.
 * iOS 17.4+: hidden <input type="checkbox" switch> label click technique.
 * Fails silently when unsupported; respects user hapticsEnabled setting.
 */

import { triggerNativeHaptic } from '../core/native_bridge.js';

let hapticsEnabled = true;
let iosSwitchLabel = null;

const VIBRATE_PATTERNS = {
  selection: 8,
  light: 12,
  medium: 22,
  success: [10, 40, 14],
  warning: [16, 40, 16],
  error: [24, 40, 24, 40, 24],
};

export function isHapticsEnabled() {
  return hapticsEnabled;
}

export function setHapticsEnabled(enabled) {
  hapticsEnabled = Boolean(enabled);
}

function triggerIosSwitchHaptic() {
  if (typeof document === 'undefined') return;
  try {
    if (!iosSwitchLabel) {
      const label = document.createElement('label');
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;pointer-events:none;width:1px;height:1px;overflow:hidden;';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.tabIndex = -1;
      label.appendChild(input);
      document.body?.appendChild(label);
      iosSwitchLabel = label;
    }
    iosSwitchLabel.click();
  } catch {
    // Fail silently on unsupported platforms
  }
}

export function haptic(kind = 'selection') {
  if (!hapticsEnabled || typeof navigator === 'undefined') return;
  try {
    if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
      triggerNativeHaptic(kind);
      return;
    }
    if (typeof navigator.vibrate === 'function') {
      const pattern = VIBRATE_PATTERNS[kind] ?? VIBRATE_PATTERNS.selection;
      navigator.vibrate(pattern);
      return;
    }
    // iOS Safari 17.4+ switch-input haptic fallback
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) {
      triggerIosSwitchHaptic();
    }
  } catch {
    // Fail silently
  }
}

/**
 * Veilnote Thin Native Bridge (Capacitor)
 * Safe no-op / Web PWA fallback when running in a standard browser.
 */

export function isNativeApp() {
  return Boolean(typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.());
}

export function getNativePlatform() {
  if (!isNativeApp()) return 'web';
  return window.Capacitor?.getPlatform?.() || 'native';
}

export async function triggerNativeHaptic(kind = 'selection') {
  if (!isNativeApp()) return false;
  const Haptics = window.Capacitor?.Plugins?.Haptics;
  if (!Haptics) return false;
  try {
    if (kind === 'selection') {
      await Haptics.selectionStart?.();
      await Haptics.selectionChanged?.();
      await Haptics.selectionEnd?.();
    } else if (kind === 'light') {
      await Haptics.impact({ style: 'LIGHT' });
    } else if (kind === 'medium') {
      await Haptics.impact({ style: 'MEDIUM' });
    } else if (kind === 'success') {
      await Haptics.notification({ type: 'SUCCESS' });
    } else if (kind === 'warning') {
      await Haptics.notification({ type: 'WARNING' });
    } else if (kind === 'error') {
      await Haptics.notification({ type: 'ERROR' });
    }
    return true;
  } catch {
    return false;
  }
}

export async function ensureNativeNotificationChannels() {
  if (!isNativeApp() || getNativePlatform() !== 'android') return false;
  const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;
  if (!LocalNotifications?.createChannel) return false;
  const channels = [
    { id: 'veilnote_reminders', name: 'Reminders', importance: 5, sound: 'chime.wav', vibration: true },
    { id: 'veilnote_tasks', name: 'Tasks', importance: 4, sound: 'bell.wav', vibration: true },
    { id: 'veilnote_habits', name: 'Rituals & Streaks', importance: 4, sound: 'warmth.wav', vibration: true },
    { id: 'veilnote_social', name: 'Social', importance: 3, sound: 'dew.wav', vibration: false },
  ];
  for (const ch of channels) {
    await LocalNotifications.createChannel(ch).catch(() => {});
  }
  return true;
}

export async function scheduleNativeLocalNotification({ id, title, body, atMs, channelId = 'veilnote_reminders', sound = 'chime.wav', extra = {} }) {
  if (!isNativeApp()) return false;
  const LocalNotifications = window.Capacitor?.Plugins?.LocalNotifications;
  if (!LocalNotifications?.schedule) return false;
  try {
    await LocalNotifications.schedule({
      notifications: [{
        id: Number(id) || Math.floor(Date.now() % 2147483647),
        title,
        body,
        channelId,
        sound,
        schedule: { at: new Date(atMs), allowWhileIdle: true },
        extra,
      }],
    });
    return true;
  } catch {
    return false;
  }
}

export async function setNativeAppIcon(variant = 'dark') {
  if (!isNativeApp()) return false;
  const AppIcon = window.Capacitor?.Plugins?.AppIcon;
  if (!AppIcon?.change) return false;
  try {
    await AppIcon.change({ name: variant === 'dark' ? null : `icon-${variant}` });
    return true;
  } catch {
    return false;
  }
}

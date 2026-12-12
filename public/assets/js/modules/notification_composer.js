/**
 * Veilnote Client-Side NotificationComposer (mirrors NotificationComposer.php)
 * Enforces title <= 45 chars, body <= 120 chars at word boundaries,
 * English & Hindi localization, Lock-Screen Privacy, and Vault Neutral Rule.
 * Zero emoji.
 */

export const TITLE_MAX = 45;
export const BODY_MAX = 120;

export function truncateWords(text, maxLen) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  let slice = clean.slice(0, Math.max(1, maxLen - 3));
  const lastSpace = slice.lastIndexOf(' ');
  if (lastSpace > Math.floor(maxLen * 0.4)) {
    slice = slice.slice(0, lastSpace);
  }
  return slice.replace(/[ .,;:-]+$/, '') + '...';
}

export function composeNotification(ctx = {}) {
  const lang = ctx.language === 'hi' ? 'hi' : 'en';
  const isVault = Boolean(ctx.vault_id || ctx.is_vault);
  const hideContent = Boolean(ctx.lock_screen_privacy);

  if (isVault || hideContent) {
    return {
      title: lang === 'hi' ? 'रिमाइंडर' : 'Reminder',
      body: lang === 'hi'
        ? 'Veilnote में आपका एक रिमाइंडर है। देखने के लिए ऐप खोलें।'
        : 'You have a reminder in Veilnote. Open the app to view it.',
      is_vault: isVault,
    };
  }

  const kind = ctx.kind || 'reminder_custom';
  const name = String(ctx.title ?? ctx.name ?? '').trim();
  const message = String(ctx.message ?? '').trim();
  const streak = Number(ctx.streak ?? 0);
  const count = Number(ctx.count ?? 0);
  const actor = String(ctx.actor ?? 'Someone').trim();
  const timeStr = String(ctx.time_str ?? '');
  const relDay = String(ctx.rel_day ?? 'today');

  let rawTitle = 'Veilnote';
  let rawBody = message || 'You have a new update.';

  if (lang === 'hi') {
    const dayHi = relDay === 'tomorrow' || relDay === 'yesterday' ? 'कल' : 'आज';
    if (kind === 'reminder_note') {
      rawTitle = name ? `रिमाइंडर: ${name}` : 'रिमाइंडर';
      rawBody = timeStr ? `${dayHi} ${timeStr} पर देय। नोट खोलने के लिए टैप करें।` : 'अपना नोट खोलने के लिए टैप करें।';
    } else if (kind === 'reminder_custom') {
      rawTitle = 'रिमाइंडर';
      rawBody = message || 'आपका एक निर्धारित रिमाइंडर है।';
    } else if (kind === 'task_due') {
      rawTitle = 'कार्य अभी देय है';
      rawBody = name || 'अपना कार्य देखने के लिए Veilnote खोलें।';
    } else if (kind === 'habit') {
      rawTitle = name ? `${name} का समय` : 'आपकी दिनचर्या का समय';
      rawBody = streak > 0 ? `आपकी ${streak} दिन की स्ट्रीक चल रही है। जारी रखें।` : 'अपनी स्ट्रीक शुरू करने के लिए आज लॉग करें।';
    } else if (kind === 'missed_summary') {
      rawTitle = `आपके ${count} रिमाइंडर छूट गए`;
      rawBody = 'समीक्षा और पुनर्निर्धारण के लिए टैप करें।';
    }
  } else {
    if (kind === 'reminder_note') {
      rawTitle = name ? `Reminder: ${name}` : 'Reminder';
      rawBody = timeStr ? `Due ${relDay} at ${timeStr}. Tap to open your note.` : 'Tap to open your note.';
    } else if (kind === 'reminder_custom') {
      rawTitle = 'Reminder';
      rawBody = message || 'You have a scheduled reminder.';
    } else if (kind === 'task_due') {
      rawTitle = 'Task due now';
      rawBody = name || 'Open Veilnote to view your task.';
    } else if (kind === 'task_overdue') {
      rawTitle = 'Task overdue';
      rawBody = name ? `${name} was due ${relDay}.` : 'You have an overdue task.';
    } else if (kind === 'habit') {
      rawTitle = name ? `Time for ${name}` : 'Time for your ritual';
      rawBody = streak > 0 ? `You are on a ${streak} day streak. Keep it going.` : 'Log today to build your streak.';
    } else if (kind === 'streak_risk') {
      rawTitle = `Your ${streak} day streak ends tonight`;
      rawBody = name ? `Log ${name} before midnight to keep it.` : 'Log your ritual before midnight to keep it.';
    } else if (kind === 'milestone') {
      rawTitle = `${streak} day streak`;
      rawBody = name ? `You completed ${name} for ${streak} days in a row.` : `You reached a ${streak} day streak.`;
    } else if (kind === 'missed_summary') {
      rawTitle = `You missed ${count} reminders`;
      rawBody = 'Tap to review and reschedule.';
    } else if (kind === 'friend_request') {
      rawTitle = `${actor} sent you a friend request`;
      rawBody = 'Tap to view.';
    } else if (kind === 'shared_item') {
      rawTitle = `${actor} shared a note with you`;
      rawBody = 'Tap to open.';
    }
  }

  return {
    title: truncateWords(rawTitle, TITLE_MAX),
    body: truncateWords(rawBody, BODY_MAX),
    is_vault: false,
  };
}

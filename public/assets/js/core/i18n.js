/**
 * Veilnote Lightweight Localization (English & Hindi) + RTL Direction Readiness
 */

const STRINGS = {
  en: {
    app_tagline: 'Write openly. Hide quietly.',
    notes: 'Notes',
    tasks: 'Tasks',
    habits: 'Rituals',
    board: 'Board',
    social: 'Social',
    settings: 'Settings',
    search_notes: 'Search notes...',
    online: 'Online',
    offline: 'Offline',
    syncing: 'Syncing...',
    sync_paused: 'Sync paused',
    all_restored: 'All data restored',
    cant_sign_in: "Can't sign in?",
    continue_google: 'Continue with Google',
    back_up_now: 'Back up now',
    check_offline_ready: 'Check offline ready',
    calm_mode: 'Calm mode',
    whats_new_title: 'What is new in Veilnote',
  },
  hi: {
    app_tagline: 'खुलकर लिखें। शांति से संजोएं।',
    notes: 'नोट्स',
    tasks: 'कार्य',
    habits: 'आदतें',
    board: 'बोर्ड',
    social: 'सोशल',
    settings: 'सेटिंग्स',
    search_notes: 'नोट्स खोजें...',
    online: 'ऑनलाइन',
    offline: 'ऑफ़लाइन',
    syncing: 'सिंक हो रहा है...',
    sync_paused: 'सिंक रुका हुआ है',
    all_restored: 'सारा डेटा पुनर्स्थापित हो गया',
    cant_sign_in: 'साइन इन नहीं कर पा रहे?',
    continue_google: 'Google के साथ जारी रखें',
    back_up_now: 'अभी बैकअप लें',
    check_offline_ready: 'ऑफ़लाइन तैयारी जांचें',
    calm_mode: 'शांत मोड',
    whats_new_title: 'Veilnote में नया क्या है',
  },
};

const RTL_LANGS = new Set(['ar', 'he', 'fa', 'ur']);

export function t(key, lang = 'en') {
  const dict = STRINGS[lang] || STRINGS.en;
  return dict[key] || STRINGS.en[key] || key;
}

export function applyLocaleDirection(lang = 'en') {
  const short = String(lang || 'en').split('-')[0].toLowerCase();
  document.documentElement.lang = short;
  document.documentElement.dir = RTL_LANGS.has(short) ? 'rtl' : 'ltr';
  return document.documentElement.dir;
}

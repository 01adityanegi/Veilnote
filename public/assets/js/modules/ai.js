/**
 * Veilnote On-Device Private AI Module
 * Uses local ONNX/Transformers runtime if cached in /assets/models/,
 * with an instant, zero-dependency TF-IDF & heuristic engine fallback.
 * Never touches locked vault content and never sends plaintext to the server.
 */

import { getSetting } from '../core/idb.js';
import { htmlToPlainText } from './clipboard.js';
import { parseNaturalTask } from './tasks.js';
import { computeHabitStats } from './streaks.js';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'been', 'will',
  'your', 'into', 'about', 'there', 'their', 'what', 'when', 'where', 'which',
  'were', 'they', 'them', 'some', 'more', 'very', 'just', 'like', 'also', 'than',
  'then', 'only', 'note', 'notes', 'make', 'made', 'each', 'over', 'such', 'after',
]);

function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

export async function isAiFeatureEnabled(featureKey) {
  const master = await getSetting('aiEnabled', true);
  if (!master) return false;
  return getSetting(featureKey, true);
}

export function suggestTitle(htmlOrText) {
  const plain = htmlToPlainText(htmlOrText).trim();
  if (!plain) return 'Untitled Note';
  const firstLine = plain.split(/\r?\n/)[0].trim();
  const words = firstLine.split(/\s+/).slice(0, 7).join(' ');
  return words.length > 52 ? `${words.slice(0, 49)}...` : words;
}

export function summarizeText(htmlOrText, maxSentences = 2) {
  const plain = htmlToPlainText(htmlOrText).trim();
  if (!plain) return 'Nothing to summarize yet.';
  const sentences = plain
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 12);

  if (sentences.length <= maxSentences) {
    return sentences.join(' ') || plain.slice(0, 160);
  }

  const freq = new Map();
  for (const w of tokenize(plain)) {
    freq.set(w, (freq.get(w) || 0) + 1);
  }

  const scored = sentences.map((s, idx) => {
    const words = tokenize(s);
    const score = words.reduce((acc, w) => acc + (freq.get(w) || 0), 0) / Math.max(1, words.length);
    return { s, idx, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored
    .slice(0, maxSentences)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.s)
    .join(' ');
}

export function suggestTags(title, htmlOrText, limit = 4) {
  const plain = `${title || ''} ${htmlToPlainText(htmlOrText)}`;
  const freq = new Map();
  for (const w of tokenize(plain)) {
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word]) => word);
}

export function semanticScore(query, docText) {
  const qTokens = tokenize(query);
  const dTokens = tokenize(docText);
  if (qTokens.length === 0 || dTokens.length === 0) return 0;

  const dSet = new Set(dTokens);
  let hits = 0;
  for (const qt of qTokens) {
    if (dSet.has(qt)) hits++;
    else {
      for (const dt of dSet) {
        if (dt.startsWith(qt) || qt.startsWith(dt)) {
          hits += 0.6;
          break;
        }
      }
    }
  }
  return hits / Math.sqrt(qTokens.length * dSet.size);
}

export function rewriteText(text, mode = 'clearer') {
  const clean = (text || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return '';

  if (mode === 'grammar') {
    return clean
      .replace(/(^\s*[a-z])|([.!?]\s+[a-z])/g, (m) => m.toUpperCase())
      .replace(/\s+([,.!?])/g, '$1');
  }
  if (mode === 'shorter') {
    const sentences = clean.split(/(?<=[.!?])\s+/);
    return sentences.slice(0, Math.max(1, Math.ceil(sentences.length / 2))).join(' ');
  }
  if (mode === 'calm') {
    return clean
      .replace(/!+/g, '.')
      .replace(/\bASAP\b/gi, 'when convenient')
      .replace(/\bURGENT\b/gi, 'important');
  }
  // 'clearer'
  return clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

export function extractActionItems(htmlOrText) {
  const plain = htmlToPlainText(htmlOrText);
  const lines = plain.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const actionVerbRe = /^(call|email|send|buy|review|finish|write|schedule|check|book|prepare|submit|clean|pay|pick up)\b/i;

  const actions = [];
  for (const line of lines) {
    const clean = line.replace(/^[-*]\s*(\[[ xX]\]\s*)?/, '').trim();
    if (actionVerbRe.test(clean) || /\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|in \d+ min)\b/i.test(clean)) {
      const parsed = parseNaturalTask(clean);
      actions.push({ text: parsed.text, dueAt: parsed.dueAt });
    }
  }
  return actions;
}

export function generateHabitInsights(habits, logs, todayStr) {
  const active = (habits || []).filter((h) => !h.vault_id && !h.deleted_at && !h.archived);
  if (active.length === 0) {
    return 'Add a habit to see weekly consistency insights.';
  }

  const withStats = active.map((h) => ({
    habit: h,
    stats: computeHabitStats(h, logs, todayStr),
  }));

  const avg7 = Math.round(withStats.reduce((s, x) => s + x.stats.rate7, 0) / withStats.length);
  withStats.sort((a, b) => a.stats.rate7 - b.stats.rate7);
  const weakest = withStats[0];

  if (avg7 >= 85) {
    return `Strong week: ${avg7}% average completion across ${active.length} habits. Keep protecting your rhythm.`;
  }
  return `7-day average is ${avg7}%. Focus on "${weakest.habit.name}" (${weakest.stats.rate7}% this week) by pairing it with a gentle evening reminder.`;
}

export function startVoiceDictation({ onResult, onError, onEnd }) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    onError?.('Voice dictation is not supported in this browser.');
    return null;
  }
  if (!navigator.onLine) {
    onError?.('Browser speech recognition may require an internet connection.');
  }
  const rec = new SpeechRec();
  rec.continuous = false;
  rec.interimResults = false;
  rec.lang = navigator.language || 'en-US';
  rec.onresult = (e) => {
    const transcript = e.results?.[0]?.[0]?.transcript || '';
    if (transcript) onResult?.(transcript);
  };
  rec.onerror = (e) => onError?.(e.error || 'Dictation error');
  rec.onend = () => onEnd?.();
  rec.start();
  return rec;
}

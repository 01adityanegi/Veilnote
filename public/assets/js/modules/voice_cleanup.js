/**
 * Veilnote Voice Flow: Smart Writing Cleanup, Self-Correction, Dictionary, Snippets & Command Parser
 * Runs 100% on-device. Never triggers or reveals the keyword vault.
 */

const FILLER_REGEX = /\b(um+|uh+|er+|ah+|you know|i mean|sort of|kind of)\b[,\s]*/gi;
const REPEATED_WORD_REGEX = /\b([a-zA-Z]+)\s+\1\b/gi;

export function applySelfCorrections(text) {
  let out = String(text || '');
  // Pattern: "<word_or_num>, no, <replacement>" or "<word> actually <replacement>"
  out = out.replace(/\b([A-Za-z0-9:]+)[,\s]+(?:no|sorry|wait|actually)[,\s]+([A-Za-z0-9:]+)\b/gi, '$2');
  return out;
}

export function formatEmailAndNumbers(text) {
  let out = String(text || '');
  // Spoken email: "sam at example dot com" -> "sam@example.com"
  out = out.replace(/\b([a-z0-9._%+-]+)\s+at\s+([a-z0-9-]+)\s+dot\s+(com|org|net|io|in|edu|co)\b/gi, '$1@$2.$3');
  // Spoken times: "5 pm" -> "5:00 PM", "6 30 am" -> "6:30 AM"
  out = out.replace(/\b(\d{1,2})\s+(am|pm)\b/gi, (_, h, mer) => `${h}:00 ${mer.toUpperCase()}`);
  out = out.replace(/\b(\d{1,2})\s+(\d{2})\s+(am|pm)\b/gi, (_, h, m, mer) => `${h}:${m} ${mer.toUpperCase()}`);
  return out;
}

export function applySpokenPunctuation(text) {
  let out = String(text || '');
  out = out.replace(/\s*\b(new paragraph)\b\s*/gi, '\n\n');
  out = out.replace(/\s*\b(new line)\b\s*/gi, '\n');
  out = out.replace(/\s*\b(comma)\b\s*/gi, ', ');
  out = out.replace(/\s*\b(period|full stop)\b\s*/gi, '. ');
  out = out.replace(/\s*\b(question mark)\b\s*/gi, '? ');
  out = out.replace(/\s*\b(exclamation mark|exclamation point)\b\s*/gi, '! ');
  return out;
}

export function applyDictionaryAndSnippets(text, dictionary = [], snippets = []) {
  let out = String(text || '');
  for (const item of dictionary) {
    if (!item?.spoken || !item?.term) continue;
    const escaped = String(item.spoken).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), item.term);
  }
  for (const snip of snippets) {
    if (!snip?.trigger || !snip?.expansion) continue;
    const escaped = String(snip.trigger).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), snip.expansion);
  }
  return out;
}

export function cleanTranscript(raw, options = {}) {
  const {
    mode = 'clean',
    tone = 'natural',
    dictionary = [],
    snippets = [],
  } = options;

  let text = String(raw || '').trim();
  if (!text) return '';

  text = applyDictionaryAndSnippets(text, dictionary, snippets);
  if (mode === 'raw') {
    return text;
  }

  text = applySpokenPunctuation(text);
  text = text.replace(FILLER_REGEX, ' ');
  text = applySelfCorrections(text);
  text = text.replace(REPEATED_WORD_REGEX, '$1');
  text = formatEmailAndNumbers(text);
  text = text.replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.?!])/g, '$1').trim();

  if (tone === 'formal') {
    text = text
      .replace(/\bcan't\b/gi, 'cannot')
      .replace(/\bwon't\b/gi, 'will not')
      .replace(/\bdon't\b/gi, 'do not')
      .replace(/\bi'm\b/gi, 'I am')
      .replace(/\bit's\b/gi, 'it is');
  } else if (tone === 'bullets') {
    const parts = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) {
      return parts.map((p) => `- ${p.charAt(0).toUpperCase()}${p.slice(1)}`).join('\n');
    }
  }

  // Capitalize first char and sentence starts
  text = text.replace(/(^|[.!?]\s+|\n)([a-z])/g, (_, pre, ch) => `${pre}${ch.toUpperCase()}`);
  if (tone !== 'casual' && !/[.!?]$/.test(text) && !text.endsWith('\n')) {
    text += '.';
  }
  return text;
}

export function parseVoiceCommand(raw, { vaultUnlocked = false } = {}) {
  let text = String(raw || '').trim();
  if (!text) return null;

  // Strip optional leading "command" keyword
  const stripped = text.replace(/^command\s+/i, '').trim();
  const lower = stripped.toLowerCase();

  // Safety: never allow vault discovery or unlock via voice command
  if (/\b(vault|safe folder|secret folder)\b/i.test(lower) && !vaultUnlocked) {
    return {
      matched: true,
      blocked: true,
      reason: 'Command unavailable.',
    };
  }

  // Destructive commands require confirmation
  if (/^(delete|remove)\s+(this\s+)?note$/.test(lower)) {
    return { matched: true, type: 'action', action: 'delete_note', requiresConfirmation: true, destructive: true };
  }
  if (/^clear\s+(the\s+)?board$/.test(lower)) {
    return { matched: true, type: 'action', action: 'clear_board', requiresConfirmation: true, destructive: true };
  }

  // Formatting commands
  const fmtMap = {
    'new line': 'new_line',
    'new paragraph': 'new_paragraph',
    'bullet point': 'bullet',
    'numbered list': 'ordered',
    'heading': 'heading',
    'bold that': 'bold',
    'make this a checklist': 'checklist',
    'quote': 'quote',
  };
  if (fmtMap[lower]) {
    return { matched: true, type: 'format', format: fmtMap[lower] };
  }

  // Editing commands
  if (lower === 'delete last sentence') return { matched: true, type: 'edit', edit: 'delete_last_sentence' };
  if (lower === 'undo') return { matched: true, type: 'edit', edit: 'undo' };
  if (lower === 'redo') return { matched: true, type: 'edit', edit: 'redo' };
  if (lower === 'select last paragraph') return { matched: true, type: 'edit', edit: 'select_last_paragraph' };
  if (lower === 'rewrite this shorter') return { matched: true, type: 'edit', edit: 'rewrite_shorter' };
  if (lower === 'fix grammar') return { matched: true, type: 'edit', edit: 'fix_grammar' };

  const replaceMatch = stripped.match(/^replace\s+(.+?)\s+with\s+(.+)$/i);
  if (replaceMatch) {
    return { matched: true, type: 'edit', edit: 'replace', find: replaceMatch[1], replaceWith: replaceMatch[2] };
  }

  // Action commands
  const taskMatch = stripped.match(/^add\s+task\s+(.+)$/i);
  if (taskMatch) {
    return { matched: true, type: 'action', action: 'add_task', title: taskMatch[1].trim() };
  }
  const remMatch = stripped.match(/^set\s+reminder\s+(?:for\s+)?(.+)$/i);
  if (remMatch) {
    return { matched: true, type: 'action', action: 'set_reminder', when: remMatch[1].trim() };
  }
  const tagMatch = stripped.match(/^add\s+(?:a\s+)?tag\s+([a-zA-Z0-9_-]+)$/i);
  if (tagMatch) {
    return { matched: true, type: 'action', action: 'add_tag', tag: tagMatch[1].toLowerCase() };
  }
  if (lower === 'pin this note') return { matched: true, type: 'action', action: 'pin_note' };
  if (lower === 'read this aloud') return { matched: true, type: 'action', action: 'read_aloud' };
  if (lower === 'start a new note') return { matched: true, type: 'action', action: 'new_note' };
  if (lower === 'open board') return { matched: true, type: 'action', action: 'open_board' };
  const searchMatch = stripped.match(/^search\s+(?:for\s+)?(.+)$/i);
  if (searchMatch) {
    return { matched: true, type: 'action', action: 'search', query: searchMatch[1].trim() };
  }

  return null;
}

export function rewriteSelection(selectedText, instruction) {
  const before = String(selectedText || '').trim();
  const inst = String(instruction || '').toLowerCase();
  if (!before) return { before: '', after: '', instruction };

  let after = before;
  if (inst.includes('shorter') || inst.includes('concise')) {
    const sentences = before.split(/(?<=[.!?])\s+/).filter(Boolean);
    after = sentences.length > 1 ? sentences.slice(0, Math.ceil(sentences.length / 2)).join(' ') : before.slice(0, Math.max(24, Math.floor(before.length * 0.7)));
  } else if (inst.includes('polite') || inst.includes('formal')) {
    after = cleanTranscript(before, { tone: 'formal' });
    if (!/please|thank/i.test(after)) {
      after = `Please note: ${after.charAt(0).toLowerCase()}${after.slice(1)}`;
    }
  } else if (inst.includes('bullet')) {
    after = cleanTranscript(before, { tone: 'bullets' });
  } else {
    after = cleanTranscript(before, { tone: 'natural' });
  }

  return { before, after, instruction };
}

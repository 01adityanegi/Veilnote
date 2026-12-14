/**
 * Veilnote Voice Flow: Wispr-Flow-Style Floating Voice Capsule
 * Audio is processed on-device; never uploaded; mic stops on screen exit or app switch.
 */

import { idbGetAll, getSetting, setSetting } from '../core/idb.js';
import { isVaultUnlocked } from '../core/vault.js';
import { iconSvg } from '../ui/icons.js';
import { showToast, escapeHtml } from '../ui/components.js';
import { cleanTranscript, parseVoiceCommand, rewriteSelection } from './voice_cleanup.js';

let pillEl = null;
let state = 'idle'; // idle | listening | processing | inserted | error
let activeRec = null;
let micStream = null;
let audioCtx = null;
let analyser = null;
let waveRaf = null;
let commandMode = false;
let lastInsertion = null; // { targetEl, previousText, insertedText }
let undoTimer = null;
let primerPromise = null;
let activeContext = {
  getTarget: () => document.activeElement,
  onInsert: null,
  onCommand: null,
};

function setState(nextState, detail = '') {
  state = nextState;
  if (!pillEl) return;
  pillEl.dataset.state = nextState;
  pillEl.classList.toggle('is-listening', nextState === 'listening');
  pillEl.classList.toggle('is-processing', nextState === 'processing');
  pillEl.classList.toggle('is-error', nextState === 'error');

  const labelEl = pillEl.querySelector('#vf-status-label');
  const liveEl = pillEl.querySelector('#vf-live-transcript');
  const micDot = pillEl.querySelector('#vf-mic-dot');

  if (micDot) {
    micDot.style.display = nextState === 'listening' ? 'inline-block' : 'none';
  }
  if (labelEl) {
    const map = {
      idle: commandMode ? 'Command' : 'Flow',
      listening: commandMode ? 'Listening (Command)...' : 'Listening...',
      processing: 'Cleaning up...',
      inserted: 'Inserted',
      error: detail || 'Mic unavailable',
    };
    labelEl.textContent = map[nextState] || 'Flow';
  }
  if (liveEl && detail && nextState !== 'error') {
    liveEl.textContent = detail;
  }
}

function stopMediaAndVisualizer() {
  if (waveRaf) {
    cancelAnimationFrame(waveRaf);
    waveRaf = null;
  }
  if (micStream) {
    micStream.getTracks().forEach((t) => {
      try { t.stop(); } catch {}
    });
    micStream = null;
  }
  if (audioCtx) {
    try { audioCtx.close(); } catch {}
    audioCtx = null;
  }
  analyser = null;
  if (pillEl) {
    pillEl.querySelectorAll('.vf-bar').forEach((b) => {
      b.style.transform = 'scaleY(0.25)';
    });
  }
}

async function startMicVisualizer() {
  if (!navigator.mediaDevices?.getUserMedia) return true;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
      const src = audioCtx.createMediaStreamSource(micStream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 32;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const bars = pillEl ? [...pillEl.querySelectorAll('.vf-bar')] : [];

      const tick = () => {
        if (state !== 'listening' || !analyser) return;
        analyser.getByteFrequencyData(data);
        bars.forEach((bar, idx) => {
          const val = data[idx % data.length] || 0;
          const scale = Math.max(0.25, Math.min(1.6, 0.25 + (val / 255) * 1.4));
          bar.style.transform = `scaleY(${scale.toFixed(2)})`;
        });
        waveRaf = requestAnimationFrame(tick);
      };
      waveRaf = requestAnimationFrame(tick);
    }
    return true;
  } catch (err) {
    if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
      showMicDeniedGuide();
      return false;
    }
    return true;
  }
}

function showMicDeniedGuide() {
  showToast('Microphone permission denied. Enable microphone access in your browser site settings.');
}

async function ensureMicPrimer() {
  const primed = await getSetting('voicePrimerShown', false);
  if (primed) return true;
  if (primerPromise) return primerPromise;

  primerPromise = new Promise((resolve) => {
    document.getElementById('vf-primer-modal')?.remove();
    const backdrop = document.createElement('div');
    backdrop.id = 'vf-primer-modal';
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="vf-primer-title">
        <div class="modal-head">
          <h3 id="vf-primer-title">Private On-Device Voice Flow</h3>
        </div>
        <div class="stack-form">
          <p class="muted">Speak naturally and Veilnote cleans punctuation, fillers, and self-corrections on your device. Audio is never uploaded and stops immediately if you lock or switch apps.</p>
          <div class="row-actions">
            <button type="button" class="btn-secondary" id="vf-primer-cancel">Not now</button>
            <button type="button" class="btn-primary" id="vf-primer-allow">Allow microphone</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
    backdrop.querySelector('#vf-primer-cancel').addEventListener('click', () => {
      backdrop.remove();
      primerPromise = null;
      resolve(false);
    });
    backdrop.querySelector('#vf-primer-allow').addEventListener('click', async () => {
      await setSetting('voicePrimerShown', true);
      backdrop.remove();
      primerPromise = null;
      resolve(true);
    });
  });
  return primerPromise;
}

function showUndoChip(onUndo) {
  if (!pillEl) return;
  clearTimeout(undoTimer);
  const chip = pillEl.querySelector('#vf-undo-chip');
  if (!chip) return;
  chip.style.display = 'inline-flex';
  chip.onclick = () => {
    chip.style.display = 'none';
    clearTimeout(undoTimer);
    onUndo?.();
  };
  undoTimer = setTimeout(() => {
    chip.style.display = 'none';
  }, 5000);
}

function showSelectionRewritePreview(preview, onAccept) {
  if (!pillEl) return;
  const bar = pillEl.querySelector('#vf-rewrite-bar');
  if (!bar) return;
  bar.style.display = 'block';
  bar.innerHTML = `
    <div style="font-size:0.75rem;color:var(--text-muted);margin-bottom:4px;">Suggested rewrite:</div>
    <div style="font-size:0.85rem;margin-bottom:6px;">${escapeHtml(preview.after)}</div>
    <div style="display:flex;gap:8px;">
      <button type="button" class="btn-primary" id="vf-rw-accept" style="min-height:28px;padding:2px 10px;font-size:0.75rem;">Accept</button>
      <button type="button" class="btn-secondary" id="vf-rw-discard" style="min-height:28px;padding:2px 10px;font-size:0.75rem;">Keep original</button>
    </div>
  `;
  bar.querySelector('#vf-rw-accept').onclick = () => {
    bar.style.display = 'none';
    onAccept(preview.after);
  };
  bar.querySelector('#vf-rw-discard').onclick = () => {
    bar.style.display = 'none';
  };
}

function getSelectedTextInSurface(target) {
  const sel = window.getSelection?.();
  if (sel && sel.toString().trim()) return sel.toString();
  if (target && typeof target.selectionStart === 'number' && target.selectionEnd > target.selectionStart) {
    return target.value.slice(target.selectionStart, target.selectionEnd);
  }
  return '';
}

function insertTextAtCursor(target, text) {
  if (!target) return false;
  target.focus();
  if (target.isContentEditable) {
    const prev = target.innerHTML;
    document.execCommand('insertText', false, `${text} `);
    lastInsertion = { target, prevHtml: prev, isContentEditable: true };
    return true;
  }
  if ('value' in target) {
    const prev = target.value;
    const start = target.selectionStart ?? prev.length;
    const end = target.selectionEnd ?? prev.length;
    const insert = (start > 0 && !/\s$/.test(prev.slice(0, start)) ? ' ' : '') + text;
    target.value = prev.slice(0, start) + insert + prev.slice(end);
    target.dispatchEvent(new Event('input', { bubbles: true }));
    lastInsertion = { target, prevVal: prev, isContentEditable: false };
    return true;
  }
  return false;
}

async function handleRecognizedSpeech(rawTranscript) {
  const raw = String(rawTranscript || '').trim();
  if (!raw) {
    setState('idle');
    return;
  }
  setState('processing', raw);

  const target = activeContext.getTarget?.();
  const selected = getSelectedTextInSurface(target);

  // Selection-aware rewrite
  if (selected && /^(make|rewrite|fix|turn|shorten)/i.test(raw)) {
    const preview = rewriteSelection(selected, raw);
    setState('idle');
    showSelectionRewritePreview(preview, (newText) => {
      insertTextAtCursor(target, newText);
      showUndoChip(() => {
        if (lastInsertion?.isContentEditable) {
          lastInsertion.target.innerHTML = lastInsertion.prevHtml;
        } else if (lastInsertion) {
          lastInsertion.target.value = lastInsertion.prevVal;
        }
      });
    });
    return;
  }

  // Command mode or explicit "Command ..." prefix
  if (commandMode || /^command\s+/i.test(raw)) {
    const cmd = parseVoiceCommand(raw, { vaultUnlocked: isVaultUnlocked() });
    if (cmd?.blocked) {
      setState('error', cmd.reason);
      setTimeout(() => setState('idle'), 1500);
      return;
    }
    if (cmd?.matched) {
      if (cmd.requiresConfirmation) {
        const confirmed = window.confirm(`Confirm voice command: ${cmd.action.replace('_', ' ')}?`);
        if (!confirmed) {
          setState('idle');
          return;
        }
      }
      if (typeof activeContext.onCommand === 'function') {
        activeContext.onCommand(cmd);
      } else {
        window.dispatchEvent(new CustomEvent('veilnote:voice-command', { detail: cmd }));
      }
      setState('inserted', `Command: ${cmd.action || cmd.edit || cmd.format}`);
      setTimeout(() => setState('idle'), 1100);
      return;
    }
  }

  const [tone, rawToggle, dictionary, snippets] = await Promise.all([
    getSetting('voiceTone', 'natural'),
    getSetting('voiceRawMode', false),
    idbGetAll('voice_dictionary'),
    idbGetAll('voice_snippets'),
  ]);

  const cleaned = cleanTranscript(raw, {
    mode: rawToggle ? 'raw' : 'clean',
    tone,
    dictionary,
    snippets,
  });

  if (typeof activeContext.onInsert === 'function') {
    activeContext.onInsert(cleaned, raw);
  } else {
    insertTextAtCursor(target, cleaned);
  }

  setState('inserted', cleaned);
  showUndoChip(() => {
    if (lastInsertion?.isContentEditable && lastInsertion.target) {
      lastInsertion.target.innerHTML = lastInsertion.prevHtml;
      lastInsertion.target.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (lastInsertion?.target) {
      lastInsertion.target.value = lastInsertion.prevVal;
      lastInsertion.target.dispatchEvent(new Event('input', { bubbles: true }));
    }
    showToast('Dictation undone');
  });
  setTimeout(() => setState('idle'), 1200);
}

export async function startFlowListening() {
  if (state === 'listening') return;
  const okPrimer = await ensureMicPrimer();
  if (!okPrimer) return;

  const micReady = await startMicVisualizer();
  if (!micReady) return;

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    stopMediaAndVisualizer();
    setState('error', 'Speech API unavailable');
    showToast('Voice dictation is not supported in this browser.');
    setTimeout(() => setState('idle'), 2000);
    return;
  }

  const lang = await getSetting('voiceLanguage', navigator.language || 'en-US');
  const rec = new SpeechRec();
  rec.continuous = false;
  rec.interimResults = true;
  rec.lang = lang;

  let finalText = '';
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const tr = e.results[i][0]?.transcript || '';
      if (e.results[i].isFinal) finalText += `${tr} `;
      else interim += tr;
    }
    const liveEl = pillEl?.querySelector('#vf-live-transcript');
    if (liveEl) liveEl.textContent = (finalText + interim).trim();
  };
  rec.onerror = (e) => {
    stopMediaAndVisualizer();
    activeRec = null;
    if (e.error === 'not-allowed') showMicDeniedGuide();
    setState('error', e.error || 'Dictation error');
    setTimeout(() => setState('idle'), 1600);
  };
  rec.onend = () => {
    stopMediaAndVisualizer();
    activeRec = null;
    if (finalText.trim()) {
      handleRecognizedSpeech(finalText.trim());
    } else if (state === 'listening') {
      setState('idle');
    }
  };

  activeRec = rec;
  setState('listening');
  try {
    rec.start();
  } catch {
    stopMediaAndVisualizer();
    activeRec = null;
    setState('error', 'Could not start mic');
  }
}

export function isFlowListening() {
  return state === 'listening';
}

export function stopFlowListening() {
  if (activeRec) {
    try { activeRec.stop(); } catch {}
  } else {
    stopMediaAndVisualizer();
    setState('idle');
  }
}

export function mountVoiceFlowPill(context = {}) {
  activeContext = { ...activeContext, ...context };
  if (pillEl) {
    pillEl.style.display = 'flex';
    return pillEl;
  }

  pillEl = document.createElement('div');
  pillEl.id = 'voice-flow-pill';
  pillEl.className = 'vn-flow-pill';
  pillEl.setAttribute('role', 'region');
  pillEl.setAttribute('aria-label', 'Voice Flow');
  pillEl.innerHTML = `
    <div class="vn-flow-row">
      <button type="button" id="vf-mic-btn" class="vn-flow-mic-btn" aria-label="Hold or tap to speak">
        <span id="vf-mic-dot" class="vn-flow-mic-dot" style="display:none;" aria-hidden="true"></span>
        ${iconSvg('mic')}
      </button>
      <div class="vn-flow-wave" aria-hidden="true">
        <span class="vf-bar"></span><span class="vf-bar"></span><span class="vf-bar"></span><span class="vf-bar"></span>
      </div>
      <span id="vf-status-label" class="vn-flow-label">Flow</span>
      <button type="button" id="vf-cmd-toggle" class="vn-flow-cmd-btn" aria-pressed="false" title="Toggle Command mode">Cmd</button>
      <button type="button" id="vf-undo-chip" class="vn-flow-undo-chip" style="display:none;">Undo insert</button>
    </div>
    <div id="vf-live-transcript" class="vn-flow-live" aria-live="polite"></div>
    <div id="vf-rewrite-bar" class="vn-flow-rewrite" style="display:none;"></div>
  `;
  document.body.appendChild(pillEl);

  getSetting('voiceLeftHand', false).then((left) => {
    if (left) pillEl?.classList.add('is-left-hand');
  });

  const micBtn = pillEl.querySelector('#vf-mic-btn');
  const cmdBtn = pillEl.querySelector('#vf-cmd-toggle');

  cmdBtn.addEventListener('click', () => {
    commandMode = !commandMode;
    cmdBtn.setAttribute('aria-pressed', String(commandMode));
    cmdBtn.classList.toggle('is-active', commandMode);
    setState(state);
  });

  let pressTimer = null;
  let held = false;

  micBtn.addEventListener('pointerdown', async (e) => {
    e.preventDefault();
    if (primerPromise) return;
    const handsFree = await getSetting('voiceHandsFree', false);
    if (handsFree) {
      if (state === 'listening') stopFlowListening();
      else startFlowListening();
      return;
    }
    held = false;
    pressTimer = setTimeout(() => {
      held = true;
      startFlowListening();
    }, 150);
  });

  micBtn.addEventListener('pointerup', async () => {
    clearTimeout(pressTimer);
    if (primerPromise) return;
    const handsFree = await getSetting('voiceHandsFree', false);
    if (handsFree) return;
    if (held) {
      stopFlowListening();
    } else if (state === 'listening') {
      stopFlowListening();
    } else {
      startFlowListening();
    }
  });

  // Stop mic immediately on screen exit, lock, or app switch
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'listening') stopFlowListening();
  });
  window.addEventListener('pagehide', () => {
    if (state === 'listening') stopFlowListening();
  });

  // Desktop keyboard shortcut: Alt+Space hold-to-talk
  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      startFlowListening();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && state === 'listening' && e.altKey) {
      stopFlowListening();
    }
  });

  return pillEl;
}

export function hideVoiceFlowPill() {
  if (state === 'listening') stopFlowListening();
  if (pillEl) pillEl.style.display = 'none';
}

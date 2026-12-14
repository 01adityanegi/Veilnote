/**
 * Veilnote Recovery, New-Device Restore Verification, Vault Recovery Code & Can't Sign In Flows
 */

import { idbGetAll, getSetting, setSetting } from '../core/idb.js';
import { apiFetch, getCurrentUser, forgotPassword, verifyLocalPasscode } from '../core/auth.js';
import { flushSyncQueue } from '../core/sync.js';
import { sha256Hex } from '../core/crypto.js';
import {
  isVaultUnlocked,
  generateVaultRecoveryCode,
  tryUnlockByRecoveryCode,
} from '../core/vault.js';

export async function computeLocalRestoreSummary() {
  const [notes, tasks, reminders, habits, boards, vaults] = await Promise.all([
    idbGetAll('notes'),
    idbGetAll('tasks'),
    idbGetAll('reminders'),
    idbGetAll('habits'),
    idbGetAll('boards'),
    idbGetAll('vaults'),
  ]);

  const activeNotes = notes.filter((n) => !n.deleted_at);
  const activeBoards = boards.filter((b) => !b.deleted_at);

  const counts = {
    notes: activeNotes.length,
    tasks: tasks.length,
    reminders: reminders.length,
    habits: habits.length,
    boards: activeBoards.length,
    vaults: vaults.length,
  };

  const parts = [];
  const pushSorted = (entity, list, verFn) => {
    const sorted = [...list].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    for (const item of sorted) {
      parts.push(`${entity}:${item.id}:${verFn(item)}`);
    }
  };

  pushSorted('notes', activeNotes, (n) => String(n.version ?? ''));
  pushSorted('tasks', tasks, (t) => String(t.updated_at ?? ''));
  pushSorted('reminders', reminders, (r) => String(r.updated_at ?? ''));
  pushSorted('habits', habits, (h) => String(h.updated_at ?? ''));
  pushSorted('boards', activeBoards, (b) => String(b.updated_at ?? ''));
  pushSorted('vaults', vaults, (v) => String(v.updated_at ?? ''));

  const checksum = await sha256Hex(parts.join('|'));
  return { counts, checksum };
}

export async function restoreUserDataWithProgress(onProgress = () => {}) {
  const user = getCurrentUser();
  if (!user || user.offline) {
    return { ok: false, reason: 'offline_or_unauthenticated' };
  }

  await setSetting('restoreInProgress', { startedAt: new Date().toISOString(), step: 'syncing' });
  onProgress({ step: 'syncing', message: 'Restoring your notes and workspace...', pct: 30 });

  try {
    await flushSyncQueue();
    onProgress({ step: 'verifying', message: 'Verifying restored items...', pct: 75 });

    const local = await computeLocalRestoreSummary();
    let remote = null;
    try {
      remote = await apiFetch('/api/recovery/summary');
    } catch {
      remote = null;
    }

    const mismatched = [];
    if (remote?.ok && remote.counts) {
      for (const key of ['notes', 'tasks', 'reminders', 'habits', 'boards', 'vaults']) {
        if (Number(local.counts[key] || 0) < Number(remote.counts[key] || 0)) {
          mismatched.push(`${key}: ${local.counts[key] || 0}/${remote.counts[key] || 0}`);
        }
      }
    }

    const verified = mismatched.length === 0;
    await setSetting('lastBackupAt', new Date().toISOString());
    await setSetting('restoreInProgress', null);

    onProgress({
      step: verified ? 'done' : 'mismatch',
      message: verified ? 'All data restored' : 'Some items could not be verified.',
      pct: 100,
      counts: local.counts,
      verified,
      mismatched,
    });

    return { ok: verified, counts: local.counts, remoteCounts: remote?.counts || null, verified, mismatched };
  } catch (err) {
    onProgress({ step: 'error', message: err.message || 'Restore interrupted. You can retry.', pct: 0 });
    return { ok: false, error: err.message || 'Restore failed' };
  }
}

export function showRestoreProgressModal() {
  let modal = document.getElementById('restore-progress-modal');
  if (modal) modal.remove();

  modal = document.createElement('div');
  modal.id = 'restore-progress-modal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-card vn-sheet-card" role="dialog" aria-modal="true" aria-labelledby="restore-title">
      <div class="modal-head">
        <h3 id="restore-title">Restoring your notes</h3>
      </div>
      <div class="stack-form">
        <p class="muted" id="restore-status-text">Connecting to sync...</p>
        <div class="vn-progress-track" aria-hidden="true">
          <div class="vn-progress-fill" id="restore-bar-fill" style="width:15%"></div>
        </div>
        <div id="restore-counts-grid" class="chip-row" style="flex-wrap:wrap"></div>
        <div id="restore-mismatch-box" class="muted" style="display:none;color:var(--danger,#ff6b6b)"></div>
        <div class="row-actions">
          <button type="button" class="btn-secondary" id="restore-retry-btn" style="display:none">Retry</button>
          <button type="button" class="btn-primary" id="restore-done-btn" style="display:none">Continue</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const statusEl = modal.querySelector('#restore-status-text');
  const barEl = modal.querySelector('#restore-bar-fill');
  const countsEl = modal.querySelector('#restore-counts-grid');
  const mismatchEl = modal.querySelector('#restore-mismatch-box');
  const retryBtn = modal.querySelector('#restore-retry-btn');
  const doneBtn = modal.querySelector('#restore-done-btn');

  const run = () => {
    retryBtn.style.display = 'none';
    doneBtn.style.display = 'none';
    mismatchEl.style.display = 'none';

    restoreUserDataWithProgress((prog) => {
      statusEl.textContent = prog.message;
      barEl.style.width = `${prog.pct || 20}%`;
      if (prog.counts) {
        countsEl.innerHTML = Object.entries(prog.counts)
          .filter(([k]) => k !== 'vaults') // never leak vault existence in generic UI
          .map(([k, v]) => `<span class="chip">${v} ${k}</span>`)
          .join('');
      }
      if (prog.step === 'mismatch') {
        mismatchEl.style.display = 'block';
        mismatchEl.textContent = `Missing or pending items: ${(prog.mismatched || []).join(', ')}`;
        retryBtn.style.display = 'inline-flex';
        doneBtn.style.display = 'inline-flex';
      } else if (prog.step === 'error') {
        retryBtn.style.display = 'inline-flex';
        doneBtn.style.display = 'inline-flex';
      } else if (prog.step === 'done') {
        doneBtn.style.display = 'inline-flex';
      }
    });
  };

  retryBtn.addEventListener('click', run);
  doneBtn.addEventListener('click', () => modal.remove());
  run();
}

export function showCantSignInModal(onOfflineUnlocked = null) {
  let modal = document.getElementById('cant-signin-modal');
  if (modal) modal.remove();

  modal = document.createElement('div');
  modal.id = 'cant-signin-modal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="cant-signin-title">
      <div class="modal-head">
        <h3 id="cant-signin-title">Can't sign in?</h3>
        <button type="button" class="icon-btn" id="cant-signin-close" aria-label="Close">Close</button>
      </div>
      <div class="stack-form">
        <p class="muted">Choose a recovery option below. If you have already signed in on this device before, you can unlock offline with your local passcode.</p>
        <a class="btn-secondary" href="/api/auth/google/start?mode=login" style="text-align:center;text-decoration:none">Sign in with Google</a>
        <hr class="hairline" />
        <label class="field-label" for="recovery-email-input">Send password reset / recovery link</label>
        <input id="recovery-email-input" class="input" type="email" placeholder="you@example.com" />
        <button type="button" class="btn-primary" id="recovery-send-btn">Send recovery email</button>
        <p id="recovery-email-status" class="muted" aria-live="polite"></p>
        <hr class="hairline" />
        <label class="field-label" for="offline-pin-input">Unlock this device offline (local passcode)</label>
        <input id="offline-pin-input" class="input" type="password" placeholder="Local passcode" />
        <button type="button" class="btn-secondary" id="offline-pin-btn">Unlock offline</button>
        <p id="offline-pin-status" class="muted" aria-live="polite"></p>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.querySelector('#cant-signin-close').addEventListener('click', () => modal.remove());
  modal.querySelector('#recovery-send-btn').addEventListener('click', async () => {
    const email = modal.querySelector('#recovery-email-input').value.trim();
    const status = modal.querySelector('#recovery-email-status');
    try {
      await forgotPassword(email);
    } catch {
      // Never leak whether email exists
    }
    status.textContent = 'If an account with that email exists, recovery instructions have been sent.';
  });

  modal.querySelector('#offline-pin-btn').addEventListener('click', async () => {
    const pin = modal.querySelector('#offline-pin-input').value;
    const status = modal.querySelector('#offline-pin-status');
    try {
      const user = await verifyLocalPasscode(pin);
      status.textContent = 'Unlocked offline.';
      modal.remove();
      if (typeof onOfflineUnlocked === 'function') onOfflineUnlocked(user);
    } catch (err) {
      status.textContent = err.message || 'Incorrect passcode.';
    }
  });
}

export async function generateAndShowVaultRecoveryCode(keyword) {
  if (!isVaultUnlocked()) {
    throw new Error('Unlock your Safe Folder first.');
  }
  const res = await generateVaultRecoveryCode(keyword);
  await setSetting('vaultRecoveryWrappedLocal', {
    vault_id: res.vaultId,
    wrapped_key_enc: res.wrappedKeyEnc,
    key_version: res.keyVersion,
  });

  try {
    await apiFetch('/api/recovery/vault-code', {
      method: 'POST',
      body: JSON.stringify({
        vault_id: res.vaultId,
        wrapped_key_enc: res.wrappedKeyEnc,
        key_version: res.keyVersion,
      }),
    });
  } catch {
    // Saved locally; can be synced when online
  }
  return res.recoveryCode;
}

export async function unlockVaultWithRecoveryCode(recoveryCode) {
  let entries = [];
  try {
    const res = await apiFetch('/api/recovery/vault-codes');
    if (res?.ok && Array.isArray(res.vault_codes)) {
      entries = res.vault_codes;
    }
  } catch {
    // Fallback to local wrapped key cache
  }
  const localWrap = await getSetting('vaultRecoveryWrappedLocal', null);
  if (localWrap && localWrap.vault_id) {
    entries = [...entries, localWrap];
  }
  return tryUnlockByRecoveryCode(recoveryCode, entries);
}

/**
 * Veilnote Call Break Scorecard Module (Simple 2-4 Player UI)
 */

import {
  idbGetAll,
  idbPut,
  guardedDeleteUserRecord,
  getSetting,
  setSetting,
  uuid,
} from '../core/idb.js';
import { iconSvg } from '../ui/icons.js';
import {
  showToast,
  emptyStateHtml,
  escapeHtml,
} from '../ui/components.js';
import {
  TOTAL_ROUNDS,
  TOTAL_TRICKS,
  validatePlayerNames,
  validateBids,
  validateTricks,
  scoreTenths,
  formatTenths,
  createCallBreakGame,
  computeTotalsTenths,
  computeRankings,
  isGameComplete,
  getCurrentRoundIndex,
} from './callbreak_engine.js';

let viewMode = 'auto'; // 'auto' | 'new' | 'game' | 'history'
let editingRoundIdx = null;
let selectedPlayerCount = 4;

function readActiveGameMirror() {
  try {
    return localStorage.getItem('veilnote_cb_active_id') || null;
  } catch {
    return null;
  }
}

function writeActiveGameMirror(id) {
  try {
    if (id) localStorage.setItem('veilnote_cb_active_id', id);
    else localStorage.removeItem('veilnote_cb_active_id');
  } catch {
    // Ignore storage errors
  }
}

async function getActiveGameId() {
  const id = await getSetting('activeCallBreakGameId', null);
  return id || readActiveGameMirror();
}

async function setActiveGameId(id) {
  writeActiveGameMirror(id);
  await setSetting('activeCallBreakGameId', id);
}

async function saveGame(game) {
  game.updated_at = new Date().toISOString();
  await idbPut('callbreak_games', game);
  await setActiveGameId(game.id);
}

export async function renderCallBreakScreen(container) {
  const [games, activeId] = await Promise.all([
    idbGetAll('callbreak_games'),
    getActiveGameId(),
  ]);

  const sortedGames = [...games].sort(
    (a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime()
  );
  const activeGame = activeId ? sortedGames.find((g) => g.id === activeId) || null : null;

  if (viewMode === 'auto') {
    viewMode = activeGame ? 'game' : (sortedGames.length > 0 ? 'history' : 'new');
  }
  if (viewMode === 'game' && !activeGame) {
    viewMode = sortedGames.length > 0 ? 'history' : 'new';
  }

  const headerBar = `
    <div class="cb-topbar">
      <div class="cb-topbar-actions">
        <button type="button" id="cb-nav-new" class="chip ${viewMode === 'new' ? 'is-active' : ''}">New Game</button>
        ${activeGame ? `<button type="button" id="cb-nav-game" class="chip ${viewMode === 'game' ? 'is-active' : ''}">Current Game</button>` : ''}
        <button type="button" id="cb-nav-history" class="chip ${viewMode === 'history' ? 'is-active' : ''}">History (${sortedGames.length})</button>
      </div>
      ${viewMode === 'game' && activeGame ? `<button type="button" id="cb-delete-current" class="btn-secondary cb-sm-btn cb-danger-btn" aria-label="Delete current game">${iconSvg('trash-2')}<span>Delete</span></button>` : ''}
    </div>
  `;

  if (viewMode === 'new') {
    container.innerHTML = headerBar + renderNewGameHtml();
    bindTopbar(container);
    bindNewGame(container);
    return;
  }

  if (viewMode === 'history') {
    container.innerHTML = headerBar + renderHistoryHtml(sortedGames, activeGame?.id || null);
    bindTopbar(container);
    bindHistory(container, sortedGames);
    return;
  }

  container.innerHTML = headerBar + renderGameHtml(activeGame);
  bindTopbar(container);
  bindGameEvents(container, activeGame);
}

function bindTopbar(container) {
  document.getElementById('cb-nav-new')?.addEventListener('click', () => {
    editingRoundIdx = null;
    viewMode = 'new';
    renderCallBreakScreen(container);
  });
  document.getElementById('cb-nav-game')?.addEventListener('click', () => {
    viewMode = 'game';
    renderCallBreakScreen(container);
  });
  document.getElementById('cb-nav-history')?.addEventListener('click', () => {
    editingRoundIdx = null;
    viewMode = 'history';
    renderCallBreakScreen(container);
  });
}

function renderNewGameHtml() {
  return `
    <section class="card-panel cb-card">
      <h2 class="cb-heading">New Call Break Game</h2>
      <p class="cb-subtext">Pick number of players and enter their names.</p>
      <div class="cb-count-pills" role="group" aria-label="Number of players">
        ${[2, 3, 4].map((cnt) => `
          <button type="button" class="chip ${selectedPlayerCount === cnt ? 'is-active' : ''}" data-pcount="${cnt}">${cnt} Players</button>
        `).join('')}
      </div>
      <form id="cb-new-form" class="cb-form" novalidate>
        <div class="cb-player-grid">
          ${Array.from({ length: selectedPlayerCount }, (_, i) => i + 1).map((num) => `
            <label class="cb-field">
              <span class="cb-label">Player ${num}</span>
              <input type="text" class="search-input cb-input" id="cb-player-${num}" maxlength="24" placeholder="Player ${num} name" required autocomplete="off">
            </label>
          `).join('')}
        </div>
        <div id="cb-new-error" class="cb-error hidden" role="alert"></div>
        <button type="submit" class="btn-primary cb-submit-btn">Start 5-Round Game</button>
      </form>
    </section>
  `;
}

function bindNewGame(container) {
  document.querySelectorAll('button[data-pcount]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedPlayerCount = Number(btn.dataset.pcount) || 4;
      renderCallBreakScreen(container);
    });
  });

  const form = document.getElementById('cb-new-form');
  const errEl = document.getElementById('cb-new-error');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = Array.from({ length: selectedPlayerCount }, (_, i) =>
      document.getElementById(`cb-player-${i + 1}`)?.value || ''
    );
    const check = validatePlayerNames(raw);
    if (!check.ok) {
      errEl.textContent = check.error;
      errEl.classList.remove('hidden');
      return;
    }
    errEl.classList.add('hidden');
    const game = createCallBreakGame(uuid(), check.players);
    await saveGame(game);
    editingRoundIdx = null;
    viewMode = 'game';
    showToast('Game started');
    renderCallBreakScreen(container);
  });
}

function renderGameHtml(game) {
  const playerCount = game.players.length;
  const complete = isGameComplete(game);
  const totals = computeTotalsTenths(game);
  const rankings = computeRankings(game.players, totals);
  const targetIdx = editingRoundIdx !== null ? editingRoundIdx : getCurrentRoundIndex(game);
  const targetRound = game.rounds[targetIdx];

  let bannerHtml = '';
  if (complete && editingRoundIdx === null) {
    bannerHtml = `
      <section class="card-panel cb-winner-card">
        <div class="cb-winner-head">
          <span class="cb-winner-badge">${iconSvg('award')}<span>Final Result</span></span>
          <h2 class="cb-winner-title">Winner: ${escapeHtml(rankings.winnerText)}</h2>
        </div>
        <div class="cb-rank-list">
          ${rankings.sorted.map((r) => `
            <div class="cb-rank-row ${r.rank === 1 ? 'is-first' : ''}">
              <span class="cb-rank-pos">#${r.rank}</span>
              <span class="cb-rank-name">${escapeHtml(r.name)}</span>
              <span class="cb-rank-score font-mono ${r.tenths < 0 ? 'is-negative' : ''}">${r.formatted}</span>
            </div>
          `).join('')}
        </div>
      </section>
    `;
  }

  let roundCardHtml = '';
  if (!complete || editingRoundIdx !== null) {
    const isEditing = editingRoundIdx !== null;
    const sum = (targetRound.tricks || []).reduce((a, b) => a + (Number.isInteger(b) ? b : 0), 0);
    const sumRule = playerCount === 4 ? 'must total 13' : 'max 13 total';

    roundCardHtml = `
      <section class="card-panel cb-card">
        <div class="cb-round-head">
          <div>
            <h2 class="cb-heading">${isEditing ? `Edit Round ${targetRound.round}` : `Round ${targetRound.round} of ${TOTAL_ROUNDS}`}</h2>
            <p class="cb-subtext">Tap + / - to set Call (1-13) and Tricks Won (${sumRule}).</p>
          </div>
          ${isEditing ? `<button type="button" id="cb-cancel-edit" class="btn-secondary cb-sm-btn">Cancel</button>` : ''}
        </div>
        <form id="cb-round-form" class="cb-form" novalidate>
          <div class="cb-stepper-list">
            ${game.players.map((p, i) => {
              const bidVal = Number.isInteger(targetRound.bids?.[i]) ? targetRound.bids[i] : 1;
              const wonVal = Number.isInteger(targetRound.tricks?.[i]) ? targetRound.tricks[i] : 0;
              return `
                <div class="cb-stepper-row">
                  <div class="cb-stepper-name">${escapeHtml(p)}</div>
                  <div class="cb-stepper-group">
                    <span class="cb-mini-label">Call</span>
                    <div class="cb-stepper">
                      <button type="button" class="cb-step-btn" data-step="-1" data-kind="bid" data-p="${i}" aria-label="Decrease ${escapeHtml(p)} call">-</button>
                      <input type="number" inputmode="numeric" min="1" max="13" step="1" class="cb-step-val cb-bid-input font-mono" data-p="${i}" value="${bidVal}" aria-label="${escapeHtml(p)} call">
                      <button type="button" class="cb-step-btn" data-step="1" data-kind="bid" data-p="${i}" aria-label="Increase ${escapeHtml(p)} call">+</button>
                    </div>
                  </div>
                  <div class="cb-stepper-group">
                    <span class="cb-mini-label">Won</span>
                    <div class="cb-stepper">
                      <button type="button" class="cb-step-btn" data-step="-1" data-kind="trick" data-p="${i}" aria-label="Decrease ${escapeHtml(p)} tricks won">-</button>
                      <input type="number" inputmode="numeric" min="0" max="13" step="1" class="cb-step-val cb-trick-input font-mono" data-p="${i}" value="${wonVal}" aria-label="${escapeHtml(p)} tricks won">
                      <button type="button" class="cb-step-btn" data-step="1" data-kind="trick" data-p="${i}" aria-label="Increase ${escapeHtml(p)} tricks won">+</button>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <div class="cb-sum-bar">
            Tricks won total: <strong id="cb-tricks-sum" class="font-mono">${sum}</strong> / 13
          </div>
          <div id="cb-round-error" class="cb-error hidden" role="alert"></div>
          <div class="cb-round-actions">
            <button type="submit" class="btn-primary cb-submit-btn">
              ${isEditing ? 'Save Changes' : `Save Round ${targetRound.round}`}
            </button>
          </div>
        </form>
      </section>
    `;
  }

  const hasAnyDone = game.rounds.some((r) => r.phase === 'done');
  const tableHtml = `
    <section class="card-panel cb-card">
      <div class="cb-table-header">
        <h2 class="cb-heading">Scorecard</h2>
        <span class="cb-subtext">Tap a completed round to edit</span>
      </div>
      <div class="cb-table-wrap">
        <table class="cb-table">
          <thead>
            <tr>
              <th class="cb-sticky-col">Rd</th>
              ${game.players.map((p, idx) => {
                const isLeader = hasAnyDone && rankings.leaderIndices.has(idx);
                return `<th class="${isLeader ? 'is-leader-col' : ''}">
                  <div class="cb-th-name">${escapeHtml(p)}</div>
                  ${isLeader ? '<span class="cb-leader-pill">Lead</span>' : ''}
                </th>`;
              }).join('')}
            </tr>
          </thead>
          <tbody>
            ${game.rounds.map((r, rIdx) => {
              const canEdit = r.phase === 'done';
              const isCurrent = rIdx === targetIdx && !complete;
              return `
                <tr class="${canEdit ? 'is-editable-row' : ''} ${isCurrent ? 'is-active-row' : ''}" data-round-idx="${rIdx}">
                  <td class="cb-sticky-col cb-rd-cell">
                    <span>R${r.round}</span>
                    ${canEdit ? `<button type="button" class="cb-edit-rd-btn" data-edit-round="${rIdx}" aria-label="Edit Round ${r.round}">${iconSvg('pen-tool')}</button>` : ''}
                  </td>
                  ${game.players.map((_, pIdx) => {
                    if (r.phase === 'done') {
                      const st = scoreTenths(r.bids[pIdx], r.tricks[pIdx]);
                      return `
                        <td class="cb-score-cell">
                          <div class="cb-cell-score font-mono ${st < 0 ? 'is-negative' : ''}">${formatTenths(st)}</div>
                          <div class="cb-cell-meta">C:${r.bids[pIdx]} / W:${r.tricks[pIdx]}</div>
                        </td>
                      `;
                    }
                    return `<td class="cb-score-cell"><div class="cb-cell-score font-mono is-pending">--</div></td>`;
                  }).join('')}
                </tr>
              `;
            }).join('')}
          </tbody>
          <tfoot>
            <tr class="cb-total-row">
              <th class="cb-sticky-col">Total</th>
              ${totals.map((t, idx) => {
                const isLeader = hasAnyDone && rankings.leaderIndices.has(idx);
                return `<td class="cb-total-cell font-mono ${t < 0 ? 'is-negative' : ''} ${isLeader ? 'is-leader-col' : ''}">${formatTenths(t)}</td>`;
              }).join('')}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  `;

  return bannerHtml + roundCardHtml + tableHtml;
}

function bindGameEvents(container, game) {
  const playerCount = game.players.length;
  const targetIdx = editingRoundIdx !== null ? editingRoundIdx : getCurrentRoundIndex(game);
  const targetRound = game.rounds[targetIdx];
  const errEl = document.getElementById('cb-round-error');
  const sumEl = document.getElementById('cb-tricks-sum');

  const syncDraftValues = async () => {
    const bids = Array.from({ length: playerCount }, (_, i) => {
      const v = Number(document.querySelector(`.cb-bid-input[data-p="${i}"]`)?.value);
      return Number.isInteger(v) && v >= 1 && v <= TOTAL_TRICKS ? v : 1;
    });
    const tricks = Array.from({ length: playerCount }, (_, i) => {
      const el = document.querySelector(`.cb-trick-input[data-p="${i}"]`);
      const v = Number(el?.value);
      return el?.value !== '' && Number.isInteger(v) && v >= 0 && v <= TOTAL_TRICKS ? v : 0;
    });
    if (targetRound.phase !== 'done') {
      targetRound.bids = bids;
      targetRound.tricks = tricks;
      await saveGame(game);
    }
    if (sumEl) {
      const total = tricks.reduce((a, b) => a + b, 0);
      sumEl.textContent = String(total);
      const invalid = playerCount === 4 ? total !== TOTAL_TRICKS : total > TOTAL_TRICKS;
      sumEl.classList.toggle('is-negative', invalid);
    }
  };

  document.getElementById('cb-delete-current')?.addEventListener('click', () => {
    confirmDeleteGame(game, container, { fromGameView: true });
  });

  document.querySelectorAll('.cb-step-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.kind;
      const p = btn.dataset.p;
      const step = Number(btn.dataset.step);
      const input = document.querySelector(`.cb-${kind}-input[data-p="${p}"]`);
      if (!input) return;
      const min = kind === 'bid' ? 1 : 0;
      const max = TOTAL_TRICKS;
      const cur = Number(input.value);
      const base = Number.isInteger(cur) ? cur : min;
      input.value = String(Math.min(max, Math.max(min, base + step)));
      errEl?.classList.add('hidden');
      syncDraftValues();
    });
  });

  document.querySelectorAll('.cb-bid-input, .cb-trick-input').forEach((el) => {
    el.addEventListener('input', () => {
      errEl?.classList.add('hidden');
      syncDraftValues();
    });
  });

  document.getElementById('cb-cancel-edit')?.addEventListener('click', () => {
    editingRoundIdx = null;
    renderCallBreakScreen(container);
  });

  document.getElementById('cb-round-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const rawBids = Array.from({ length: playerCount }, (_, i) =>
      document.querySelector(`.cb-bid-input[data-p="${i}"]`)?.value
    );
    const rawTricks = Array.from({ length: playerCount }, (_, i) =>
      document.querySelector(`.cb-trick-input[data-p="${i}"]`)?.value
    );

    const bCheck = validateBids(rawBids.map((v) => (v === '' ? NaN : Number(v))), playerCount);
    if (!bCheck.ok) {
      errEl.textContent = bCheck.error;
      errEl.classList.remove('hidden');
      return;
    }

    const tCheck = validateTricks(rawTricks.map((v) => (v === '' ? NaN : Number(v))), playerCount);
    if (!tCheck.ok) {
      errEl.textContent = tCheck.error;
      errEl.classList.remove('hidden');
      return;
    }

    const wasEditing = editingRoundIdx !== null;
    targetRound.bids = bCheck.bids;
    targetRound.tricks = tCheck.tricks;
    targetRound.phase = 'done';
    await saveGame(game);
    editingRoundIdx = null;
    showToast(wasEditing ? `Round ${targetRound.round} updated` : `Round ${targetRound.round} saved`);
    renderCallBreakScreen(container);
  });

  document.querySelectorAll('button[data-edit-round]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      editingRoundIdx = Number(btn.dataset.editRound);
      renderCallBreakScreen(container);
    });
  });

  document.querySelectorAll('tr.is-editable-row').forEach((row) => {
    row.addEventListener('click', () => {
      editingRoundIdx = Number(row.dataset.roundIdx);
      renderCallBreakScreen(container);
    });
  });
}

function renderHistoryHtml(games, activeId) {
  if (games.length === 0) {
    return emptyStateHtml('No saved games yet', 'Start a new Call Break game to track scores.');
  }

  return `
    <div class="cb-history-list">
      ${games.map((g) => {
        const complete = isGameComplete(g);
        const totals = computeTotalsTenths(g);
        const rankings = computeRankings(g.players, totals);
        const doneCount = g.rounds.filter((r) => r.phase === 'done').length;
        const dateStr = formatDate(g.updated_at || g.created_at);
        const statusText = complete
          ? `Winner: ${escapeHtml(rankings.winnerText)}`
          : `In progress (${doneCount}/${TOTAL_ROUNDS} rounds)`;

        return `
          <article class="card-panel cb-history-card ${g.id === activeId ? 'is-active-game' : ''}">
            <div class="cb-history-main">
              <div class="cb-history-meta">${escapeHtml(dateStr)}</div>
              <div class="cb-history-players">${g.players.map((p) => escapeHtml(p)).join(' · ')}</div>
              <div class="cb-history-status">${statusText}</div>
            </div>
            <div class="cb-history-actions">
              <button type="button" class="btn-secondary cb-sm-btn" data-open-game="${escapeHtml(g.id)}">Open</button>
              <button type="button" class="btn-secondary cb-sm-btn cb-danger-btn" data-del-game="${escapeHtml(g.id)}">Delete</button>
            </div>
          </article>
        `;
      }).join('')}
    </div>
  `;
}

function confirmDeleteGame(g, container, { fromGameView = false } = {}) {
  if (!g) return;
  document.getElementById('cb-delete-modal')?.remove();

  const modal = document.createElement('div');
  modal.id = 'cb-delete-modal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="cb-del-title">
      <div class="modal-head">
        <h3 id="cb-del-title">Delete Game</h3>
      </div>
      <p style="margin:0 0 14px;color:var(--text-muted);font-size:0.875rem;">
        Delete this game (${g.players.map((p) => escapeHtml(p)).join(', ')})? This cannot be undone.
      </p>
      <div class="row-actions">
        <button type="button" id="cb-del-cancel" class="btn-secondary">Cancel</button>
        <button type="button" id="cb-del-confirm" class="btn-primary" style="width:auto;background:var(--danger);border-color:var(--danger);">Delete</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
  modal.querySelector('#cb-del-cancel')?.addEventListener('click', () => modal.remove());
  modal.querySelector('#cb-del-confirm')?.addEventListener('click', async () => {
    try {
      await guardedDeleteUserRecord('callbreak_games', g.id, { confirmed: true, reason: 'user-delete-callbreak' });
      const curActive = await getActiveGameId();
      if (curActive === g.id) {
        await setActiveGameId(null);
      }
      if (fromGameView) {
        editingRoundIdx = null;
        viewMode = 'auto';
      }
      modal.remove();
      showToast('Game deleted');
      await renderCallBreakScreen(container);
    } catch (err) {
      showToast(err?.message || 'Could not delete game');
    }
  });
}

function bindHistory(container, games) {
  document.querySelectorAll('button[data-open-game]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.openGame;
      await setActiveGameId(id);
      editingRoundIdx = null;
      viewMode = 'game';
      renderCallBreakScreen(container);
    });
  });

  document.querySelectorAll('button[data-del-game]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.delGame;
      const g = games.find((x) => x.id === id);
      confirmDeleteGame(g, container, { fromGameView: false });
    });
  });
}

function formatDate(iso) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

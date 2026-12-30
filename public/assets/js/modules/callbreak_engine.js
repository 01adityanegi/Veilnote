/**
 * Veilnote Call Break Scorecard Engine (Pure, Tenths-Integer Arithmetic)
 * Supports 2, 3, or 4 players over 5 rounds.
 */

export const TOTAL_ROUNDS = 5;
export const TOTAL_TRICKS = 13;

/**
 * Validate 2 to 4 required, unique player names.
 */
export function validatePlayerNames(rawNames) {
  if (!Array.isArray(rawNames) || rawNames.length < 2 || rawNames.length > 4) {
    return { ok: false, error: 'Choose 2, 3, or 4 players.' };
  }
  const names = rawNames.map((n) => String(n ?? '').trim());
  for (let i = 0; i < names.length; i++) {
    if (!names[i]) {
      return { ok: false, error: `Player ${i + 1} name is required.` };
    }
  }
  const seen = new Set();
  for (const name of names) {
    const key = name.toLowerCase();
    if (seen.has(key)) {
      return { ok: false, error: `Player names must be unique ("${name}" is duplicated).` };
    }
    seen.add(key);
  }
  return { ok: true, players: names };
}

/**
 * Validate bids (whole numbers 1..13) for all players in the game.
 */
export function validateBids(rawBids, playerCount = 4) {
  if (!Array.isArray(rawBids) || rawBids.length !== playerCount) {
    return { ok: false, error: `Enter a call (1 to 13) for all ${playerCount} players.` };
  }
  const bids = [];
  for (let i = 0; i < playerCount; i++) {
    const num = Number(rawBids[i]);
    if (!Number.isInteger(num) || num < 1 || num > TOTAL_TRICKS) {
      return { ok: false, error: `Player ${i + 1} call must be a whole number from 1 to 13.` };
    }
    bids.push(num);
  }
  return { ok: true, bids };
}

/**
 * Validate tricks won (whole numbers 0..13).
 * For 4 players, sum must equal exactly 13.
 * For 2 or 3 players, sum must be 0..13.
 */
export function validateTricks(rawTricks, playerCount = 4) {
  if (!Array.isArray(rawTricks) || rawTricks.length !== playerCount) {
    return { ok: false, error: `Enter tricks won (0 to 13) for all ${playerCount} players.` };
  }
  const tricks = [];
  let sum = 0;
  for (let i = 0; i < playerCount; i++) {
    const num = Number(rawTricks[i]);
    if (!Number.isInteger(num) || num < 0 || num > TOTAL_TRICKS) {
      return { ok: false, error: `Player ${i + 1} tricks must be a whole number from 0 to 13.` };
    }
    tricks.push(num);
    sum += num;
  }
  if (playerCount === 4 && sum !== TOTAL_TRICKS) {
    return {
      ok: false,
      error: `Tricks won must add up to exactly 13 (currently ${sum}).`,
    };
  }
  if (playerCount < 4 && sum > TOTAL_TRICKS) {
    return {
      ok: false,
      error: `Total tricks won cannot exceed 13 (currently ${sum}).`,
    };
  }
  return { ok: true, tricks };
}

/**
 * Compute score in integer tenths to avoid floating-point errors.
 * - won >= bid: bid * 10 + (won - bid)
 * - won < bid: -(bid * 10)
 */
export function scoreTenths(bid, won) {
  if (won >= bid) {
    return bid * 10 + (won - bid);
  }
  return -(bid * 10);
}

/**
 * Format integer tenths with exactly one decimal place (e.g. 32 -> "3.2", -40 -> "-4.0").
 */
export function formatTenths(tenths) {
  const n = Math.round(Number(tenths) || 0);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  return `${sign}${Math.floor(abs / 10)}.${abs % 10}`;
}

/**
 * Create a fresh 5-round Call Break game for 2, 3, or 4 players.
 */
export function createCallBreakGame(id, players, nowIso = new Date().toISOString()) {
  const count = players.length;
  return {
    id,
    players: [...players],
    rounds: Array.from({ length: TOTAL_ROUNDS }, (_, idx) => ({
      round: idx + 1,
      bids: Array(count).fill(1),
      tricks: Array(count).fill(0),
      phase: 'open', // 'open' | 'done'
    })),
    created_at: nowIso,
    updated_at: nowIso,
  };
}

/**
 * Compute total score in tenths per player across all completed rounds.
 */
export function computeTotalsTenths(game) {
  const count = game?.players?.length || 4;
  const totals = Array(count).fill(0);
  for (const r of game?.rounds || []) {
    if (r.phase !== 'done') continue;
    for (let i = 0; i < count; i++) {
      totals[i] += scoreTenths(r.bids[i], r.tricks[i]);
    }
  }
  return totals;
}

/**
 * Compute leader indices and final rankings (handling ties with standard competition ranking).
 */
export function computeRankings(players, totalsTenths) {
  const entries = players.map((name, idx) => ({
    index: idx,
    name,
    tenths: totalsTenths[idx] ?? 0,
    formatted: formatTenths(totalsTenths[idx] ?? 0),
  }));
  const sorted = [...entries].sort((a, b) => b.tenths - a.tenths || a.index - b.index);

  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i].tenths < sorted[i - 1].tenths) {
      currentRank = i + 1;
    }
    sorted[i].rank = currentRank;
  }

  const maxTenths = sorted[0]?.tenths ?? 0;
  const leaders = sorted.filter((e) => e.tenths === maxTenths);
  return {
    sorted,
    leaderIndices: new Set(leaders.map((l) => l.index)),
    winnerText: leaders.length > 1
      ? `${leaders.map((l) => l.name).join(' & ')} (Tie)`
      : (leaders[0]?.name || ''),
  };
}

export function isGameComplete(game) {
  return Boolean(game?.rounds?.length === TOTAL_ROUNDS && game.rounds.every((r) => r.phase === 'done'));
}

export function getCurrentRoundIndex(game) {
  if (!game?.rounds) return 0;
  const idx = game.rounds.findIndex((r) => r.phase !== 'done');
  return idx === -1 ? TOTAL_ROUNDS - 1 : idx;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  validatePlayerNames,
  validateBids,
  validateTricks,
  scoreTenths,
  formatTenths,
  createCallBreakGame,
  computeTotalsTenths,
  computeRankings,
  isGameComplete,
} from '../public/assets/js/modules/callbreak_engine.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('Call Break scoring examples: call 3 won 5 = 3.2, call 4 won 3 = -4.0, tenths exactness', () => {
  assert.equal(scoreTenths(3, 5), 32);
  assert.equal(formatTenths(scoreTenths(3, 5)), '3.2');

  assert.equal(scoreTenths(4, 3), -40);
  assert.equal(formatTenths(scoreTenths(4, 3)), '-4.0');

  assert.equal(scoreTenths(3, 3), 30);
  assert.equal(formatTenths(scoreTenths(3, 3)), '3.0');

  // Tenths arithmetic avoids 0.1 + 0.2 = 0.30000000000000004
  const totalTenths = scoreTenths(1, 2) + scoreTenths(1, 3); // 11 + 12 = 23 tenths -> 2.3
  assert.equal(totalTenths, 23);
  assert.equal(formatTenths(totalTenths), '2.3');
});

test('Call Break validates 2-4 unique required players, bids 1-13, and tricks rules', () => {
  assert.equal(validatePlayerNames(['Asha']).ok, false);
  assert.equal(validatePlayerNames(['Asha', 'Bikash', 'Chirag', '']).ok, false);
  assert.equal(validatePlayerNames(['Asha', 'asha', 'Chirag', 'Deepa']).ok, false);

  const p2 = validatePlayerNames(['Asha', 'Bikash']);
  assert.equal(p2.ok, true);
  assert.equal(p2.players.length, 2);

  const p3 = validatePlayerNames(['Asha', 'Bikash', 'Chirag']);
  assert.equal(p3.ok, true);
  assert.equal(p3.players.length, 3);

  const pOk = validatePlayerNames([' Asha ', 'Bikash', 'Chirag', 'Deepa']);
  assert.equal(pOk.ok, true);
  assert.deepEqual(pOk.players, ['Asha', 'Bikash', 'Chirag', 'Deepa']);

  assert.equal(validateBids([0, 3, 3, 3], 4).ok, false);
  assert.equal(validateBids([3.5, 3, 3, 3], 4).ok, false);
  assert.equal(validateBids([1, 13, 4, 2], 4).ok, true);
  assert.equal(validateBids([2, 5], 2).ok, true);

  // 4 players must sum to 13
  assert.equal(validateTricks([3, 3, 3, 3], 4).ok, false); // sum 12
  assert.equal(validateTricks([4, 4, 4, 2], 4).ok, false); // sum 14
  assert.equal(validateTricks([5, 3, 3, 2], 4).ok, true);  // sum 13

  // 2-3 players allow 0..13 total tricks
  assert.equal(validateTricks([4, 5], 2).ok, true);
  assert.equal(validateTricks([8, 6], 2).ok, false); // sum 14 > 13
  assert.equal(validateTricks([3, 4, 4], 3).ok, true);
});

test('Call Break 5-round game, round editing recalculation, and tie rankings', () => {
  const game = createCallBreakGame('g1', ['Asha', 'Bikash', 'Chirag', 'Deepa']);
  assert.equal(game.rounds.length, 5);
  assert.equal(isGameComplete(game), false);

  for (let i = 0; i < 5; i++) {
    game.rounds[i].bids = [3, 4, 3, 3];
    game.rounds[i].tricks = [5, 3, 3, 2]; // Asha +3.2, Bikash -4.0, Chirag +3.0, Deepa -3.0
    game.rounds[i].phase = 'done';
  }
  assert.equal(isGameComplete(game), true);
  let totals = computeTotalsTenths(game);
  assert.deepEqual(totals.map(formatTenths), ['16.0', '-20.0', '15.0', '-15.0']);

  // Edit Round 1 so Asha & Chirag tie at 15.0
  game.rounds[0].tricks = [3, 4, 4, 2]; // Asha 3.0, Bikash 4.0, Chirag 3.1, Deepa -3.0
  totals = computeTotalsTenths(game);
  // Asha: 30 + 4*32 = 158 (15.8), Chirag: 31 + 4*30 = 151 (15.1)
  assert.deepEqual(totals.map(formatTenths), ['15.8', '-12.0', '15.1', '-15.0']);

  // Explicit tie test
  const tieRank = computeRankings(['A', 'B', 'C', 'D'], [100, 100, 50, -20]);
  assert.equal(tieRank.winnerText, 'A & B (Tie)');
  assert.deepEqual(tieRank.sorted.map((r) => r.rank), [1, 1, 3, 4]);
});

test('Call Break files are precached in sw.js and contain zero emoji or CDN links', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');
  assert.ok(sw.includes('/assets/js/modules/callbreak_engine.js'));
  assert.ok(sw.includes('/assets/js/modules/callbreak.js'));

  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
  for (const rel of [
    'public/assets/js/modules/callbreak_engine.js',
    'public/assets/js/modules/callbreak.js',
  ]) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(emojiRe.test(txt), false, `Emoji found in ${rel}`);
    assert.equal(/https?:\/\/(cdn\.|unpkg\.|jsdelivr\.|cdnjs\.)/i.test(txt), false, `CDN found in ${rel}`);
  }
});

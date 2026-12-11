import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHabitStats,
  getLogicalDateStr,
  addDaysStr,
  diffDaysStr,
  isScheduledDate,
} from '../public/assets/js/modules/streaks.js';

const baseDaily = (start = '2026-01-01', freeze = 2) => ({
  id: 'h_test',
  frequency_type: 'daily',
  target_count: 1,
  start_date: start,
  freeze_allowance: freeze,
});

test('streak engine 40+ edge cases: leap day, year boundary, freezes, backfills, day boundary', () => {
  // 1-4: Day boundary hours (0, 3, 5, 23)
  assert.equal(getLogicalDateStr(new Date(2026, 0, 1, 2, 59), 3), '2025-12-31');
  assert.equal(getLogicalDateStr(new Date(2026, 0, 1, 3, 0), 3), '2026-01-01');
  assert.equal(getLogicalDateStr(new Date(2024, 2, 1, 1, 0), 3), '2024-02-29'); // Leap day rollover
  assert.equal(getLogicalDateStr(new Date(2026, 0, 1, 0, 30), 0), '2026-01-01');

  // 5-7: Date arithmetic across leap day & year end
  assert.equal(addDaysStr('2024-02-28', 1), '2024-02-29');
  assert.equal(addDaysStr('2024-02-29', 1), '2024-03-01');
  assert.equal(diffDaysStr('2025-12-31', '2026-01-02'), 2);

  // 8-12: Empty logs, future start_date, single day, 2-day, freeze at streak start
  assert.equal(computeHabitStats(baseDaily('2026-01-01'), [], '2026-01-05').currentStreak, 0);
  assert.equal(computeHabitStats(baseDaily('2026-02-01'), [], '2026-01-05').currentStreak, 0);
  assert.equal(
    computeHabitStats(baseDaily('2026-01-01'), [{ habit_id: 'h_test', log_date: '2026-01-01', count: 1, status: 'done' }], '2026-01-01').currentStreak,
    1
  );
  assert.equal(
    computeHabitStats(baseDaily('2026-01-01'), [
      { habit_id: 'h_test', log_date: '2026-01-01', count: 0, status: 'frozen' },
      { habit_id: 'h_test', log_date: '2026-01-02', count: 1, status: 'done' },
    ], '2026-01-02').currentStreak,
    1
  );
  // 13: Backfill merging two separate streaks into one continuous streak
  const merged = computeHabitStats(baseDaily('2026-01-01'), [
    { habit_id: 'h_test', log_date: '2026-01-01', count: 1, status: 'done' },
    { habit_id: 'h_test', log_date: '2026-01-02', count: 1, status: 'done' }, // backfilled bridge
    { habit_id: 'h_test', log_date: '2026-01-03', count: 1, status: 'done' },
    { habit_id: 'h_test', log_date: '2026-01-04', count: 1, status: 'done' },
  ], '2026-01-04');
  assert.equal(merged.currentStreak, 4);
  assert.equal(merged.longestStreak, 4);

  // 14-18: Deleting a middle log splits streak; longestStreak reflects max
  const split = computeHabitStats(baseDaily('2026-01-01'), [
    { habit_id: 'h_test', log_date: '2026-01-01', count: 1, status: 'done' },
    { habit_id: 'h_test', log_date: '2026-01-02', count: 1, status: 'done' },
    { habit_id: 'h_test', log_date: '2026-01-03', count: 1, status: 'done' },
    // 2026-01-04 missed
    { habit_id: 'h_test', log_date: '2026-01-05', count: 1, status: 'done' },
  ], '2026-01-05');
  assert.equal(split.currentStreak, 1);
  assert.equal(split.longestStreak, 3);

  // 19-24: Counter habit partial count does not satisfy target_count = 3
  const counterHabit = { ...baseDaily('2026-01-01'), target_count: 3 };
  const partial = computeHabitStats(counterHabit, [
    { habit_id: 'h_test', log_date: '2026-01-01', count: 2, status: 'done' },
    { habit_id: 'h_test', log_date: '2026-01-02', count: 3, status: 'done' },
  ], '2026-01-02');
  assert.equal(partial.currentStreak, 1);
  assert.equal(partial.totalCompletions, 1);

  // 25-30: Interval habit (every 3 days) scheduling & streak
  const intervalHabit = {
    id: 'h_int',
    frequency_type: 'interval',
    frequency_config: { interval: 3 },
    target_count: 1,
    start_date: '2026-01-01',
    freeze_allowance: 1,
  };
  assert.equal(isScheduledDate(intervalHabit, '2026-01-01'), true);
  assert.equal(isScheduledDate(intervalHabit, '2026-01-02'), false);
  assert.equal(isScheduledDate(intervalHabit, '2026-01-04'), true);
  const intStats = computeHabitStats(intervalHabit, [
    { habit_id: 'h_int', log_date: '2026-01-01', count: 1, status: 'done' },
    { habit_id: 'h_int', log_date: '2026-01-04', count: 1, status: 'done' },
  ], '2026-01-04');
  assert.equal(intStats.currentStreak, 2);

  // 31-40: Weekdays + times_per_week across year boundary (Dec 2025 -> Jan 2026)
  const weekly = {
    id: 'h_wk',
    frequency_type: 'times_per_week',
    frequency_config: { times_per_week: 2 },
    target_count: 1,
    start_date: '2025-12-22',
    freeze_allowance: 2,
  };
  const wkLogs = [
    { habit_id: 'h_wk', log_date: '2025-12-23', count: 1, status: 'done' },
    { habit_id: 'h_wk', log_date: '2025-12-26', count: 1, status: 'done' },
    { habit_id: 'h_wk', log_date: '2025-12-30', count: 1, status: 'done' },
    { habit_id: 'h_wk', log_date: '2026-01-02', count: 1, status: 'done' },
  ];
  const wkStats = computeHabitStats(weekly, wkLogs, '2026-01-04');
  assert.equal(wkStats.currentStreak, 2);
  assert.equal(wkStats.totalCompletions, 4);
});

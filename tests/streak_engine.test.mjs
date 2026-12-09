import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHabitStats, getLogicalDateStr } from '../public/assets/js/modules/streaks.js';

test('getLogicalDateStr respects day boundary hour for night owls', () => {
  const lateNight = new Date(2026, 11, 9, 1, 30, 0); // Dec 9 01:30 AM
  assert.equal(getLogicalDateStr(lateNight, 3), '2026-12-08');
  const morning = new Date(2026, 11, 9, 8, 0, 0); // Dec 9 08:00 AM
  assert.equal(getLogicalDateStr(morning, 3), '2026-12-09');
});

test('daily habit streak preserves across skipped and frozen days', () => {
  const habit = {
    id: 'h1',
    frequency_type: 'daily',
    target_count: 1,
    start_date: '2026-12-01',
    freeze_allowance: 2,
  };
  const logs = [
    { habit_id: 'h1', log_date: '2026-12-01', count: 1, status: 'done' },
    { habit_id: 'h1', log_date: '2026-12-02', count: 0, status: 'frozen' },
    { habit_id: 'h1', log_date: '2026-12-03', count: 0, status: 'skipped' },
    { habit_id: 'h1', log_date: '2026-12-04', count: 1, status: 'done' },
    { habit_id: 'h1', log_date: '2026-12-05', count: 1, status: 'done' },
  ];
  const stats = computeHabitStats(habit, logs, '2026-12-05');
  assert.equal(stats.currentStreak, 3);
  assert.equal(stats.longestStreak, 3);
  assert.equal(stats.freezesRemaining, 1);
  assert.equal(stats.totalCompletions, 3);
});

test('weekdays habit does not break over weekend off-days', () => {
  const habit = {
    id: 'h2',
    frequency_type: 'weekdays',
    frequency_config: { days: [1, 2, 3, 4, 5] },
    target_count: 1,
    start_date: '2026-12-04', // Friday
    freeze_allowance: 2,
  };
  const logs = [
    { habit_id: 'h2', log_date: '2026-12-04', count: 1, status: 'done' }, // Fri
    // Dec 5 Sat, Dec 6 Sun skipped naturally (unscheduled)
    { habit_id: 'h2', log_date: '2026-12-07', count: 1, status: 'done' }, // Mon
    { habit_id: 'h2', log_date: '2026-12-08', count: 1, status: 'done' }, // Tue
  ];
  const stats = computeHabitStats(habit, logs, '2026-12-08');
  assert.equal(stats.currentStreak, 3);
  assert.equal(stats.rate7, 100);
});

test('times_per_week habit counts consecutive qualifying weeks', () => {
  const habit = {
    id: 'h3',
    frequency_type: 'times_per_week',
    frequency_config: { times_per_week: 2 },
    target_count: 1,
    start_date: '2026-11-30', // Mon W49
    freeze_allowance: 2,
  };
  const logs = [
    { habit_id: 'h3', log_date: '2026-11-30', count: 1, status: 'done' },
    { habit_id: 'h3', log_date: '2026-12-02', count: 1, status: 'done' },
    { habit_id: 'h3', log_date: '2026-12-07', count: 1, status: 'done' },
    { habit_id: 'h3', log_date: '2026-12-09', count: 1, status: 'done' },
  ];
  const stats = computeHabitStats(habit, logs, '2026-12-09');
  assert.equal(stats.currentStreak, 2);
});

test('milestoneHit triggers at 7-day streak', () => {
  const habit = {
    id: 'h4',
    frequency_type: 'daily',
    target_count: 1,
    start_date: '2026-12-01',
    freeze_allowance: 2,
  };
  const logs = ['01', '02', '03', '04', '05', '06', '07'].map((d) => ({
    habit_id: 'h4',
    log_date: `2026-12-${d}`,
    count: 1,
    status: 'done',
  }));
  const stats = computeHabitStats(habit, logs, '2026-12-07');
  assert.equal(stats.currentStreak, 7);
  assert.equal(stats.milestoneHit, 7);
});

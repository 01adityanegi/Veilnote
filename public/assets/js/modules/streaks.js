/**
 * Veilnote Pure-JS Habit Streak Engine
 * Handles daily, weekdays, times_per_week, interval, freezes, skips, backfill, and day-boundary hour.
 */

export const MILESTONES = [7, 14, 30, 60, 100, 200, 365];

export function formatDateLocal(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLogicalDateStr(date = new Date(), dayBoundaryHour = 3) {
  const shifted = new Date(date.getTime() - dayBoundaryHour * 3600 * 1000);
  return formatDateLocal(shifted);
}

export function parseDateStr(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysStr(str, delta) {
  const d = parseDateStr(str);
  d.setDate(d.getDate() + delta);
  return formatDateLocal(d);
}

export function diffDaysStr(a, b) {
  const da = Date.UTC(...a.split('-').map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))));
  const db = Date.UTC(...b.split('-').map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))));
  return Math.round((db - da) / 86400000);
}

export function isScheduledDate(habit, dateStr) {
  if (habit.start_date && dateStr < habit.start_date) return false;
  if (habit.end_date && dateStr > habit.end_date) return false;

  const type = habit.frequency_type || 'daily';
  if (type === 'daily' || type === 'times_per_week') return true;
  if (type === 'weekdays') {
    const days = habit.frequency_config?.days || [1, 2, 3, 4, 5];
    const dow = parseDateStr(dateStr).getDay();
    return days.includes(dow);
  }
  if (type === 'interval') {
    const interval = Math.max(1, Number(habit.frequency_config?.interval || 2));
    const start = habit.start_date || dateStr;
    return diffDaysStr(start, dateStr) % interval === 0;
  }
  return true;
}

function getWeekKey(dateStr) {
  const d = parseDateStr(dateStr);
  const day = d.getDay() || 7;
  d.setDate(d.getDate() + 4 - day);
  const yearStart = new Date(d.getFullYear(), 0, 1);
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function computeHabitStats(habit, logs, todayStr = getLogicalDateStr()) {
  const logMap = new Map();
  for (const l of logs || []) {
    if (l.habit_id === habit.id) {
      logMap.set(l.log_date, l);
    }
  }

  const targetCount = Math.max(1, Number(habit.target_count || 1));
  const isDoneLog = (l) => l && l.status === 'done' && Number(l.count || 0) >= targetCount;

  const startStr = habit.start_date || todayStr;
  const effectiveStart = startStr <= todayStr ? startStr : todayStr;

  let totalCompletions = 0;
  for (const l of logMap.values()) {
    if (isDoneLog(l)) totalCompletions++;
  }

  // Monthly freezes
  const monthPrefix = todayStr.slice(0, 7);
  let freezesUsedThisMonth = 0;
  for (const [d, l] of logMap.entries()) {
    if (d.startsWith(monthPrefix) && l.status === 'frozen') freezesUsedThisMonth++;
  }
  const freezeAllowance = Number(habit.freeze_allowance ?? 2);
  const freezesRemaining = Math.max(0, freezeAllowance - freezesUsedThisMonth);

  let currentStreak = 0;
  let longestStreak = 0;

  if (habit.frequency_type === 'times_per_week') {
    const targetPerWeek = Math.max(1, Number(habit.frequency_config?.times_per_week || 3));
    const weekCounts = new Map();
    let cursor = effectiveStart;
    while (cursor <= todayStr) {
      const wk = getWeekKey(cursor);
      if (!weekCounts.has(wk)) weekCounts.set(wk, 0);
      if (isDoneLog(logMap.get(cursor))) {
        weekCounts.set(wk, weekCounts.get(wk) + 1);
      }
      cursor = addDaysStr(cursor, 1);
    }
    const weeks = [...weekCounts.keys()];
    const currentWeek = getWeekKey(todayStr);
    let running = 0;
    for (let i = 0; i < weeks.length; i++) {
      const wk = weeks[i];
      const cnt = weekCounts.get(wk) || 0;
      if (cnt >= targetPerWeek) {
        running++;
        if (running > longestStreak) longestStreak = running;
      } else if (wk !== currentWeek) {
        running = 0;
      }
    }
    currentStreak = running;
  } else {
    let running = 0;
    let cursor = effectiveStart;
    while (cursor <= todayStr) {
      const log = logMap.get(cursor);
      const scheduled = isScheduledDate(habit, cursor);
      if (isDoneLog(log)) {
        running++;
        if (running > longestStreak) longestStreak = running;
      } else if (log && (log.status === 'skipped' || log.status === 'frozen')) {
        // Preserves streak without incrementing
      } else if (scheduled && cursor < todayStr) {
        running = 0;
      }
      cursor = addDaysStr(cursor, 1);
    }
    currentStreak = running;
  }

  const calcRate = (daysBack) => {
    const fromStr = daysBack ? addDaysStr(todayStr, -(daysBack - 1)) : effectiveStart;
    const rangeStart = fromStr > effectiveStart ? fromStr : effectiveStart;
    let scheduledCount = 0;
    let doneCount = 0;
    let cur = rangeStart;
    while (cur <= todayStr) {
      const log = logMap.get(cur);
      if (isScheduledDate(habit, cur) && (!log || log.status !== 'skipped')) {
        scheduledCount++;
        if (isDoneLog(log)) doneCount++;
      }
      cur = addDaysStr(cur, 1);
    }
    if (scheduledCount === 0) return 100;
    return Math.round((doneCount / scheduledCount) * 100);
  };

  const todayLog = logMap.get(todayStr);
  const doneToday = isDoneLog(todayLog);
  const atRisk = isScheduledDate(habit, todayStr) && !doneToday && currentStreak > 0 && new Date().getHours() >= 18;
  const milestoneHit = doneToday && MILESTONES.includes(currentStreak) ? currentStreak : null;

  return {
    currentStreak,
    longestStreak,
    totalCompletions,
    rate7: calcRate(7),
    rate30: calcRate(30),
    rate90: calcRate(90),
    rateAll: calcRate(null),
    freezesUsedThisMonth,
    freezesRemaining,
    doneToday,
    atRisk,
    milestoneHit,
  };
}

/**
 * Veilnote Habit Tracker UI (Today View, Overview, Detail, Backfill, Freezes, Milestones)
 */

import { idbGetAll, idbPut, getSetting, setSetting, uuid } from '../core/idb.js';
import { enqueueChange } from '../core/sync.js';
import { iconSvg } from '../ui/icons.js';
import { openBottomSheet, closeBottomSheet, showToast, emptyStateHtml, escapeHtml } from '../ui/components.js';
import { progressRingSvg, heatmapSvg, weeklyBarChartSvg, milestoneLineArtSvg } from '../ui/charts.js';
import { computeHabitStats, getLogicalDateStr } from './streaks.js';
import { openReminderSheet } from './reminders.js';
import { generateHabitInsights } from './ai.js';
import { awardPoints } from './social.js';

let viewMode = 'today'; // 'today' | 'overview'
let sortBy = 'streak'; // 'streak' | 'rate'

export async function ensureStarterHabits() {
  const alreadySeeded = await getSetting('habitsSeeded', false);
  if (alreadySeeded) return;
  const existing = await idbGetAll('habits');
  if (existing.length > 0) {
    await setSetting('habitsSeeded', true);
    return;
  }

  const today = getLogicalDateStr(new Date(), await getSetting('dayBoundaryHour', 3));
  const now = new Date().toISOString();
  const starters = [
    {
      id: uuid(),
      vault_id: null,
      name: 'Hydration',
      description: 'Eight glasses of water across the day',
      color: 'mist',
      icon: 'droplet',
      frequency_type: 'daily',
      frequency_config: { days: [0, 1, 2, 3, 4, 5, 6] },
      target_count: 8,
      start_date: today,
      end_date: null,
      freeze_allowance: 2,
      archived: 0,
      linked_note_id: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
    {
      id: uuid(),
      vault_id: null,
      name: 'Evening Walk',
      description: 'Twenty minutes outdoors after work',
      color: 'sage',
      icon: 'footprints',
      frequency_type: 'weekdays',
      frequency_config: { days: [1, 2, 3, 4, 5] },
      target_count: 1,
      start_date: today,
      end_date: null,
      freeze_allowance: 2,
      archived: 0,
      linked_note_id: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      version: 1,
    },
  ];
  for (const h of starters) await idbPut('habits', h);
  await setSetting('habitsSeeded', true);
}

export async function renderHabitsScreen(container) {
  await ensureStarterHabits();
  const dayBoundary = await getSetting('dayBoundaryHour', 3);
  const todayStr = getLogicalDateStr(new Date(), dayBoundary);

  const [allHabits, allLogs] = await Promise.all([
    idbGetAll('habits'),
    idbGetAll('habit_logs'),
  ]);

  const habits = allHabits.filter((h) => !h.vault_id && !h.deleted_at && !h.archived);
  const statsMap = new Map(habits.map((h) => [h.id, computeHabitStats(h, allLogs, todayStr)]));

  const doneTodayCount = habits.filter((h) => statsMap.get(h.id)?.doneToday).length;
  const todayPct = habits.length ? Math.round((doneTodayCount / habits.length) * 100) : 0;

  let sorted = [...habits];
  if (viewMode === 'overview') {
    sorted.sort((a, b) => {
      const sa = statsMap.get(a.id);
      const sb = statsMap.get(b.id);
      return sortBy === 'rate' ? sb.rate30 - sa.rate30 : sb.currentStreak - sa.currentStreak;
    });
  }

  container.innerHTML = `
    <div class="card-panel habit-summary-card">
      <div>
        <div class="font-serif" style="font-size:1.15rem;font-weight:600;">Today's rhythm</div>
        <div style="font-size:0.8rem;color:var(--text-muted);">${doneTodayCount} of ${habits.length} completed</div>
      </div>
      ${progressRingSvg(todayPct, 58, 5)}
    </div>

    <div class="habit-controls-bar">
      <div class="filter-row" style="padding:0;">
        <button type="button" class="chip ${viewMode === 'today' ? 'is-active' : ''}" data-hmode="today">Today</button>
        <button type="button" class="chip ${viewMode === 'overview' ? 'is-active' : ''}" data-hmode="overview">Overview</button>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        ${viewMode === 'overview' ? `
          <select id="habit-sort" class="btn-secondary" aria-label="Sort rituals">
            <option value="streak" ${sortBy === 'streak' ? 'selected' : ''}>Sort: Streak</option>
            <option value="rate" ${sortBy === 'rate' ? 'selected' : ''}>Sort: 30d Rate</option>
          </select>
        ` : ''}
        <button type="button" id="btn-add-ritual" class="btn-primary" style="width:auto;min-height:36px;padding:0 12px;font-size:0.8rem;">${iconSvg('plus')}<span>Add</span></button>
      </div>
    </div>

    <div id="habits-list">
      ${viewMode === 'overview' ? `<div class="card-panel" style="font-size:0.85rem;color:var(--text-muted);">${escapeHtml(generateHabitInsights(habits, allLogs, todayStr))}</div>` : ''}
      ${sorted.length === 0 ? emptyStateHtml('No rituals yet', 'Tap + Add above to create a daily or weekly ritual.') : sorted.map((h) => renderHabitCard(h, statsMap.get(h.id), allLogs, todayStr)).join('')}
    </div>
  `;

  container.querySelectorAll('button[data-hmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      viewMode = btn.dataset.hmode;
      renderHabitsScreen(container);
    });
  });

  document.getElementById('habit-sort')?.addEventListener('change', (e) => {
    sortBy = e.target.value;
    renderHabitsScreen(container);
  });

  document.getElementById('btn-add-ritual')?.addEventListener('click', () => {
    openNewHabitSheet(() => renderHabitsScreen(container));
  });

  document.getElementById('habits-list')?.addEventListener('click', async (e) => {
    const card = e.target.closest('.habit-card');
    if (!card) return;
    const habit = habits.find((h) => h.id === card.dataset.id);
    if (!habit) return;

    const btn = e.target.closest('button[data-hact]');
    if (!btn) {
      openHabitDetailSheet(habit, allLogs, todayStr, () => renderHabitsScreen(container));
      return;
    }

    const act = btn.dataset.hact;
    const existingLog = allLogs.find((l) => l.habit_id === habit.id && l.log_date === todayStr);
    const curCount = existingLog?.status === 'done' ? Number(existingLog.count || 0) : 0;

    if (act === 'inc' || act === 'toggle') {
      const nextCount = act === 'toggle'
        ? (curCount >= habit.target_count ? 0 : habit.target_count)
        : curCount + 1;
      await saveHabitLog(habit, todayStr, nextCount, nextCount > 0 ? 'done' : 'skipped', allLogs);
      const updatedStats = computeHabitStats(habit, await idbGetAll('habit_logs'), todayStr);
      if (nextCount > 0) {
        await awardPoints(20, updatedStats.currentStreak);
      }
      if (updatedStats.milestoneHit) {
        await awardPoints(100, updatedStats.currentStreak);
        openMilestoneSheet(habit.name, updatedStats.milestoneHit);
      }
      renderHabitsScreen(container);
    } else if (act === 'dec') {
      const nextCount = Math.max(0, curCount - 1);
      await saveHabitLog(habit, todayStr, nextCount, nextCount > 0 ? 'done' : 'skipped', allLogs);
      renderHabitsScreen(container);
    } else if (act === 'skip') {
      await saveHabitLog(habit, todayStr, 0, 'skipped', allLogs);
      showToast('Skipped today without breaking streak');
      renderHabitsScreen(container);
    } else if (act === 'delete') {
      habit.deleted_at = new Date().toISOString();
      habit.updated_at = habit.deleted_at;
      habit.version = (habit.version || 1) + 1;
      await idbPut('habits', habit);
      await enqueueChange('habit', habit.id, 'delete', habit);
      showToast(`Deleted "${habit.name}"`, 'Undo', async () => {
        habit.deleted_at = null;
        habit.updated_at = new Date().toISOString();
        habit.version = (habit.version || 1) + 1;
        await idbPut('habits', habit);
        await enqueueChange('habit', habit.id, 'update', habit);
        renderHabitsScreen(container);
      });
      renderHabitsScreen(container);
    }
  });
}

function renderHabitCard(habit, stats, allLogs, todayStr) {
  const todayLog = allLogs.find((l) => l.habit_id === habit.id && l.log_date === todayStr);
  const count = todayLog?.status === 'done' ? Number(todayLog.count || 0) : 0;
  const isCounter = habit.target_count > 1;

  return `
    <article class="card-panel habit-card" data-id="${escapeHtml(habit.id)}">
      <div class="habit-card-row">
        <div class="habit-card-left">
          <div class="habit-icon-box">
            ${iconSvg(habit.icon || 'flame')}
          </div>
          <div style="min-width:0;">
            <div style="font-weight:600;font-size:1rem;">${escapeHtml(habit.name)}</div>
            <div style="font-size:0.75rem;color:var(--text-muted);">
              Streak: <span class="font-mono">${stats.currentStreak}</span>
              &middot; 30d: <span class="font-mono">${stats.rate30}%</span>
              ${stats.atRisk ? ' &middot; <span>At risk</span>' : ''}
            </div>
          </div>
        </div>

        <div class="habit-counter-group">
          ${isCounter ? `
            <button type="button" class="btn-secondary habit-step-btn" data-hact="dec" aria-label="Decrease count">-</button>
            <span class="font-mono habit-count-label">${count}/${habit.target_count}</span>
            <button type="button" class="btn-primary habit-step-btn" data-hact="inc" aria-label="Increase count">+</button>
          ` : `
            <button type="button" class="${stats.doneToday ? 'btn-primary is-done' : 'btn-secondary'} habit-toggle-btn" data-hact="toggle" aria-label="Toggle ritual">
              ${iconSvg('check')}
            </button>
          `}
          <button type="button" class="btn-secondary habit-step-btn" data-hact="delete" aria-label="Delete ritual" style="color:var(--text-muted);">${iconSvg('trash-2')}</button>
        </div>
      </div>
      ${viewMode === 'overview' ? `<div style="margin-top:12px;">${heatmapSvg(habit, allLogs, todayStr)}</div>` : ''}
    </article>
  `;
}

async function saveHabitLog(habit, dateStr, count, status, cachedLogs) {
  const existing = (cachedLogs || []).find((l) => l.habit_id === habit.id && l.log_date === dateStr);
  const nowIso = new Date().toISOString();
  const log = {
    id: existing?.id || uuid(),
    habit_id: habit.id,
    log_date: dateStr,
    count,
    status,
    note: existing?.note || null,
    created_at: existing?.created_at || nowIso,
    updated_at: nowIso,
    version: (existing?.version || 0) + 1,
  };
  await idbPut('habit_logs', log);
  await enqueueChange('habit_log', log.id, existing ? 'update' : 'create', log);
}

function openMilestoneSheet(habitName, days) {
  const wrap = document.createElement('div');
  wrap.style.textAlign = 'center';
  wrap.innerHTML = `
    <div style="margin:8px 0 12px;">${milestoneLineArtSvg(days)}</div>
    <p style="margin:0 0 14px;font-size:0.95rem;">${escapeHtml(habitName)} reached a <strong>${days}-day</strong> streak.</p>
    <button type="button" id="ms-ok" class="btn-primary">Continue</button>
  `;
  wrap.querySelector('#ms-ok').addEventListener('click', closeBottomSheet);
  openBottomSheet('Milestone reached', wrap);
}

function openHabitDetailSheet(habit, allLogs, todayStr, onChanged) {
  const stats = computeHabitStats(habit, allLogs, todayStr);
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;text-align:center;">
      <div class="card-panel" style="padding:10px;margin:0;">
        <div class="font-mono" style="font-size:1.2rem;font-weight:600;color:var(--accent-warm);">${stats.currentStreak}</div>
        <div style="font-size:0.7rem;color:var(--text-muted);">Current</div>
      </div>
      <div class="card-panel" style="padding:10px;margin:0;">
        <div class="font-mono" style="font-size:1.2rem;font-weight:600;">${stats.longestStreak}</div>
        <div style="font-size:0.7rem;color:var(--text-muted);">Longest</div>
      </div>
      <div class="card-panel" style="padding:10px;margin:0;">
        <div class="font-mono" style="font-size:1.2rem;font-weight:600;">${stats.freezesRemaining}</div>
        <div style="font-size:0.7rem;color:var(--text-muted);">Freezes left</div>
      </div>
    </div>

    <div style="margin-bottom:14px;">
      <div class="field-label" style="margin-bottom:6px;">12-week heatmap</div>
      ${heatmapSvg(habit, allLogs, todayStr)}
    </div>

    <div style="margin-bottom:14px;">
      <div class="field-label" style="margin-bottom:6px;">Last 7 days</div>
      ${weeklyBarChartSvg(habit, allLogs, todayStr)}
    </div>

    <div class="field-group">
      <label class="field-label" for="hd-backfill-date">Backfill or freeze a past day</label>
      ${!habit.vault_id ? `
      <label class="setting-row" style="cursor:pointer;margin-bottom:10px;">
        <div>
          <div style="font-weight:500;">Visible to friends</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Off by default. Also respects your Privacy Matrix.</div>
        </div>
        <input type="checkbox" id="hd-visible-friends" ${habit.visible_to_friends ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent);">
      </label>
    ` : ''}

    <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <input type="date" id="hd-backfill-date" class="text-input" value="${todayStr}" max="${todayStr}" style="flex:1;">
        <button type="button" id="hd-backfill-done" class="btn-secondary">Mark done</button>
        <button type="button" id="hd-backfill-freeze" class="btn-secondary">Freeze</button>
      </div>
    </div>

    ${!habit.vault_id ? `
      <label class="setting-row" style="cursor:pointer;margin-bottom:10px;">
        <div>
          <div style="font-weight:500;">Visible to friends</div>
          <div style="font-size:0.75rem;color:var(--text-muted);">Off by default. Also respects your Privacy Matrix.</div>
        </div>
        <input type="checkbox" id="hd-visible-friends" ${habit.visible_to_friends ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent);">
      </label>
    ` : ''}

    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button type="button" id="hd-skip-today" class="btn-secondary" style="flex:1;">Skip today</button>
      <button type="button" id="hd-remind" class="btn-secondary" style="flex:1;">${iconSvg('bell')}<span>Set reminder</span></button>
      <button type="button" id="hd-delete" class="btn-secondary" style="color:var(--danger);border-color:var(--danger);">${iconSvg('trash-2')}<span>Delete</span></button>
    </div>
  `;

  wrap.querySelector('#hd-backfill-done').addEventListener('click', async () => {
    const d = wrap.querySelector('#hd-backfill-date').value;
    if (!d) return;
    await saveHabitLog(habit, d, habit.target_count, 'done', allLogs);
    closeBottomSheet();
    showToast(`Logged ${d}`);
    onChanged();
  });

  wrap.querySelector('#hd-backfill-freeze').addEventListener('click', async () => {
    if (stats.freezesRemaining <= 0) {
      showToast('No streak freezes remaining this month');
      return;
    }
    const d = wrap.querySelector('#hd-backfill-date').value;
    if (!d) return;
    await saveHabitLog(habit, d, 0, 'frozen', allLogs);
    closeBottomSheet();
    showToast(`Applied streak freeze for ${d}`);
    onChanged();
  });

  wrap.querySelector('#hd-skip-today').addEventListener('click', async () => {
    await saveHabitLog(habit, todayStr, 0, 'skipped', allLogs);
    closeBottomSheet();
    showToast('Skipped today');
    onChanged();
  });

  wrap.querySelector('#hd-visible-friends')?.addEventListener('change', async (e) => {
    if (habit.vault_id) return;
    habit.visible_to_friends = e.target.checked ? 1 : 0;
    habit.updated_at = new Date().toISOString();
    habit.version = (habit.version || 1) + 1;
    await idbPut('habits', habit);
    await enqueueChange('habit', habit.id, 'update', habit);
    showToast(habit.visible_to_friends ? 'Ritual visible to allowed friends' : 'Ritual hidden from friends');
  });

  wrap.querySelector('#hd-remind').addEventListener('click', () => {
    closeBottomSheet();
    openReminderSheet({ targetType: 'habit', targetId: habit.id, defaultMessage: habit.name });
  });

  wrap.querySelector('#hd-delete').addEventListener('click', async () => {
    habit.deleted_at = new Date().toISOString();
    habit.updated_at = habit.deleted_at;
    habit.version = (habit.version || 1) + 1;
    await idbPut('habits', habit);
    await enqueueChange('habit', habit.id, 'delete', habit);
    closeBottomSheet();
    showToast(`Deleted "${habit.name}"`, 'Undo', async () => {
      habit.deleted_at = null;
      habit.updated_at = new Date().toISOString();
      habit.version = (habit.version || 1) + 1;
      await idbPut('habits', habit);
      await enqueueChange('habit', habit.id, 'update', habit);
      onChanged();
    });
    onChanged();
  });

  openBottomSheet(habit.name, wrap);
}

export async function openNewHabitSheet(onCreated) {
  const dayBoundary = await getSetting('dayBoundaryHour', 3);
  const todayStr = getLogicalDateStr(new Date(), dayBoundary);

  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="field-group">
      <label class="field-label" for="nh-name">Habit name</label>
      <input type="text" id="nh-name" class="text-input" placeholder="e.g. Read 20 pages">
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
      <div class="field-group">
        <label class="field-label" for="nh-freq">Frequency</label>
        <select id="nh-freq" class="text-input">
          <option value="daily">Every day</option>
          <option value="weekdays">Weekdays</option>
          <option value="times_per_week">3 times per week</option>
          <option value="interval">Every 2 days</option>
        </select>
      </div>
      <div class="field-group">
        <label class="field-label" for="nh-target">Daily target</label>
        <input type="number" id="nh-target" class="text-input" value="1" min="1" max="99">
      </div>
    </div>
    <label style="display:flex;align-items:center;gap:8px;font-size:0.85rem;margin-bottom:12px;cursor:pointer;">
      <input type="checkbox" id="nh-visible-friends" style="width:18px;height:18px;accent-color:var(--accent);">
      <span>Visible to allowed friends (off by default)</span>
    </label>
    <button type="button" id="nh-save" class="btn-primary">Create habit</button>
  `;

  wrap.querySelector('#nh-save').addEventListener('click', async () => {
    const name = wrap.querySelector('#nh-name').value.trim();
    if (!name) return;
    const freq = wrap.querySelector('#nh-freq').value;
    const target = Math.max(1, parseInt(wrap.querySelector('#nh-target').value, 10) || 1);
    const nowIso = new Date().toISOString();

    const habit = {
      id: uuid(),
      vault_id: null,
      name,
      description: '',
      color: 'sage',
      icon: 'flame',
      frequency_type: freq,
      frequency_config: freq === 'times_per_week' ? { times_per_week: 3 } : freq === 'interval' ? { interval: 2 } : { days: [1, 2, 3, 4, 5] },
      target_count: target,
      start_date: todayStr,
      end_date: null,
      freeze_allowance: 2,
      archived: 0,
      visible_to_friends: wrap.querySelector('#nh-visible-friends')?.checked ? 1 : 0,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      version: 1,
    };

    await idbPut('habits', habit);
    await enqueueChange('habit', habit.id, 'create', habit);
    closeBottomSheet();
    showToast('Habit created');
    onCreated?.();
  });

  openBottomSheet('New habit', wrap);
}

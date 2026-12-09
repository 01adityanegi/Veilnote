/**
 * Veilnote Tasks Module & Local Natural-Language Quick-Add Parser
 */

import { idbGetAll, idbPut, idbDelete, uuid } from '../core/idb.js';
import { enqueueChange } from '../core/sync.js';
import { iconSvg } from '../ui/icons.js';
import { showToast, emptyStateHtml, escapeHtml } from '../ui/components.js';
import { openReminderSheet } from './reminders.js';

let activeTab = 'today'; // 'today' | 'upcoming' | 'overdue' | 'completed'
let priorityFilter = 'all';
let noteFilter = 'all';

/**
 * Parses natural date/time phrases like "call Sam tomorrow 6pm" or "review in 15 minutes".
 */
export function parseNaturalTask(raw, now = new Date()) {
  let text = (raw || '').trim();
  if (!text) return { text: '', dueAt: null };

  let target = new Date(now.getTime());
  let matchedDate = false;
  let matchedTime = false;

  // "in X minutes/hours"
  const relMatch = text.match(/\bin\s+(\d+)\s*(min|mins|minute|minutes|hr|hrs|hour|hours)\b/i);
  if (relMatch) {
    const amt = parseInt(relMatch[1], 10);
    const unit = relMatch[2].toLowerCase();
    if (unit.startsWith('min')) target = new Date(now.getTime() + amt * 60000);
    else target = new Date(now.getTime() + amt * 3600000);
    text = text.replace(relMatch[0], '').trim();
    return { text: text || raw.trim(), dueAt: target.toISOString() };
  }

  // "today" / "tomorrow"
  if (/\btomorrow\b/i.test(text)) {
    target.setDate(target.getDate() + 1);
    matchedDate = true;
    text = text.replace(/\btomorrow\b/i, '').trim();
  } else if (/\btoday\b/i.test(text)) {
    matchedDate = true;
    text = text.replace(/\btoday\b/i, '').trim();
  } else {
    const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    for (let i = 0; i < 7; i++) {
      const re = new RegExp(`\\b${weekdays[i]}\\b`, 'i');
      if (re.test(text)) {
        const diff = (i - target.getDay() + 7) % 7 || 7;
        target.setDate(target.getDate() + diff);
        matchedDate = true;
        text = text.replace(re, '').trim();
        break;
      }
    }
  }

  // Time: "6pm", "6:30pm", "18:00"
  const timeMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (timeMatch && (timeMatch[3] || timeMatch[2] !== undefined)) {
    let hr = parseInt(timeMatch[1], 10);
    const min = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
    const mer = (timeMatch[3] || '').toLowerCase();
    if (mer === 'pm' && hr < 12) hr += 12;
    if (mer === 'am' && hr === 12) hr = 0;
    if (hr >= 0 && hr <= 23 && min >= 0 && min <= 59) {
      target.setHours(hr, min, 0, 0);
      matchedTime = true;
      text = text.replace(timeMatch[0], '').trim();
    }
  }

  if (matchedDate && !matchedTime) {
    target.setHours(9, 0, 0, 0);
  }

  return {
    text: text.replace(/\s{2,}/g, ' ').trim() || raw.trim(),
    dueAt: matchedDate || matchedTime ? target.toISOString() : null,
  };
}

export async function getNoteTaskStatsMap() {
  const tasks = (await idbGetAll('tasks')).filter((t) => !t.deleted_at);
  const map = new Map();
  for (const t of tasks) {
    if (!t.note_id) continue;
    const cur = map.get(t.note_id) || { total: 0, done: 0 };
    cur.total++;
    if (t.done) cur.done++;
    map.set(t.note_id, cur);
  }
  return map;
}

export async function renderTasksScreen(container) {
  const [allTasks, allNotes] = await Promise.all([
    idbGetAll('tasks'),
    idbGetAll('notes'),
  ]);

  const notesMap = new Map(allNotes.filter((n) => !n.vault_id && !n.deleted_at).map((n) => [n.id, n]));
  const tasks = allTasks.filter((t) => !t.deleted_at && (!t.note_id || notesMap.has(t.note_id)));

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = startOfToday + 86400000 - 1;

  const filtered = tasks.filter((t) => {
    if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
    if (noteFilter !== 'all' && t.note_id !== noteFilter) return false;

    const dueMs = t.due_at ? new Date(t.due_at).getTime() : null;
    if (activeTab === 'completed') return Boolean(t.done);
    if (t.done) return false;
    if (activeTab === 'overdue') return dueMs !== null && dueMs < now.getTime();
    if (activeTab === 'today') return dueMs === null || (dueMs >= startOfToday && dueMs <= endOfToday);
    if (activeTab === 'upcoming') return dueMs !== null && dueMs > endOfToday;
    return true;
  });

  filtered.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

  container.innerHTML = `
    <form id="task-quick-form" class="card-panel">
      <div class="task-quick-row">
        <input type="text" id="task-quick-input" class="text-input" placeholder="Quick add (e.g. Call Sam tomorrow 6pm)" aria-label="Quick add task">
        <button type="submit" class="btn-primary task-quick-submit" aria-label="Add task">${iconSvg('plus')}</button>
      </div>
      <div class="task-quick-meta">
        <span id="task-nlp-preview" style="font-size:0.75rem;color:var(--accent-warm);"></span>
        <select id="task-quick-priority" class="btn-secondary" aria-label="Priority">
          <option value="low">Low priority</option>
          <option value="medium" selected>Medium priority</option>
          <option value="high">High priority</option>
        </select>
      </div>
    </form>

    <div class="filter-row" role="tablist" aria-label="Task views">
      <button type="button" class="chip ${activeTab === 'today' ? 'is-active' : ''}" data-ttab="today">Today</button>
      <button type="button" class="chip ${activeTab === 'upcoming' ? 'is-active' : ''}" data-ttab="upcoming">Upcoming</button>
      <button type="button" class="chip ${activeTab === 'overdue' ? 'is-active' : ''}" data-ttab="overdue">Overdue</button>
      <button type="button" class="chip ${activeTab === 'completed' ? 'is-active' : ''}" data-ttab="completed">Completed</button>
    </div>

    <div class="task-filters-row">
      <select id="filter-priority" class="btn-secondary" aria-label="Filter by priority">
        <option value="all" ${priorityFilter === 'all' ? 'selected' : ''}>All priorities</option>
        <option value="high" ${priorityFilter === 'high' ? 'selected' : ''}>High</option>
        <option value="medium" ${priorityFilter === 'medium' ? 'selected' : ''}>Medium</option>
        <option value="low" ${priorityFilter === 'low' ? 'selected' : ''}>Low</option>
      </select>
      <select id="filter-note" class="btn-secondary" style="flex:1;" aria-label="Filter by note">
        <option value="all">All notes</option>
        ${[...notesMap.values()].map((n) => `<option value="${escapeHtml(n.id)}" ${noteFilter === n.id ? 'selected' : ''}>${escapeHtml(n.title || 'Untitled')}</option>`).join('')}
      </select>
    </div>

    <div id="tasks-list">
      ${filtered.length === 0 ? emptyStateHtml('No tasks here', 'Use Quick Add above to create a task with natural dates.') : filtered.map((t) => renderTaskRow(t, notesMap.get(t.note_id))).join('')}
    </div>
  `;

  // NLP live preview
  const quickInput = document.getElementById('task-quick-input');
  const previewEl = document.getElementById('task-nlp-preview');
  quickInput.addEventListener('input', () => {
    const parsed = parseNaturalTask(quickInput.value);
    previewEl.textContent = parsed.dueAt
      ? `Scheduled: ${new Date(parsed.dueAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
      : '';
  });

  // Quick add submit
  document.getElementById('task-quick-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = quickInput.value.trim();
    if (!raw) return;
    const parsed = parseNaturalTask(raw);
    const priority = document.getElementById('task-quick-priority').value;

    // Attach to first non-deleted note or create a default Inbox note
    let targetNoteId = [...notesMap.keys()][0];
    if (!targetNoteId) {
      targetNoteId = uuid();
      const nowIso = new Date().toISOString();
      await idbPut('notes', {
        id: targetNoteId,
        vault_id: null,
        title: 'Tasks Inbox',
        body: '',
        tags: ['tasks'],
        pinned: 0,
        color: '',
        archived: 0,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
        version: 1,
      });
    }

    const nowIso = new Date().toISOString();
    const task = {
      id: uuid(),
      note_id: targetNoteId,
      parent_task_id: null,
      text: parsed.text,
      done: 0,
      done_at: null,
      sort_order: tasks.length,
      due_at: parsed.dueAt,
      priority,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      version: 1,
    };

    await idbPut('tasks', task);
    await enqueueChange('task', task.id, 'create', task);
    showToast('Task added');
    renderTasksScreen(container);
  });

  // Tab & filter listeners
  container.querySelector('.filter-row')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-ttab]');
    if (!btn) return;
    activeTab = btn.dataset.ttab;
    renderTasksScreen(container);
  });
  document.getElementById('filter-priority')?.addEventListener('change', (e) => {
    priorityFilter = e.target.value;
    renderTasksScreen(container);
  });
  document.getElementById('filter-note')?.addEventListener('change', (e) => {
    noteFilter = e.target.value;
    renderTasksScreen(container);
  });

  // Task actions & swipe gestures
  const listEl = document.getElementById('tasks-list');
  listEl?.addEventListener('change', async (e) => {
    if (!e.target.matches('.task-check')) return;
    const row = e.target.closest('.task-row');
    const task = tasks.find((x) => x.id === row?.dataset.id);
    if (!task) return;
    task.done = e.target.checked ? 1 : 0;
    task.done_at = task.done ? new Date().toISOString() : null;
    task.updated_at = new Date().toISOString();
    task.version = (task.version || 1) + 1;
    await idbPut('tasks', task);
    await enqueueChange('task', task.id, 'update', task);
    showToast(task.done ? 'Task completed' : 'Task reopened', 'Undo', async () => {
      task.done = task.done ? 0 : 1;
      await idbPut('tasks', task);
      renderTasksScreen(container);
    });
    renderTasksScreen(container);
  });

  listEl?.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-task-act]');
    if (!btn) return;
    const row = btn.closest('.task-row');
    const task = tasks.find((x) => x.id === row?.dataset.id);
    if (!task) return;

    if (btn.dataset.taskAct === 'remind') {
      openReminderSheet({
        targetType: 'task',
        targetId: task.id,
        defaultMessage: task.text,
      });
    } else if (btn.dataset.taskAct === 'delete') {
      task.deleted_at = new Date().toISOString();
      await idbPut('tasks', task);
      await enqueueChange('task', task.id, 'delete', task);
      showToast('Task deleted', 'Undo', async () => {
        task.deleted_at = null;
        await idbPut('tasks', task);
        renderTasksScreen(container);
      });
      renderTasksScreen(container);
    }
  });

  // Touch swipe left (delete) / swipe right (complete)
  let startX = 0;
  listEl?.addEventListener('touchstart', (e) => {
    startX = e.touches[0].clientX;
  }, { passive: true });
  listEl?.addEventListener('touchend', async (e) => {
    const row = e.target.closest('.task-row');
    if (!row) return;
    const dx = e.changedTouches[0].clientX - startX;
    const task = tasks.find((x) => x.id === row.dataset.id);
    if (!task) return;
    if (dx > 72) {
      task.done = 1;
      task.done_at = new Date().toISOString();
      await idbPut('tasks', task);
      showToast('Task completed', 'Undo', async () => {
        task.done = 0;
        await idbPut('tasks', task);
        renderTasksScreen(container);
      });
      renderTasksScreen(container);
    } else if (dx < -72) {
      task.deleted_at = new Date().toISOString();
      await idbPut('tasks', task);
      showToast('Task deleted', 'Undo', async () => {
        task.deleted_at = null;
        await idbPut('tasks', task);
        renderTasksScreen(container);
      });
      renderTasksScreen(container);
    }
  }, { passive: true });
}

function renderTaskRow(t, note) {
  const prioClass = t.priority === 'high' ? 'is-high' : t.priority === 'low' ? 'is-low' : 'is-medium';
  const dueStr = t.due_at
    ? new Date(t.due_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';

  return `
    <div class="card-panel task-row" data-id="${escapeHtml(t.id)}">
      <input type="checkbox" class="task-check" ${t.done ? 'checked' : ''} aria-label="Mark task done">
      <div class="task-row-body">
        <div class="task-row-text ${t.done ? 'is-done' : ''}">${escapeHtml(t.text)}</div>
        <div class="task-row-meta">
          <span class="prio-dot ${prioClass}"></span>
          ${dueStr ? `<span>${escapeHtml(dueStr)}</span>` : ''}
          ${note ? `<span>${escapeHtml(note.title || 'Note')}</span>` : ''}
        </div>
      </div>
      <button type="button" data-task-act="remind" aria-label="Set reminder">${iconSvg('bell')}</button>
      <button type="button" data-task-act="delete" aria-label="Delete task">${iconSvg('trash-2')}</button>
    </div>
  `;
}

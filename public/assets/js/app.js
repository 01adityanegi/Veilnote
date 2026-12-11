/**
 * Veilnote App Bootstrap & Router
 */

import { loadIconSprite } from './ui/icons.js';
import { emptyStateHtml, showToast } from './ui/components.js';
import { getSetting } from './core/idb.js';
import { checkSession } from './core/auth.js';
import { flushSyncQueue, onSyncStateChange } from './core/sync.js';
import {
  initVaultSecurityListeners,
  onVaultLock,
  tryUnlockByKeyword,
  lockVault,
  isVaultUnlocked,
  getActiveVaultInfo,
} from './core/vault.js';
import { renderNotesScreen, setNotesSearchQuery } from './modules/notes.js';
import { openNoteEditor } from './modules/editor.js';
import { renderSettingsScreen, applyTheme } from './modules/settings.js';
import { renderTasksScreen } from './modules/tasks.js';
import { renderHabitsScreen, openNewHabitSheet } from './modules/habits.js';
import { renderBoardScreen } from './modules/board.js';
import { startReminderScheduler, getMissedReminders } from './modules/reminders.js';
import { initAppWallpaper } from './modules/media.js';

let activeTab = 'notes';
let searchDebounce = null;

async function init() {
  await loadIconSprite();

  const [theme, fontSize] = await Promise.all([
    getSetting('theme', 'auto'),
    getSetting('fontSize', 'md'),
  ]);
  applyTheme(theme);
  document.documentElement.dataset.fontSize = fontSize;
  await initAppWallpaper();

  updateConnectivityChip();
  window.addEventListener('online', () => {
    updateConnectivityChip();
    flushSyncQueue();
  });
  window.addEventListener('offline', updateConnectivityChip);

  onSyncStateChange((state) => {
    const chip = document.getElementById('sync-chip');
    const label = document.getElementById('sync-label');
    if (!chip || !label) return;
    if (state === 'offline') {
      chip.classList.add('is-offline');
      label.textContent = 'Offline';
    } else if (state === 'syncing') {
      chip.classList.remove('is-offline');
      label.textContent = 'Syncing...';
    } else if (state === 'synced') {
      chip.classList.remove('is-offline');
      label.textContent = 'Synced';
    } else if (state === 'pending') {
      chip.classList.remove('is-offline');
      label.textContent = 'Pending';
    } else {
      chip.classList.remove('is-offline');
      label.textContent = 'Local';
    }
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((reg) => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && navigator.onLine) {
          reg.update().catch(() => {});
        }
      });
    }).catch(() => {});

    let updateNotified = false;
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'TRIGGER_SYNC') {
        flushSyncQueue();
      } else if (event.data?.type === 'SW_UPDATED' && !updateNotified) {
        updateNotified = true;
        showToast('New version ready', 'Reload', () => window.location.reload(), 8000);
      }
    });
  }

  checkSession().then((res) => {
    const label = document.getElementById('sync-label');
    if (res.user && navigator.onLine) {
      flushSyncQueue();
    } else if (label && navigator.onLine) {
      label.textContent = 'Local';
    }
  });

  bindNavigation();
  bindSearch();
  bindFab();
  initVaultSecurityListeners();

  onVaultLock(() => {
    const input = document.getElementById('global-search');
    const clearBtn = document.getElementById('search-clear');
    if (input) input.value = '';
    clearBtn?.classList.add('hidden');
    setNotesSearchQuery('');
    if (activeTab === 'notes') {
      renderNotesScreen(document.getElementById('main-content'));
    }
  });

  startReminderScheduler((targetType, targetId) => {
    if (targetType === 'task') {
      document.querySelector('.nav-item[data-tab="tasks"]')?.click();
    } else if (targetType === 'habit') {
      document.querySelector('.nav-item[data-tab="habits"]')?.click();
    } else if (targetType === 'note' && targetId) {
      import('./core/idb.js').then(({ idbGet }) => {
        idbGet('notes', targetId).then((n) => {
          if (n) openNoteEditor(n, () => renderActiveTab());
        });
      });
    }
  });

  const missed = await getMissedReminders();
  if (missed.length > 0) {
    showToast(`${missed.length} quiet missed reminder(s)`);
  }

  await renderActiveTab();
}

function updateConnectivityChip() {
  const chip = document.getElementById('sync-chip');
  const label = document.getElementById('sync-label');
  if (!chip || !label) return;
  if (navigator.onLine) {
    chip.classList.remove('is-offline');
    label.textContent = 'Ready';
  } else {
    chip.classList.add('is-offline');
    label.textContent = 'Offline';
  }
}

function bindNavigation() {
  const nav = document.querySelector('.bottom-nav');
  if (!nav) return;

  nav.addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-item[data-tab]');
    if (!btn) return;
    const nextTab = btn.dataset.tab;
    if (nextTab === activeTab) return;

    activeTab = nextTab;
    for (const item of nav.querySelectorAll('.nav-item')) {
      const isCurrent = item.dataset.tab === activeTab;
      item.classList.toggle('is-active', isCurrent);
      item.setAttribute('aria-current', isCurrent ? 'page' : 'false');
    }

    const searchWrap = document.getElementById('search-wrap');
    const titleEl = document.getElementById('screen-title');
    const fabContainer = document.getElementById('fab-container');
    if (searchWrap) {
      searchWrap.classList.toggle('hidden', activeTab !== 'notes');
    }
    if (fabContainer) {
      fabContainer.classList.toggle('hidden', activeTab === 'board');
    }
    if (titleEl) {
      const titles = { notes: 'Veilnote', tasks: 'Tasks', habits: 'Rituals', board: 'Board', settings: 'Settings' };
      titleEl.textContent = titles[activeTab] || 'Veilnote';
    }

    if (typeof document.startViewTransition === 'function') {
      document.startViewTransition(() => renderActiveTab());
    } else {
      renderActiveTab();
    }
  });
}

async function renderActiveTab() {
  const main = document.getElementById('main-content');
  if (!main) return;

  if (activeTab === 'notes') {
    await renderNotesScreen(main);
  } else if (activeTab === 'tasks') {
    await renderTasksScreen(main);
  } else if (activeTab === 'habits') {
    await renderHabitsScreen(main);
  } else if (activeTab === 'board') {
    await renderBoardScreen(main);
  } else if (activeTab === 'settings') {
    await renderSettingsScreen(main);
  }
}

function bindSearch() {
  const input = document.getElementById('global-search');
  const clearBtn = document.getElementById('search-clear');
  if (!input || !clearBtn) return;

  input.addEventListener('input', () => {
    const val = input.value;
    clearBtn.classList.toggle('hidden', val.length === 0);
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(async () => {
      if (isVaultUnlocked() && val.trim() === '') {
        lockVault('search-cleared');
      } else {
        await tryUnlockByKeyword(val);
      }
      setNotesSearchQuery(val);
      if (activeTab === 'notes') {
        renderNotesScreen(document.getElementById('main-content'));
      }
    }, 200);
  });

  clearBtn.addEventListener('click', () => {
    input.value = '';
    clearBtn.classList.add('hidden');
    if (isVaultUnlocked()) lockVault('search-cleared');
    setNotesSearchQuery('');
    renderNotesScreen(document.getElementById('main-content'));
    input.focus();
  });
}

function bindFab() {
  const container = document.getElementById('fab-container');
  const mainBtn = document.getElementById('fab-main');
  const menu = document.getElementById('fab-menu');
  if (!container || !mainBtn || !menu) return;

  const setOpen = (open) => {
    container.classList.toggle('is-open', open);
    mainBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    menu.setAttribute('aria-hidden', open ? 'false' : 'true');
  };

  mainBtn.addEventListener('click', () => {
    setOpen(!container.classList.contains('is-open'));
  });

  menu.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    setOpen(false);
    const act = btn.dataset.action;

    if (act === 'new-note') {
      const vaultInfo = getActiveVaultInfo();
      const seedNote = vaultInfo
        ? {
            id: crypto.randomUUID(),
            vault_id: vaultInfo.id,
            title: '',
            body: '',
            tags: [],
            pinned: 0,
            color: '',
            archived: 0,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            deleted_at: null,
            version: 1,
          }
        : null;
      openNoteEditor(seedNote, () => {
        if (activeTab === 'notes') {
          renderNotesScreen(document.getElementById('main-content'));
        }
      });
    } else if (act === 'new-task') {
      document.querySelector('.nav-item[data-tab="tasks"]')?.click();
      setTimeout(() => document.getElementById('task-quick-input')?.focus(), 180);
    } else if (act === 'new-habit') {
      openNewHabitSheet(() => {
        if (activeTab === 'habits') renderActiveTab();
        else document.querySelector('.nav-item[data-tab="habits"]')?.click();
      });
    }
  });
}

init();

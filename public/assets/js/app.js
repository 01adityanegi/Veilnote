/**
 * Veilnote App Bootstrap & Router
 */

import { loadIconSprite } from './ui/icons.js';
import { emptyStateHtml, showToast } from './ui/components.js';
import { getSetting, setSetting, ensurePreUpgradeSnapshot } from './core/idb.js';
import { requestPersistentStorage } from './core/offline.js';
import { checkSession, verifyEmailToken, apiFetch } from './core/auth.js';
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
import {
  installUniversalPress,
  setReducedMotionOverride,
  setReducedTransparencyOverride,
  setHapticsEnabled,
} from './motion/index.js';
import { initTabBarMotion, initFabMotion, initCollapsingHeader } from './motion/nav.js';
import { attachPullToRefresh } from './motion/lists.js';

let activeTab = 'notes';
let searchDebounce = null;

async function init() {
  navigator.storage?.persist?.().catch(() => {});
  ensurePreUpgradeSnapshot().catch(() => {});
  requestPersistentStorage().catch(() => {});
  await loadIconSprite();

  const [theme, fontSize, reduceMotion, reduceTransparency, hapticsEnabled, introSeen, onboardingCompleted, accentColor, calmMode, noteDensity, readingWidth, appLanguage] = await Promise.all([
    getSetting('theme', 'auto'),
    getSetting('fontSize', 'md'),
    getSetting('reduceMotion', null),
    getSetting('reduceTransparency', null),
    getSetting('hapticsEnabled', true),
    getSetting('introSeen', false),
    getSetting('onboardingCompleted', false),
    getSetting('accentColor', 'indigo'),
    getSetting('calmMode', false),
    getSetting('noteDensity', 'comfortable'),
    getSetting('readingWidth', 'standard'),
    getSetting('appLanguage', 'en'),
  ]);
  applyTheme(theme);
  document.documentElement.dataset.fontSize = fontSize;
  document.documentElement.dataset.accent = accentColor || 'indigo';
  document.documentElement.dataset.calm = calmMode ? 'true' : 'false';
  document.documentElement.dataset.density = noteDensity || 'comfortable';
  document.documentElement.dataset.readingWidth = readingWidth || 'standard';
  import('./core/i18n.js').then((m) => m.applyLocaleDirection(appLanguage || 'en')).catch(() => {});
  setReducedMotionOverride(reduceMotion);
  setReducedTransparencyOverride(reduceTransparency);
  setHapticsEnabled(hapticsEnabled !== false);
  installUniversalPress(document);

  const isDevRoute = location.hash === '#motion-lab' || location.hash === '#loader-gallery' || location.hash === '#component-gallery' || new URLSearchParams(location.search).has('dev');
  if (!isDevRoute) {
    import('./motion/intro.js').then(({ playLaunchIntro }) => {
      playLaunchIntro({
        isFirstLaunch: !introSeen,
        onComplete: async () => {
          if (!introSeen) await setSetting('introSeen', true);
          if (!onboardingCompleted) {
            const { showOnboarding } = await import('./motion/onboarding.js');
            showOnboarding({
              onComplete: () => setSetting('onboardingCompleted', true),
            });
          }
        },
      });
    }).catch(() => {});
  }

  await initAppWallpaper();

  updateConnectivityChip();
  window.addEventListener('online', () => {
    updateConnectivityChip();
    flushSyncQueue();
    import('./modules/social/queue.js').then((m) => m.flushSocialQueue()).catch(() => {});
  });
  window.addEventListener('offline', updateConnectivityChip);

  onSyncStateChange((state) => {
    const chip = document.getElementById('sync-chip');
    const label = document.getElementById('sync-label');
    if (!chip || !label) return;
    if (state === 'offline') {
      chip.classList.add('is-offline');
      label.textContent = 'Offline';
    } else if (state === 'paused') {
      chip.classList.add('is-offline');
      label.textContent = 'Sync paused';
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
      } else if (event.data?.type === 'PUSH_SUBSCRIPTION_CHANGED') {
        import('./modules/push_client.js').then((m) => m.ensurePushSubscription()).catch(() => {});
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
  initTabBarMotion(document.querySelector('.bottom-nav'));
  initFabMotion(document.getElementById('fab-container'));
  initCollapsingHeader(document.getElementById('app-header'));
  attachPullToRefresh(document.getElementById('main-content'), {
    onRefresh: async () => {
      if (navigator.onLine) await flushSyncQueue().catch(() => {});
      await renderActiveTab();
      showToast('Refreshed');
    },
  });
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
    import('./modules/push_client.js').then(({ showMissedRemindersSheet }) => {
      showMissedRemindersSheet(
        missed.map((m) => ({
          occurrence_id: m.id,
          reminder_id: m.id,
          fire_at_utc: m.remind_at,
          title: m.vault_id ? 'Reminder' : (m.message || 'Scheduled reminder'),
        })),
        {
          onDone: async (occId) => {
            const { idbGet, idbPut } = await import('./core/idb.js');
            const rem = await idbGet('reminders', occId);
            if (rem) {
              rem.status = 'done';
              rem.updated_at = new Date().toISOString();
              await idbPut('reminders', rem);
            }
          },
          onReschedule: async (occId, mins = 10) => {
            const { idbGet, idbPut } = await import('./core/idb.js');
            const rem = await idbGet('reminders', occId);
            if (rem) {
              rem.status = 'scheduled';
              rem.snoozed_until = new Date(Date.now() + mins * 60000).toISOString();
              rem.updated_at = new Date().toISOString();
              await idbPut('reminders', rem);
              showToast(`Snoozed for ${mins} minutes`);
            }
          },
        }
      );
    }).catch(() => {
      showToast(`${missed.length} quiet missed reminder(s)`);
    });
  }
  import('./modules/push_client.js').then((m) => m.ensurePushSubscription()).catch(() => {});

  const params = new URLSearchParams(window.location.search);
  const verifyTok = params.get('verify_token');
  if (verifyTok) {
    verifyEmailToken(verifyTok)
      .then(() => showToast('Email verified! Social features unlocked.'))
      .catch((err) => showToast(err.message || 'Verification link invalid or expired'));
    history.replaceState({}, '', '/');
  }
  const inviteCode = params.get('invite');
  if (inviteCode) {
    apiFetch(`/api/friends/accept-invite/${encodeURIComponent(inviteCode)}`, { method: 'POST', body: '{}' })
      .then(() => showToast('Friend added via invite link'))
      .catch((err) => showToast(err.message || 'Sign in and verify email to accept invite'));
    history.replaceState({}, '', '/');
  }

  import('./modules/social/notifications.js')
    .then((m) => m.startRealtimeNotifications(() => showToast('New notification')))
    .catch(() => {});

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

function switchTab(nextTab) {
  if (!nextTab) return;
  activeTab = nextTab;
  const nav = document.querySelector('.bottom-nav');
  if (nav) {
    for (const item of nav.querySelectorAll('.nav-item')) {
      const isCurrent = item.dataset.tab === activeTab;
      item.classList.toggle('is-active', isCurrent);
      item.setAttribute('aria-current', isCurrent ? 'page' : 'false');
    }
  }

  const searchWrap = document.getElementById('search-wrap');
  const titleEl = document.getElementById('screen-title');
  const fabContainer = document.getElementById('fab-container');
  if (searchWrap) {
    searchWrap.classList.toggle('hidden', activeTab !== 'notes');
  }
  if (fabContainer) {
    fabContainer.classList.toggle('hidden', activeTab === 'board' || activeTab === 'social' || activeTab === 'profile');
  }
  if (titleEl) {
    const titles = {
      notes: 'Veilnote',
      tasks: 'Tasks',
      habits: 'Rituals',
      board: 'Board',
      social: 'Social',
      profile: 'Profile',
      settings: 'Settings',
    };
    titleEl.textContent = titles[activeTab] || 'Veilnote';
  }

  if (typeof document.startViewTransition === 'function') {
    document.startViewTransition(() => renderActiveTab());
  } else {
    renderActiveTab();
  }
}

function bindNavigation() {
  const nav = document.querySelector('.bottom-nav');
  if (nav) {
    nav.addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-item[data-tab]');
      if (!btn) return;
      const nextTab = btn.dataset.tab;
      if (nextTab === activeTab) return;
      switchTab(nextTab);
    });
  }

  document.getElementById('btn-header-notifications')?.addEventListener('click', () => {
    import('./modules/social/notifications.js').then((m) => m.openNotificationCenter());
  });
  document.getElementById('btn-header-profile')?.addEventListener('click', () => {
    switchTab('profile');
  });
  document.getElementById('btn-header-settings')?.addEventListener('click', () => {
    switchTab('settings');
  });
}

async function renderActiveTab() {
  const main = document.getElementById('main-content');
  if (!main) return;

  if (location.hash === '#motion-lab' || new URLSearchParams(location.search).get('dev') === 'motion-lab') {
    const { renderMotionLab } = await import('./motion/motion_lab.js');
    renderMotionLab(main);
    return;
  }

  if (location.hash === '#loader-gallery' || new URLSearchParams(location.search).get('dev') === 'loader-gallery') {
    const { renderLoaderGallery } = await import('./motion/loaders.js');
    renderLoaderGallery(main);
    return;
  }

  if (location.hash === '#component-gallery' || new URLSearchParams(location.search).get('dev') === 'component-gallery') {
    const { renderComponentGallery } = await import('./modules/component_gallery.js');
    renderComponentGallery(main);
    return;
  }

  if (activeTab === 'notes') {
    await renderNotesScreen(main);
  } else if (activeTab === 'tasks') {
    await renderTasksScreen(main);
  } else if (activeTab === 'habits') {
    await renderHabitsScreen(main);
  } else if (activeTab === 'board') {
    await renderBoardScreen(main);
  } else if (activeTab === 'social') {
    const { renderSocialHub } = await import('./modules/social/index.js');
    await renderSocialHub(main, { onOpenProfile: () => switchTab('profile'), onOpenSettings: () => switchTab('settings') });
  } else if (activeTab === 'profile') {
    const { renderProfileScreen } = await import('./modules/social/profile.js');
    await renderProfileScreen(main, { onOpenSettings: () => switchTab('settings') });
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
    } else if (act === 'open-vault') {
      (async () => {
        if (isVaultUnlocked()) {
          if (activeTab !== 'notes') switchTab('notes');
          else renderNotesScreen(document.getElementById('main-content'));
          return;
        }
        const { listVaultRecords, createVault } = await import('./core/vault.js');
        const { openBottomSheet, closeBottomSheet } = await import('./ui/components.js');
        const vaults = await listVaultRecords();
        const needsCreate = vaults.length === 0;
        const form = document.createElement('form');
        form.style.cssText = 'display:grid;gap:12px;';
        form.innerHTML = `
          <p style="margin:0;font-size:var(--text-sm);color:var(--text-muted);">
            ${needsCreate ? 'Set a password to create your encrypted Safe Folder:' : 'Enter your Safe Folder password to open hidden notes:'}
          </p>
          <input type="password" id="fab-vault-pw" class="search-input" placeholder="Safe Folder password" required autocomplete="off">
          <button type="submit" class="btn btn-primary">${needsCreate ? 'Create Safe Folder' : 'Unlock Safe Folder'}</button>
        `;
        openBottomSheet('Safe Folder', form);
        form.querySelector('#fab-vault-pw')?.focus();
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const pw = form.querySelector('#fab-vault-pw')?.value?.trim() || '';
          if (!pw) return;
          try {
            if (needsCreate) {
              await createVault('Safe Folder', pw);
            }
            const ok = await tryUnlockByKeyword(pw);
            if (!ok) {
              showToast('Incorrect Safe Folder password');
              return;
            }
            closeBottomSheet();
            if (activeTab !== 'notes') switchTab('notes');
            else renderNotesScreen(document.getElementById('main-content'));
            showToast('Safe Folder unlocked');
          } catch (err) {
            showToast(err.message || 'Could not open Safe Folder');
          }
        });
      })();
    } else if (act === 'new-habit') {
      openNewHabitSheet(() => {
        if (activeTab === 'habits') renderActiveTab();
        else document.querySelector('.nav-item[data-tab="habits"]')?.click();
      });
    }
  });
}

init();

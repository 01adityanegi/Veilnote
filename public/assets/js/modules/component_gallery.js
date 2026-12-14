/**
 * Veilnote Component Gallery (#component-gallery) & Dismissible What's New Sheet
 */

import { getSetting, setSetting } from '../core/idb.js';
import { iconSvg } from '../ui/icons.js';
import { emptyStateHtml, showToast } from '../ui/components.js';
import { spinner12Html, skeletonScreenHtml, brandArcSpinnerHtml } from '../motion/loaders.js';

export function renderComponentGallery(container) {
  container.innerHTML = `
    <div style="padding:16px;max-width:960px;margin:0 auto;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
        <div>
          <h1 style="font-family:var(--font-serif);font-size:var(--text-fluid-title);margin:0;">Component Gallery</h1>
          <p class="muted" style="margin:4px 0 0;">Design tokens, states, loaders, and controls in the active theme.</p>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn-secondary" id="cg-theme-toggle">Toggle Light / Dark</button>
          <a href="#notes" class="btn-primary" style="text-decoration:none;">Back to Notes</a>
        </div>
      </div>

      <section class="card-panel" style="margin-bottom:16px;">
        <h2 style="font-size:1rem;margin-bottom:10px;">Buttons &amp; Chips</h2>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="btn-primary">Primary action</button>
          <button type="button" class="btn-secondary">Secondary action</button>
          <button type="button" class="btn-secondary" disabled>Disabled</button>
          <span class="chip">Default chip</span>
          <span class="seg-pill is-active">Active pill</span>
        </div>
      </section>

      <section class="card-panel" style="margin-bottom:16px;">
        <h2 style="font-size:1rem;margin-bottom:10px;">Inputs, Search &amp; Toggles</h2>
        <div style="display:grid;gap:10px;max-width:420px;">
          <input type="search" class="text-input" placeholder="Search notes..." aria-label="Search sample">
          <input type="text" class="text-input" value="Editable title" aria-label="Title sample">
          <label style="display:flex;align-items:center;gap:8px;font-size:0.9rem;">
            <input type="checkbox" checked style="width:20px;height:20px;accent-color:var(--accent);">
            <span>Enabled toggle control</span>
          </label>
        </div>
      </section>

      <section class="card-panel" style="margin-bottom:16px;">
        <h2 style="font-size:1rem;margin-bottom:10px;">Progress Rings, Spinners &amp; Skeletons</h2>
        <div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;margin-bottom:14px;">
          ${spinner12Html('md')}
          ${brandArcSpinnerHtml(32)}
        </div>
        ${skeletonScreenHtml('notes', 2)}
      </section>

      <section class="card-panel">
        <h2 style="font-size:1rem;margin-bottom:10px;">Empty State</h2>
        ${emptyStateHtml('file-text', 'No items yet', 'Everything you create stays available offline.', 'Create sample', 'cg-empty-btn')}
      </section>
    </div>
  `;

  container.querySelector('#cg-theme-toggle')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    showToast(`Theme preview: ${next}`);
  });
  container.querySelector('#cg-empty-btn')?.addEventListener('click', () => showToast('Sample action triggered'));
}

export async function maybeShowWhatsNewSheet() {
  const seen = await getSetting('whatsNewV3Shown', false);
  if (seen) return;

  const backdrop = document.createElement('div');
  backdrop.id = 'whats-new-modal';
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="wn-title">
      <div class="modal-head">
        <h3 id="wn-title">What is new in Veilnote</h3>
        <button type="button" class="icon-btn" id="wn-close" aria-label="Close">${iconSvg('x')}</button>
      </div>
      <div class="stack-form">
        <p class="muted">Your existing notes, tasks, habits, boards, and preferences were preserved automatically.</p>
        <ul style="margin:0;padding-left:18px;font-size:0.875rem;color:var(--text);">
          <li>Optional Google sign-in and account linking in Settings</li>
          <li>Verified new-device restore, ZIP/JSON backup, and Recovery Code support</li>
          <li>Voice Flow capsule with smart punctuation and Command mode</li>
          <li>Accent color choices, Calm mode, and compact/list note density</li>
        </ul>
        <button type="button" class="btn-primary" id="wn-dismiss">Got it</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const dismiss = async () => {
    await setSetting('whatsNewV3Shown', true);
    backdrop.remove();
  };
  backdrop.querySelector('#wn-close')?.addEventListener('click', dismiss);
  backdrop.querySelector('#wn-dismiss')?.addEventListener('click', dismiss);
}

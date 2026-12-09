<?php
declare(strict_types=1);

require_once __DIR__ . '/../app/Config/config.php';
setSecurityHeaders(false);
startSecureSession();
?><!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#0E1116">
  <meta name="description" content="Veilnote — Write openly. Hide quietly. Private notes, tasks, reminders, and habits.">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <title>Veilnote</title>
  <link rel="manifest" href="/manifest.json">
  <link rel="icon" href="/assets/icons/icon-192.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/assets/icons/icon-192.svg">
  <link rel="stylesheet" href="/assets/css/tokens.css">
  <link rel="stylesheet" href="/assets/css/base.css">
  <link rel="stylesheet" href="/assets/css/components.css">
  <link rel="stylesheet" href="/assets/css/editor.css">
  <link rel="stylesheet" href="/assets/css/board.css">
  <link rel="stylesheet" href="/assets/css/print.css" media="print">
</head>
<body>
  <div id="sprite-host" class="hidden" aria-hidden="true"></div>

  <div id="app" class="app-shell">
    <header class="app-header" id="app-header">
      <div class="header-top">
        <div>
          <h1 class="brand-title" id="screen-title">Veilnote</h1>
          <div class="brand-tagline">Write openly. Hide quietly.</div>
        </div>
        <div class="status-chip" id="sync-chip" aria-live="polite">
          <span class="status-dot"></span>
          <span id="sync-label">Ready</span>
        </div>
      </div>

      <div class="search-wrap" id="search-wrap">
        <svg class="icon search-icon" aria-hidden="true"><use href="#icon-search"></use></svg>
        <input
          type="search"
          id="global-search"
          class="search-input"
          placeholder="Search notes..."
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          aria-label="Search notes"
        >
        <button type="button" id="search-clear" class="search-clear hidden" aria-label="Clear search">
          <svg class="icon"><use href="#icon-x"></use></svg>
        </button>
      </div>
    </header>

    <div id="selection-bar" class="selection-bar hidden" role="toolbar" aria-label="Selected notes actions">
      <div style="display:flex;align-items:center;gap:8px;">
        <button type="button" id="sel-cancel" aria-label="Cancel selection">
          <svg class="icon"><use href="#icon-x"></use></svg>
        </button>
        <span id="sel-count" class="font-mono" style="font-size:0.875rem;">0 selected</span>
      </div>
      <div class="selection-actions">
        <button type="button" id="sel-pin" aria-label="Pin selected"><svg class="icon"><use href="#icon-pin"></use></svg></button>
        <button type="button" id="sel-copy" aria-label="Duplicate selected"><svg class="icon"><use href="#icon-copy"></use></svg></button>
        <button type="button" id="sel-merge" aria-label="Merge selected"><svg class="icon"><use href="#icon-merge"></use></svg></button>
        <button type="button" id="sel-archive" aria-label="Archive selected"><svg class="icon"><use href="#icon-archive"></use></svg></button>
        <button type="button" id="sel-delete" aria-label="Delete selected"><svg class="icon"><use href="#icon-trash-2"></use></svg></button>
      </div>
    </div>

    <main id="main-content" class="main-content" tabindex="-1"></main>

    <div class="fab-container" id="fab-container">
      <div class="fab-menu" id="fab-menu" aria-hidden="true">
        <button type="button" class="fab-sub" data-action="new-habit">
          <svg class="icon"><use href="#icon-flame"></use></svg>
          <span>New habit</span>
        </button>
        <button type="button" class="fab-sub" data-action="new-task">
          <svg class="icon"><use href="#icon-check-square"></use></svg>
          <span>New task</span>
        </button>
        <button type="button" class="fab-sub" data-action="new-note">
          <svg class="icon"><use href="#icon-file-text"></use></svg>
          <span>New note</span>
        </button>
      </div>
      <button type="button" class="fab-main" id="fab-main" aria-label="Create new item" aria-expanded="false">
        <svg class="icon"><use href="#icon-plus"></use></svg>
      </button>
    </div>

    <nav class="bottom-nav" aria-label="Primary navigation">
      <button type="button" class="nav-item is-active" data-tab="notes" aria-current="page">
        <svg class="icon"><use href="#icon-file-text"></use></svg>
        <span>Notes</span>
      </button>
      <button type="button" class="nav-item" data-tab="tasks">
        <svg class="icon"><use href="#icon-check-square"></use></svg>
        <span>Tasks</span>
      </button>
      <button type="button" class="nav-item" data-tab="habits">
        <svg class="icon"><use href="#icon-flame"></use></svg>
        <span>Habits</span>
      </button>
      <button type="button" class="nav-item" data-tab="board">
        <svg class="icon"><use href="#icon-pen-tool"></use></svg>
        <span>Board</span>
      </button>
      <button type="button" class="nav-item" data-tab="settings">
        <svg class="icon"><use href="#icon-settings"></use></svg>
        <span>Settings</span>
      </button>
    </nav>
  </div>

  <!-- Note Editor Overlay -->
  <section id="editor-view" class="editor-view hidden" aria-label="Note editor"></section>

  <!-- Floating Selection Toolbar -->
  <div id="floating-toolbar" class="floating-toolbar hidden" role="toolbar" aria-label="Selection formatting"></div>

  <!-- Bottom Sheet Container -->
  <div id="sheet-backdrop" class="sheet-backdrop" aria-hidden="true">
    <div class="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <div class="sheet-handle"></div>
      <h2 id="sheet-title" class="sheet-title"></h2>
      <div id="sheet-body"></div>
    </div>
  </div>

  <!-- Toast Container -->
  <div id="toast-container" class="toast-container" aria-live="polite"></div>

  <script type="module" src="/assets/js/app.js"></script>
</body>
</html>

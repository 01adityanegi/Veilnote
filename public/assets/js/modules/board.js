/**
 * Veilnote Whiteboard ("Board") — Phase W2: 11 Brushes, 8 Layers, HSV Palettes, Eyedropper & Flood Fill
 */

import { idbGetAll, idbPut, uuid } from '../core/idb.js';
import { enqueueChange } from '../core/sync.js';
import { iconSvg } from '../ui/icons.js';
import { openBottomSheet, closeBottomSheet, showToast, escapeHtml } from '../ui/components.js';
import { BRUSH_TYPES, stabilizePoints, renderVectorStroke, hitTestStroke } from './board_brushes.js';
import { openColorPickerSheet } from './board_palettes.js';

const QUICK_COLORS = ['#111827', '#4F5BD5', '#248255', '#D93838', '#B7791F', '#E6B87A', '#7C8CFF', '#FFFFFF'];
const SIZE_PRESETS = [2, 6, 14, 28, 52];

let currentBoard = null;
let activeLayerIndex = 0;
let undoHistory = [];
let undoIndex = -1;

let panX = 0;
let panY = 0;
let zoom = 1;

let activeBrush = 'pen';
let prevDrawBrush = 'pen';
let activeColor = '#111827';
let recentColors = ['#111827', '#4F5BD5', '#248255', '#D93838'];
let activeSize = 6;
let activeOpacity = 1;
let activeStabilizer = 30;
let toolbarCollapsed = typeof window !== 'undefined' && window.innerWidth <= 640;
let saveBoardTimer = null;

function scheduleBoardSave() {
  clearTimeout(saveBoardTimer);
  saveBoardTimer = setTimeout(() => {
    saveCurrentBoard();
  }, 250);
}

export async function renderBoardScreen(container) {
  const boards = (await idbGetAll('boards')).filter((b) => !b.deleted_at && !b.vault_id);
  if (boards.length === 0) {
    currentBoard = await createDefaultBoard();
  } else if (!currentBoard || !boards.some((b) => b.id === currentBoard.id)) {
    boards.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
    currentBoard = boards[0];
  }

  if (activeLayerIndex >= (currentBoard.layers?.length || 1)) {
    activeLayerIndex = 0;
  }
  initHistoryForBoard(currentBoard);

  container.innerHTML = `
    <div class="board-workspace" id="board-workspace">
      <div class="board-topbar">
        <div class="board-pill">
          <button type="button" id="bd-list-btn" aria-label="Switch or create board">${iconSvg('file-text')}</button>
          <span id="bd-title-label" style="font-weight:600;max-width:96px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(currentBoard.title || 'Board')}</span>
          <button type="button" id="bd-layers-btn" aria-label="Layers (${currentBoard.layers.length}/8)">${iconSvg('layers')}</button>
        </div>
        <div class="board-pill">
          <button type="button" id="bd-undo" aria-label="Undo (hold for history)">${iconSvg('undo-2')}</button>
          <button type="button" id="bd-redo" aria-label="Redo">${iconSvg('redo-2')}</button>
          <span id="bd-zoom-label" class="font-mono" style="min-width:34px;text-align:center;">${Math.round(zoom * 100)}%</span>
          <button type="button" id="bd-save-img" aria-label="Save picture to device">${iconSvg('download')}</button>
          <button type="button" id="bd-fit" aria-label="Fullscreen / Fit canvas">${iconSvg('maximize-2')}</button>
          <button type="button" id="bd-more" aria-label="Board options">${iconSvg('more-vertical')}</button>
        </div>
      </div>

      <div class="board-canvas-wrap" id="bd-canvas-wrap" data-paper="${escapeHtml(currentBoard.paper_style || 'white')}">
        <div class="board-paper" id="bd-paper" data-paper="${escapeHtml(currentBoard.paper_style || 'white')}">
          <canvas id="bd-canvas" class="board-canvas" width="1400" height="1800"></canvas>
          <canvas id="bd-live-canvas" class="board-canvas" width="1400" height="1800"></canvas>
        </div>
      </div>

      <div class="board-toolbar-sheet ${toolbarCollapsed ? 'is-collapsed' : ''}" id="bd-toolbar">
        <div class="board-tools-row">
          ${BRUSH_TYPES.map((b) => `<button type="button" class="board-tool-btn ${activeBrush === b.id ? 'is-active' : ''}" data-tool="${b.id}">${b.label}</button>`).join('')}
          <button type="button" class="board-tool-btn ${activeBrush === 'fill' ? 'is-active' : ''}" data-tool="fill">${iconSvg('paint-bucket')}<span>Fill</span></button>
          <button type="button" class="board-tool-btn ${activeBrush === 'eyedropper' ? 'is-active' : ''}" data-tool="eyedropper">${iconSvg('pipette')}</button>
          <button type="button" class="board-tool-btn ${activeBrush === 'eraser_stroke' ? 'is-active' : ''}" data-tool="eraser_stroke">${iconSvg('eraser')}<span>Stroke</span></button>
          <button type="button" class="board-tool-btn ${activeBrush === 'eraser_pixel' ? 'is-active' : ''}" data-tool="eraser_pixel">${iconSvg('eraser')}<span>Pixel</span></button>
          <button type="button" class="board-tool-btn" id="bd-toggle-drawer" aria-label="Toggle brush settings">${iconSvg(toolbarCollapsed ? 'chevron-up' : 'sliders-horizontal')}</button>
        </div>

        <div class="board-controls-drawer">
          <div class="board-slider-row">
            <div class="board-size-preview"><div class="board-size-dot" id="bd-size-dot"></div></div>
            <span>Size</span>
            <input type="range" id="bd-size-slider" min="1" max="80" value="${activeSize}" aria-label="Brush size">
            <span id="bd-size-val" class="font-mono" style="min-width:34px;text-align:right;">${activeSize}px</span>
          </div>

          <div class="board-presets-row">
            <div style="display:flex;gap:4px;">
              ${SIZE_PRESETS.map((s) => `<button type="button" class="chip ${activeSize === s ? 'is-active' : ''}" data-size-preset="${s}" style="min-height:28px;padding:2px 8px;">${s}</button>`).join('')}
            </div>
            <div style="display:flex;align-items:center;gap:6px;font-size:0.75rem;color:var(--text-muted);">
              <span>Op</span>
              <input type="range" id="bd-opacity-slider" min="10" max="100" value="${Math.round(activeOpacity * 100)}" style="width:54px;" aria-label="Brush opacity">
              <span>Stab</span>
              <input type="range" id="bd-stab-slider" min="0" max="100" value="${activeStabilizer}" style="width:54px;" aria-label="Stabilizer">
            </div>
          </div>

          <div class="board-swatch-row">
            <button type="button" id="bd-open-picker" class="chip" style="min-height:28px;padding:2px 10px;">Palette</button>
            ${QUICK_COLORS.map((c) => `<button type="button" class="board-swatch ${activeColor === c ? 'is-active' : ''}" data-swatch="${c}" style="background:${c};" aria-label="Color ${c}"></button>`).join('')}
          </div>
        </div>
      </div>
    </div>
  `;

  const paperEl = document.getElementById('bd-paper');
  const canvas = document.getElementById('bd-canvas');
  const ctx = canvas.getContext('2d');
  const liveCanvas = document.getElementById('bd-live-canvas');
  const liveCtx = liveCanvas.getContext('2d');
  const scratchCanvas = document.createElement('canvas');
  scratchCanvas.width = canvas.width;
  scratchCanvas.height = canvas.height;
  const scratchCtx = scratchCanvas.getContext('2d');

  const wrapEl = document.getElementById('bd-canvas-wrap');
  const centerPaper = () => {
    const w = wrapEl?.clientWidth || 360;
    const h = wrapEl?.clientHeight || 520;
    zoom = 1;
    panX = Math.round((w - canvas.width * zoom) / 2);
    panY = Math.round((h - canvas.height * zoom) / 2);
  };
  centerPaper();
  requestAnimationFrame(() => {
    centerPaper();
    applyTransform();
  });

  const applyTransform = () => {
    paperEl.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${zoom})`;
    const zLabel = document.getElementById('bd-zoom-label');
    if (zLabel) zLabel.textContent = `${Math.round(zoom * 100)}%`;
  };

  const updateSizeDot = () => {
    const dot = document.getElementById('bd-size-dot');
    if (!dot) return;
    const d = Math.min(24, Math.max(3, Math.round(activeSize * 0.35)));
    dot.style.width = `${d}px`;
    dot.style.height = `${d}px`;
    dot.style.background = activeBrush.startsWith('eraser') ? 'var(--text-muted)' : activeColor;
  };

  const redrawAll = (previewStroke = null) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const layers = currentBoard.layers || [];
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer.visible) continue;
      scratchCtx.clearRect(0, 0, scratchCanvas.width, scratchCanvas.height);
      for (const s of layer.strokes || []) {
        renderVectorStroke(scratchCtx, s);
      }
      if (previewStroke && i === activeLayerIndex) {
        renderVectorStroke(scratchCtx, previewStroke);
      }
      ctx.save();
      ctx.globalAlpha = layer.opacity ?? 1;
      ctx.drawImage(scratchCanvas, 0, 0);
      ctx.restore();
    }
  };

  applyTransform();
  updateSizeDot();
  redrawAll();

  const activePointers = new Map();
  let stylusActive = false;
  let drawingStroke = null;
  let lastPinchDist = null;
  let lastPinchMid = null;
  let lastTapTime = 0;
  let maxTouchesInGesture = 0;
  let gestureStartTime = 0;
  let gestureMoved = false;

  const toCanvasCoords = (clientX, clientY) => {
    const rect = wrapEl.getBoundingClientRect();
    return {
      x: (clientX - rect.left - panX) / zoom,
      y: (clientY - rect.top - panY) / zoom,
    };
  };

  const setPickedColor = (hex) => {
    activeColor = hex;
    recentColors = [hex, ...recentColors.filter((c) => c !== hex)].slice(0, 8);
    updateSizeDot();
  };

  wrapEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.board-topbar, .board-toolbar-sheet')) return;
    if (e.pointerType !== 'mouse') e.preventDefault();
    if (e.pointerType === 'pen') stylusActive = true;
    if (stylusActive && e.pointerType === 'touch' && (e.width > 30 || e.height > 30)) return;

    wrapEl.setPointerCapture?.(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

    if (activePointers.size === 1) {
      maxTouchesInGesture = 1;
      gestureStartTime = Date.now();
      gestureMoved = false;

      const pt = toCanvasCoords(e.clientX, e.clientY);

      if (activeBrush === 'eyedropper') {
        const px = ctx.getImageData(Math.max(0, Math.min(canvas.width - 1, Math.round(pt.x))), Math.max(0, Math.min(canvas.height - 1, Math.round(pt.y))), 1, 1).data;
        const hex = px[3] === 0
          ? '#FFFFFF'
          : `#${[px[0], px[1], px[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
        setPickedColor(hex);
        activeBrush = prevDrawBrush;
        document.querySelectorAll('.board-tool-btn[data-tool]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.tool === activeBrush);
        });
        showToast(`Picked ${hex}`);
        return;
      }

      const layer = getActiveLayer();
      if (layer.locked || !layer.visible) {
        showToast(layer.locked ? 'Active layer is locked' : 'Active layer is hidden');
        return;
      }

      if (activeBrush === 'fill') {
        layer.strokes.push({
          id: uuid(),
          layerId: layer.id,
          brush: 'fill',
          x: pt.x,
          y: pt.y,
          color: activeColor,
          tolerance: 32,
        });
        pushUndoSnapshot();
        redrawAll();
        saveCurrentBoard();
        return;
      }

      if (activeBrush === 'eraser_stroke') {
        eraseStrokeAt(pt.x, pt.y, redrawAll);
        return;
      }

      drawingStroke = {
        id: uuid(),
        layerId: layer.id,
        brush: activeBrush,
        color: activeColor,
        size: activeSize,
        opacity: activeOpacity,
        points: [{ x: pt.x, y: pt.y, p: e.pressure || 0.5, tx: e.tiltX || 0, ty: e.tiltY || 0, t: Date.now() }],
      };
    } else {
      drawingStroke = null;
      redrawAll();
      maxTouchesInGesture = Math.max(maxTouchesInGesture, activePointers.size);
      const pts = [...activePointers.values()];
      if (pts.length === 2) {
        lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        lastPinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      }
    }
  });

  wrapEl.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId)) return;
    if (e.pointerType !== 'mouse') e.preventDefault();
    const prev = activePointers.get(e.pointerId);
    if (Math.hypot(e.clientX - prev.x, e.clientY - prev.y) > 4) gestureMoved = true;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

    if (activePointers.size >= 2) {
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      if (lastPinchMid) {
        panX += mid.x - lastPinchMid.x;
        panY += mid.y - lastPinchMid.y;
      }
      if (lastPinchDist && lastPinchDist > 24 && dist > 24 && Math.abs(dist - lastPinchDist) > 1.5) {
        const nextZoom = Math.min(4, Math.max(0.25, zoom * (dist / lastPinchDist)));
        const rect = wrapEl.getBoundingClientRect();
        const cx = mid.x - rect.left;
        const cy = mid.y - rect.top;
        panX = cx - ((cx - panX) / zoom) * nextZoom;
        panY = cy - ((cy - panY) / zoom) * nextZoom;
        zoom = nextZoom;
      }
      lastPinchDist = dist;
      lastPinchMid = mid;
      applyTransform();
      return;
    }

    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (activeBrush === 'eraser_stroke' && e.buttons > 0) {
      eraseStrokeAt(pt.x, pt.y, redrawAll);
      return;
    }

    if (drawingStroke) {
      const rawEvents = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      const events = rawEvents && rawEvents.length > 0 ? rawEvents : [e];
      const pts = drawingStroke.points;
      liveCtx.lineCap = 'round';
      liveCtx.lineJoin = 'round';
      liveCtx.strokeStyle = drawingStroke.brush === 'eraser_pixel' ? '#FFFFFF' : drawingStroke.color;
      liveCtx.globalAlpha = drawingStroke.brush === 'highlighter' ? 0.35 : drawingStroke.opacity;

      for (const ev of events) {
        const cpt = toCanvasCoords(ev.clientX, ev.clientY);
        const last = pts[pts.length - 1];
        if (Math.hypot(cpt.x - last.x, cpt.y - last.y) < 0.75) continue;
        const nextPt = { x: cpt.x, y: cpt.y, p: ev.pressure || 0.5, tx: ev.tiltX || 0, ty: ev.tiltY || 0, t: Date.now() };
        const prev2 = pts.length >= 2 ? pts[pts.length - 2] : last;
        const mid1x = (prev2.x + last.x) * 0.5;
        const mid1y = (prev2.y + last.y) * 0.5;
        const mid2x = (last.x + nextPt.x) * 0.5;
        const mid2y = (last.y + nextPt.y) * 0.5;
        pts.push(nextPt);
        liveCtx.lineWidth = Math.max(1, drawingStroke.size * (drawingStroke.brush === 'pen' ? 0.55 + nextPt.p * 0.9 : 1));
        liveCtx.beginPath();
        liveCtx.moveTo(mid1x, mid1y);
        liveCtx.quadraticCurveTo(last.x, last.y, mid2x, mid2y);
        liveCtx.stroke();
      }
    }
  });

  const endPointer = (e) => {
    if (e.pointerType === 'pen') stylusActive = false;
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) {
      lastPinchDist = null;
      lastPinchMid = null;
    }

    if (activePointers.size === 0 && !gestureMoved && Date.now() - gestureStartTime < 300) {
      if (maxTouchesInGesture === 2) { performUndo(redrawAll); return; }
      if (maxTouchesInGesture === 3) { performRedo(redrawAll); return; }
    }

    if (drawingStroke) {
      liveCtx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
      drawingStroke.points = stabilizePoints(drawingStroke.points, activeStabilizer);
      const layer = getActiveLayer();
      layer.strokes.push(drawingStroke);
      pushUndoSnapshot();
      const hasUpperLayers = currentBoard.layers.slice(activeLayerIndex + 1).some((l) => l.visible && (l.strokes?.length || 0) > 0);
      if (hasUpperLayers || drawingStroke.brush === 'eraser_pixel' || (layer.opacity ?? 1) < 1) {
        redrawAll();
      } else {
        renderVectorStroke(ctx, drawingStroke);
      }
      drawingStroke = null;
      scheduleBoardSave();
    }
  };

  wrapEl.addEventListener('pointerup', endPointer);
  wrapEl.addEventListener('pointercancel', endPointer);
  wrapEl.addEventListener('lostpointercapture', endPointer);

  document.getElementById('bd-toolbar')?.addEventListener('click', (e) => {
    const toolBtn = e.target.closest('button[data-tool]');
    if (toolBtn) {
      if (toolBtn.dataset.tool !== 'eyedropper') prevDrawBrush = toolBtn.dataset.tool;
      activeBrush = toolBtn.dataset.tool;
      document.querySelectorAll('.board-tool-btn[data-tool]').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.tool === activeBrush);
      });
      updateSizeDot();
      return;
    }

    const presetBtn = e.target.closest('button[data-size-preset]');
    if (presetBtn) {
      activeSize = Number(presetBtn.dataset.sizePreset);
      document.getElementById('bd-size-slider').value = activeSize;
      document.getElementById('bd-size-val').textContent = `${activeSize}px`;
      document.querySelectorAll('button[data-size-preset]').forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.sizePreset) === activeSize);
      });
      updateSizeDot();
      return;
    }

    const swBtn = e.target.closest('button[data-swatch]');
    if (swBtn) {
      setPickedColor(swBtn.dataset.swatch);
      document.querySelectorAll('.board-swatch').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.swatch === activeColor);
      });
    }
  });

  document.getElementById('bd-open-picker')?.addEventListener('click', () => {
    openColorPickerSheet({
      currentColor: activeColor,
      recentColors,
      onSelect: (hex) => setPickedColor(hex),
    });
  });

  document.getElementById('bd-toggle-drawer')?.addEventListener('click', () => {
    toolbarCollapsed = !toolbarCollapsed;
    document.getElementById('bd-toolbar')?.classList.toggle('is-collapsed', toolbarCollapsed);
  });

  document.getElementById('bd-size-slider')?.addEventListener('input', (e) => {
    activeSize = Number(e.target.value);
    document.getElementById('bd-size-val').textContent = `${activeSize}px`;
    updateSizeDot();
  });

  document.getElementById('bd-opacity-slider')?.addEventListener('input', (e) => {
    activeOpacity = Number(e.target.value) / 100;
  });

  document.getElementById('bd-stab-slider')?.addEventListener('input', (e) => {
    activeStabilizer = Number(e.target.value);
  });

  const undoBtn = document.getElementById('bd-undo');
  let undoHoldTimer = null;
  let undoHeld = false;
  undoBtn?.addEventListener('pointerdown', () => {
    undoHeld = false;
    undoHoldTimer = setTimeout(() => { undoHeld = true; openHistoryScrubber(redrawAll); }, 450);
  });
  undoBtn?.addEventListener('pointerup', () => clearTimeout(undoHoldTimer));
  undoBtn?.addEventListener('click', () => { if (!undoHeld) performUndo(redrawAll); });
  document.getElementById('bd-redo')?.addEventListener('click', () => performRedo(redrawAll));

  document.getElementById('bd-fit')?.addEventListener('click', async () => {
    const ws = document.getElementById('board-workspace');
    const enteringFs = !ws.classList.contains('is-fullscreen');
    ws.classList.toggle('is-fullscreen', enteringFs);
    if (enteringFs && screen.orientation?.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    } else if (!enteringFs && screen.orientation?.unlock) {
      try { screen.orientation.unlock(); } catch {}
    }
    requestAnimationFrame(() => {
      centerPaper();
      applyTransform();
    });
  });

  // Save picture directly to device (PNG + Web Share for mobile Photos/Gallery)
  document.getElementById('bd-save-img')?.addEventListener('click', () => {
    exportBoardPngToDevice(canvas, currentBoard);
  });

  // 8-Layer Manager Sheet
  document.getElementById('bd-layers-btn')?.addEventListener('click', () => {
    openLayersSheet(redrawAll);
  });

  document.getElementById('bd-more')?.addEventListener('click', () => {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="field-group">
        <label class="field-label">Paper style</label>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${['white', 'cream', 'chalkboard', 'transparent'].map((p) => `
            <button type="button" class="chip ${currentBoard.paper_style === p ? 'is-active' : ''}" data-paper-opt="${p}">${p[0].toUpperCase() + p.slice(1)}</button>
          `).join('')}
        </div>
      </div>
      <div class="sheet-list">
        ${!currentBoard.vault_id ? `<button type="button" class="sheet-action" id="bd-publish-gallery">${iconSvg('palette')}<span>Publish to gallery</span></button>` : ''}
        ${!currentBoard.vault_id ? `<button type="button" class="sheet-action" id="bd-share-friend">${iconSvg('share-2')}<span>Share board with Friend</span></button>` : ''}
        <button type="button" class="sheet-action" id="bd-export-png">${iconSvg('download')}<span>Save picture to device (PNG)</span></button>
        <button type="button" class="sheet-action" id="bd-export-svg">${iconSvg('file-text')}<span>Export vector SVG</span></button>
        <button type="button" class="sheet-action" id="bd-export-json">${iconSvg('code')}<span>Export vector JSON</span></button>
        <button type="button" class="sheet-action" id="bd-save-note">${iconSvg('image')}<span>Save snapshot into a Note</span></button>
        <button type="button" class="sheet-action is-danger" id="bd-clear-act">${iconSvg('trash-2')}<span>Clear active layer</span></button>
      </div>
    `;

    wrap.querySelector('#bd-publish-gallery')?.addEventListener('click', async () => {
      if (currentBoard.vault_id) {
        showToast('Safe Folder boards cannot be published.');
        return;
      }
      closeBottomSheet();
      const { openPublishBoardSheet } = await import('./social/gallery.js');
      await openPublishBoardSheet(canvas, currentBoard);
    });
    wrap.querySelector('#bd-share-friend')?.addEventListener('click', async () => {
      if (currentBoard.vault_id) {
        showToast('Safe Folder boards cannot be shared.');
        return;
      }
      closeBottomSheet();
      const { openShareModal } = await import('./social/share.js');
      await openShareModal('board', currentBoard);
    });
    wrap.querySelector('#bd-export-png')?.addEventListener('click', () => {
      closeBottomSheet();
      exportBoardPngToDevice(canvas, currentBoard);
    });
    wrap.querySelector('#bd-export-svg')?.addEventListener('click', () => {
      closeBottomSheet();
      exportBoardSvg(currentBoard);
    });
    wrap.querySelector('#bd-export-json')?.addEventListener('click', () => {
      closeBottomSheet();
      const slug = (currentBoard.title || 'board').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      downloadBlob(`${slug}.json`, new Blob([JSON.stringify(currentBoard, null, 2)], { type: 'application/json' }));
      showToast('Exported board JSON');
    });
    wrap.querySelector('#bd-save-note')?.addEventListener('click', async () => {
      closeBottomSheet();
      const dataUrl = renderCompositeExportCanvas(canvas, currentBoard).toDataURL('image/webp', 0.82);
      const nowIso = new Date().toISOString();
      const note = {
        id: uuid(),
        vault_id: null,
        title: currentBoard.title || 'Board Snapshot',
        body: `<p>Whiteboard snapshot</p><img src="${dataUrl}" alt="Board snapshot">`,
        cover_image: dataUrl,
        tags: ['board'],
        pinned: 0,
        color: '',
        archived: 0,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
        version: 1,
      };
      await idbPut('notes', note);
      await enqueueChange('note', note.id, 'create', note);
      showToast('Saved snapshot to Notes');
    });

    wrap.querySelectorAll('button[data-paper-opt]').forEach((b) => {
      b.addEventListener('click', async () => {
        currentBoard.paper_style = b.dataset.paperOpt;
        paperEl.setAttribute('data-paper', currentBoard.paper_style);
        wrapEl.setAttribute('data-paper', currentBoard.paper_style);
        await saveCurrentBoard();
        closeBottomSheet();
        showToast(`Paper: ${currentBoard.paper_style}`);
      });
    });

    wrap.querySelector('#bd-clear-act')?.addEventListener('click', async () => {
      closeBottomSheet();
      if (!confirm('Clear all strokes on active layer?')) return;
      getActiveLayer().strokes = [];
      pushUndoSnapshot();
      redrawAll();
      await saveCurrentBoard();
      showToast('Layer cleared', 'Undo', () => performUndo(redrawAll));
    });

    openBottomSheet('Board options', wrap);
  });

  document.getElementById('bd-list-btn')?.addEventListener('click', async () => {
    const allBoards = (await idbGetAll('boards')).filter((b) => !b.deleted_at && !b.vault_id);
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="sheet-list" style="margin-bottom:12px;">
        ${allBoards.map((b) => `
          <button type="button" class="sheet-action" data-pick-board="${escapeHtml(b.id)}">
            ${iconSvg('pen-tool')}<span>${escapeHtml(b.title || 'Untitled Board')}</span>
          </button>
        `).join('')}
      </div>
      <button type="button" id="bd-create-new" class="btn-primary">New board</button>
    `;

    wrap.querySelectorAll('button[data-pick-board]').forEach((b) => {
      b.addEventListener('click', () => {
        const found = allBoards.find((x) => x.id === b.dataset.pickBoard);
        if (found) {
          currentBoard = found;
          closeBottomSheet();
          renderBoardScreen(container);
        }
      });
    });

    wrap.querySelector('#bd-create-new')?.addEventListener('click', async () => {
      const title = prompt('Board name:', `Board ${allBoards.length + 1}`);
      if (!title) return;
      currentBoard = await createDefaultBoard(title.trim());
      closeBottomSheet();
      renderBoardScreen(container);
    });

    openBottomSheet('Boards', wrap);
  });
}

function openLayersSheet(redrawFn) {
  const wrap = document.createElement('div');
  const renderList = () => {
    const layers = currentBoard.layers;
    wrap.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <span style="font-size:0.8rem;color:var(--text-muted);">${layers.length} of 8 layers</span>
        <button type="button" id="ly-add" class="btn-secondary" ${layers.length >= 8 ? 'disabled' : ''}>${iconSvg('plus')}<span>Add layer</span></button>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${layers.map((l, idx) => `
          <div class="card-panel" style="padding:10px 12px;margin:0;border-color:${idx === activeLayerIndex ? 'var(--accent)' : 'var(--border)'};">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <button type="button" data-ly-sel="${idx}" style="flex:1;justify-content:flex-start;font-weight:${idx === activeLayerIndex ? '600' : '400'};">${escapeHtml(l.name)}</button>
              <button type="button" data-ly-vis="${idx}" aria-label="Toggle visibility">${iconSvg(l.visible ? 'eye' : 'eye-off')}</button>
              <button type="button" data-ly-lock="${idx}" aria-label="Toggle lock">${iconSvg(l.locked ? 'lock' : 'unlock')}</button>
              <button type="button" data-ly-up="${idx}" aria-label="Move up" ${idx === 0 ? 'disabled' : ''}>Up</button>
              <button type="button" data-ly-ren="${idx}" aria-label="Rename">Ren</button>
              ${layers.length > 1 ? `<button type="button" data-ly-del="${idx}" aria-label="Delete" style="color:var(--danger);">${iconSvg('trash-2')}</button>` : ''}
            </div>
            <div class="board-slider-row" style="margin-top:4px;">
              <span>Opacity</span>
              <input type="range" data-ly-op="${idx}" min="10" max="100" value="${Math.round((l.opacity ?? 1) * 100)}">
            </div>
          </div>
        `).join('')}
      </div>
    `;
  };
  renderList();

  wrap.addEventListener('click', (e) => {
    if (e.target.closest('#ly-add') && currentBoard.layers.length < 8) {
      currentBoard.layers.push({
        id: uuid(),
        name: `Layer ${currentBoard.layers.length + 1}`,
        visible: true,
        locked: false,
        opacity: 1,
        strokes: [],
      });
      activeLayerIndex = currentBoard.layers.length - 1;
      pushUndoSnapshot();
      saveCurrentBoard();
      renderList();
      return;
    }
    const sel = e.target.closest('button[data-ly-sel]');
    if (sel) { activeLayerIndex = Number(sel.dataset.lySel); renderList(); return; }
    const vis = e.target.closest('button[data-ly-vis]');
    if (vis) {
      const i = Number(vis.dataset.lyVis);
      currentBoard.layers[i].visible = !currentBoard.layers[i].visible;
      redrawFn(); saveCurrentBoard(); renderList(); return;
    }
    const lk = e.target.closest('button[data-ly-lock]');
    if (lk) {
      const i = Number(lk.dataset.lyLock);
      currentBoard.layers[i].locked = !currentBoard.layers[i].locked;
      saveCurrentBoard(); renderList(); return;
    }
    const up = e.target.closest('button[data-ly-up]');
    if (up) {
      const i = Number(up.dataset.lyUp);
      if (i > 0) {
        const [item] = currentBoard.layers.splice(i, 1);
        currentBoard.layers.splice(i - 1, 0, item);
        activeLayerIndex = i - 1;
        redrawFn(); saveCurrentBoard(); renderList();
      }
      return;
    }
    const ren = e.target.closest('button[data-ly-ren]');
    if (ren) {
      const i = Number(ren.dataset.lyRen);
      const next = prompt('Layer name:', currentBoard.layers[i].name);
      if (next) { currentBoard.layers[i].name = next.trim(); saveCurrentBoard(); renderList(); }
      return;
    }
    const del = e.target.closest('button[data-ly-del]');
    if (del && currentBoard.layers.length > 1) {
      const i = Number(del.dataset.lyDel);
      currentBoard.layers.splice(i, 1);
      activeLayerIndex = Math.max(0, Math.min(activeLayerIndex, currentBoard.layers.length - 1));
      pushUndoSnapshot(); redrawFn(); saveCurrentBoard(); renderList();
    }
  });

  wrap.addEventListener('input', (e) => {
    const op = e.target.closest('input[data-ly-op]');
    if (op) {
      const i = Number(op.dataset.lyOp);
      currentBoard.layers[i].opacity = Number(op.value) / 100;
      redrawFn();
      saveCurrentBoard();
    }
  });

  openBottomSheet('Layers', wrap);
}

async function createDefaultBoard(title = 'Sketchbook') {
  const now = new Date().toISOString();
  const board = {
    id: uuid(),
    vault_id: null,
    title,
    paper_style: 'white',
    layers: [{ id: uuid(), name: 'Layer 1', visible: true, locked: false, opacity: 1, strokes: [] }],
    created_at: now,
    updated_at: now,
    deleted_at: null,
    version: 1,
  };
  await idbPut('boards', board);
  return board;
}

function getActiveLayer() {
  if (!currentBoard.layers || currentBoard.layers.length === 0) {
    currentBoard.layers = [{ id: uuid(), name: 'Layer 1', visible: true, locked: false, opacity: 1, strokes: [] }];
  }
  return currentBoard.layers[activeLayerIndex] || currentBoard.layers[0];
}

function initHistoryForBoard(board) {
  undoHistory = [JSON.stringify(board.layers || [])];
  undoIndex = 0;
}

function pushUndoSnapshot() {
  undoHistory = undoHistory.slice(0, undoIndex + 1);
  undoHistory.push(JSON.stringify(currentBoard.layers));
  undoIndex = undoHistory.length - 1;
}

function performUndo(redrawFn) {
  if (undoIndex <= 0) { showToast('Nothing to undo'); return; }
  undoIndex--;
  currentBoard.layers = JSON.parse(undoHistory[undoIndex]);
  redrawFn();
  saveCurrentBoard();
}

function performRedo(redrawFn) {
  if (undoIndex >= undoHistory.length - 1) { showToast('Nothing to redo'); return; }
  undoIndex++;
  currentBoard.layers = JSON.parse(undoHistory[undoIndex]);
  redrawFn();
  saveCurrentBoard();
}

function openHistoryScrubber(redrawFn) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="board-slider-row" style="margin:12px 0;">
      <span>Step</span>
      <input type="range" id="bd-hist-range" min="0" max="${Math.max(0, undoHistory.length - 1)}" value="${undoIndex}">
      <span id="bd-hist-label" class="font-mono">${undoIndex + 1}/${undoHistory.length}</span>
    </div>
  `;
  const range = wrap.querySelector('#bd-hist-range');
  const label = wrap.querySelector('#bd-hist-label');
  range.addEventListener('input', () => {
    undoIndex = Number(range.value);
    label.textContent = `${undoIndex + 1}/${undoHistory.length}`;
    currentBoard.layers = JSON.parse(undoHistory[undoIndex]);
    redrawFn();
    saveCurrentBoard();
  });
  openBottomSheet('History scrubber', wrap);
}

function eraseStrokeAt(x, y, redrawFn) {
  const layer = getActiveLayer();
  if (layer.locked || !layer.visible) return;
  const strokes = layer.strokes;
  const next = strokes.filter((s) => !hitTestStroke(s, x, y, Math.max(10, activeSize / 2)));
  if (next.length !== strokes.length) {
    layer.strokes = next;
    pushUndoSnapshot();
    redrawFn();
    saveCurrentBoard();
  }
}

async function saveCurrentBoard() {
  if (!currentBoard) return;
  currentBoard.updated_at = new Date().toISOString();
  currentBoard.version = (currentBoard.version || 1) + 1;
  await idbPut('boards', currentBoard);
  await enqueueChange('board', currentBoard.id, 'update', currentBoard);
}

function renderCompositeExportCanvas(sourceCanvas, board) {
  const out = document.createElement('canvas');
  out.width = sourceCanvas.width;
  out.height = sourceCanvas.height;
  const octx = out.getContext('2d');
  const paper = board.paper_style || 'white';
  if (paper === 'white') {
    octx.fillStyle = '#FFFFFF';
    octx.fillRect(0, 0, out.width, out.height);
  } else if (paper === 'cream') {
    octx.fillStyle = '#FBF6E9';
    octx.fillRect(0, 0, out.width, out.height);
  } else if (paper === 'chalkboard') {
    octx.fillStyle = '#14181F';
    octx.fillRect(0, 0, out.width, out.height);
  }
  octx.drawImage(sourceCanvas, 0, 0);
  return out;
}

function exportBoardPngToDevice(sourceCanvas, board) {
  const out = renderCompositeExportCanvas(sourceCanvas, board);
  const slug = (board.title || 'veilnote-board').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  out.toBlob(async (blob) => {
    if (!blob) return;
    const file = new File([blob], `${slug}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: board.title || 'Veilnote Board' });
        showToast('Saved picture');
        return;
      } catch {
        // User cancelled or share unsupported; fall back to direct download
      }
    }
    downloadBlob(`${slug}.png`, blob);
    showToast('Picture downloaded (PNG)');
  }, 'image/png');
}

function exportBoardSvg(board) {
  const bgMap = { white: '#FFFFFF', cream: '#FBF6E9', chalkboard: '#14181F', transparent: 'none' };
  const bg = bgMap[board.paper_style || 'white'] || '#FFFFFF';
  let paths = '';
  for (const layer of board.layers || []) {
    if (!layer.visible) continue;
    for (const s of layer.strokes || []) {
      const pts = s.points || [];
      if (pts.length < 2) continue;
      const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
      paths += `<path d="${d}" fill="none" stroke="${escapeHtml(s.color || '#111827')}" stroke-width="${s.size || 4}" stroke-linecap="round" stroke-linejoin="round" opacity="${(s.opacity ?? 1) * (layer.opacity ?? 1)}"/>`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1800" viewBox="0 0 1400 1800">${bg !== 'none' ? `<rect width="1400" height="1800" fill="${bg}"/>` : ''}${paths}</svg>`;
  const slug = (board.title || 'veilnote-board').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  downloadBlob(`${slug}.svg`, new Blob([svg], { type: 'image/svg+xml' }));
  showToast('Exported SVG');
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

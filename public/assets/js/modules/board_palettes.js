/**
 * Veilnote Whiteboard Color System: HSV Wheel, Hex, Eyedropper, 11 Preset Palettes & Custom Palettes
 */

import { idbGetAll, idbPut, idbDelete, uuid } from '../core/idb.js';
import { openBottomSheet, closeBottomSheet, showToast, escapeHtml } from '../ui/components.js';

export const PRESET_PALETTES = [
  { id: 'classic', name: 'Classic', colors: ['#111827', '#FFFFFF', '#D93838', '#E67E22', '#F1C40F', '#248255', '#4F5BD5', '#8E44AD'] },
  { id: 'pastel', name: 'Pastel', colors: ['#FFB3BA', '#FFDFBA', '#FFFFBA', '#BAFFC9', '#BAE1FF', '#E2C6FF', '#F7D6E0', '#D4E2D4'] },
  { id: 'neon', name: 'Neon', colors: ['#FF007F', '#FF5E00', '#FFE600', '#00FF66', '#00E5FF', '#7B2CBF', '#FF2A85', '#B8FF00'] },
  { id: 'earth', name: 'Earth', colors: ['#3D2B1F', '#6F4E37', '#A0785A', '#C19A6B', '#8A9A5B', '#556B2F', '#B87333', '#E5D3B3'] },
  { id: 'ocean', name: 'Ocean', colors: ['#03045E', '#023E8A', '#0077B6', '#0096C7', '#00B4D8', '#48CAE4', '#90E0EF', '#CAF0F8'] },
  { id: 'sunset', name: 'Sunset', colors: ['#2B1B3D', '#6B2D5C', '#B8336A', '#E65F5C', '#F28482', '#F6BD60', '#F7EDE2', '#FFD166'] },
  { id: 'forest', name: 'Forest', colors: ['#0B2B26', '#163832', '#235347', '#4CC38A', '#8EB69B', '#A3B18A', '#DAD7CD', '#588157'] },
  { id: 'monochrome', name: 'Monochrome', colors: ['#000000', '#1F2937', '#374151', '#6B7280', '#9CA3AF', '#D1D5DB', '#E5E7EB', '#FFFFFF'] },
  { id: 'skintones', name: 'Skin tones', colors: ['#3B2219', '#5C3828', '#8D5524', '#A56B46', '#C68642', '#E0AC69', '#F1C27D', '#FFDBAC'] },
  { id: 'highlights', name: 'Study highlights', colors: ['#FEF08A', '#BBF7D0', '#BFDBFE', '#FBCFE8', '#FED7AA', '#DDD6FE'] },
  { id: 'colorblind', name: 'Colorblind-safe', colors: ['#000000', '#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7'] },
];

export function hsvToHex(h, s, v) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (n) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export async function openColorPickerSheet({ currentColor, recentColors = [], onSelect }) {
  const customPalettes = await idbGetAll('board_palettes');
  let curH = 220;
  let curS = 0.7;
  let curV = 0.9;
  let hexVal = (currentColor || '#111827').toUpperCase();

  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div style="display:flex;align-items:center;gap:14px;margin-bottom:12px;">
      <canvas id="hsv-wheel" width="140" height="140" style="border-radius:50%;cursor:crosshair;flex-shrink:0;"></canvas>
      <div style="flex:1;">
        <div class="field-group" style="margin-bottom:8px;">
          <label class="field-label" for="hsv-val">Brightness</label>
          <input type="range" id="hsv-val" min="5" max="100" value="90" style="width:100%;accent-color:var(--accent);">
        </div>
        <div class="field-group" style="margin-bottom:8px;">
          <label class="field-label" for="hsv-hex">Hex</label>
          <div style="display:flex;gap:6px;">
            <input type="text" id="hsv-hex" class="text-input font-mono" value="${escapeHtml(hexVal)}" maxlength="7" style="min-height:38px;padding:6px 10px;">
            <button type="button" id="hsv-apply" class="btn-primary" style="width:auto;min-height:38px;padding:0 14px;">Use</button>
          </div>
        </div>
      </div>
    </div>

    ${recentColors.length > 0 ? `
      <div style="margin-bottom:10px;">
        <div class="field-label" style="margin-bottom:4px;">Recent</div>
        <div class="board-swatch-row">
          ${recentColors.map((c) => `<button type="button" class="board-swatch" data-pick-hex="${c}" style="background:${c};" aria-label="Recent ${c}"></button>`).join('')}
        </div>
      </div>
    ` : ''}

    <div class="field-group" style="margin-bottom:8px;">
      <label class="field-label" for="pal-select">Palette</label>
      <div style="display:flex;gap:6px;">
        <select id="pal-select" class="text-input" style="min-height:38px;padding:6px 10px;">
          ${PRESET_PALETTES.map((p) => `<option value="preset:${p.id}">${p.name}</option>`).join('')}
          ${customPalettes.map((p) => `<option value="custom:${escapeHtml(p.id)}">${escapeHtml(p.name)} (Custom)</option>`).join('')}
        </select>
        <button type="button" id="pal-save-custom" class="btn-secondary" style="min-height:38px;padding:0 10px;white-space:nowrap;">Save custom</button>
      </div>
    </div>
    <div id="pal-colors" class="board-swatch-row" style="margin-bottom:6px;"></div>
  `;

  const wheel = wrap.querySelector('#hsv-wheel');
  const wCtx = wheel.getContext('2d');
  const hexInput = wrap.querySelector('#hsv-hex');
  const valSlider = wrap.querySelector('#hsv-val');
  const palSelect = wrap.querySelector('#pal-select');
  const palColorsEl = wrap.querySelector('#pal-colors');

  const drawWheel = () => {
    const r = wheel.width / 2;
    const img = wCtx.createImageData(wheel.width, wheel.height);
    for (let y = 0; y < wheel.height; y++) {
      for (let x = 0; x < wheel.width; x++) {
        const dx = x - r;
        const dy = y - r;
        const dist = Math.hypot(dx, dy);
        if (dist <= r) {
          const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
          const sat = dist / r;
          const hex = hsvToHex(angle, sat, curV);
          const idx = (y * wheel.width + x) * 4;
          img.data[idx] = parseInt(hex.slice(1, 3), 16);
          img.data[idx + 1] = parseInt(hex.slice(3, 5), 16);
          img.data[idx + 2] = parseInt(hex.slice(5, 7), 16);
          img.data[idx + 3] = 255;
        }
      }
    }
    wCtx.putImageData(img, 0, 0);
  };

  const renderPaletteSwatches = () => {
    const val = palSelect.value;
    let colors = PRESET_PALETTES[0].colors;
    if (val.startsWith('preset:')) {
      colors = PRESET_PALETTES.find((p) => p.id === val.slice(7))?.colors || colors;
    } else if (val.startsWith('custom:')) {
      colors = customPalettes.find((p) => p.id === val.slice(7))?.colors || colors;
    }
    palColorsEl.innerHTML = colors
      .map((c) => `<button type="button" class="board-swatch" data-pick-hex="${c}" style="background:${c};" aria-label="Color ${c}"></button>`)
      .join('');
  };

  drawWheel();
  renderPaletteSwatches();

  const pickFromWheel = (e) => {
    const rect = wheel.getBoundingClientRect();
    const r = rect.width / 2;
    const dx = e.clientX - rect.left - r;
    const dy = e.clientY - rect.top - r;
    const dist = Math.min(r, Math.hypot(dx, dy));
    curH = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    curS = dist / r;
    hexVal = hsvToHex(curH, curS, curV);
    hexInput.value = hexVal;
  };

  wheel.addEventListener('pointerdown', (e) => {
    pickFromWheel(e);
    wheel.setPointerCapture?.(e.pointerId);
  });
  wheel.addEventListener('pointermove', (e) => {
    if (e.buttons > 0) pickFromWheel(e);
  });

  valSlider.addEventListener('input', () => {
    curV = Number(valSlider.value) / 100;
    drawWheel();
    hexVal = hsvToHex(curH, curS, curV);
    hexInput.value = hexVal;
  });

  palSelect.addEventListener('change', renderPaletteSwatches);

  wrap.querySelector('#pal-save-custom').addEventListener('click', async () => {
    const name = prompt('Custom palette name:');
    if (!name) return;
    const colors = [...new Set([hexInput.value, ...recentColors])].slice(0, 8);
    await idbPut('board_palettes', { id: uuid(), name: name.trim(), colors });
    showToast(`Saved palette "${name.trim()}"`);
    closeBottomSheet();
  });

  wrap.addEventListener('click', (e) => {
    const sw = e.target.closest('button[data-pick-hex]');
    if (sw) {
      onSelect(sw.dataset.pickHex);
      closeBottomSheet();
    }
  });

  wrap.querySelector('#hsv-apply').addEventListener('click', () => {
    const val = hexInput.value.trim();
    if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
      onSelect(val.toUpperCase());
      closeBottomSheet();
    } else {
      showToast('Enter a valid 6-digit hex color');
    }
  });

  openBottomSheet('Color & Palettes', wrap);
}

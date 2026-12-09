/**
 * Veilnote SVG Charts (Progress Ring, GitHub-Style Heatmap, Weekly Bar Chart, Milestone Line-Art)
 */

import { addDaysStr } from '../modules/streaks.js';

export function progressRingSvg(pct, size = 56, stroke = 5) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.max(0, Math.min(100, pct)) / 100) * circ;
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="${stroke}" />
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--success)" stroke-width="${stroke}"
        stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${offset}"
        transform="rotate(-90 ${size / 2} ${size / 2})" style="transition:stroke-dashoffset 360ms var(--ease-out);" />
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" fill="var(--text)"
        font-family="var(--font-mono)" font-size="${Math.round(size * 0.24)}" font-weight="600">${pct}%</text>
    </svg>
  `;
}

export function heatmapSvg(habit, logs, todayStr) {
  const logMap = new Map((logs || []).filter((l) => l.habit_id === habit.id).map((l) => [l.log_date, l]));
  const target = Math.max(1, Number(habit.target_count || 1));
  const weeks = 12;
  const cell = 14;
  const gap = 3;
  const startStr = addDaysStr(todayStr, -(weeks * 7 - 1));

  let rects = '';
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < 7; d++) {
      const dateStr = addDaysStr(startStr, w * 7 + d);
      const l = logMap.get(dateStr);
      let fill = 'var(--surface-2)';
      if (l?.status === 'done') {
        const ratio = Math.min(1, (l.count || 0) / target);
        fill = ratio >= 1 ? 'var(--success)' : 'color-mix(in srgb, var(--success) 55%, var(--surface-2))';
      } else if (l?.status === 'frozen') {
        fill = 'var(--accent)';
      } else if (l?.status === 'skipped') {
        fill = 'var(--accent-warm)';
      }
      const x = w * (cell + gap);
      const y = d * (cell + gap);
      rects += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${fill}"><title>${dateStr}</title></rect>`;
    }
  }

  const width = weeks * (cell + gap) - gap;
  const height = 7 * (cell + gap) - gap;
  return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;max-width:${width}px;height:auto;" role="img" aria-label="12-week habit completion heatmap">${rects}</svg>`;
}

export function weeklyBarChartSvg(habit, logs, todayStr) {
  const logMap = new Map((logs || []).filter((l) => l.habit_id === habit.id).map((l) => [l.log_date, l]));
  const target = Math.max(1, Number(habit.target_count || 1));
  const bars = [];
  for (let i = 6; i >= 0; i--) {
    const dStr = addDaysStr(todayStr, -i);
    const l = logMap.get(dStr);
    const pct = l?.status === 'done' ? Math.min(1, (l.count || 0) / target) : 0;
    bars.push({ label: dStr.slice(8), pct });
  }

  const w = 238;
  const h = 86;
  const barW = 22;
  const gap = 12;

  const content = bars
    .map((b, idx) => {
      const x = idx * (barW + gap) + 6;
      const barH = Math.max(4, Math.round(b.pct * 56));
      const y = 62 - barH;
      const fill = b.pct >= 1 ? 'var(--success)' : b.pct > 0 ? 'var(--accent)' : 'var(--surface-2)';
      return `
        <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="4" fill="${fill}" />
        <text x="${x + barW / 2}" y="78" text-anchor="middle" fill="var(--text-muted)" font-family="var(--font-mono)" font-size="10">${b.label}</text>
      `;
    })
    .join('');

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;" role="img" aria-label="Last 7 days bar chart">${content}</svg>`;
}

export function milestoneLineArtSvg(days) {
  return `
    <svg width="72" height="72" viewBox="0 0 72 72" fill="none" stroke="var(--accent-warm)" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
      <circle cx="36" cy="36" r="24" stroke-dasharray="4 4"/>
      <path d="M36 6V14M36 58V66M6 36H14M58 36H66M14.8 14.8L20.5 20.5M51.5 51.5L57.2 57.2M57.2 14.8L51.5 20.5M20.5 51.5L14.8 57.2"/>
      <text x="36" y="38" text-anchor="middle" dominant-baseline="central" fill="var(--text)" stroke="none" font-family="var(--font-mono)" font-size="14" font-weight="700">${days}d</text>
    </svg>
  `;
}

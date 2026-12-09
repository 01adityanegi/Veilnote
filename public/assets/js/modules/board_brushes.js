/**
 * Veilnote Whiteboard Vector Brush Engine (All 11 Brushes + Stabilizer + Catmull-Rom + Scanline Flood Fill)
 */

export const BRUSH_TYPES = [
  { id: 'pen', label: 'Pen' },
  { id: 'fineliner', label: 'Fineliner' },
  { id: 'marker', label: 'Marker' },
  { id: 'highlighter', label: 'Highlighter' },
  { id: 'pencil', label: 'Pencil' },
  { id: 'calligraphy', label: 'Calligraphy' },
  { id: 'brushpen', label: 'Brush pen' },
  { id: 'watercolor', label: 'Watercolor' },
  { id: 'crayon', label: 'Crayon' },
  { id: 'spray', label: 'Spray' },
  { id: 'chalk', label: 'Chalk' },
];

export function stabilizePoints(points, level = 0) {
  if (!points || points.length < 3 || level <= 0) return points;
  const windowSize = Math.min(8, Math.max(1, Math.round(level / 15)));
  if (windowSize <= 1) return points;

  return points.map((pt, idx) => {
    if (idx === 0 || idx === points.length - 1) return pt;
    const start = Math.max(0, idx - windowSize);
    const end = Math.min(points.length - 1, idx + windowSize);
    let sx = 0, sy = 0, sp = 0, count = 0;
    for (let i = start; i <= end; i++) {
      sx += points[i].x;
      sy += points[i].y;
      sp += points[i].p ?? 0.5;
      count++;
    }
    return { ...pt, x: sx / count, y: sy / count, p: sp / count };
  });
}

export function catmullRomSpline(points, segmentsPerSpan = 4) {
  if (!points || points.length < 3) return points || [];
  const out = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    for (let s = 1; s <= segmentsPerSpan; s++) {
      const t = s / segmentsPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y = 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const p = (p1.p ?? 0.5) + ((p2.p ?? 0.5) - (p1.p ?? 0.5)) * t;
      out.push({ x, y, p });
    }
  }
  return out;
}

function seededRand(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function renderVectorStroke(ctx, stroke) {
  if (stroke.brush === 'fill') {
    floodFillCanvas(ctx, Math.round(stroke.x), Math.round(stroke.y), stroke.color || '#4F5BD5', stroke.tolerance ?? 32);
    return;
  }

  const pts = stroke.points || [];
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const baseAlpha = stroke.opacity ?? 1;
  const baseSize = stroke.size ?? 4;
  const color = stroke.color || '#111827';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  if (stroke.brush === 'eraser_pixel') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,1)';
  } else if (stroke.brush === 'highlighter') {
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = Math.min(0.4, baseAlpha * 0.4);
    ctx.lineCap = 'square';
  } else if (stroke.brush === 'marker') {
    ctx.globalAlpha = Math.min(0.88, baseAlpha * 0.88);
  } else if (stroke.brush === 'watercolor') {
    ctx.globalAlpha = Math.min(0.28, baseAlpha * 0.28);
  } else {
    ctx.globalAlpha = baseAlpha;
  }

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, Math.max(0.5, baseSize / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const smooth = catmullRomSpline(pts, 3);

  if (stroke.brush === 'spray') {
    const count = Math.max(6, Math.round(baseSize * 0.8));
    for (let i = 0; i < smooth.length; i += 2) {
      const pt = smooth[i];
      for (let k = 0; k < count; k++) {
        const ang = seededRand(i * 31 + k) * Math.PI * 2;
        const rad = seededRand(i * 37 + k + 7) * baseSize;
        ctx.fillRect(pt.x + Math.cos(ang) * rad, pt.y + Math.sin(ang) * rad, 1.5, 1.5);
      }
    }
    ctx.restore();
    return;
  }

  if (stroke.brush === 'pencil' || stroke.brush === 'crayon' || stroke.brush === 'chalk') {
    const grain = stroke.brush === 'pencil' ? 0.45 : stroke.brush === 'crayon' ? 0.65 : 0.55;
    ctx.globalAlpha = baseAlpha * grain;
    for (let i = 1; i < smooth.length; i++) {
      const prev = smooth[i - 1];
      const curr = smooth[i];
      ctx.lineWidth = Math.max(1, baseSize * (stroke.brush === 'pencil' ? 0.6 : 1));
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
      // Textured specks
      const specks = stroke.brush === 'chalk' ? 4 : 2;
      for (let k = 0; k < specks; k++) {
        const ox = (seededRand(i * 13 + k) - 0.5) * baseSize * 0.9;
        const oy = (seededRand(i * 19 + k) - 0.5) * baseSize * 0.9;
        ctx.fillRect(curr.x + ox, curr.y + oy, 1.8, 1.8);
      }
    }
    ctx.restore();
    return;
  }

  for (let i = 1; i < smooth.length; i++) {
    const prev = smooth[i - 1];
    const curr = smooth[i];
    let width = baseSize;
    if (stroke.brush === 'fineliner') {
      width = Math.min(4, Math.max(1, baseSize * 0.5));
    } else if (stroke.brush === 'pen') {
      width = baseSize * (0.55 + (curr.p ?? 0.5) * 0.9);
    } else if (stroke.brush === 'brushpen') {
      width = baseSize * (0.25 + (curr.p ?? 0.5) * 1.5);
    } else if (stroke.brush === 'calligraphy') {
      const ang = Math.atan2(curr.y - prev.y, curr.x - prev.x);
      width = baseSize * (0.35 + Math.abs(Math.sin(ang - Math.PI / 4)) * 0.95);
    } else if (stroke.brush === 'watercolor') {
      width = baseSize * 1.35;
    }

    ctx.lineWidth = Math.max(1, width);
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(curr.x, curr.y);
    ctx.stroke();
  }

  ctx.restore();
}

export function hitTestStroke(stroke, x, y, radius = 14) {
  if (stroke.brush === 'fill') return false;
  const pts = stroke.points || [];
  const rSq = (radius + (stroke.size || 4) / 2) ** 2;
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    if (dx * dx + dy * dy <= rSq) return true;
  }
  return false;
}

/**
 * Scanline Flood Fill on a Canvas 2D context.
 */
export function floodFillCanvas(ctx, startX, startY, fillHex, tolerance = 32) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  if (startX < 0 || startX >= w || startY < 0 || startY >= h) return;

  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const idx0 = (startY * w + startX) * 4;
  const sr = data[idx0], sg = data[idx0 + 1], sb = data[idx0 + 2], sa = data[idx0 + 3];

  const fr = parseInt(fillHex.slice(1, 3), 16);
  const fg = parseInt(fillHex.slice(3, 5), 16);
  const fb = parseInt(fillHex.slice(5, 7), 16);
  const fa = 255;

  if (Math.abs(sr - fr) < 4 && Math.abs(sg - fg) < 4 && Math.abs(sb - fb) < 4 && Math.abs(sa - fa) < 4) {
    return;
  }

  const matches = (idx) =>
    Math.abs(data[idx] - sr) <= tolerance &&
    Math.abs(data[idx + 1] - sg) <= tolerance &&
    Math.abs(data[idx + 2] - sb) <= tolerance &&
    Math.abs(data[idx + 3] - sa) <= tolerance;

  const visited = new Uint8Array(w * h);
  const stack = [[startX, startY]];

  while (stack.length > 0) {
    const [x, y] = stack.pop();
    let lx = x;
    while (lx >= 0 && !visited[y * w + lx] && matches((y * w + lx) * 4)) lx--;
    lx++;
    let spanAbove = false;
    let spanBelow = false;

    while (lx < w && !visited[y * w + lx] && matches((y * w + lx) * 4)) {
      const pIdx = y * w + lx;
      visited[pIdx] = 1;
      const dIdx = pIdx * 4;
      data[dIdx] = fr;
      data[dIdx + 1] = fg;
      data[dIdx + 2] = fb;
      data[dIdx + 3] = fa;

      if (y > 0) {
        const up = (y - 1) * w + lx;
        const mUp = !visited[up] && matches(up * 4);
        if (!spanAbove && mUp) { stack.push([lx, y - 1]); spanAbove = true; }
        else if (spanAbove && !mUp) spanAbove = false;
      }
      if (y < h - 1) {
        const dn = (y + 1) * w + lx;
        const mDn = !visited[dn] && matches(dn * 4);
        if (!spanBelow && mDn) { stack.push([lx, y + 1]); spanBelow = true; }
        else if (spanBelow && !mDn) spanBelow = false;
      }
      lx++;
    }
  }

  ctx.putImageData(img, 0, 0);
}

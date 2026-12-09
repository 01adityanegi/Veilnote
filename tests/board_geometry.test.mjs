import test from 'node:test';
import assert from 'node:assert/strict';
import { stabilizePoints, catmullRomSpline, hitTestStroke } from '../public/assets/js/modules/board_brushes.js';

test('stabilizePoints smooths noisy intermediate points while preserving endpoints', () => {
  const pts = [
    { x: 0, y: 0, p: 0.5 },
    { x: 10, y: 20, p: 0.5 },
    { x: 20, y: 0, p: 0.5 },
    { x: 30, y: 20, p: 0.5 },
    { x: 40, y: 0, p: 0.5 },
  ];
  const out = stabilizePoints(pts, 45);
  assert.deepEqual(out[0], pts[0]);
  assert.deepEqual(out[4], pts[4]);
  assert.ok(out[2].y > 0 && out[2].y < 20);
});

test('catmullRomSpline interpolates smooth intermediate points', () => {
  const pts = [
    { x: 0, y: 0, p: 0.5 },
    { x: 50, y: 50, p: 0.5 },
    { x: 100, y: 0, p: 0.5 },
  ];
  const out = catmullRomSpline(pts, 4);
  assert.ok(out.length > pts.length);
  assert.equal(out[0].x, 0);
  assert.equal(out[out.length - 1].x, 100);
});

test('hitTestStroke detects stroke eraser hits accurately', () => {
  const stroke = {
    brush: 'pen',
    size: 6,
    points: [{ x: 10, y: 10 }, { x: 40, y: 10 }],
  };
  assert.equal(hitTestStroke(stroke, 12, 12, 10), true);
  assert.equal(hitTestStroke(stroke, 200, 200, 10), false);
});

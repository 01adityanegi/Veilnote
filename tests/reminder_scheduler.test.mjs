import test from 'node:test';
import assert from 'node:assert/strict';

// Pure logic mirrors for Node test environment (no DOM)
function computeNextOccurrence(isoString, repeatRule) {
  if (!repeatRule || repeatRule === 'none') return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  if (repeatRule === 'daily') d.setUTCDate(d.getUTCDate() + 1);
  else if (repeatRule === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  else if (repeatRule === 'monthly') d.setUTCMonth(d.getUTCMonth() + 1);
  else return null;
  return d.toISOString();
}

function isWithinQuietHours(nowDate, quietStart, quietEnd) {
  const [sh, sm] = quietStart.split(':').map(Number);
  const [eh, em] = quietEnd.split(':').map(Number);
  const cur = nowDate.getHours() * 60 + nowDate.getMinutes();
  const s = sh * 60 + sm;
  const e = eh * 60 + em;
  if (s <= e) return cur >= s && cur <= e;
  return cur >= s || cur <= e;
}

test('computeNextOccurrence advances daily, weekly, monthly', () => {
  assert.equal(computeNextOccurrence('2026-12-09T09:00:00.000Z', 'none'), null);
  assert.equal(computeNextOccurrence('2026-12-09T09:00:00.000Z', 'daily'), '2026-12-10T09:00:00.000Z');
  assert.equal(computeNextOccurrence('2026-12-09T09:00:00.000Z', 'weekly'), '2026-12-16T09:00:00.000Z');
  assert.equal(computeNextOccurrence('2026-12-09T09:00:00.000Z', 'monthly'), '2027-01-09T09:00:00.000Z');
});

test('isWithinQuietHours handles overnight ranges', () => {
  const late = new Date(2026, 11, 9, 23, 15);
  const noon = new Date(2026, 11, 9, 12, 0);
  const early = new Date(2026, 11, 10, 6, 30);
  assert.equal(isWithinQuietHours(late, '22:00', '07:00'), true);
  assert.equal(isWithinQuietHours(early, '22:00', '07:00'), true);
  assert.equal(isWithinQuietHours(noon, '22:00', '07:00'), false);
});

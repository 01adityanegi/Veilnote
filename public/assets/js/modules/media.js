/**
 * Veilnote Curated Real Photos & App Background Media (Mountains, Cars, Programming + Custom Upload)
 */

import { getSetting, setSetting } from '../core/idb.js';

export const CURATED_COVERS = [
  { id: 'mountains-1', category: 'mountains', label: 'Alpine Golden Hour', url: '/assets/covers/mountains-1.jpg' },
  { id: 'cars-1', category: 'cars', label: 'Coastal Coupe', url: '/assets/covers/cars-1.jpg' },
  { id: 'programming-1', category: 'programming', label: 'Developer Desk', url: '/assets/covers/programming-1.jpg' },
];

export function getRandomCover(category = 'all') {
  const pool = category === 'all'
    ? CURATED_COVERS
    : CURATED_COVERS.filter((c) => c.category === category);
  const list = pool.length ? pool : CURATED_COVERS;
  return list[Math.floor(Math.random() * list.length)];
}

export function applyAppWallpaper(urlOrDataUrl) {
  if (urlOrDataUrl) {
    document.body.classList.add('has-wallpaper');
    document.body.style.backgroundImage = `url("${urlOrDataUrl}")`;
  } else {
    document.body.classList.remove('has-wallpaper');
    document.body.style.backgroundImage = '';
  }
}

export async function initAppWallpaper() {
  const saved = await getSetting('appWallpaper', '');
  applyAppWallpaper(saved);
}

export async function saveAppWallpaper(urlOrDataUrl) {
  await setSetting('appWallpaper', urlOrDataUrl || '');
  applyAppWallpaper(urlOrDataUrl || '');
}

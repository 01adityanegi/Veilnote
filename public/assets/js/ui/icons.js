/**
 * Lucide inline SVG sprite loader & helper
 */

export async function loadIconSprite() {
  const host = document.getElementById('sprite-host');
  if (!host || host.dataset.loaded === '1') return;
  try {
    const res = await fetch('/assets/icons/lucide-sprite.svg');
    if (res.ok) {
      host.innerHTML = await res.text();
      host.dataset.loaded = '1';
    }
  } catch {
    // Offline fallback handled by SW cache
  }
}

export function iconSvg(name, extraClass = '') {
  const cls = extraClass ? `icon ${extraClass}` : 'icon';
  return `<svg class="${cls}" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
}

/**
 * Spawns crisp 4px–6px Abeto/Noomo pixel sparkles outward from an anchor element
 * (e.g. Download PNG celebration burst). Automatically skips if reduced-motion.
 */
export function spawnPixelSparkles(anchorEl: HTMLElement | null, count = 16) {
  if (typeof window === 'undefined' || !anchorEl) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const rect = anchorEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  const tokens = ['--rf-sun', '--rf-sea', '--rf-forest', '--rf-orange', '--rf-cream'];
  const css = getComputedStyle(document.documentElement);

  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.position = 'fixed';
  layer.style.inset = '0';
  layer.style.pointerEvents = 'none';
  layer.style.zIndex = '70';
  document.body.appendChild(layer);

  for (let i = 0; i < count; i++) {
    const dot = document.createElement('span');
    const size = i % 2 === 0 ? 6 : 4;
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
    const dist = 42 + Math.random() * 68;
    const color = css.getPropertyValue(tokens[i % tokens.length]).trim() || 'currentColor';

    dot.style.position = 'fixed';
    dot.style.left = `${cx - size / 2}px`;
    dot.style.top = `${cy - size / 2}px`;
    dot.style.width = `${size}px`;
    dot.style.height = `${size}px`;
    dot.style.backgroundColor = color;
    dot.style.border = `1px solid ${css.getPropertyValue('--rf-ink').trim() || 'black'}`;
    dot.style.transition = 'transform 560ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 560ms ease-out';
    layer.appendChild(dot);

    requestAnimationFrame(() => {
      dot.style.transform = `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist - 14}px) scale(0.75)`;
      dot.style.opacity = '0';
    });
  }

  window.setTimeout(() => {
    layer.remove();
  }, 650);
}

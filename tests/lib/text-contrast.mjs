// For solid and translucent CSS backgrounds. Photographic or animated scenes
// need screenshot sampling instead (see sceneTextContrast in themes.mjs).
export function textContrast(selector) {
  // Composite the translucent cards and labels on their actual panel colors.
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const luminance = () => {
    const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, value => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const targets = document.querySelectorAll(selector);
  return [...targets].filter(el => el.getClientRects().length).map(el => {
    const layers = [];
    for (let node = el; node; node = node.parentElement) layers.unshift(getComputedStyle(node).backgroundColor);
    ctx.globalAlpha = 1;
    for (const color of layers) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
    }
    const bg = luminance();
    const style = getComputedStyle(el, el.matches('input') ? '::placeholder' : null);
    ctx.globalAlpha = Number(style.opacity);
    ctx.fillStyle = style.color;
    ctx.fillRect(0, 0, 1, 1);
    const fg = luminance();
    return { label: el.textContent || el.placeholder, ratio: (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05) };
  });
}

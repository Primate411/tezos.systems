import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// The other share suites stub html2canvas, so they cannot see it reject a color,
// crop the page, paint shadow bands or freeze a pseudo-element at its live size.
// These cases run the pinned library.
const CASES = [
  { name: 'Winter Valley desktop', theme: 'valley', season: 'winter', scale: 2, context: { viewport: { width: 1440, height: 1000 } }, card: true },
  {
    name: 'Clean mobile',
    theme: 'clean',
    scale: 1,
    context: {
      viewport: { width: 390, height: 844 },
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Mobile Safari/537.36',
      hasTouch: true
    }
  }
];

// Runs beneath the app's own wrapper: `before` sees the raw clone and `after`
// sees exactly what html2canvas is about to parse.
const CLONE_PROBE = `;(() => {
  const render = window.html2canvas;
  const modern = /(?<![\\w-])(?:color-mix|color|oklab|oklch|lab|lch)\\(/i;
  const inspect = (doc, root) => {
    const nodes = [root, ...root.querySelectorAll('*')];
    const style = (node) => doc.defaultView.getComputedStyle(node);
    return {
      height: root.scrollHeight,
      colors: nodes.map((node) => style(node).color),
      modernColors: nodes.filter((node) => modern.test(style(node).color + style(node).backgroundColor + style(node).backgroundImage)).length,
      shadows: nodes.filter((node) => style(node).boxShadow !== 'none').length,
      snowGaps: [...root.querySelectorAll('#live-head > html2canvaspseudoelement:last-child')].map((snow) => {
        const cap = snow.getBoundingClientRect();
        const panel = snow.parentElement.getBoundingClientRect();
        return [cap.left - panel.left, panel.right - cap.right].map(Math.round);
      })[0] || null,
      clippedText: [...root.querySelectorAll('.chamber-share-panel *')]
        .filter((node) => !node.childElementCount && node.clientWidth && style(node).overflowX !== 'visible' && node.scrollWidth > node.clientWidth)
        .map((node) => node.textContent.trim() + ' needs ' + node.scrollWidth + 'px, has ' + node.clientWidth + 'px')
    };
  };
  window.html2canvas = (element, options = {}) => render(element, {
    ...options,
    onclone: async (doc, root) => {
      // A colour caught part-way through a fade is not the one the image shows.
      // The app settles fades itself, so read both sides of it settled, with one
      // fade always running to prove it.
      const fading = root.querySelector('.stat-value, .live-head-row') || root.firstElementChild;
      const view = doc.defaultView;
      fading.style.transition = 'color 20s linear';
      fading.style.color = view.getComputedStyle(fading).color;
      void view.getComputedStyle(fading).color;
      fading.style.color = 'rgb(1, 200, 30)';
      const fades = doc.getAnimations().filter((animation) => animation instanceof view.CSSTransition);
      window.__captureFades = fades.length;
      fades.forEach((animation) => animation.finish());
      const before = inspect(doc, root);
      await options.onclone?.(doc, root);
      window.__captureClone = { before, after: inspect(doc, root) };
    }
  });
})();`;

// html2canvas's own bitmap handling, reported by Chromium on every real capture.
const LIBRARY_READBACK_NOTICE = /console warning: Canvas2D: Multiple readback operations using getImageData.*\/html2canvas@1\.4\.1\//;

function channels(color) {
  const parts = (color.match(/-?[\d.]+(?:e-?\d+)?/gi) || []).map(Number);
  const scale = color.startsWith('color(srgb') ? 255 : 1;
  return [...parts.slice(0, 3).map((part) => part * scale), parts[3] ?? 1];
}

export async function smokeSectionCapture(browser, baseUrl, {
  assert, attachIssueCollectors, ensureDropdownOpen, installFeatureMocks, log, waitForShareModal
}) {
  const library = await readFile(require.resolve('html2canvas/dist/html2canvas.min.js'), 'utf8');

  for (const { name, theme, season, scale, context: contextOptions, card } of CASES) {
    const label = `share actions section capture ${name}`;
    const issues = [];
    const context = await browser.newContext({ ...contextOptions, serviceWorkers: 'block' });
    await installFeatureMocks(context);
    await context.route('**/html2canvas@1.4.1/**', (route) => route.fulfill({
      contentType: 'application/javascript; charset=utf-8',
      body: library + CLONE_PROBE
    }));
    await context.addInitScript((themeName) => {
      localStorage.setItem('tezos-systems-theme', themeName);
      localStorage.setItem('tezos-systems-stats-visible', 'true');
      localStorage.setItem('tezos-systems-comparison-visible', 'true');
      localStorage.setItem('tezos-toured', '1');
      localStorage.setItem('tezos-welcomed', '1');
      localStorage.setItem('tezos-systems-my-tezos-dismissed', '1');
    }, theme);

    const page = await context.newPage();
    attachIssueCollectors(page, label, issues);
    const response = await page.goto(`${baseUrl}/?theme=${theme}${season ? `&season=${season}` : ''}`, { waitUntil: 'domcontentloaded' });
    assert(response?.ok(), `${label}: dashboard failed with HTTP ${response?.status()}`);
    await page.locator('#live-head-stack .live-head-row[data-health-level]').first().waitFor({ state: 'visible', timeout: 20000 });

    const readImage = () => page.locator('#share-modal .share-modal-preview img').evaluate(async (image) => {
      await image.decode();
      return { width: image.naturalWidth, height: image.naturalHeight };
    });

    await ensureDropdownOpen(page, '#settings-gear', '#settings-dropdown');
    await page.locator('#share-btn').click();
    await page.locator('#section-picker-modal').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('#section-capture-btn').click();
    await waitForShareModal(page, label, issues);

    const { before, after } = await page.evaluate(() => window.__captureClone);
    assert(await page.evaluate(() => window.__captureFades) > 0, `${label}: no fade was running, so the colour comparison cannot catch one`);
    assert(before.modernColors > 0, `${label}: the dashboard clone no longer exercises color-mix(), so this check proves nothing`);
    assert(after.modernColors === 0, `${label}: ${after.modernColors} elements still carry colors html2canvas cannot parse`);
    const drifted = before.colors.filter((color, index) => {
      const converted = channels(after.colors[index]);
      return channels(color).some((value, channel) => Math.abs(value - converted[channel]) > (channel === 3 ? 0.01 : 1));
    });
    assert(drifted.length === 0, `${label}: text colors changed in conversion: ${JSON.stringify(drifted.slice(0, 5))}`);
    assert(after.shadows === 0, `${label}: ${after.shadows} shadows would paint as solid bands around card content`);

    if (season === 'winter') {
      assert(after.snowGaps && Math.abs(after.snowGaps[0] - after.snowGaps[1]) <= 1,
        `${label}: snow must cap the whole Live Blocks panel, saw left/right gaps ${JSON.stringify(after.snowGaps)}`);
    }

    const image = await readImage();
    assert(image.width === 600 * scale, `${label}: expected a ${600 * scale}px image, saw ${JSON.stringify(image)}`);
    assert(Math.abs(image.height - after.height * scale) <= scale, `${label}: image height ${image.height} crops or pads the ${after.height}px page at ${scale}x`);
    await page.locator('#share-modal .share-modal-close').click();
    await page.locator('#share-modal').waitFor({ state: 'detached', timeout: 5000 });

    if (card) {
      await page.locator('#ecosystem-entry-card > .card-share-btn').evaluate((button) => button.click());
      await waitForShareModal(page, `${label} single card`, issues);
      const cardClone = await page.evaluate(() => window.__captureClone.after);
      assert(cardClone.modernColors === 0 && cardClone.shadows === 0, `${label}: single card clone kept unsupported styles: ${JSON.stringify({ modern: cardClone.modernColors, shadows: cardClone.shadows })}`);
      assert(cardClone.clippedText.length === 0, `${label}: single card cuts off text: ${cardClone.clippedText.join('; ')}`);
      const cardImage = await readImage();
      assert(cardImage.width === 1200 * scale && cardImage.height === 630 * scale, `${label}: single card should stay 1200x630 at ${scale}x, saw ${JSON.stringify(cardImage)}`);
    }

    await context.close();
    const unexpected = issues.filter((issue) => !LIBRARY_READBACK_NOTICE.test(issue));
    assert(unexpected.length === 0, `${label} browser issues:\n${unexpected.join('\n')}`);
    log(`ok - ${label}`);
  }
}

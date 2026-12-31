/**
 * Label contrast on the launcher cards and My Tezos reward cards, measured
 * against the backdrop the browser really paints. Clean is the one light theme:
 * a dark well written for the other themes turns grey there under dark ink.
 * Valley is the default theme, so the same labels are held to the same bar.
 */
import { openFolds } from './open-folds.mjs';
const CARDS = {
  '#capital-entry-card': '.capital-entry-kpi :is(span, strong, small), .capital-entry-price-copy, .capital-entry-price-copy strong, .capital-entry-value',
  '#lb-entry-card': '.lb-entry-switcher-head > :is(span, small), .lb-entry-switcher-empty, .lb-entry-switcher-name, .lb-entry-switcher-age, .lb-vote-badge',
  '#whale-watch-entry-card': '.stat-description, .whale-watch-entry-metrics :is(span, strong), .whale-watch-entry-rails span, .whale-watch-entry-value',
  '#metals-entry-card': '.metals-entry-value',
  '#minerals-entry-card': '.minerals-entry-value, .chamber-entry-freshness',
  '#uranium-entry-card': '.uranium-entry-value',
  '#network-pulse-entry-card': '.network-pulse-entry-cell-value, .network-pulse-entry-open',
  '#cycle-history-entry-card': '.feature-kicker',
  '#etherlink-governance-entry-card': '.etherlink-gov-entry-metric :is(span, strong)'
};
const REWARDS = '.rt-card-title, .rt-value, .rt-sub, .rt-accent, .rt-cal-title span';

async function readContrast(page, selector, labels) {
  const target = page.locator(selector);
  await target.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const texts = await target.evaluate((root, query) => {
    const origin = root.getBoundingClientRect();
    return [...root.querySelectorAll(query)].flatMap((node) => {
      const text = [...node.childNodes].find((child) => child.nodeType === Node.TEXT_NODE && child.textContent.trim());
      if (!text || node.closest('[data-text-pending]') || !node.checkVisibility({ visibilityProperty: true })) return [];
      const range = document.createRange();
      range.selectNodeContents(text);
      const box = range.getClientRects()[0];
      if (!box || box.width < 3) return [];
      let opacity = 1;
      for (let parent = node; parent && parent !== root; parent = parent.parentElement) opacity *= Number(getComputedStyle(parent).opacity);
      const style = getComputedStyle(node);
      return [{
        name: text.textContent.trim().slice(0, 32), color: style.webkitTextFillColor, opacity,
        needs: parseFloat(style.fontSize) >= 24 ? 3 : 4.5,
        box: [box.x - origin.x, box.y - origin.y, box.width, box.height]
      }];
    });
  }, labels);
  await target.evaluate((node) => node.classList.add('contrast-backdrop'));
  const picture = (await target.screenshot({ animations: 'disabled', scale: 'css' })).toString('base64');
  await target.evaluate((node) => node.classList.remove('contrast-backdrop'));
  return page.evaluate(async ({ picture, texts }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${picture}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const pixels = canvas.getContext('2d', { willReadFrequently: true });
    pixels.drawImage(image, 0, 0);
    const ink = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const luminance = (rgb) => rgb.map((value) => value / 255)
      .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
      .reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0);
    return texts.map(({ name, color, opacity, needs, box: [x, y, width, height] }) => {
      const { data } = pixels.getImageData(Math.max(0, x), Math.max(0, y), Math.max(1, width), Math.max(1, height));
      const behind = [0, 1, 2].map((channel) => {
        let total = 0;
        for (let index = channel; index < data.length; index += 4) total += data[index];
        return total / (data.length / 4);
      });
      ink.clearRect(0, 0, 1, 1);
      ink.fillStyle = color;
      ink.fillRect(0, 0, 1, 1);
      const [red, green, blue, alpha] = ink.getImageData(0, 0, 1, 1).data;
      const strength = (alpha / 255) * opacity;
      const front = [red, green, blue].map((value, index) => value * strength + behind[index] * (1 - strength));
      const [a, b] = [luminance(front), luminance(behind)];
      return { name, needs, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
    });
  }, { picture, texts });
}

export async function smokeCardContrast(browser, baseUrl, { address, assert, attachIssueCollectors, installFeatureMocks, log }) {
  const failures = [];
  const check = async (theme, width) => {
    const label = `card contrast ${theme} ${width}`;
    const issues = [];
    const context = await browser.newContext({ viewport: { width, height: width < 700 ? 844 : 1000 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    try {
      await installFeatureMocks(context);
      await context.addInitScript((values) => Object.entries(values).forEach(([key, value]) => localStorage.setItem(key, value)), {
        'tezos-systems-theme': theme, 'tezos-toured': '1', 'tezos-welcomed': '1',
        'tezos-systems-my-tezos-dismissed': '1', 'tezos-systems-my-baker-address': address
      });
      const page = await context.newPage();
      attachIssueCollectors(page, label, issues);
      await page.goto(`${baseUrl}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
      await page.addStyleTag({ content: '.contrast-backdrop * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; transition: none !important; }' });
      await page.locator('#live-head-stack .live-head-row[data-health-level]').first().waitFor({ state: 'visible', timeout: 20000 });
      await page.evaluate(() => document.querySelectorAll('.chamber-category-toggle[aria-expanded="false"]').forEach((toggle) => toggle.click()));
      const read = async (selector, labels, fewest) => {
        const texts = await readContrast(page, selector, labels);
        if (texts.length < fewest) failures.push(`${label}: ${selector} showed ${texts.length} labels, expected ${fewest} or more`);
        texts.filter((text) => text.ratio < text.needs).forEach((text) => failures.push(
          `${label}: ${selector} "${text.name}" reads at ${text.ratio.toFixed(2)}:1, needs ${text.needs}:1`
        ));
        return texts.length;
      };
      let total = 0;
      for (const [selector, labels] of Object.entries(CARDS)) {
        // Launchers load as they come into view, and pending text says nothing yet.
        await page.waitForFunction(([card, query]) => {
          const node = document.querySelector(card);
          node?.scrollIntoView({ block: 'center', behavior: 'instant' });
          return node && !node.matches('.chamber-entry-skeleton, [aria-busy="true"]')
            && node.querySelector(query) && !node.querySelector('[data-text-pending]');
        }, [selector, labels], { timeout: 30000, polling: 200 });
        total += await read(selector, labels, 1);
      }
      await page.waitForFunction(() => typeof window.tezosSystemsOpenMyTezos === 'function', null, { timeout: 15000 });
      await page.evaluate(() => window.tezosSystemsOpenMyTezos());
      await page.locator('#rt-lifetime-card').waitFor({ state: 'visible', timeout: 20000 });
      total += await read('#my-tezos-drawer .rt-grid', REWARDS, 9);
      await page.locator('#my-tezos-tab-baker-signal').click();
      await page.locator('#my-tezos-drawer .rt-calendar').waitFor({ state: 'attached' });
      await openFolds(page, '#my-tezos-drawer');
      total += await read('#my-tezos-drawer .rt-calendar', REWARDS, 1);
      if (issues.length) failures.push(`${label} browser issues: ${issues.join('; ')}`);
      log(`ok - ${label} (${total} labels measured)`);
    } catch (error) {
      failures.push(`${label}: ${error.message}`);
    } finally {
      await context.close();
    }
  };
  await Promise.all([['clean', 1440], ['clean', 390], ['valley', 1440], ['valley', 390]].map(([theme, width]) => check(theme, width)));
  assert(failures.length === 0, failures.join('\n'));
}

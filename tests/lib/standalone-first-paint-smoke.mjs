import assert from 'node:assert/strict';
import { FIRST_PAINT_ROOMS } from '../../scripts/lib/standalone-first-paint.mjs';
import { frames, heldPage, rooms } from './text-loading-smoke.mjs';

// Holds one script back, as a slow phone does, so the page's own markup is
// what a reader sees.
async function holdScript(page, pattern) {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(pattern, async route => { await gate; await route.fallback(); });
  return release;
}

const readWindow = page => page.evaluate(() => {
  const overlay = document.querySelector('.chamber-overlay.active');
  const box = node => { const r = node?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height].map(Math.round) : null; };
  const seen = node => Boolean(node?.getClientRects().length);
  const at = (x, y) => document.elementFromPoint(x, y);
  return {
    count: document.querySelectorAll('.chamber-overlay.active').length,
    firstPaint: Boolean(overlay?.hasAttribute('data-chamber-first-paint')),
    dialog: box(overlay?.querySelector('.chamber-content')),
    close: box(overlay?.querySelector('.chamber-close')),
    frames: [...(overlay?.querySelectorAll('.chamber-frame') || [])].filter(seen).length,
    pending: [...(overlay?.querySelectorAll('.chamber-first-paint [data-text-pending], .chamber-frame [data-text-pending]') || [])].filter(seen).length,
    covers: [at(innerWidth / 2, 120), at(innerWidth / 2, innerHeight / 2)].every(node => overlay?.contains(node)),
    animations: overlay ? overlay.getAnimations({ subtree: true }).filter(({ animationName }) => /entry|SlideIn|fade/i.test(animationName || '')).length : 0,
    overflow: document.documentElement.scrollWidth - innerWidth
  };
});

/** A direct room link shows that room's window at once; the real one lands on it. */
export async function assertRoomFirstPaint(browser, baseUrl, support, route, width) {
  const held = await heldPage(browser, baseUrl, support.installFeatureMocks, { width, theme: 'valley' });
  const { page } = held, label = `${route} page ${width}px`;
  const release = await holdScript(page, '**/js/core/standalone-chamber.js*');
  try {
    await page.goto(`${baseUrl}/${route}/`, { waitUntil: 'commit' });
    await page.locator('[data-chamber-first-paint] .chamber-close').waitFor();
    await page.waitForFunction(() => document.body.dataset.theme && document.styleSheets.length > 3);
    await frames(page);
    const before = await readWindow(page);
    assert.ok(before.firstPaint && before.covers, `${label}: the opening message shows instead of the room ${JSON.stringify(before)}`);
    assert.equal(before.frames, 1, `${label}: one layout must fit this screen`);
    assert.ok(before.pending >= (route === 'chamber' ? 2 : 10), `${label}: only ${before.pending} placeholder lines`);
    release();
    await page.locator(`#${rooms[route].overlayId}.active .chamber-close`).waitFor();
    await frames(page);
    const after = await readWindow(page);
    assert.equal(after.count, 1, `${label}: the placeholder stayed behind the room`);
    assert.deepEqual(after.dialog, before.dialog, `${label}: the window moved as the room opened`);
    assert.deepEqual(after.close, before.close, `${label}: the close button moved as the room opened`);
    assert.equal(after.animations, 0, `${label}: the room replayed its entrance over its own placeholder`);
    assert.ok(before.overflow <= 0 && after.overflow <= 0, `${label}: wider than the screen`);
  } finally { release(); held.release(); await held.context.close(); }
}

/** Explore Tezos ships finished: nothing moves when its code arrives. */
export async function assertExploreFirstPaint(browser, baseUrl, support, width) {
  const held = await heldPage(browser, baseUrl, support.installFeatureMocks, { width, theme: 'valley' });
  const { page } = held, label = `Explore Tezos page ${width}px`;
  const release = await holdScript(page, '**/js/core/standalone-chamber.js*');
  const read = () => page.evaluate(() => Object.fromEntries(['.standalone-directory-nav', '#chambers-section .section-title', '.directory-search input', '#chambers-grid > .chamber-category'].map(selector => {
    const r = document.querySelector(selector).getBoundingClientRect();
    return [selector, [r.left, r.top, r.width].map(Math.round)];
  })));
  try {
    held.release();
    await page.goto(`${baseUrl}/chambers/`, { waitUntil: 'commit' });
    await page.locator('#chambers-grid > .chamber-category').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await frames(page);
    const before = await read();
    assert.ok(before['#chambers-section .section-title'][1] < 400, `${label}: the directory starts below an opening message ${JSON.stringify(before)}`);
    assert.ok(await page.evaluate(() => document.getElementById('standalone-chamber-status').getBoundingClientRect().width <= 1), `${label}: the opening message takes room`);
    release();
    await page.waitForFunction(() => document.documentElement.dataset.chamberReady === 'chambers', null, { timeout: 30000 });
    await frames(page);
    const moved = Object.entries(await read()).filter(([key, now]) => now.some((value, index) => Math.abs(value - before[key][index]) > 2)).map(([key, now]) => `${key} ${before[key]} > ${now}`);
    assert.deepEqual(moved, [], `${label}: moved when its code arrived`);
  } finally { release(); held.release(); await held.context.close(); }
}

/** My Tezos paints its own drawer at once, on the half this browser will use. */
export async function assertMyTezosFirstPaint(browser, baseUrl, support, width, address) {
  const held = await heldPage(browser, baseUrl, support.installFeatureMocks, { width, theme: 'valley', address });
  const { page } = held, label = `My Tezos page ${width}px ${address ? 'with a saved account' : 'for a new reader'}`;
  const release = await holdScript(page, '**/js/core/standalone-chamber.js*');
  const parts = ['#my-tezos-drawer', '.drawer-header', '#my-tezos-tabs', '.drawer-body', ...(address
    ? ['#my-tezos-wallet-scope-bar', '.my-tezos-balance-hero', '#my-tezos-overview-transactions'] : ['#drawer-address-input', '#drawer-wallet-connect-btn'])];
  const read = () => page.evaluate(parts => {
    const box = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return [r.left, r.top, r.width].map(Math.round); };
    return { ...Object.fromEntries(parts.map(selector => [selector, box(selector)])), exit: box([...document.querySelectorAll('.my-tezos-first-exit, #drawer-close')].filter(node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible').map(node => node.id ? '#drawer-close' : '.my-tezos-first-exit')[0]) };
  }, parts);
  try {
    await page.goto(`${baseUrl}/my/`, { waitUntil: 'commit' });
    await page.waitForFunction(() => document.getElementById('my-tezos-css')?.sheet && document.body.dataset.theme && document.getElementById('drawer-close'));
    await page.evaluate(() => document.fonts.ready);
    await frames(page);
    assert.ok(await page.evaluate(() => [120, innerHeight / 2].every(y => document.elementFromPoint(innerWidth / 2, y)?.closest('#my-tezos-drawer, .drawer-scrim') || document.querySelector('#my-tezos-drawer').getBoundingClientRect().left < innerWidth / 2)), `${label}: the opening message shows instead of the drawer`);
    const before = await read();
    if (address) assert.ok(await page.locator('#drawer-connected [data-text-pending]').count() >= 9, `${label}: the account opens without placeholders`);
    release();
    await page.locator('#my-tezos-drawer.open').waitFor();
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-my-tezos-first-paint'));
    await frames(page);
    const after = await read();
    const moved = Object.keys(before).filter(key => before[key].some((value, index) => Math.abs(value - after[key][index]) > 1)).map(key => `${key} ${before[key]} > ${after[key]}`);
    assert.deepEqual(moved, [], `${label}: moved as the drawer opened`);
    assert.equal(await page.locator('.my-tezos-first-exit').count(), 0, `${label}: the early exit link stayed`);
  } finally { release(); held.release(); await held.context.close(); }
}

/** Cards that repaint while their room is open still get the focus back. */
export async function assertLauncherFocusReturns(browser, baseUrl, support, ids) {
  const held = await heldPage(browser, baseUrl, support.installFeatureMocks, { width: 1440, theme: 'valley', reducedMotion: true });
  const { page } = held;
  try {
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.documentElement.dataset.dashboardReady === 'true', null, { timeout: 30000 });
    for (const [index, id] of ids.entries()) {
      // A card is replaced as its feature arrives, so find it afresh each time.
      await page.evaluate(id => {
        const topic = document.getElementById(id).closest('.chamber-category').querySelector('.chamber-category-toggle');
        if (topic.getAttribute('aria-expanded') !== 'true') topic.click();
        document.getElementById(id).scrollIntoView({ block: 'center' });
      }, id);
      const open = page.locator(`#${id}:not([data-chamber-skeleton]) .chamber-expand-cue`);
      await open.waitFor();
      // A closed room holds the focus for its card until the reader presses something.
      await page.keyboard.press('Shift');
      await open.focus();
      if (!index) held.release();
      // Its data may still be on the way; the Open button keeps the focus through it.
      await page.waitForFunction(id => !document.querySelector(`#${id} [data-text-pending="true"]`), id);
      const holder = await open.evaluate(node => node === document.activeElement ? '' : `${document.activeElement.tagName} ${document.activeElement.closest('[id]')?.id || ''}`);
      assert.equal(holder, '', `${id}: the focus was lost when the card's data arrived`);
      await page.keyboard.press('Enter');
      await page.locator('.chamber-overlay.active .chamber-close').waitFor();
      await page.waitForFunction(() => !document.querySelector('.chamber-overlay.active .chamber-frame'), null, { timeout: 20000 });
      // What a late preview read does to the card behind the room.
      await page.evaluate(id => {
        const old = document.querySelector(`#${id} .chamber-expand-cue`);
        const footer = old.parentElement;
        old.remove();
        window.syncChamberEntryFooters?.(document.getElementById(id));
        if (!footer.querySelector('.chamber-expand-cue')) footer.append(old.cloneNode(true));
      }, id);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.chamber-overlay.active'));
      await page.waitForFunction(id => document.activeElement?.matches(`#${id} .chamber-expand-cue`), id, { timeout: 3000 })
        .catch(async () => { throw new Error(`${id}: closing its room left the focus on ${await page.evaluate(() => document.activeElement?.tagName)}`); });
    }
  } finally { await held.context.close(); }
}

export const FIRST_PAINT_ROUTES = Object.keys(FIRST_PAINT_ROOMS);

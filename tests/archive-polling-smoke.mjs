import assert from 'node:assert/strict';
import { installChamberClock } from './lib/chamber-clock.mjs';
import { waitForSettledAnimations } from './lib/smoke-animation-ready.mjs';

const poll = (page, ms) => page.evaluate(delay => window.__pollChamber(delay), ms);

async function rememberReader(page, selector) {
  await page.evaluate(async selector => {
    await document.fonts.ready;
    const input = document.querySelector(selector);
    const room = input.closest('.chamber-content');
    const scroll = room.querySelector('.chamber-room-scroll') || room;
    scroll.scrollTop = 126;
    input.focus({ preventScroll: true });
    input.setSelectionRange(0, 2);
    window.reading = { input, room, scroll, selector, top: scroll.scrollTop, y: scrollY, url: location.href };
  }, selector);
}

async function assertReader(page) {
  const preserved = await page.evaluate(async () => {
    const { input, room, scroll, selector, top, y, url } = window.reading;
    const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const delta = { nested: scroll.scrollTop - top, page: scrollY - y, sameUrl: location.href === url,
      focused: document.activeElement === input, retained: document.querySelector(selector) === input,
      selection: [input.selectionStart, input.selectionEnd] };
    scroll.scrollTop += 23;
    const after = scroll.scrollTop;
    await frames();
    const style = getComputedStyle(room.querySelector('.chamber-header'));
    return { ...delta, scrolled: top > 0 && after > top && scroll.scrollTop === after, visible: style.opacity === '1' && style.transform === 'none' };
  });
  assert.deepEqual(preserved, { nested: 0, page: 0, sameUrl: true, focused: true, retained: true, selection: [0, 2], scrolled: true, visible: true });
}

async function checkRecognition(page, baseUrl) {
  let generation = 0, reads = 0, archiveReads = 0, broken = false;
  await page.route('**/data/tezoscrp-*.json*', async route => {
    const data = await (await route.fetch()).json();
    const summary = route.request().url().includes('-summary');
    if (summary) reads++;
    else archiveReads++;
    if (summary || !broken) data.generated_at = new Date(Date.parse(data.generated_at) + generation * 60_000).toISOString();
    if (!summary && generation) data.people_summary[0].display_name = 'Quiet archive test';
    await route.fulfill({ json: data });
  });
  await page.goto(baseUrl + '/tezoscrp/', { waitUntil: 'domcontentloaded' });
  const input = page.locator('#tezoscrp-hall-search');
  await page.locator('[data-tezoscrp-person]').first().waitFor();
  assert.equal(await poll(page, 3600_000), 1);
  assert.equal(archiveReads, 1, 'unchanged summary must not reload award rows');
  await input.fill('te');
  await rememberReader(page, '#tezoscrp-hall-search');
  generation++;
  broken = true;
  await poll(page, 3600_000);
  assert.equal(await page.locator('#tezoscrp-status').textContent(), 'Update delayed');
  assert(await page.locator('[data-tezoscrp-person]').count() > 0);
  broken = false;
  await poll(page, 3600_000);
  assert.match(await page.locator('#tezoscrp-status').textContent(), /^Through [A-Z][a-z]{2} \d{4}$/);
  await assertReader(page);
  await input.fill('Quiet archive test');
  await page.locator('[data-tezoscrp-person]').first().click();
  await page.locator('#tezoscrp-person-detail .chamber-row').first().waitFor();
  assert.equal(await page.locator('#tezoscrp-tab-hall').getAttribute('aria-selected'), 'true');
  const before = reads;
  await page.evaluate(() => window.__setChamberVisible(false));
  assert.equal(await poll(page, 3600_000), 0);
  assert.equal(reads, before);
  const catchUp = page.waitForResponse('**/data/tezoscrp-summary.json*');
  await page.evaluate(() => window.__setChamberVisible(true));
  await catchUp;
  assert.equal(reads, before + 1);
}

async function checkAnthology(page, baseUrl) {
  let generation = 0;
  await page.route('**/data/protocol-data.json*', async route => {
    const data = await (await route.fetch()).json();
    const chapter = data.protocols.find(item => item.name === 'Ushuaia');
    if (generation) chapter.history.title = 'Ushuaia revised chapter';
    await route.fulfill({ json: data });
  });
  await page.goto(baseUrl + '/anthology/', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-anthology-filter="scaling"]').click();
  await page.locator('#protocol-anthology-search').fill('Us');
  const chapter = page.locator('.protocol-anthology-list [data-protocol-open="Ushuaia"]');
  await chapter.waitFor();
  await rememberReader(page, '#protocol-anthology-search');
  generation++;
  assert.equal(await poll(page, 1800_000), 1);
  assert.match(await chapter.innerText(), /revised chapter/i);
  assert.equal(await page.locator('[data-anthology-filter="scaling"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.protocol-anthology-list [data-protocol-open="Athens"]').isVisible(), false);
  await assertReader(page);
}

async function checkHead(page, baseUrl, width) {
  let level = 44_000_111, catalogs = 0, heads = 0, stats = 0, invalid = false;
  page.on('request', request => {
    if (request.url().includes('api.llama.fi/protocols')) catalogs++;
    if (request.url().endsWith('explorer.etherlink.com/api/v2/stats')) stats++;
  });
  await page.route('https://node.mainnet.etherlink.com/**', route => {
    if (!route.request().postData()?.includes('eth_blockNumber')) return route.fallback();
    heads++;
    return route.fulfill({ json: { jsonrpc: '2.0', id: 1, result: invalid ? '0x12bad!' : '0x' + level.toString(16) } });
  });
  await page.goto(baseUrl + '/tezosx/', { waitUntil: 'domcontentloaded' });
  const value = page.locator('[data-chamber-arrival-key="tezosx-Head"]');
  await value.waitFor();
  assert.equal(await value.textContent(), '44,000,111');
  await page.evaluate(() => document.fonts.ready);
  await waitForSettledAnimations(page, '.tezlink-content');
  await value.scrollIntoViewIfNeeded();
  await value.evaluate(node => {
    const reader = node.closest('.chamber-room-scroll');
    // The block number sits in the name line, so a short scroll keeps it in view.
    reader.scrollTop = Math.min(12, reader.scrollHeight - reader.clientHeight);
    window.headReading = { node, rect: node.getBoundingClientRect(), reader, top: reader.scrollTop };
  });
  level += 1;
  assert.equal(await poll(page, 15_000), 1);
  assert.equal(heads, 2);
  assert.equal(catalogs, 1, 'a 15s tape read must not pull the DeFi catalog');
  const proof = await value.evaluate(async node => {
    const { node: original, rect, reader, top } = window.headReading;
    const settle = node.getAnimations().find(item => item.id === 'chamber-value-settle');
    const frames = [];
    if (settle) {
      settle.pause();
      for (const progress of [.1, .5, .9]) {
        settle.currentTime = progress * settle.effect.getTiming().duration;
        const style = getComputedStyle(node);
        frames.push([style.textShadow, node.textContent, style.opacity, style.transform]);
      }
      settle.finish();
      await settle.finished;
    }
    return { frames, same: node === original && reader.scrollTop === top && top > 0,
      shift: Math.abs(node.getBoundingClientRect().left - rect.left) + Math.abs(node.getBoundingClientRect().top - rect.top) };
  });
  assert(proof.same && proof.shift < 1, JSON.stringify(proof));
  if (width > 500) {
    assert.equal(new Set(proof.frames.map(frame => frame[0])).size, 3, 'ink eases over time');
    assert(proof.frames.every(([, text, opacity, transform]) => text === '44,000,112' && opacity === '1' && transform === 'none'));
  } else assert.equal(proof.frames.length, 0, 'reduced motion is immediate');
  await poll(page, 15_000);
  assert.equal(await value.evaluate(node => node.getAnimations().some(item => item.id === 'chamber-value-settle')), false, 'no replay');
  assert.equal(await value.textContent(), '44,000,112');
  invalid = true;
  await poll(page, 15_000);
  assert.equal(await value.textContent(), '44,000,112', 'invalid head must retain the last reading');
  assert.match(await page.locator('#tezlink-refresh-state').innerText(), /delayed/i);
  invalid = false;
  level++;
  assert.equal(stats, 1);
  await page.evaluate(() => {
    const start = Date.now();
    Date.now = () => start + 61_000;
  });
  await poll(page, 15_000);
  assert.equal(await value.textContent(), '44,000,113');
  assert.equal(stats, 2);
  assert.equal(catalogs, 1);
  await page.evaluate(() => {
    const start = Date.now();
    Date.now = () => start + 15 * 60_000;
  });
  await poll(page, 15_000);
  assert.equal(catalogs, 2);
  assert.equal(stats, 3);
}

async function checkDirectory(page, baseUrl) {
  let summaries = 0, full = 0;
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path === '/data/capital-entry-summary.json') summaries++;
    if (path === '/data/capital-snapshot.json') full++;
  });
  await page.goto(baseUrl + '/chambers/', { waitUntil: 'domcontentloaded' });
  // /chambers/ ships its topic shell as static HTML; a click before the
  // directory boot wires it is dropped and leaves the card collapsed.
  await page.locator('[data-chamber-category="capital"] .chamber-category-toggle[data-chamber-category-wired="1"]').click();
  const card = page.locator('#capital-entry-card');
  await card.waitFor({ state: 'visible' });
  await card.dispatchEvent('pointerenter');
  await card.locator('.capital-entry-price-line').waitFor({ state: 'attached' });
  await card.evaluate(async node => {
    await document.fonts.ready;
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
    const input = document.querySelector('.directory-search input');
    input.focus({ preventScroll: true });
    window.preview = { node, input, y: scrollY };
  });
  const before = summaries;
  await poll(page, 300_000);
  assert.equal(summaries, before + 1, 'visible directory preview revalidates its compact summary');
  assert(await card.evaluate(node => node === window.preview.node && document.activeElement === window.preview.input
    && scrollY === window.preview.y && scrollY > 0), 'directory retained its card, focus and position');
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  assert(await card.evaluate(node => node.getBoundingClientRect().bottom <= 0), 'scroll completely past the card');
  await poll(page, 300_000);
  assert.equal(summaries, before + 1, 'offscreen summary did not poll');
  assert.equal(full, 0, 'directory did not fetch the full room');
}

export async function smokeArchivePolling(browser, baseUrl, { installFeatureMocks }) {
  for (const width of [1366, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block',
      reducedMotion: width > 500 ? 'no-preference' : 'reduce' });
    try {
      await installFeatureMocks(context);
      await installChamberClock(context);
      await context.addInitScript(width => {
        localStorage.setItem('tezos-systems-theme', width > 500 ? 'aurora' : 'clean');
        localStorage.setItem('tezos-toured', '1');
        localStorage.setItem('tezos-welcomed', '1');
      }, width);
      const errors = [];
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await checkHead(page, baseUrl, width);
      await checkRecognition(page, baseUrl);
      await checkAnthology(page, baseUrl);
      await checkDirectory(page, baseUrl);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
}

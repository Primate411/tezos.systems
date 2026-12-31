import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { governanceStage } from '../../js/core/governance-stage.mjs';
import { installProposalWindow } from './l1-proposals-smoke.mjs';
import { assertExploreFirstPaint, assertLauncherFocusReturns, assertMyTezosFirstPaint, assertRoomFirstPaint, FIRST_PAINT_ROUTES } from './standalone-first-paint-smoke.mjs';
import { frames, heldPage, rooms, settled } from './text-loading-smoke.mjs';

// A room must open in the shape it will finish in: the title already at its
// place, the first screen already filled, and nothing that later pushes it down.
// Fixture amounts differ from live ones, so this never compares exact heights
// further down the page.
const readRoom = (page, room) => page.evaluate(({ overlayId, dialogSelector }) => {
  const overlay = document.getElementById(overlayId);
  const dialog = dialogSelector === ':scope' ? overlay : overlay.querySelector(dialogSelector);
  const base = dialog.getBoundingClientRect();
  const frame = overlay.querySelector('.chamber-frame');
  const title = [...overlay.querySelectorAll('.chamber-title')].find(node => node.getClientRects().length);
  const head = title?.getBoundingClientRect();
  return {
    framed: Boolean(frame),
    boxes: frame ? frame.querySelectorAll('.chamber-frame-panel, .chamber-frame-media').length : 0,
    text: overlay.querySelectorAll('[data-text-pending]').length,
    height: Math.max(...[dialog, ...dialog.querySelectorAll('*')].filter(node => node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY)).map(node => node.scrollHeight), dialog.scrollHeight),
    dialog: [base.left, base.top, base.width].map(Math.round),
    top: head ? Math.round(head.top - base.top) : null,
    left: head ? Math.round(head.left - base.left) : null,
    trail: [...overlay.querySelectorAll('.lb-system-strip')].filter(node => node.getClientRects().length).slice(0, 1).map(node => {
      const crumbs = [...node.children].filter(crumb => crumb.getClientRects().length);
      return { crumbs: crumbs.length, height: node.offsetHeight };
    })[0] || null,
    // Words already readable in the header, leaving out held bars.
    words: [...overlay.querySelectorAll('.lb-system-strip > *, .proposal-name')].filter(node => node.getClientRects().length && !node.matches('[data-text-pending]') && !node.querySelector('[data-text-pending]')).map(node => node.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean),
    titleText: title?.textContent.trim() || '',
    // Rendered size, so an inherited or computed one counts too. Scaled drawings do not.
    small: [...new Set([...dialog.querySelectorAll('*')].filter(node => !node.closest('svg') && [...node.childNodes].some(child => child.nodeType === 3 && child.data.trim()) && node.getClientRects().length && parseFloat(getComputedStyle(node).fontSize) > 0 && parseFloat(getComputedStyle(node).fontSize) < 9.99).map(node => `${node.className || node.tagName} "${node.textContent.trim().slice(0, 24)}"`))].slice(0, 6),
    cut: [...dialog.querySelectorAll('.ledger-flow-stats :is(span, strong), .minerals-symbol span')].filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.textContent.trim()),
    overflow: document.documentElement.scrollWidth - innerWidth
  };
}, room);

const stable = value => Array.isArray(value) ? value.map(stable)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;

// A snapshot whose sources are all current except the `count` longest names, so
// the header state never depends on which source answered the last refresh. The
// room checks both files' hashes, so the pair is signed again together.
async function withDegradedSources(route, count) {
  const read = async name => JSON.parse(await readFile(new URL(`../../data/${route}-${name}.json`, import.meta.url), 'utf8'));
  const sha = text => createHash('sha256').update(text).digest('hex');
  const sign = ({ contentHash, ...content }) => ({ ...content, contentHash: sha(JSON.stringify(stable(content))) });
  const [snapshot, summary] = await Promise.all([read('snapshot'), read('entry-summary')]);
  const sources = Object.values(snapshot.sources).filter(source => source.status !== 'retired');
  sources.sort((a, b) => (b.label || '').length - (a.label || '').length).forEach((source, index) => { source.status = index < count ? 'stale' : 'ok'; });
  const signed = sign(snapshot), body = JSON.stringify(signed);
  return { snapshot: body, 'entry-summary': JSON.stringify(sign({ ...summary, source: { ...summary.source, contentHash: signed.contentHash, fileSha256: sha(body) } })) };
}

async function measureChamberGeometry(browser, baseUrl, support, route, width, degraded = null) {
  const held = await heldPage(browser, baseUrl, support.installFeatureMocks, { width, reducedMotion: true });
  const { page } = held;
  try {
    const room = rooms[route];
    // The fixtures describe a ballot period; a returning reader already knows it.
    if (route === 'chamber') await page.addInitScript(() => localStorage.setItem('tezos-systems-l1-stage', JSON.stringify({ index: 9999, kind: 'exploration', endTime: '2100-01-01T00:00:00Z', proposals: 0 })));
    if (degraded !== null) {
      for (const [name, body] of Object.entries(await withDegradedSources(route, degraded))) {
        await page.route(`**/data/${route}-${name}.json*`, async request => { await held.opened; return request.fulfill({ contentType: 'application/json', body }); });
      }
    }
    await page.goto(`${baseUrl}/${route}/`, { waitUntil: 'domcontentloaded' });
    await page.locator(`#${room.overlayId} [data-text-pending]`).first().waitFor({ state: 'attached' });
    await page.evaluate(() => document.fonts.ready);
    await frames(page);
    const before = await readRoom(page, room);
    if (support.artifactsDir && degraded === null) {
      await mkdir(support.artifactsDir, { recursive: true });
      await page.screenshot({ path: path.join(support.artifactsDir, `geometry-${route}-${width}-loading.png`) });
    }
    held.release();
    await page.waitForFunction(id => !document.querySelector(`#${id} .chamber-frame`), room.overlayId, { timeout: 30000 });
    await settled(page, `#${room.overlayId}`);
    await frames(page);
    return { before, after: await readRoom(page, room), freshness: degraded === null ? '' : await page.locator(`#${route}-freshness`).innerText() };
  } finally { held.release(); await held.context.close(); }
}
// Rooms whose own markup is the placeholder: they fill in place without a frame.
const SELF_FRAMED = new Set(['history']);
// Personal and directory pages, and the retired ctez archive, are not rooms with
// a measured plan; the text-loading suites cover their pending states.
const NOT_ROOMS = new Set(['my', 'ctez', 'chambers']);

function assertSteady({ before, after }, route, width) {
  const label = `${route} ${width}px`;
  if (!SELF_FRAMED.has(route)) assert.ok(before.framed, `${label}: the room must open on its measured frame`);
  assert.ok(before.text >= 5, `${label}: only ${before.text} pending lines while loading`);
  assert.deepEqual(before.dialog, after.dialog, `${label}: the room itself moved or resized when data arrived`);
  if (before.trail && after.trail) assert.ok(Math.abs(before.trail.height - after.trail.height) <= 2, `${label}: the breadcrumb went from ${before.trail.height}px to ${after.trail.height}px`);
  assert.deepEqual(before.words.filter(word => !after.words.includes(word)), [], `${label}: the placeholder header quoted words the finished room replaced`);
  assert.equal(before.titleText, after.titleText, `${label}: the title changed when data arrived`);
  assert.ok(Math.abs(after.top - before.top) <= 2, `${label}: the title moved ${after.top - before.top}px when data arrived`);
  // Chips share the title's centred row on a desktop, so their width must not change.
  if (width > 759 && route !== 'chamber') assert.ok(Math.abs(after.left - before.left) <= 8, `${label}: the title moved ${after.left - before.left}px sideways when data arrived`);
  const screen = Math.min(after.height, 1000);
  assert.ok(before.height >= screen * .95, `${label}: the loading room fills ${before.height}px of a ${screen}px first screen`);
  assert.deepEqual([...before.small, ...after.small], [], `${label}: text below 10px`);
  assert.deepEqual(after.cut, [], `${label}: figures or names are cut short`);
  for (const [stage, state] of [['loading', before], ['finished', after]]) assert.ok(state.overflow <= 0, `${label}: ${stage} room is ${state.overflow}px too wide`);
}

// A link to one view must not open in the shape of another.
const LINKED_VIEWS = ['capital/?view=markets', 'minerals/?view=supply', 'metals/?view=vnxau', 'uranium/?view=onchain', 'maxis/?view=season', 'tezoscrp/?view=categories', 'leaderboard/?view=signals', 'funding/?view=campaigns', 'whales/?view=dormant'];

async function assertLinkedView(browser, baseUrl, support, link) {
  const held = await heldPage(browser, baseUrl, support.installFeatureMocks, { width: 390, reducedMotion: true });
  const [route, view] = link.split('/?view='), { page } = held;
  try {
    await page.goto(`${baseUrl}/${link}`, { waitUntil: 'domcontentloaded' });
    await page.locator(`[data-chamber-frame="${route}-${view}"] .chamber-frame-panel`).first().waitFor({ timeout: 15000 })
      .catch(async error => { throw new Error(`${link}: opened as "${await page.locator('[data-chamber-frame]').first().getAttribute('data-chamber-frame').catch(() => 'no frame')}"`, { cause: error }); });
    held.release();
    await page.waitForFunction(id => !document.querySelector(`#${id} .chamber-frame`), rooms[route].overlayId, { timeout: 30000 });
  } finally { held.release(); await held.context.close(); }
}

// The guides are plain pages: their figures and table arrive into held places.
async function assertSteadyGuide(browser, baseUrl, support, guide, width) {
  const held = await heldPage(browser, baseUrl, support.installFeatureMocks, { width });
  const { page } = held, label = `${guide} guide ${width}px`;
  await page.route(/\/delegates\?active=true/, async route => {
    await held.opened;
    return route.fulfill({ json: Array.from({ length: 12 }, (_, index) => ({ address: `tz1${String(index).repeat(33).slice(0, 33)}`, alias: index % 3 ? `Baker ${index}` : `A long baker name number ${index} of twelve`, stakingBalance: 5e13, bakingPower: (12 - index) * 5e12, numDelegators: 60092 - index })) });
  });
  const read = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.live-stat, .landing-section, .landing-table tr')].map((node, index) => {
    const { left, top, height } = node.getBoundingClientRect();
    return [`${node.className || node.tagName} ${index}`, [left, top + scrollY, height].map(Math.round)];
  })));
  try {
    await page.goto(`${baseUrl}/${guide}/`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const before = await read();
    held.release();
    if (guide === 'bakers') await page.locator('.landing-table a').nth(9).waitFor();
    await page.locator('.live-loaded').first().waitFor();
    await frames(page);
    const after = await read();
    const moved = Object.keys(before).filter(key => !after[key] || before[key].some((value, index) => Math.abs(value - after[key][index]) > 2)).map(key => `${key} ${before[key]} > ${after[key]}`);
    assert.deepEqual(moved, [], `${label}: moved when its data arrived`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label}: too wide`);
    // The source line changes its words with the clock: in any font it stays one line.
    const lines = await page.evaluate(() => [...document.querySelectorAll('.landing-source-note')].flatMap(note => [0, 1, 2, 4].map(spacing => { note.style.letterSpacing = `${spacing}px`; return note.offsetHeight; })));
    assert.ok(new Set(lines).size <= 1, `${label}: the source line wraps in a wider font (${lines}px)`);
  } finally { held.release(); await held.context.close(); }
}

// L1 Governance is a different room at each stage of a vote. A first visit knows
// the stage only from the record published with the site.
async function assertGovernanceStage(browser, baseUrl, support, proposals, width) {
  const held = await heldPage(browser, baseUrl, support.installFeatureMocks, { width, reducedMotion: true });
  const { page } = held, room = rooms.chamber, label = `chamber with ${proposals} proposals ${width}px`;
  try {
    const period = await installProposalWindow(page, { proposals });
    await page.route('**/data/governance-stage.mjs*', route => route.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(governanceStage(period))};` }));
    // Those receipts answer at once, so read the frame as it is first painted.
    await page.addInitScript(() => new MutationObserver((_, observer) => {
      const frame = document.querySelector('#chamber-modal .chamber-frame');
      if (!frame) return;
      window.__stageFrame = { key: frame.dataset.chamberFrame, height: frame.offsetHeight };
      if (window.__stageFrame.height) observer.disconnect();
    }).observe(document, { childList: true, subtree: true, attributes: true }));
    await page.goto(`${baseUrl}/chamber/`, { waitUntil: 'domcontentloaded' });
    held.release();
    await page.locator('#chamber-modal .chamber-body:not(:has(.chamber-frame)) #chamber-proposals > *').first().waitFor(); // The page's own opening frame uses the same name.
    await settled(page, `#${room.overlayId}`);
    const { frame, finished } = await page.evaluate(() => {
      const body = document.querySelector('#chamber-modal .chamber-body');
      const last = [...body.querySelectorAll('[data-chamber-disclosure]')].filter(row => row.getClientRects().length).at(-1)?.getBoundingClientRect() || body.lastElementChild.getBoundingClientRect();
      return { frame: window.__stageFrame, finished: Math.round(last.bottom - body.getBoundingClientRect().top) };
    });
    assert.ok(Math.abs(frame.height - finished) <= Math.max(120, finished * .2), `${label}: ${frame.key} held ${frame.height}px for a ${finished}px room`);
  } finally { held.release(); await held.context.close(); }
}

// With every source refusing, the wait must end in words rather than bars.
async function assertRoomGivesUp(browser, baseUrl, support, route) {
  const held = await heldPage(browser, baseUrl, support.installFeatureMocks, { width: 390, reducedMotion: true, fail: true });
  const { page } = held, root = `#${rooms[route].overlayId}`;
  try {
    held.release();
    await page.goto(`${baseUrl}/${route}/`, { waitUntil: 'domcontentloaded' });
    await page.locator(root).waitFor();
    await frames(page);
    await settled(page, root).catch(error => { throw new Error(`${route}: still waiting after every source failed. ${error.message}`, { cause: error }); });
  } finally { await held.context.close(); }
}

// Every height a launcher card is ever drawn at: static placeholder, waiting for
// data, finished. One card, one height.
const watchCards = () => {
  const seen = window.__launcherHeights = {};
  const sample = () => {
    for (const card of document.querySelectorAll('#chambers-grid .chamber-entry-card')) {
      const height = Math.round(card.getBoundingClientRect().height), key = card.dataset.chamberEntryId || card.id;
      if (height && (seen[key] ??= []).at(-1) !== height) seen[key].push(height);
    }
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
};

// Outlined tiles in each card, so six can never arrive where one was waiting.
// Fewer is a real reading: a quiet vote or a short list needs less room.
const countTiles = () => Object.fromEntries([...document.querySelectorAll('#chambers-grid .chamber-entry-card')].filter(card => card.getClientRects().length).map(card => [
  card.dataset.chamberEntryId || card.id,
  [...card.querySelectorAll('.card-front *')].filter(node => {
    if (node.closest('.chamber-entry-footer, svg, .lb-entry-switcher-strip, [data-text-pending]')) return false;
    const { width, height } = node.getBoundingClientRect(), style = getComputedStyle(node);
    return width >= 36 && height >= 22 && ['Top', 'Right', 'Bottom', 'Left'].every(side => parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== 'none');
  }).length,
]));

async function assertSteadyLaunchers(browser, baseUrl, support, width, theme, { fail = false } = {}) {
  const held = await heldPage(browser, baseUrl, support.installFeatureMocks, { width, reducedMotion: true, theme, fail });
  const { page } = held;
  try {
    await page.addInitScript(watchCards);
    await page.goto(`${baseUrl}/chambers/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#chambers-grid .chamber-category-toggle').first().waitFor();
    for (const toggle of await page.locator('#chambers-grid .chamber-category-toggle').all()) {
      if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
      // A card is replaced as it opens, so walk the topic by position.
      await page.evaluate(async () => {
        const cards = () => [...document.querySelectorAll('#chambers-grid .chamber-entry-card')].filter(card => card.getClientRects().length);
        const waiting = card => card.matches('[data-chamber-skeleton]:not([data-chamber-entry-id="history"])');
        for (let pass = 0; pass < 100 && (!pass || cards().some(waiting)); pass += 1) {
          for (let index = 0; index < cards().length; index += 1) {
            if (pass && !waiting(cards()[index])) continue;
            cards()[index].scrollIntoView({ block: 'center' });
            await new Promise(resolve => setTimeout(resolve, 60));
          }
        }
      });
    }
    // The History card needs no data on this page: its first paint is final.
    await page.waitForFunction(() => !document.querySelector('#chambers-grid [data-chamber-skeleton]:not([data-chamber-entry-id="history"])'), null, { timeout: 30000 });
    const waitingTiles = await page.evaluate(countTiles);
    held.release();
    // Some previews are read only while their card is on screen.
    await page.waitForFunction(() => {
      const waiting = [...document.querySelectorAll('#chambers-grid [data-text-pending="true"]')].find(node => node.getClientRects().length);
      waiting?.closest('.chamber-entry-card').scrollIntoView({ block: 'center' });
      return !waiting;
    }, null, { timeout: 30000, polling: 120 }).catch(() => settled(page, '#chambers-grid'));
    // An older price names its date and may be a last-good one, so the longest stamp must fit the same card.
    if (!fail) await page.locator('#capital-entry-card .capital-entry-kpi small', { hasText: 'CoinGecko' }).evaluate(node => {
      node.textContent = '-11.59% · 24h · CoinGecko unavailable · Dec 23, 23:02 UTC';
    });
    await frames(page);
    // A refused source must end the wait; an error may take less room.
    if (fail) return;
    const tiles = await page.evaluate(countTiles);
    const appeared = Object.entries(tiles).filter(([key, count]) => count - waitingTiles[key] > 1).map(([key, count]) => `${key} ${waitingTiles[key]} > ${count}`);
    assert.deepEqual(appeared, [], `${theme} ${width}px launcher cards gained tiles when their data arrived`);
    const heights = Object.entries(await page.evaluate(() => window.__launcherHeights));
    assert.ok(heights.length >= 18, `${width}px: only ${heights.length} launcher cards were measured`);
    const moved = heights.filter(([, values]) => Math.max(...values) - Math.min(...values) > 2).map(([key, values]) => `${key} ${values.join(' > ')}px`);
    assert.deepEqual(moved, [], `${theme} ${width}px launcher cards changed height; raise --chamber-entry-reserved-height in css/shell-extras.css`);
  } catch (error) {
    const waiting = await page.locator('#chambers-grid [data-chamber-skeleton]:not([data-chamber-entry-id="history"])').evaluateAll(cards => cards.map(card => card.dataset.chamberEntryId || card.id)).catch(() => []);
    throw waiting.length ? new Error(`${width}px launchers never opened: ${waiting}. ${error.message}`, { cause: error }) : error;
  } finally { held.release(); await held.context.close(); }
}

// Cards in one row share a height, so a neighbour painted before its styles moves
// them both. Opened on Home, with motion on and the stylesheet arriving late.
async function assertSteadyHistoryPair(browser, baseUrl, support, width, theme = 'valley') {
  const held = await heldPage(browser, baseUrl, support.installFeatureMocks, { width, theme });
  const { page } = held;
  try {
    held.release();
    await page.route('**/css/history-chamber*.css*', async route => {
      await new Promise(resolve => setTimeout(resolve, 400));
      await route.fallback();
    });
    await page.addInitScript(watchCards);
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    const topic = page.locator('[data-chamber-category="history"]'), toggle = topic.locator('.chamber-category-toggle');
    await page.waitForFunction(() => document.documentElement.dataset.dashboardReady === 'true');
    await toggle.scrollIntoViewIfNeeded();
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
    await page.evaluate(() => document.getElementById('cycle-history-entry-card').scrollIntoView({ block: 'center' }));
    await page.locator('#cycle-history-entry-card:not([data-chamber-skeleton]) .cycle-history-entry-metrics').waitFor();
    await page.waitForFunction(() => [...document.styleSheets].some(sheet => /history-chamber/.test(sheet.href || '')));
    await page.evaluate(() => Promise.allSettled([...document.querySelectorAll('[data-chamber-category="history"] .chamber-entry-card')].flatMap(card => card.getAnimations()).filter(animation => animation instanceof CSSTransition).map(animation => animation.finished)));
    await frames(page);
    const seen = await page.evaluate(() => window.__launcherHeights);
    const pair = ['anthology', 'history'].map(key => [key, seen[key] || []]);
    assert.ok(pair.every(([, values]) => values.length), `${theme} ${width}px: the History topic never opened`);
    const moved = pair.filter(([, values]) => Math.max(...values) - Math.min(...values) > 2).map(([key, values]) => `${key} ${values.join(' > ')}px`);
    assert.deepEqual(moved, [], `${theme} ${width}px History cards changed height as the topic opened`);
  } finally { held.release(); await held.context.close(); }
}

export async function smokeChamberGeometry(browser, baseUrl, support) {
  const failures = [];
  const attempt = async work => { try { await work(); } catch (error) { failures.push(`${error.message.split('\n')[0]} ${/chamber-geometry-smoke\.mjs:\d+/.exec(error.stack || '')?.[0] || ''}`); } };
  for (const width of [1440, 390]) {
    const queue = Object.keys(rooms).filter(route => !NOT_ROOMS.has(route));
    await Promise.all(Array.from({ length: 3 }, async () => {
      for (let route; (route = queue.shift());) await attempt(async () => assertSteady(await measureChamberGeometry(browser, baseUrl, support, route, width), route, width));
    }));
  }
  // These two rooms count the sources that are behind beside the title.
  const counts = ['metals', 'uranium'].flatMap(route => [1440, 390].flatMap(width => [0, 1, 3].map(degraded => [route, width, degraded])));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job; (job = counts.shift());) {
      const [route, width, degraded] = job;
      await attempt(async () => {
        const state = await measureChamberGeometry(browser, baseUrl, support, route, width, degraded);
        assertSteady(state, `${route} with ${degraded} degraded`, width);
        if (degraded) assert.match(state.freshness, new RegExp(`\\b${degraded} sources? behind`, 'i'), `${route} ${width}px: the header must count ${degraded} sources behind`);
        else assert.doesNotMatch(state.freshness, /behind/i, `${route} ${width}px: a complete reading must not claim a late source`);
      });
    }
  }));
  // The page itself, before any script: a phone everywhere, a desktop for each window type.
  const pages = [...FIRST_PAINT_ROUTES.map(route => [route, 390]), ...['capital', 'ecosystem', 'leaderboard', 'history', 'anthology'].map(route => [route, 1440])];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let job; (job = pages.shift());) await attempt(() => assertRoomFirstPaint(browser, baseUrl, support, ...job)); }));
  await Promise.all([390, 1440].map(width => attempt(() => assertExploreFirstPaint(browser, baseUrl, support, width))));
  await Promise.all([390, 1440].flatMap(width => ['', 'tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h'].map(address => attempt(() => assertMyTezosFirstPaint(browser, baseUrl, support, width, address)))));
  await Promise.all(['bakers', 'governance'].flatMap(guide => [390, 1440].map(width => attempt(() => assertSteadyGuide(browser, baseUrl, support, guide, width)))));
  await attempt(() => assertLauncherFocusReturns(browser, baseUrl, support, ['ecosystem-entry-card', 'capital-entry-card', 'metals-entry-card']));
  const links = [...LINKED_VIEWS];
  await Promise.all(Array.from({ length: 3 }, async () => { for (let link; (link = links.shift());) await attempt(() => assertLinkedView(browser, baseUrl, support, link)); }));
  await Promise.all([390, 1440].flatMap(width => [0, 1, 2].map(count => attempt(() => assertGovernanceStage(browser, baseUrl, support, count, width)))));
  const refused = Object.keys(rooms).filter(route => !NOT_ROOMS.has(route));
  await Promise.all(Array.from({ length: 4 }, async () => { for (let route; (route = refused.shift());) await attempt(() => assertRoomGivesUp(browser, baseUrl, support, route)); }));
  // Light, HEN and monospaced themes each change how a card wraps or is padded.
  // Valley is what most readers see, so it is always measured.
  await Promise.all([1440, 1024, 768, 390].map(width => attempt(() => assertSteadyHistoryPair(browser, baseUrl, support, width))));
  await attempt(() => assertSteadyHistoryPair(browser, baseUrl, support, 390, 'hen'));
  await Promise.all([[1440, 'valley'], [390, 'valley'], [1440, 'matrix']].map(([width, theme]) => attempt(() => assertSteadyLaunchers(browser, baseUrl, support, width, theme))));
  await Promise.all([[390, 'clean'], [390, 'hen'], [390, 'matrix']].map(([width, theme]) => attempt(() => assertSteadyLaunchers(browser, baseUrl, support, width, theme))));
  await attempt(() => assertSteadyLaunchers(browser, baseUrl, support, 1440, 'matrix', { fail: true }));
  assert.deepEqual(failures, [], failures.join('\n'));
}

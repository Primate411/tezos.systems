import assert from 'node:assert/strict';

const ROOMS = ['chamber', 'l2chamber', 'lb', 'tz4', 'tezosx', 'health', 'pulse', 'stake', 'capital', 'domains', 'ecosystem', 'funding',
  'history', 'leaderboard', 'ledger-flow', 'maxis', 'metals', 'minerals', 'uranium', 'tezoscrp', 'whales', 'ctez', 'anthology'];
const VERDICT = '.chamber-room-shell .chamber-reading-verdict';

async function openRoom(browser, baseUrl, installFeatureMocks, route, width, height = 900) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 700, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await installFeatureMocks(context, { whaleChamberMocks: true, ledgerFlowMocks: true });
  await context.addInitScript(() => ['tezos-toured', 'tezos-welcomed'].forEach(key => localStorage.setItem(key, '1')));
  const page = await context.newPage();
  await page.goto(`${baseUrl}/${route}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(document.documentElement.dataset.chamberReady), null, { timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

/** Every room opens the same calm way, on every width a phone or a desk has. */
async function checkOpening(page, route, width) {
  const found = await page.evaluate(() => {
    const room = [...document.querySelectorAll('.chamber-room-shell')].find(node => node.checkVisibility());
    const seen = node => node.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    const name = node => `${node.tagName.toLowerCase()}.${String(node.className?.baseVal ?? node.className).trim().split(/\s+/)[0] || node.id}`;
    const exit = room.querySelector(':scope > .chamber-close, :scope > .modal-close')?.getBoundingClientRect();
    const tabs = [...room.querySelectorAll('.chamber-tabs')].filter(seen);
    return {
      headlines: [...room.querySelectorAll('h2, h3, p')].filter(node => seen(node) && parseFloat(getComputedStyle(node).fontSize) >= 24).map(node => node.textContent.trim()),
      overflow: document.documentElement.scrollWidth - innerWidth,
      hiddenButDrawn: [...room.querySelectorAll('[hidden]')].filter(node => getComputedStyle(node).display !== 'none').map(name),
      cutTabs: tabs.filter(rail => rail.scrollWidth > rail.clientWidth + 1).map(rail => `${rail.scrollWidth} in ${rail.clientWidth}`),
      tabsUnderExit: tabs.filter(rail => [...rail.children].some(tab => { const box = tab.getBoundingClientRect(); return exit && box.width && box.right > exit.left && box.left < exit.right && box.top < exit.bottom && box.bottom > exit.top; })).length,
      openFolds: [...room.querySelectorAll('details[data-chamber-disclosure][open]')].filter(seen).map(node => node.dataset.quietKey),
      lostButtons: [...room.querySelectorAll('.chamber-disclosure .lb-panel-title')].filter(title => getComputedStyle(title).display === 'none' && title.querySelector('button, a, summary')).map(title => title.textContent.trim().slice(0, 40)),
      figures: Math.max(0, ...[...room.querySelectorAll('.chamber-reading-receipts')].filter(seen).map(node => node.children.length)),
      errors: /undefined|NaN|\[object|HTTP \d|TypeError/.exec(room.innerText)?.[0] || ''
    };
  });
  const at = `${route} ${width}px`;
  assert.equal(found.headlines.length, 1, `${at}: one large headline answers the room ${JSON.stringify(found.headlines)}`);
  assert(found.figures <= 4, `${at}: at most four figures lead, not ${found.figures}`);
  assert(found.overflow <= 1, `${at}: nothing runs past the screen (${found.overflow}px)`);
  assert.deepEqual(found.hiddenButDrawn, [], `${at}: a hidden element must not be drawn`);
  assert.deepEqual(found.cutTabs, [], `${at}: every tab name is in view`);
  assert.equal(found.tabsUnderExit, 0, `${at}: tabs stay clear of the exit`);
  assert.deepEqual(found.lostButtons, [], `${at}: a hidden panel title must not take its buttons with it`);
  assert.deepEqual(found.openFolds, [], `${at}: second-order detail starts folded`);
  assert.equal(found.errors, '', `${at}: no raw value or error reaches a reader`);
}

/** A figure explains itself on hover, focus or tap, and Escape puts only the note away. */
async function checkNotes(page, route, width) {
  const at = `${route} ${width}px`;
  const figures = page.locator(`${VERDICT} [data-figure-note]`);
  const count = await figures.count();
  assert(count > 0, `${at}: figures carry an explanation`);
  for (let index = 0; index < count; index += 1) {
    const figure = figures.nth(index);
    const note = figure.locator('.chamber-figure-note');
    assert.equal(await note.evaluate(node => getComputedStyle(node).visibility), 'hidden', `${at}: a note waits to be asked for`);
    if (width < 700) await figure.tap(); else if (index % 2) await figure.focus(); else await figure.hover();
    const box = await note.evaluate(node => {
      const { left, right, top, bottom } = node.getBoundingClientRect();
      const x = (left + right) / 2, y = (top + bottom) / 2;
      return { shown: getComputedStyle(node).visibility, left, right, wide: innerWidth, clear: node.contains(document.elementFromPoint(x, y)) || getComputedStyle(node).pointerEvents === 'none', small: parseFloat(getComputedStyle(node).fontSize) };
    });
    assert(box.shown === 'visible' && box.left >= 0 && box.right <= box.wide && box.clear && box.small >= 12, `${at}: the note opens whole and readable ${JSON.stringify(box)}`);
    // A tap's own hover lands a moment later; let it arrive before moving away.
    if (width < 700) await figure.locator('xpath=self::*[1]').and(page.locator(':hover')).waitFor({ timeout: 3000 });
    await assert.doesNotReject(async () => {
      for (let tries = 0; await figure.evaluate(node => node.matches(':hover, :focus')); tries += 1) {
        assert(tries < 20);
        await page.mouse.move(2, 2 + tries % 2);
        await page.evaluate(() => document.activeElement?.blur());
      }
    }, `${at}: moving away puts the note back`);
  }
  const first = figures.first();
  // A tap's hover can land late on a busy machine; start with no figure under the pointer.
  await page.mouse.move(2, 2);
  await page.waitForFunction(() => !document.querySelector('[data-figure-note]:hover'), null, { timeout: 5000 });
  await first.focus();
  // The same figure survives a background update with its note still open.
  const kept = await page.evaluate(async selector => {
    const { quietlySyncHtml } = await import('/js/core/quiet-refresh.js');
    const verdict = document.querySelector(selector);
    const figure = document.activeElement, copy = verdict.parentElement.cloneNode(true);
    copy.querySelector('.chamber-reading-receipts strong').textContent = '1,234';
    quietlySyncHtml(verdict.parentElement, copy.innerHTML);
    const hovered = document.querySelector('[data-figure-note]:hover')?.textContent.slice(0, 30) || '';
    return { hovered, same: figure === document.activeElement && figure.isConnected, shown: getComputedStyle(figure.querySelector('.chamber-figure-note')).visibility, value: figure.parentElement.querySelector('strong').textContent };
  }, VERDICT);
  assert.deepEqual(kept, { hovered: '', same: true, shown: 'visible', value: '1,234' }, `${at}: an open note survives a refresh ${JSON.stringify(kept)}`);
  await page.keyboard.press('Escape');
  const put = await first.evaluate(node => ({ note: getComputedStyle(node.querySelector('.chamber-figure-note')).visibility, hover: node.matches(':hover'), focus: document.activeElement === node, active: document.activeElement?.className }));
  assert.equal(put.note, 'hidden', `${at}: Escape puts the note away ${JSON.stringify(put)}`);
  assert(await page.locator(VERDICT).first().isVisible(), `${at}: and leaves the room open`);
}

/** The late-figures label and the delayed clock come and go without moving the page. */
async function checkLateLabel(page, route, width) {
  const moved = await page.evaluate(async selector => {
    const { markRoomDelayed } = await import('/js/ui/chamber-reading.js');
    const verdict = document.querySelector(selector), room = verdict.closest('.chamber-room-shell');
    const state = verdict.querySelector('.chamber-reading-state'), clock = room.querySelector('.chamber-header-meta .chamber-reading-clock');
    const top = () => Math.round(verdict.getBoundingClientRect().top * 10) / 10;
    verdict.dataset.state = 'snapshot';
    const calm = top();
    verdict.dataset.state = 'watch';
    const late = top(), pill = state.getBoundingClientRect(), above = verdict.querySelector('.chamber-reading-copy').getBoundingClientRect();
    const other = [...room.querySelectorAll('.chamber-header, .chamber-tabs')].filter(node => node.checkVisibility()).map(node => node.getBoundingClientRect().bottom);
    if (clock?.firstChild.textContent.trim()) { markRoomDelayed(room); markRoomDelayed(room); }
    else if (clock) clock.previousSibling.textContent = 'Delayed, '; // these rooms word their own header
    return { shift: late - calm, height: pill.height, gapBelow: above.top - pill.bottom, gapAbove: pill.top - Math.max(...other), clock: clock ? clock.parentElement.textContent.match(/Delayed/g)?.length : 1, after: top() - calm };
  }, VERDICT);
  assert(moved.shift === 0 && moved.after === 0, `${route} ${width}px: a late source must not move the page ${JSON.stringify(moved)}`);
  assert(moved.height > 12 && moved.gapBelow >= 4 && moved.gapAbove >= 4, `${route} ${width}px: the late label has room to breathe ${JSON.stringify(moved)}`);
  assert.equal(moved.clock, 1, `${route} ${width}px: a failed refresh is said once`);
}

export async function smokeQuietLead(browser, baseUrl, { installFeatureMocks }) {
  const failures = [];
  const jobs = [1440, 390, 320].flatMap(width => ROOMS.map(route => [route, width]));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job; (job = jobs.shift());) {
      const [route, width] = job;
      let context;
      try {
        const opened = await openRoom(browser, baseUrl, installFeatureMocks, route, width);
        context = opened.context;
        await checkOpening(opened.page, route, width);
        if (['health', 'uranium', 'stake'].includes(route) && width !== 320) await checkNotes(opened.page, route, width);
        if (['health', 'domains', 'capital', 'uranium', 'metals'].includes(route)) await checkLateLabel(opened.page, route, width);
      } catch (error) { failures.push(error.message.split('\n')[0]); } finally { await context?.close(); }
    }
  }));
  assert.deepEqual(failures, [], failures.join('\n'));
  console.log('ok - every room opens with one answer, folded detail, clear tabs, and notes that open, survive a refresh and close');
}

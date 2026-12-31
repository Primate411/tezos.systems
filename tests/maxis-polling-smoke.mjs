import { installChamberClock } from './lib/chamber-clock.mjs';

export async function smokeMaxisPolling(browser, baseUrl, { installFeatureMocks, attachIssueCollectors, assert, log }) {
  const issues = [];
  const interval = 15 * 60_000;
  const poll = (page) => page.evaluate(ms => window.__pollChamber(ms), interval);
  for (const [theme, viewport] of [['matrix', { width: 1366, height: 900 }], ['clean', { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    try {
      await installFeatureMocks(context);
      await installChamberClock(context);
      const page = await context.newPage();
      attachIssueCollectors(page, 'Maxis polling ' + theme, issues);
      let generation = 0;
      let fail = false;
      let requests = 0;
      let address;
      let seasonPath;
      let historicalReads = 0;
      const advance = stamp => new Date(Date.parse(stamp) + generation * 60_000).toISOString();
      await page.route('**/data/maxis-leaders.json', async route => {
        requests++;
        if (fail) return route.fulfill({ json: { leaders: [] } });
        const doc = await (await route.fetch()).json();
        const entry = doc.rankings.unicorn[0];
        address = entry.address;
        entry.alias = 'Crown ' + generation;
        doc.generatedAt = advance(doc.generatedAt);
        await route.fulfill({ json: doc });
      });
      await page.route('**/data/maxis/manifest.json', async route => {
        const doc = await (await route.fetch()).json();
        seasonPath = doc.current.summaryPath;
        if (generation >= 3) {
          doc.generatedAt = advance(doc.generatedAt);
          doc.inlinePassports = { [address]: { address, alias: 'Passport ' + generation } };
        }
        await route.fulfill({ json: doc });
      });
      await page.route('**/data/maxis/seasons/**/summary.json', async route => {
        const doc = await (await route.fetch()).json();
        if (new URL(route.request().url()).pathname !== seasonPath) historicalReads++;
        else if (generation >= 3) doc.generatedAt = advance(doc.generatedAt);
        await route.fulfill({ json: doc });
      });
      await page.goto(baseUrl + '/maxis/?lane=unicorn&theme=' + theme, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.documentElement.dataset.chamberReady === 'maxis');
      const crown = page.locator('[data-maxis-overview-lane="unicorn"] .maxis-identity-leader');
      assert(await crown.textContent() === 'Crown 0', 'Missing populated Maxis crown');
      const url = page.url();
      await page.evaluate(() => {
        const room = document.querySelector('.maxis-content');
        const tab = document.querySelector('#maxis-tab-maxis');
        const disclosure = document.querySelector('details[data-quiet-key="maxis-methodology"]');
        disclosure.open = true;
        tab.focus({ preventScroll: true });
        room.scrollTop = 200;
        const text = document.querySelector('.maxis-identity-leader').firstChild;
        const selection = document.getSelection();
        selection.setBaseAndExtent(text, 0, text, 5);
        window.savedMaxis = { room, tab, disclosure, text, y: room.scrollTop, pageY: scrollY };
      });
      generation++;
      assert(await poll(page) === 1 && await crown.textContent() === 'Crown 1', 'Maxis poll did not update the crown');
      const retained = await page.evaluate(async () => {
        const { room, tab, disclosure, text, y, pageY } = window.savedMaxis;
        const after = {
          scrolled: y > 0 && room.scrollTop === y && scrollY === pageY,
          focus: tab === document.activeElement && tab.getAttribute('aria-selected') === 'true',
          disclosure: disclosure.isConnected && disclosure.open,
          selected: text.isConnected && document.getSelection().toString().toLowerCase() === 'crown',
          visible: getComputedStyle(document.querySelector('.maxis-content [data-chamber-verdict]')).opacity === '1'
        };
        room.scrollTop = 85;
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const settled = [...room.querySelectorAll('.maxis-room-panel, .maxis-podium-place')].every(node => {
          const style = getComputedStyle(node);
          return style.opacity === '1' && style.transform === 'none' && style.animationName === 'none';
        });
        return { ...after, immediate: room.scrollTop === 85, settled };
      });
      assert(page.url() === url && Object.values(retained).every(Boolean), 'Maxis disturbed the reader ' + JSON.stringify(retained));
      const churn = await page.evaluate(async ms => {
        let count = 0;
        const observer = new MutationObserver(records => { count += records.length; });
        observer.observe(document.querySelector('.maxis-body'), {
          attributes: true, childList: true, characterData: true, subtree: true
        });
        await window.__pollChamber(ms);
        observer.disconnect();
        return count;
      }, interval);
      assert(churn === 0, 'Unchanged Maxis artifacts should not mutate the room');
      fail = true;
      await poll(page);
      assert(await crown.textContent() === 'Crown 1' && await page.locator('[data-chamber-verdict="maxis"][data-state="degraded"]').count(),
        'Maxis must mark delayed data and retain the last good board');
      fail = false;
      generation++;
      const before = requests;
      await page.evaluate(() => window.__setChamberVisible(false));
      assert(await poll(page) === 0 && requests === before, 'Hidden Maxis kept polling');
      await page.evaluate(() => window.__setChamberVisible(true));
      await page.waitForFunction(() => document.querySelector('[data-maxis-overview-lane="unicorn"] .maxis-identity-leader').textContent === 'Crown 2');
      assert(requests === before + 1, 'Maxis catch-up should happen once');

      await page.locator('#maxis-tab-passport').click();
      const input = page.locator('.maxis-passport-input');
      await input.fill(address);
      await input.press('Enter');
      await page.locator('.maxis-passport-card .maxis-passport-career').waitFor({ state: 'visible' });
      const history = historicalReads;
      const passportUrl = page.url();
      await input.evaluate(el => {
        el.focus({ preventScroll: true });
        el.value = 'unfinished.tez';
        el.setSelectionRange(2, 7);
        document.querySelector('.maxis-content').scrollTop = 325;
      });
      generation++;
      await poll(page);
      const passport = await input.evaluate(el => ({
        profile: document.querySelector('.maxis-passport-name')?.textContent,
        draft: el.value, start: el.selectionStart, end: el.selectionEnd, focus: el === document.activeElement,
        scrolled: document.querySelector('.maxis-content').scrollTop
      }));
      assert(passport.profile === 'Passport 3' && passport.draft === 'unfinished.tez' && passport.focus && passport.start === 2
        && passport.end === 7 && passport.scrolled === 325 && page.url() === passportUrl && history === historicalReads,
        'Passport must reconcile the new season without losing draft input or refetching final archives ' + JSON.stringify(passport));
      await page.locator('#maxis-modal .chamber-close').click();
      await page.locator('#maxis-modal.active').waitFor({ state: 'detached' });
      assert(await poll(page) === 0, 'Maxis retained its timer after close');
    } finally {
      await context.close();
    }
  }
  assert(!issues.length, issues.join('\n'));
  log('Maxis polling retained the reading position, input selection and final archive cache on desktop and mobile.');
}

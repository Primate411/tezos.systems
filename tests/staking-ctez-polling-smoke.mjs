import { installChamberClock } from './lib/chamber-clock.mjs';

export async function smokeStakingCtezPolling(browser, baseUrl, {
  installFeatureMocks, attachIssueCollectors, assert, log, installOctezConnectMock, SAMPLE_ADDRESS
}) {
  const issues = [];
  for (const width of [1280, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 820 }, serviceWorkers: 'block' });
    try {
      await installFeatureMocks(context);
      await installOctezConnectMock(context);
      await installChamberClock(context);
      await context.addInitScript(theme => {
        localStorage.setItem('tezos-systems-theme', theme);
        localStorage.setItem('tezos-toured', '1');
        localStorage.setItem('tezos-welcomed', '1');
      }, width === 390 ? 'clean' : 'matrix');
      const page = await context.newPage();
      attachIssueCollectors(page, `staking / ctez ${width}`, issues);
      const poll = ms => page.evaluate(delay => window.__pollChamber(delay), ms);
      const visible = value => page.evaluate(v => window.__setChamberVisible(v), value);
      const rows = Array.from({ length: 56 }, (_, i) => ({
        id: 56 - i, level: 3000 - i, hash: `opStake${i}`, timestamp: new Date(Date.now() - 60_000 * i).toISOString(),
        action: i === 55 ? 'unstake' : 'stake', amount: 12_000_000_000, status: 'applied',
        staker: { address: SAMPLE_ADDRESS, alias: 'QA Staker' }, baker: { address: SAMPLE_ADDRESS, alias: 'QA Baker' }
      }));
      const requests = [];
      let failed = false;
      await page.route('https://api.tzkt.io/v1/operations/staking**', route => {
        const params = new URL(route.request().url()).searchParams;
        requests.push(params);
        if (failed && params.get('action') === 'stake') return route.fulfill({ json: { unavailable: true } });
        const ids = params.get('id.in')?.split(',').map(Number);
        const json = rows.filter(row => ids ? ids.includes(row.id)
          : row.action === params.get('action') && row.id > Number(params.get('id.gt')));
        return route.fulfill({ json });
      });
      await page.goto(`${baseUrl}/stake/`, { waitUntil: 'domcontentloaded' });
      await page.locator('#staking-archive-rows [data-staking-operation="56"]').waitFor();
      await page.locator('#staking-archive-rows [data-staking-mover]').first().click();
      await page.locator('#staking-mover-panel [data-staking-operation="56"]').waitFor();
      await page.locator('#staking-guide > summary').click();
      await page.locator('.staking-guide-faq summary').first().click();
      await page.locator('[data-staking-filter="stake"]').click();
      await page.locator('#staking-archive-search').fill('QA');
      await page.locator('#staking-load-more').click();
      await page.evaluate(() => {
        const content = document.querySelector('.staking-chamber-content');
        const input = document.querySelector('#staking-archive-search');
        const row = document.querySelector('#staking-archive-rows [data-staking-operation="43"]');
        input.focus({ preventScroll: true });
        input.setSelectionRange(0, 1);
        row.scrollIntoView({ block: 'center', behavior: 'instant' });
        window.__stakingReader = { row, input, content, top: row.getBoundingClientRect().top, y: scrollY, href: location.href };
      });
      const index = requests.length;
      rows.unshift({ ...rows[0], id: 57, level: 3001, hash: 'opNewStake', amount: 21_000_000_000 });
      assert(await poll(60_000) === 1, 'Staking must have exactly one moves timer');
      const deltas = requests.slice(index).filter(params => params.has('action'));
      assert(deltas.length === 4 && deltas.every(params => params.get('id.gt') === (params.get('action') === 'stake' ? '56' : '1')),
        'Staking and the open mover trail must fetch only new operations for each action');
      // Move the API cache beyond its one-minute TTL before the five-minute tick.
      await page.route('https://api.tzkt.io/v1/statistics/current', route => route.fulfill({ json: {
        totalSupply: 1e15, totalFrozen: 3e14, totalOwnStaked: 2e14, totalExternalStaked: 1e14,
        totalOwnDelegated: 8e13, totalExternalDelegated: 1.7e14, totalBakingPower: 5e14,
        totalDelegators: 125_000, totalStakers: 5_100, totalBurned: 6e11
      } }));
      await page.evaluate(() => {
        const now = Date.now;
        Date.now = () => now() + 300_000;
      });
      assert(await poll(300_000) === 1 && /30(?:\.0+)?%/.test(await page.locator('#staking-chamber-modal [data-chamber-verdict]').innerText()),
        'Staking must independently refresh rates');
      const staking = await page.evaluate(async () => {
        const { row, input, content, top, y, href } = window.__stakingReader;
        const result = {
          data: document.querySelector('#staking-archive-rows').textContent.includes('21.0K')
            && !!document.querySelector('#staking-mover-panel [data-staking-operation="57"]')
            && document.querySelectorAll('#staking-archive-rows [data-staking-operation]').length >= 51,
          controls: !!document.querySelector('[data-staking-filter="stake"][aria-pressed="true"]')
            && !!document.querySelector('#staking-guide[open] .staking-guide-faq details[open]') && location.href === href,
          reader: input === document.activeElement && input.value === 'QA' && input.selectionEnd === 1 && input.selectionStart === 0
            && row === document.querySelector('#staking-archive-rows [data-staking-operation="43"]') && scrollY === y,
          anchor: content.scrollTop > 0 && Math.abs(row.getBoundingClientRect().top - top) <= 1,
          settled: getComputedStyle(document.querySelector('.staking-archive-panel')).opacity === '1'
        };
        content.scrollTop += 47;
        const after = content.scrollTop;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return { ...result, noSnapback: after === content.scrollTop };
      });
      assert(Object.values(staking).every(Boolean), `Staking ${width}: ${JSON.stringify(staking)}`);
      failed = true;
      await poll(60_000);
      assert(await page.locator('#staking-archive-rows [data-staking-operation="57"]').count() === 1
        && /delayed/i.test(await page.locator('[data-chamber-header="staking"] .chamber-badge:visible').innerText()), 'Staking lost its last good tape on failure');
      failed = false;
      await visible(false);
      assert(await poll(60_000) === 0, 'Staking must pause when hidden');
      await visible(true);
      await page.waitForFunction(() => !/delayed/i.test(document.querySelector('[data-chamber-header="staking"]').innerText));
      await page.locator('#staking-chamber-modal .chamber-close').click();
      await page.locator('#staking-chamber-modal.active').waitFor({ state: 'detached' });
      assert(await poll(60_000) === 0 && await poll(300_000) === 0, 'Staking retained an open-room timer after close');

      let balance = 3;
      let reads = 0;
      await page.route('https://api.tzkt.io/v1/bigmaps/20919/keys**', route => {
        reads++;
        return route.fulfill({ json: failed ? {} : [42, 43].map(id => ({
          key: { owner: SAMPLE_ADDRESS, id },
          value: { tez_balance: String((id === 42 ? 2 : balance) * 1e6), ctez_outstanding: '0' }
        })) });
      });
      await page.goto(`${baseUrl}/ctez/`, { waitUntil: 'domcontentloaded' });
      await page.locator('#ctez-modal.active').waitFor();
      assert(await poll(30_000) === 1 && reads === 0, 'ctez must not scan before opt-in');
      await page.locator('#ctez-readonly-address').fill(SAMPLE_ADDRESS);
      await page.locator('#ctez-readonly-scan [type="submit"]').click();
      await page.locator('[data-oven-index="1"]').click();
      await page.evaluate(() => {
        const input = document.querySelector('#ctez-readonly-address');
        input.focus({ preventScroll: true });
        input.setSelectionRange(2, 7);
        const content = document.querySelector('.ctez-content');
        content.scrollTop = 180;
        window.__ctezReader = {
          input, content, top: content.scrollTop, y: scrollY, href: location.href,
          row: document.querySelector('.ctez-oven-card.is-selected')
        };
      });
      balance = 7;
      await poll(30_000);
      const ctez = await page.evaluate(async () => {
        const { input, content, top, y, href, row } = window.__ctezReader;
        const result = {
          data: row.textContent.includes('7 tez') && document.querySelector('#ctez-selected-summary').textContent.includes('7 tez'),
          reader: row === document.querySelector('.ctez-oven-card.is-selected') && document.activeElement === input
            && input.selectionStart === 2 && input.selectionEnd === 7 && href === location.href,
          scroll: top > 0 && content.scrollTop === top && scrollY === y,
          settled: getComputedStyle(document.querySelector('.ctez-console-shell')).opacity === '1',
          wallet: document.querySelector('#ctez-wallet-close').disabled && window.__octezConnectRequests.length === 0
            && window.__octezConnectPermissionRequests === 0 && !localStorage.getItem('tezos-systems-octez-wallet-address')
        };
        content.scrollTop += 40;
        const after = content.scrollTop;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return { ...result, noSnapback: after === content.scrollTop };
      });
      assert(Object.values(ctez).every(Boolean), `ctez ${width}: ${JSON.stringify(ctez)}`);
      failed = true;
      await poll(30_000);
      assert(/late/i.test(await page.locator('.ctez-badge').innerText()) && /7 tez/.test(await page.locator('.ctez-oven-card.is-selected').innerText()), 'ctez must retain last good data on failure');
      failed = false;
      await visible(false);
      const count = reads;
      assert(await poll(30_000) === 0 && reads === count, 'ctez must pause when hidden');
      balance = 8;
      await visible(true);
      await page.waitForFunction(() => document.querySelector('.ctez-oven-card.is-selected')?.textContent.includes('8 tez'));
      assert(reads === count + 1, 'ctez must catch up exactly once');
      await page.locator('#ctez-modal .chamber-close').click();
      await page.locator('#ctez-modal.active').waitFor({ state: 'detached' });
      assert(await poll(30_000) === 0, 'ctez retained its timer after close');
    } finally {
      await context.close();
    }
  }
  assert(!issues.length, issues.join('\n'));
  log('ok - quiet Staking and read-only ctez polling');
}

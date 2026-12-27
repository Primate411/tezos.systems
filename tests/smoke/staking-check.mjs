// The rewards check inside the Staking Chamber: one address in, one reason or one timeline out.
// The comparison: one amount in, every baker's terms out.
const WALLET = 'tz1QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ';
const BAKER = 'tz1RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR';

export function createStakingCheckSmokeSuites({ SAMPLE_ADDRESS, assert, attachIssueCollectors, installFeatureMocks, log }) {
  async function smokeStakingCheck(browser, baseUrl) {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const name = `staking check ${viewport.width}`;
      const issues = [];
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
      await installFeatureMocks(context, {});
      let failing = true;
      let active = false;
      const read = [];
      await context.route((url) => url.hostname === 'api.tzkt.io' && (url.href.includes(WALLET) || url.pathname.endsWith(`/delegates/${BAKER}`)), async (route) => {
        const url = new URL(route.request().url());
        read.push(url.pathname);
        const reply = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
        if (url.pathname.endsWith(`/accounts/${WALLET}`)) return reply({
          type: 'user', address: WALLET, balance: 500_000_000, stakedBalance: 0, unstakedBalance: 0,
          delegate: { address: BAKER, alias: '<b>QA</b> Oven', active }, delegationTime: '2024-01-01T00:00:00Z'
        });
        if (url.pathname.endsWith('/staking/unstake_requests')) return reply([
          { id: 9, cycle: 1022, baker: { address: 'tz1TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT', alias: 'Old Oven' }, requestedAmount: 80_000_000, actualAmount: 80_000_000, status: 'pending', unlockCycle: 9999, unlockTime: new Date(Date.now() + 2 * 86_400_000).toISOString(), firstTime: new Date(Date.now() - 86_400_000).toISOString(), lastTime: new Date().toISOString() },
          { id: 8, cycle: 1, baker: { address: BAKER, alias: 'QA Oven' }, requestedAmount: 5_000_000, actualAmount: 5_000_000, status: 'finalized', unlockCycle: 5, unlockTime: '2026-01-05T00:00:00Z', firstTime: '2026-01-01T00:00:00Z', lastTime: '2026-01-06T00:00:00Z' }
        ]);
        if (url.pathname.endsWith(`/delegates/${BAKER}`)) return reply({
          address: BAKER, alias: '<b>QA</b> Oven', active, bakingPower: 50_000_000_000, stakedBalance: 10_000_000_000,
          externalStakedBalance: 0, externalDelegatedBalance: 40_000_000_000
        });
        // One missing part must withhold the whole answer.
        if (url.pathname.endsWith('/operations/transactions')) return failing ? reply({}, 400) : reply(active
          ? Array.from({ length: 8 }, (_, index) => ({ id: 100 - index, timestamp: new Date(Date.now() - (index * 3 + 1) * 86_400_000).toISOString(), amount: 40_000 + index * 100, sender: { address: 'tz1SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS' } })) : []);
        return reply([]);
      });
      await context.addInitScript(() => {
        localStorage.setItem('tezos-systems-theme', 'valley');
        localStorage.setItem('tezos-toured', '1');
        localStorage.setItem('tezos-welcomed', '1');
      });
      await context.route((url) => url.hostname === 'api.tzkt.io' && /\/cycles\/\d+$/.test(url.pathname), (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ endTime: new Date(Date.now() + 3_600_000).toISOString() }) }));
      // Edge history: the first read fails, so the comparison must offer a retry.
      let termReads = 0;
      await context.route((url) => url.hostname === 'api.tzkt.io' && url.pathname.endsWith('/operations/set_delegate_parameters'), async (route) => {
        termReads += 1;
        if (termReads > 1) await new Promise((resolve) => setTimeout(resolve, 800));
        const row = (level, edge) => ({ level, timestamp: `2025-0${level}-01T00:00:00Z`, sender: { address: SAMPLE_ADDRESS }, edgeOfBakingOverStaking: edge, activationCycle: 800 + level });
        return route.fulfill({ status: termReads === 1 ? 400 : 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([row(1, 50_000_000), row(2, 100_000_000)]) });
      });
      const page = await context.newPage();
      attachIssueCollectors(page, name, issues);
      await page.goto(`${baseUrl}/stake/?view=rewards`, { waitUntil: 'domcontentloaded' });
      const panel = page.locator('#staking-check');
      const input = panel.locator('#staking-rewards-address');
      await input.waitFor({ state: 'visible', timeout: 20000 });
      assert(read.length === 0, `${name}: read a wallet before being asked`);
      assert(await page.evaluate(() => {
        const [first, tape] = ['#staking-check', '#staking-latest'].map((id) => document.querySelector(id));
        return Boolean(first.compareDocumentPosition(tape) & Node.DOCUMENT_POSITION_FOLLOWING);
      }), `${name}: its own link did not put the check first`);
      const check = async (address) => {
        await input.fill(address);
        await panel.getByRole('button', { name: 'Check rewards' }).click();
      };

      await check('not an address');
      await panel.getByText('That is not a Tezos address').waitFor();
      assert(read.length === 0, `${name}: an invalid address was sent to TzKT`);
      await check(WALLET);
      await panel.getByText('there is no answer yet').waitFor({ timeout: 20000 });
      assert(await panel.locator('[data-reason]').count() === 0, `${name}: a failed read still gave a reason`);

      failing = false;
      await check(WALLET);
      const answer = panel.locator('[data-reason="baker-inactive"]');
      await answer.waitFor({ timeout: 20000 });
      assert((await answer.locator('h3').textContent()) === '<b>QA</b> Oven is no longer active', `${name}: the baker name was not shown as text`);

      // The finished tape and later refreshes redraw the room around an open answer.
      await page.waitForFunction(() => document.querySelector('#staking-archive-rows'), null, { timeout: 30000 });
      assert(await panel.evaluate((node) => node.open) && await answer.count() === 1 && await input.inputValue() === WALLET,
        `${name}: the room refresh lost the answer or the typed address`);
      const layout = await panel.evaluate((node) => ({
        overflow: node.scrollWidth - node.clientWidth,
        clipped: [...node.querySelectorAll('h3, p, dt, dd, button, a')].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline').map((el) => el.textContent.trim()),
        button: node.querySelector('form button').getBoundingClientRect().height
      }));
      assert(layout.overflow <= 1 && !layout.clipped.length && layout.button >= 44, `${name}: layout ${JSON.stringify(layout)}`);

      active = true;
      await check(WALLET);
      await panel.locator('[data-reason="paying"]').waitFor({ timeout: 20000 });
      assert(!page.url().includes(WALLET), `${name}: the address leaked into the page address`);
      await panel.locator('> summary').click();
      await page.waitForFunction(() => location.search === '');

      // The timeline: its own panel and link, the same address, one step marked as now.
      const timeline = page.locator('#staking-unstake');
      await timeline.locator('> summary').click();
      await page.waitForFunction(() => location.search === '?view=unstake');
      const show = timeline.getByRole('button', { name: 'Show timeline' });
      await show.waitFor({ state: 'visible' });
      assert(await timeline.locator('.staking-unstake').count() === 0, `${name}: the timeline read before being asked`);
      await timeline.locator('input').fill(WALLET);
      await show.click();
      const request = timeline.locator('.staking-unstake[data-state="frozen"]');
      await request.waitFor({ timeout: 20000 });
      const steps = await request.locator('li').evaluateAll((nodes) => nodes.map((node) => `${node.dataset.step}:${node.querySelector('strong').textContent}`));
      assert(steps.join() === 'done:Requested,now:Frozen until cycle 9999,next:Ready to finalize,next:Finalized', `${name}: steps ${steps}`);
      assert(/^Frozen · 1d 2\dh left$/.test((await request.locator('header > span').textContent()).trim()), `${name}: countdown ${await request.locator('header > span').textContent()}`);
      assert((await timeline.locator('[data-reason="switch"] h3').textContent()).startsWith('You cannot stake with <b>QA</b> Oven yet'), `${name}: earlier baker's stake did not block restaking`);
      assert(!(await timeline.locator('.staking-unstake[data-state="finalized"]').isVisible()), `${name}: finished requests crowd the open one`);
      const wide = await timeline.evaluate((node) => node.scrollWidth - node.clientWidth);
      assert(wide <= 1, `${name}: the timeline overflows by ${wide}px`);

      // The comparison: one read when opened, then typing only recalculates.
      const earn = page.locator('#staking-earn');
      await earn.locator('> summary').click();
      await page.waitForFunction(() => location.search === '?view=earn');
      await earn.getByRole('button', { name: 'Try again' }).click({ timeout: 20000 });
      const rows = earn.locator('.staking-earn-table:not([aria-busy]) tbody tr');
      // The wait holds the finished table's shape: ten rows, the button and the note.
      const held = await earn.locator('#staking-earn-result').evaluate((node) => [node.querySelectorAll('[aria-busy="true"] tbody tr').length, Boolean(node.querySelector('.staking-earn-more')), Boolean(node.querySelector('.staking-check-note'))]);
      assert(held.join() === '10,true,true', `${name}: the comparison's loading shape is ${held}`);
      await rows.first().waitFor({ timeout: 20000 });
      assert(termReads === 2, `${name}: ${termReads} edge history reads, expected the failed one and its retry`);
      await earn.locator('input[name="amount"]').fill('1000');
      const before = await rows.first().locator('td').first().textContent();
      await earn.locator('input[name="amount"]').fill('2,000');
      const after = await rows.first().locator('td').first().textContent();
      const number = (text) => Number(text.replace(/[^\d.]/g, ''));
      assert(number(before) > 0 && Math.abs(number(after) / number(before) - 2) < 0.05, `${name}: doubling the amount gave ${before} then ${after}`);
      assert(await earn.locator('input[name="amount"]').evaluate((node) => node === document.activeElement), `${name}: typing lost the amount field`);
      const history = rows.locator('details.staking-earn-edge').first();
      await history.locator('summary').click();
      assert(/5% → 10%/.test(await history.innerText()), `${name}: edge history ${await history.innerText()}`);
      await earn.locator('input[name="search"]').fill('no such baker');
      await earn.getByText('No baker with room matches.').waitFor();
      await earn.locator('input[name="amount"]').fill('0');
      await earn.getByText('Enter an amount of XTZ above zero.').waitFor();
      assert(termReads === 2, `${name}: typing read the chain again`);
      const spill = await earn.evaluate((node) => node.scrollWidth - node.clientWidth);
      assert(spill <= 1, `${name}: the comparison overflows by ${spill}px`);
      // The deliberate failed read warns once; nothing else may.
      const unexpected = issues.filter((issue) => !/(?:Stake check|Baker terms) unavailable: Error: Request failed: 400|status of 400/.test(issue));
      assert(!unexpected.length, `${name} browser issues:\n${unexpected.join('\n')}`);
      await context.close();
    }
    log('ok - staking rewards check smoke');
  }
  return { smokeStakingCheck };
}

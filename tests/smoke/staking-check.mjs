// The rewards check inside the Staking Chamber: one address in, one reason out.
const WALLET = 'tz1QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ';
const BAKER = 'tz1RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR';

export function createStakingCheckSmokeSuites({ assert, attachIssueCollectors, installFeatureMocks, log }) {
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
      const page = await context.newPage();
      attachIssueCollectors(page, name, issues);
      await page.goto(`${baseUrl}/stake/?view=rewards`, { waitUntil: 'domcontentloaded' });
      const panel = page.locator('#staking-check');
      const input = panel.locator('#staking-check-address');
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
      // The deliberate failed read warns once; nothing else may.
      const unexpected = issues.filter((issue) => !/Rewards check unavailable: Error: Request failed: 400|status of 400/.test(issue));
      assert(!unexpected.length, `${name} browser issues:\n${unexpected.join('\n')}`);
      await context.close();
    }
    log('ok - staking rewards check smoke');
  }
  return { smokeStakingCheck };
}

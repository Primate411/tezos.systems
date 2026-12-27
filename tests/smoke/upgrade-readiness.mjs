// The Baker Directory's upgrade view, and the alert it gives an unready baker's delegators.
const VIENNA_B = 'PtViennaBpBo7SqMhW2PbXBeBDnKS4QyyaBb3pQNkAx86WL8Ezc';
const DAY = 86_400_000;

export function createUpgradeReadinessSmokeSuites({ SAMPLE_ADDRESS, SAMPLE_REGULAR_DELEGATOR_ADDRESS, assert, attachIssueCollectors, installFeatureMocks, log }) {
  async function smokeUpgradeReadiness(browser, baseUrl) {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const name = `upgrade readiness ${viewport.width}`;
      const issues = [];
      const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
      await installFeatureMocks(context, {});
      const period = { index: 193, epoch: 103, kind: 'adoption', status: 'active', firstLevel: 1, lastLevel: 2, startTime: new Date(Date.now() - 4 * DAY).toISOString(), endTime: new Date(Date.now() + 10 * DAY).toISOString(), totalVotingPower: 12000 };
      const json = (body) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
      await context.route((url) => url.hostname === 'api.tzkt.io' && /\/voting\/(?:periods\/current|epochs\/103)$/.test(url.pathname), (route) => route.fulfill(json(
        route.request().url().includes('/epochs/') ? { index: 103, status: 'voting', proposals: [{ hash: VIENNA_B, status: 'accepted', firstPeriod: 189, lastPeriod: 193, votingPower: 9000 }], periods: [] } : period
      )));
      let answer;
      const answered = new Promise((resolve) => { answer = resolve; });
      await context.route((url) => url.hostname === 'api.tzkt.io' && url.pathname.endsWith('/voting/epochs/103'), async (route) => { await answered; await route.fallback(); });
      const baker = (index, version, power) => ({ address: `tz1${String(index).repeat(33)}`, alias: `QA Oven ${index}`, bakingPower: power, stakingBalance: power, stakedBalance: power, balance: power, software: version && { version } });
      await context.route((url) => url.hostname === 'api.tzkt.io' && url.pathname === '/v1/delegates' && (url.searchParams.get('select') || '').includes('edgeOfBakingOverStaking'), (route) => route.fulfill(json(
        [baker(2, 'v27.0', 75_000_000_000), baker(3, 'v26.1', 15_000_000_000), baker(4, null, 10_000_000_000)]
      )));
      await context.addInitScript((address) => {
        localStorage.setItem('tezos-systems-theme', 'valley');
        localStorage.setItem('tezos-toured', '1');
        localStorage.setItem('tezos-welcomed', '1');
        localStorage.setItem('tezos-systems-my-baker-address', address);
      }, SAMPLE_REGULAR_DELEGATOR_ADDRESS);
      const page = await context.newPage();
      attachIssueCollectors(page, name, issues);
      await page.goto(`${baseUrl}/leaderboard/?view=upgrade`, { waitUntil: 'domcontentloaded' });
      const view = page.locator('.baker-upgrade-view');
      // The bakers hold the table's shape while the voting schedule is still being read.
      await view.locator('.baker-upgrade-table[aria-busy="true"]').waitFor({ timeout: 20000 });
      const heldRows = await view.locator('tbody tr').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().height)));
      assert(heldRows.length === 3, `${name}: ${heldRows.length} rows held`);
      answer();
      await view.locator('.baker-upgrade-table:not([aria-busy])').waitFor({ timeout: 20000 });
      const readyRows = await view.locator('tbody tr').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().height)));
      assert(readyRows.length === 3 && readyRows.every((height, index) => Math.abs(height - heldRows[index]) <= 8), `${name}: rows moved from ${heldRows} to ${readyRows}`);
      assert(/^Vienna B activates around /.test(await view.locator('h2').textContent()), `${name}: title ${await view.locator('h2').textContent()}`);
      assert(/1 of 3 bakers, with 75% of baking power, run Octez 27\.0 or later/.test(await view.innerText()), `${name}: count missing from ${await view.innerText()}`);
      const rows = await view.locator('tbody tr').evaluateAll((nodes) => nodes.map((node) => `${node.dataset.readiness}:${node.querySelector('strong').textContent}:${node.querySelector('.baker-upgrade-state').textContent}`));
      assert(rows.join() === 'behind:QA Oven 3:Not ready,unknown:QA Oven 4:Not reported,ready:QA Oven 2:Ready', `${name}: rows ${rows}`);
      // A direct link to the last tab must show that tab, even when the rail overflows.
      await page.waitForFunction(() => {
        const tab = document.querySelector('#baker-directory-tab-upgrade').getBoundingClientRect();
        const rail = document.querySelector('.baker-directory-tabs').getBoundingClientRect();
        return tab.left >= rail.left - 1 && tab.right <= rail.right + 1;
      }, null, { timeout: 5000 });
      const wrap = await view.locator('.baker-directory-table-wrap').evaluate((node) => node.scrollWidth - node.clientWidth);
      assert(wrap <= 1, `${name}: the board overflows by ${wrap}px`);

      await page.goto(`${baseUrl}/my/?view=baker-signal`, { waitUntil: 'domcontentloaded' });
      const alert = page.locator('.drawer-upgrade-alert');
      await alert.waitFor({ state: 'visible', timeout: 25000 });
      assert(/runs Octez v2\d\.\d\. Vienna B activates around .* needs Octez 27\.0\. If it does not upgrade/.test(await alert.innerText()), `${name}: alert ${await alert.innerText()}`);
      assert(await alert.getByRole('link', { name: 'See every baker' }).getAttribute('href') === '/leaderboard/?view=upgrade', `${name}: alert link`);
      assert(!page.url().includes(SAMPLE_ADDRESS), `${name}: the baker leaked into the address bar`);
      assert(issues.length === 0, `${name} browser issues:\n${issues.join('\n')}`);
      await context.close();
    }
    log('ok - upgrade readiness board and delegator alert');
  }
  return { smokeUpgradeReadiness };
}

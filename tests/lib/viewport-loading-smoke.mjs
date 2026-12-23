import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

/** Hold independent receipts at the source, rather than relying on fast fixtures. */
export async function smokeViewportLoading(browser, baseUrl, { installFeatureMocks, artifactsDir }) {
  const firstLevel = 12345678;
  const rowFor = level => `#live-head-stack [data-live-head-level="${level}"]`;
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce'
    });
    let releaseHead, releaseHistory, releaseVoting, releaseGas;
    const headReady = new Promise(resolve => { releaseHead = resolve; });
    const historyReady = new Promise(resolve => { releaseHistory = resolve; });
    const votingReady = new Promise(resolve => { releaseVoting = resolve; });
    const gasReady = new Promise(resolve => { releaseGas = resolve; });
    let heldHead = 0, heldHistory = 0;
    let ballots = 0, managers = 0, transactions = 0;
    const nextLevel = firstLevel + 1;
    let nextManagers = 0, nextTransactions = 0;
    try {
      // Advance the head explicitly below. History-only reconciliation must
      // not race unrelated new blocks synthesized by a background read.
      const fixtures = await installFeatureMocks(context, { blockHeadAutoAdvance: false });
      await context.route(`**/chains/main/blocks/${firstLevel}/operations/3`, async route => {
        managers += 1;
        await gasReady;
        await route.fallback();
      });
      await context.route(`**/chains/main/blocks/${nextLevel}/operations/3`, route => {
        nextManagers += 1;
        // A malformed manager receipt is missing data, even with a known gas limit.
        if (nextManagers === 1) return route.fulfill({ json: {} });
        return route.fallback();
      });
      await context.route('https://api.tzkt.io/v1/**', async route => {
        const url = new URL(route.request().url());
        if (url.pathname === '/v1/blocks' && url.searchParams.get('limit') === '26'
            && url.searchParams.get('select')?.includes('attestationCommittee')) {
          heldHead += 1;
          await headReady;
        } else if (url.pathname === '/v1/operations/ballots' && Number(url.searchParams.get('level.le')) === firstLevel) {
          ballots += 1;
          await votingReady;
        } else if (url.pathname === '/v1/operations/transactions' && Number(url.searchParams.get('level')) === firstLevel
            && url.searchParams.get('select')?.includes('internal')) {
          transactions += 1;
        } else if (url.pathname === '/v1/operations/transactions' && Number(url.searchParams.get('level')) === nextLevel
            && url.searchParams.get('select')?.includes('internal')) {
          nextTransactions += 1;
        } else if (url.pathname === '/v1/protocols' || /^\/v1\/blocks\/[^/]+\/level$/.test(url.pathname)) {
          heldHistory += 1;
          await historyReady;
        }
        await route.fallback();
      });
      await context.addInitScript(() => {
        localStorage.setItem('tezos-systems-theme', 'clean');
        localStorage.setItem('tezos-toured', '1');
        localStorage.setItem('tezos-welcomed', '1');
        localStorage.setItem('tezos-systems-my-tezos-dismissed', '1');
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const capture = async stage => {
        if (!artifactsDir) return;
        await mkdir(artifactsDir, { recursive: true });
        await page.screenshot({ path: path.join(artifactsDir, `viewport-load-${width}-${stage}.png`) });
      };
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.documentElement.dataset.dashboardReady === 'true');
      assert.equal(await page.locator('#live-head-stack [data-live-head-level]').count(), 0);
      await capture('pending');
      releaseHead();
      await page.waitForFunction(() => document.querySelector('#live-head-stack [data-live-head-level]')
        && /\d/.test(document.getElementById('hero-chain-uptime-bakers')?.textContent || ''), null, { timeout: 15000 });
      assert(heldHead, 'the test must release a real head receipt');
      assert.equal(await page.evaluate(() => localStorage.getItem('tezos-systems-network-health')), null,
        'an early head must not be persisted as a complete history receipt');
      await capture('essential');

      // A real transfer can be classified before either voting or gas is known.
      // Even an empty block cannot be called Quiet until voting is covered.
      const retained = page.locator(rowFor(firstLevel));
      await retained.locator('.live-head-story[data-story-signature^="partial|"] .is-transfers').waitFor({
        state: 'attached', timeout: 10000
      });
      await page.locator(`${rowFor(firstLevel - 1)} .live-head-story[data-story-signature^="partial|"] .is-art`)
        .waitFor({ state: 'attached', timeout: 10000 });
      assert(ballots && managers, 'both the voting window and the first manager receipt must be held');
      assert.equal(await page.locator('#live-head-stack .live-head-quiet').count(), 0);
      assert.equal(await retained.getAttribute('data-gas-percent'), '', 'missing gas must not appear as zero');
      await retained.evaluate(row => { window.__pendingBlock = row; });
      releaseVoting();
      await page.locator(`${rowFor(firstLevel - 1)}[data-gas-percent="38.00"] .live-head-story[data-story-signature^="complete|"] .is-art`)
        .waitFor({ state: 'attached', timeout: 10000 });
      await page.locator(`${rowFor(firstLevel - 2)}[data-gas-state="quiet"] .live-head-quiet`)
        .waitFor({ state: 'attached', timeout: 10000 });
      assert.equal(await retained.getAttribute('data-gas-percent'), '', 'siblings should settle independently');

      fixtures.advanceBlockHead();
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('block-pulse')));
      await page.waitForFunction(level => Number(document.querySelector('#live-head')?.dataset.heartbeatLevel) > level,
        firstLevel, { timeout: 10000 });
      assert(await retained.evaluate(row => row === window.__pendingBlock && row.dataset.gasPercent === ''
        && row.querySelector('.is-transfers') !== null), 'the overlapping row must retain its pending receipt');
      releaseGas();
      await page.locator(`${rowFor(firstLevel)}[data-gas-percent="68.00"] .live-head-story[data-story-signature^="complete|"] .is-transfers`)
        .waitFor({ state: 'attached', timeout: 10000 });
      assert(await retained.evaluate(row => row === window.__pendingBlock), 'late gas must patch the retained row in place');
      assert.equal(await page.locator('#live-head-stack [data-live-head-level]').first().getAttribute('data-live-head-level'),
        String(firstLevel + 1), 'a late receipt must not rewind the head');
      assert.equal(await page.evaluate(() => localStorage.getItem('tezos-systems-network-health')), null,
        'a newer head must keep advancing while initial history is still held');
      await page.locator(`${rowFor(nextLevel)}[data-gas-state="unavailable"] .is-l1-vote`)
        .waitFor({ state: 'attached', timeout: 10000 });
      await capture('live-during-history');
      await page.evaluate(() => {
        const row = document.querySelector('#live-head-stack [data-live-head-level]');
        document.getElementById('settings-gear').focus({ preventScroll: true });
        window.scrollTo(0, 40);
        window.__firstHeadReader = { row, scroll: scrollY, focus: document.activeElement };
      });
      releaseHistory();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('tezos-systems-network-health') || 'null')?.periods?.length > 0,
        null, { timeout: 30000 });
      assert(heldHistory, 'the test must exercise the history gate');
      assert(await page.evaluate(() => window.__firstHeadReader.row === document.querySelector('#live-head-stack [data-live-head-level]')
        && window.__firstHeadReader.focus === document.activeElement
        && Math.abs(window.__firstHeadReader.scroll - scrollY) <= 1),
      'finishing history must retain the visible head, reader focus, and scroll');
      await capture('enriched');
      // Advance beyond the six-second retry interval even on a fast runner.
      await page.clock.setFixedTime(new Date(await page.evaluate(() => Date.now() + 7000)));
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('block-pulse')));
      await page.locator(`${rowFor(nextLevel)}[data-gas-percent="91.00"] .live-head-story[data-story-signature^="complete|"] .is-l1-vote`)
        .waitFor({ state: 'attached', timeout: 10000 });
      assert.deepEqual({ nextManagers, nextTransactions }, { nextManagers: 2, nextTransactions: 1 },
        'retry only the missing manager receipt and keep the confirmed transactions');
      assert.deepEqual({ ballots, managers, transactions }, { ballots: 1, managers: 1, transactions: 1 },
        'overlapping head and history refreshes must reuse pending and completed receipts');
      assert.deepEqual(errors, []);
    } finally {
      releaseHead();
      releaseHistory();
      releaseVoting();
      releaseGas();
      await context.close();
    }
  }
}

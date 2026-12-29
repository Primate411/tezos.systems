// Rewards for taxes: suggestions, visitor confirmation, export, and honest failure.
import { readFile } from 'node:fs/promises';

const PAYER = 'tz1XWEi47p85eUwRZk2Xsp9VobSwUFq7GYKi';
const FRIEND = 'tz1TUAvnK83ebk6ER6X8hoRcC6WM97UT9AvC';

export function createMyTezosTaxSmokeSuites({ SAMPLE_DELEGATOR_ADDRESS, assert, attachIssueCollectors, installFeatureMocks, log }) {
  async function smokeMyTezosTax(browser, baseUrl) {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const name = `my tezos tax ${viewport.width}`;
      const issues = [];
      const context = await browser.newContext({ viewport, serviceWorkers: 'block', acceptDownloads: true });
      await installFeatureMocks(context, {});
      const year = new Date().getUTCFullYear() - 1;
      const at = (day) => new Date(Date.UTC(year, 0, 1 + day, 12)).toISOString();
      let failing = true;
      const requested = [];
      await context.route((url) => url.hostname === 'api.tzkt.io' && url.searchParams.has('quote')
        || (url.pathname.includes('/rewards/') && url.searchParams.get('sort.desc') === 'cycle'), async (route) => {
        const url = new URL(route.request().url());
        requested.push(url);
        const reply = (body) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
        if (url.pathname.endsWith('/cycles')) return reply([
          { index: 11, firstLevel: 1001, lastLevel: 2000, endTime: at(40), quote: { eur: 0.4 } },
          { index: 10, firstLevel: 1, lastLevel: 1000, endTime: at(20), quote: { eur: 0.5 } }
        ]);
        if (url.pathname.includes('/rewards/stakers/')) return reply([{ cycle: 11, rewards: 2_500_000, baker: { address: FRIEND, alias: 'QA Baker' } }]);
        if (url.pathname.includes('/rewards/')) return reply([]);
        if (failing) return route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
        return reply([
          ...Array.from({ length: 12 }, (_, day) => ({ id: day + 1, level: day + 1, timestamp: at(day), amount: 1_000_000 + day * 1_000, hash: `oPay${day}`, quote: { eur: 0.5 }, sender: { address: PAYER } })),
          { id: 90, level: 900, timestamp: at(19), amount: 77_000_000, hash: 'oGift', quote: { eur: 0.5 }, sender: { address: SAMPLE_DELEGATOR_ADDRESS.replace(/.$/, '9'), alias: '=Friend' } }
        ]);
      });
      await context.addInitScript((address) => {
        localStorage.setItem('tezos-systems-theme', 'valley');
        localStorage.setItem('tezos-toured', '1');
        localStorage.setItem('tezos-welcomed', '1');
        localStorage.setItem('tezos-systems-my-baker-address', address);
      }, SAMPLE_DELEGATOR_ADDRESS);
      const page = await context.newPage();
      attachIssueCollectors(page, name, issues);
      let blocked = false;
      await page.route((url) => url.pathname.endsWith('/tax-rewards.js') && !url.searchParams.has('retry'), (route) => { blocked = true; return route.abort(); });
      await page.goto(`${baseUrl}/my/?view=transactions`, { waitUntil: 'domcontentloaded' });
      const tool = page.locator('#my-tezos-tax');
      await tool.locator('> summary').click();
      await tool.getByText('This tool did not load').waitFor({ timeout: 15000 });
      assert(blocked, `${name}: the module was not lazy`);
      await tool.locator('> summary').click();
      await tool.locator('> summary').click();
      const find = tool.getByRole('button', { name: 'Find rewards' });
      await find.waitFor({ state: 'visible', timeout: 15000 });
      assert(requested.length === 0, `${name}: opening the tool read rewards before being asked`);
      await tool.locator('select[name=year]').selectOption(String(year));
      await tool.locator('select[name=currency]').selectOption('eur');

      await find.click();
      await tool.locator('[data-tone="error"]').waitFor({ timeout: 20000 });
      assert(await tool.getByRole('button', { name: 'Download CSV' }).count() === 0, `${name}: a failed read offered an export`);

      failing = false;
      await find.click();
      const download = tool.getByRole('button', { name: 'Download CSV' });
      await download.waitFor({ timeout: 20000 });
      const suggested = tool.locator('.my-tezos-tax-senders').first().locator('li');
      assert(await suggested.count() === 1 && await suggested.locator('input').getAttribute('value') === PAYER, `${name}: the steady daily sender was not the one suggestion`);
      assert(await tool.locator('input:checked').count() === 0, `${name}: a sender was ticked without the visitor`);
      const transactions = requested.findLast((url) => url.pathname.endsWith('/transactions'));
      assert(transactions.searchParams.get('timestamp.ge') === `${year}-01-01T00:00:00.000Z`
        && transactions.searchParams.get('timestamp.lt') === `${year + 1}-01-01T00:00:00.000Z`
        && transactions.searchParams.get('quote') === 'eur', `${name}: wrong period or currency requested: ${transactions}`);

      const save = async () => {
        const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
        return { name: file.suggestedFilename(), lines: (await readFile(await file.path(), 'utf8')).trim().split('\n') };
      };
      const protocolOnly = await save();
      assert(protocolOnly.lines.length === 2 && protocolOnly.lines[1].includes('"Staking reward","2.500000"'), `${name}: protocol-only export wrong: ${protocolOnly.lines}`);
      await suggested.locator('input').check();
      const confirmed = await save();
      assert(confirmed.lines.length === 14 && confirmed.lines[1].includes('"1.000000"') && confirmed.lines[1].includes('"oPay0"') && confirmed.lines[1].endsWith('"0.50000000","0.5000"'), `${name}: confirmed export wrong: ${confirmed.lines}`);
      assert(!confirmed.lines.some((line) => line.includes('oGift')), `${name}: an unconfirmed sender was exported`);
      assert(confirmed.name.includes(`${year}-01-01-to-${year}-12-31-eur`), `${name}: file name lacks the period: ${confirmed.name}`);

      const overflow = await tool.evaluate((element) => element.scrollWidth - element.clientWidth);
      assert(overflow <= 0, `${name}: content overflows by ${overflow}px`);
      await tool.locator('select[name=currency]').selectOption('usd');
      assert(await download.count() === 0, `${name}: an old result stayed after the choices changed`);
      const unexpected = issues.filter((issue) => !/400|ERR_FAILED/.test(issue) && !/(?:Tax rewards|Rewards for taxes) unavailable/.test(issue));
      assert(unexpected.length === 0, unexpected.join('\n'));
      await context.close();
      log(`ok - ${name}: suggestion, confirmation, CSV, failure`);
    }
  }
  return { smokeMyTezosTax };
}

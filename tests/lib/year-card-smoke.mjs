import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ME = 'tz1aSkwEot3L2kmUvcoxzjMomb9mvBNuzFK6';
const NOBODY = 'tz1TUAvnK83ebk6ER6X8hoRcC6WM97UT9AvC';
const BAKER = 'tz1XWEi47p85eUwRZk2Xsp9VobSwUFq7GYKi';
const PAYER = 'tz1gUNyn3hmnEWqkusWPzxRaon1cs7ndWh7h';
const at = (month, day) => new Date(Date.UTC(2026, month, day, 12)).toISOString();

/** Two finished cycles delegated to one baker that pays from its own wallet. */
async function answerFromFixture(context, source) {
  await context.route(url => url.hostname === 'api.tzkt.io', async route => {
    const url = new URL(route.request().url());
    source.asked.push(url);
    const reply = body => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (source.failing) return route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    if (url.pathname.endsWith('/cycles')) return reply([
      { index: 11, firstLevel: 1001, lastLevel: 2000, endTime: at(2, 9), quote: { usd: 1 } },
      { index: 10, firstLevel: 1, lastLevel: 1000, endTime: at(1, 9), quote: { usd: 1 } }
    ]);
    if (url.pathname.endsWith(`/rewards/delegators/${ME}`)) return reply([10, 11].map(cycle => ({ cycle, baker: { address: BAKER, alias: '<b>QA</b> Baker' } })));
    if (url.pathname.endsWith('/operations/transactions')) return reply(Array.from({ length: 12 }, (_, index) => (
      { id: index + 1, level: index + 1, timestamp: at(index < 5 ? 1 : 2, 10 + index), amount: 1_999_999, hash: `oPay${index}`, quote: { usd: 1 }, sender: { address: PAYER, alias: 'QA Baker Payouts' } })));
    if (url.pathname.endsWith('/operations/ballots')) return reply([1, 1, 2].map(index => ({ timestamp: at(2, index), period: { index } })));
    return reply([]);
  });
  await context.route(url => url.hostname === 'api.tezos.domains', route => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"data":{"reverseRecords":{"items":[]}}}' }));
}

export async function smokeYearCard(browser, baseUrl, { installFeatureMocks }) {
  for (const width of [1440, 390, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', deviceScaleFactor: width < 700 ? 3 : 1 });
    const source = { failing: true, asked: [] };
    const problems = [];
    try {
      await installFeatureMocks(context, {});
      await answerFromFixture(context, source);
      // The real picture library: the shared fixture only stubs it.
      const library = await readFile(require.resolve('html2canvas/dist/html2canvas.min.js'), 'utf8');
      await context.route('**/html2canvas@1.4.1/**', route => route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: library }));
      const page = await context.newPage();
      page.on('pageerror', error => problems.push(error.message));
      page.on('console', message => { if (/Content Security Policy|Failed to resolve module/.test(message.text())) problems.push(message.text()); });
      await page.goto(`${baseUrl}/2026/`, { waitUntil: 'load' });
      const status = page.locator('.year-status'), field = page.getByLabel('Tezos address or .tez name');
      const ask = async text => { await field.fill(text); await page.getByRole('button', { name: 'Make my card' }).click(); };

      await ask('hello');
      await status.getByText('Paste a Tezos address').waitFor();
      assert.equal(source.asked.length, 0, `${width}px: read the chain before it had an address`);
      await ask(ME);
      await status.getByText('did not load').waitFor();
      assert.equal(await page.locator('.year-picture').count(), 0, `${width}px: drew a card from a failed read`);
      source.failing = false;
      await ask(NOBODY);
      await status.getByText('did not bake, stake or delegate').waitFor();
      assert.equal(await page.locator('.year-picture').count(), 0, `${width}px: drew an empty card`);

      await ask(ME);
      const card = page.locator('.year-frame');
      await card.waitFor();
      assert.match(await card.getAttribute('aria-label'), /2 cycles delegated.*Votes by my baker: 2/, `${width}px`);
      assert.equal(await page.locator('.year-picture b').first().locator('*').count(), 0, `${width}px: a name became markup`);
      const payer = page.locator('.year-payouts input');
      assert.equal(await payer.isChecked(), false, `${width}px: counted a payer before being told to`);
      await payer.check();
      // 12 payments of 1.999999 is 23.999988, which must not be rounded up to 24.
      assert.match(await card.getAttribute('aria-label'), /23\.99 tez earned delegating.*Best month: March/, `${width}px`);
      assert.ok(await payer.evaluate(input => input === document.activeElement), `${width}px: ticking a payer lost the keyboard's place`);
      assert.equal(new URL(page.url()).hash, `#${ME}`);
      assert.ok(source.asked.every(url => url.hostname === 'api.tzkt.io'));

      const layout = await page.evaluate(() => {
        const picture = document.querySelector('.year-picture'), frame = document.querySelector('.year-frame').getBoundingClientRect();
        const inside = [...picture.querySelectorAll('.year-name, .year-lead strong, .year-lead span, .year-figures li')].map(node => node.getBoundingClientRect());
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          ratio: frame.width / frame.height,
          spill: inside.filter(box => box.right > frame.right || box.bottom > frame.bottom).length,
          small: [...document.querySelectorAll('#year-card button, #year-card input[type=text], .year-payouts label')].filter(node => node.getBoundingClientRect().height < 44).length
        };
      });
      assert.ok(layout.overflow <= 0, `${width}px: ${layout.overflow}px too wide`);
      assert.ok(Math.abs(layout.ratio - 1200 / 630) < .01, `${width}px: the card is ${layout.ratio} wide`);
      assert.equal(layout.spill, 0, `${width}px: words leave the card`);
      assert.equal(layout.small, 0, `${width}px: a control is too small to tap`);

      await page.getByRole('button', { name: 'Share this card' }).click();
      const preview = page.locator('#share-modal img').first();
      await preview.waitFor();
      await page.waitForFunction(() => document.querySelector('#share-modal img')?.naturalWidth > 0);
      assert.deepEqual(await preview.evaluate(image => [image.naturalWidth, image.naturalHeight]), [2400, 1260], `${width}px: the shared picture has the wrong size`);
      assert.match(await page.locator('#share-modal textarea').first().inputValue(), /My Tezos 2026: 23\.99 tez earned delegating/);
      assert.equal(await page.locator('body > .year-picture').count(), 0, `${width}px: the picture's copy was left on the page`);
      assert.deepEqual(problems, [], `${width}px`);

      // A shared or reloaded link opens the same card.
      await page.reload();
      await card.waitFor();
    } finally { await context.close(); }
  }
}

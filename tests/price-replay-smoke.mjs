import { readFile } from 'node:fs/promises';
import { waitForSettledAnimations } from './lib/smoke-animation-ready.mjs';

export async function smokePriceReplay(browser, baseUrl, {
  installFeatureMocks, assert, log, attachIssueCollectors
}) {
  const issues = [];
  const summary = JSON.parse(await readFile(new URL('../data/capital-entry-summary.json', import.meta.url), 'utf8'));
  // Keep real dates. Every shuffled window rises, so the expected scores are deterministic.
  summary.markets.xtz.priceHistory.usd.forEach((sample, i) => {
    sample.value = 0.43 + i * 0.003 + i * i * 0.00002;
  });

  for (const width of [1440, 390]) {
    const mobile = width === 390;
    const context = await browser.newContext({
      viewport: { width, height: mobile ? 844 : 900 }, serviceWorkers: 'block',
      reducedMotion: mobile ? 'reduce' : 'no-preference', hasTouch: mobile, isMobile: mobile
    });
    try {
      await installFeatureMocks(context);
      await context.addInitScript(theme => {
        localStorage.setItem('tezos-systems-theme', theme);
        for (const key of ['tezos-toured', 'tezos-welcomed', 'tezos-systems-my-tezos-dismissed']) {
          localStorage.setItem(key, '1');
        }
      }, mobile ? 'clean' : 'matrix');
      const page = await context.newPage();
      attachIssueCollectors(page, `price replay ${width}`, issues);
      await page.route('**/data/capital-entry-summary.json*', route => route.fulfill({ json: summary }));
      await page.goto(`${baseUrl}/#price`, { waitUntil: 'domcontentloaded' });
      const game = page.locator('#price-replay');
      const higher = game.locator('[data-replay-pick="higher"]');
      const lower = game.locator('[data-replay-pick="lower"]');
      const next = game.locator('[data-replay-next]');
      const boost = game.locator('[data-replay-boost]');
      const again = game.locator('[data-replay-again]');
      const input = page.locator('#pi-alert-price');
      const press = locator => mobile ? locator.tap() : locator.click();
      const check = (ok, message) => assert(ok, `price replay ${width}: ${message}`);
      const state = async (phase, round, score) => {
        const actual = await game.evaluate(el => ({
          phase: el.dataset.phase, round: Number(el.dataset.round),
          score: el.querySelector('[data-replay-score]')?.textContent.trim(),
          overflow: el.scrollWidth > el.clientWidth + 1
        }));
        check(actual.phase === phase && actual.round === round && actual.score === score.toLocaleString('en-US')
          && !actual.overflow, `expected ${phase} ${round} with ${score} points, got ${JSON.stringify(actual)}`);
      };
      const tick = async usd => {
        const retained = await game.evaluate(async (el, usd) => {
          const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
          const chart = el.querySelector('.replay-chart svg');
          const focus = document.activeElement;
          const href = location.href;
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          await frame();
          const y = scrollY;
          const top = chart.getBoundingClientRect().top;
          document.dispatchEvent(new CustomEvent('tezos-price-reading', { detail: { usd, observedAt: Date.now() } }));
          await frame();
          const stable = y > 0 && scrollY === y && Math.abs(chart.getBoundingClientRect().top - top) <= 1;
          scrollBy({ top: 31, behavior: 'instant' });
          const moved = scrollY;
          await frame();
          await frame();
          return {
            stable, readerScroll: moved > y && scrollY === moved, route: href === location.href,
            game: document.querySelector('#price-replay') === el,
            chart: el.querySelector('.replay-chart svg') === chart && chart.getBoundingClientRect().width > 0,
            focus: focus.isConnected && document.activeElement === focus,
            price: document.querySelector('.pi-price')?.textContent.includes(usd.toFixed(2))
          };
        }, usd);
        check(Object.values(retained).every(Boolean), `live tick disturbed play: ${JSON.stringify(retained)}`);
      };
      await higher.waitFor({ state: 'visible', timeout: 15000 });
      // Allow the #price route's initial scroll before positioning the reader.
      await page.waitForFunction(() => document.querySelector('#price-intelligence').getBoundingClientRect().top < 180);
      const chart = game.locator('[role="slider"]');
      await chart.press('ArrowLeft');
      check(await chart.getAttribute('aria-valuenow') === '20' && await chart.getAttribute('aria-valuemax') === '21',
        'chart keyboard inspection exposed the answer or skipped a day');
      await press(game.locator('[data-help]'));
      check(await game.locator('#replay-guide').isVisible(), 'instructions did not open');
      await game.locator('[data-help]').press('Escape');
      check(!await game.locator('#replay-guide').isVisible(), 'instructions did not close');
      await input.press('ArrowUp');
      await input.fill('0.90');
      await tick(1.12);
      await state('pick', 1, 0);
      check(await input.inputValue() === '0.90', 'live quote discarded an alert draft');

      // Desktop boosts the third win and reaches the streak cap. Mobile spends the boost on a miss.
      const scores = mobile ? [100, 100, 200, 325, 475, 650, 850] : [100, 225, 525, 700, 900, 1100, 1300];
      const boostRound = mobile ? 2 : 3;
      const firstRun = [];
      const secondRun = [];
      for (const run of [firstRun, secondRun]) {
        for (let round = 1; round <= 7; round++) {
          const first = run === firstRun;
          const points = first ? scores[round - 1] : 0;
          await state('pick', round, first && round > 1 ? scores[round - 2] : 0);
          run.push(await game.locator('.replay-chart svg').evaluate(svg => svg.outerHTML));
          if (first && round === boostRound) await press(boost);
          if (first && round > boostRound) {
            check(!await boost.isVisible() || await boost.isDisabled(), 'spent boost was offered again');
          }
          if (first && round === 1) await higher.press('ArrowUp');
          else await press(!first || (mobile && round === 2) ? lower : higher);
          await next.waitFor({ state: 'visible', timeout: 10000 });
          await state('reveal', round, points);
          if (first && round === boostRound) {
            if (mobile) {
              const motion = await game.evaluate(el => el.getAnimations({ subtree: true }).some(animation =>
                animation.playState === 'running' && animation.effect.getComputedTiming().activeDuration > 20));
              check(!motion, 'reveal animates with reduced motion enabled');
            }
            await waitForSettledAnimations(page, '#price-replay');
            await next.press('ArrowUp');
            await tick(1.18);
            await state('reveal', round, points);
            await next.press('Enter');
          } else await press(next);
        }
        await again.waitFor({ state: 'visible', timeout: 10000 });
        await state('complete', 7, run === firstRun ? scores.at(-1) : 0);
        check(await page.evaluate(() => localStorage.getItem('tezos-systems-price-replay-best')) === String(scores.at(-1)),
          'personal best was lost or replaced by a lower score');
        if (run === firstRun) {
          await press(game.locator('[data-review]').nth(boostRound - 1));
          await state('review', boostRound, scores.at(-1));
          check(await chart.getAttribute('aria-valuemax') === '24'
            && (await game.locator('.replay-receipt').innerText()).includes('2×')
            && await game.getAttribute('data-outcome') === (mobile ? 'miss' : 'hit'),
          'review did not retain the boosted result and revealed chart');
          await press(next);
          await state('complete', 7, scores.at(-1));
        }
        await press(again);
        await state('pick', 1, 0);
        check(await boost.isEnabled(), 'fresh game did not restore boost');
      }
      check(firstRun.some((svg, i) => svg !== secondRun[i]), 'replay repeated every chart in order');

      const calls = () => page.evaluate(() => JSON.parse(localStorage.getItem('tezos-systems-predictions') || '[]'));
      check((await calls()).length === 0, 'replay made a live prediction');
      await page.evaluate(async () => {
        const { updatePriceIntelligence } = await import('/js/features/price-intelligence.js');
        updatePriceIntelligence({ cycle: 1201 }, 1.23);
      });
      await press(page.locator('#pi-btn-higher'));
      await page.evaluate(async () => {
        const { updatePriceIntelligence } = await import('/js/features/price-intelligence.js');
        updatePriceIntelligence({ cycle: 1202 });
      });
      const pending = await calls();
      check(pending.length === 1 && pending[0].cycle === 1201 && !pending[0].resolved,
        'cycle change settled the live prediction without a fresh quote');
      check(await page.locator('#pi-btn-higher').isDisabled()
        && (await page.locator('.pi-call p').innerText()).includes('1201'),
        'pending cycle should be visible and not accept a call on the old quote');
      await page.evaluate(async () => {
        // Settlement requires a quote strictly newer than the stats-only rollover.
        await new Promise(resolve => requestAnimationFrame(resolve));
        document.dispatchEvent(new CustomEvent('tezos-price-reading', { detail: { usd: 1.27, observedAt: Date.now() } }));
      });
      await page.locator('.pi-call-result').waitFor({ state: 'visible', timeout: 10000 });
      const [settled] = await calls();
      check(settled.resolved && settled.correct && await page.locator('#pi-btn-higher').isEnabled(),
        'fresh quote did not settle the live prediction and unlock the new cycle');
      await state('pick', 1, 0);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await higher.waitFor({ state: 'visible', timeout: 15000 });
      check((await game.locator('[data-replay-best]').innerText()).trim() === scores.at(-1).toLocaleString('en-US'),
        'personal best was not restored on reload');
    } finally {
      await context.close();
    }
  }
  assert(!issues.length, issues.join('\n'));
  log('ok - price replay, live quote isolation and cycle settlement on desktop and mobile');
}

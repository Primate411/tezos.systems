import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';

const VIEWS = ['overview', 'baker-signal', 'portfolio', 'transactions', 'collection', 'story', 'tezos-x'];

export async function smokeMyTezosLayout(browser, baseUrl, { installFeatureMocks, address, secondAddress, artifactsDir }) {
  for (const [width, height, theme] of [[1440, 1000, 'matrix'], [390, 844, 'clean'], [320, 740, 'default'], [844, 390, 'clean']]) {
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    try {
      await installFeatureMocks(context);
      await context.addInitScript(({ address, secondAddress, theme }) => {
        localStorage.setItem('tezos-systems-theme', theme);
        localStorage.setItem('tezos-toured', '1');
        localStorage.setItem('tezos-welcomed', '1');
        localStorage.setItem('tezos-systems-my-tezos-dismissed', '1');
        localStorage.setItem('tezos-systems-my-baker-address', address);
        localStorage.setItem('tezos-systems-saved-addresses', JSON.stringify([
          { address, label: 'Primary wallet', included: true },
          { address: secondAddress, label: 'Second wallet', included: true }
        ]));
      }, { address, secondAddress, theme });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${baseUrl}/my/`, { waitUntil: 'domcontentloaded' });
      await page.locator('#my-tezos-drawer.open').waitFor();
      await page.waitForFunction(() => document.querySelector('#my-tezos-css')?.sheet && document.querySelector('#drawer-connected')?.offsetHeight > 0);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => document.querySelector('[data-my-tezos-scope-total="total"] strong')?.textContent.includes('1,500,000'));
      await page.waitForFunction(() => window._myTezosData?.participation && !window._myTezosData.loading);
      for (const view of VIEWS) {
        await page.locator(`#my-tezos-tab-${view}`).click();
        await page.waitForFunction(view => document.querySelector(`[data-my-tezos-panel="${view}"]`)?.hidden === false, view);
        // A fitted skeleton does not establish that the completed content fits.
        // Each populated capture must wait for its own source-backed content.
        if (view === 'overview') await page.locator('#my-tezos-overview-activity-list .portfolio-activity-item').first().waitFor();
        if (view === 'baker-signal') {
          // Every figure and the schedule wait in folds; open them so their full width is measured too.
          await page.locator('#my-baker-results .my-baker-grid:not(.my-baker-loading-grid)').waitFor({ state: 'attached' });
          await page.locator('.drawer-baker-grade[data-grade-state="current"]').waitFor();
          await page.locator('.drawer-baker-schedule[data-schedule-state="fresh"]').waitFor({ state: 'attached' });
          await page.evaluate(() => {
            document.querySelectorAll('[data-my-tezos-panel="baker-signal"] details:not(.my-tezos-reading)').forEach(fold => { fold.open = true; });
            document.getElementById('drawer-body').scrollTop = 0;
          });
        }
        if (view === 'transactions') await page.locator('#portfolio-activity-list .portfolio-activity-item').first().waitFor();
        if (view === 'collection') await page.waitForFunction(() => document.querySelector('#collection-status')?.dataset.state === 'complete');
        // This scope deliberately has no linked L2 account. The layout-states
        // suite separately requires completed, populated Etherlink receipts.
        if (view === 'tezos-x') {
          await page.waitForFunction(() => document.querySelector('#tezosx-status')?.dataset.state === 'empty');
          assert((await page.locator('#tezosx-account-list').innerText()).includes('No Etherlink accounts yet'));
        }
        const geometry = await page.evaluate(view => {
          const body = document.getElementById('drawer-body');
          const panel = document.querySelector(`[data-my-tezos-panel="${view}"]`);
          const tabs = [...document.querySelectorAll('[data-my-tezos-view]')].map(tab => {
            const r = tab.getBoundingClientRect();
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height, clipped: tab.scrollWidth > tab.clientWidth + 1 };
          });
          const values = [...document.querySelectorAll('.my-tezos-scope-totals strong')].filter(el => el.getBoundingClientRect().width > 0);
          return {
            bodyHeight: body.clientHeight,
            chromeHeight: window.innerHeight - body.clientHeight,
            pinnedBalances: Boolean(document.querySelector('#my-tezos-wallet-scope-bar .my-tezos-scope-totals')),
            bodyOverflow: body.scrollWidth - body.clientWidth,
            escaped: [...panel.querySelectorAll('*')].filter(node => { const r = node.getBoundingClientRect(); return r.width && r.right > body.getBoundingClientRect().right + 1; }).slice(0, 12).map(node => ({ id: node.id, class: node.className, text: node.textContent.slice(0, 60) })),
            panelOverflow: panel.scrollWidth - panel.clientWidth,
            tabs,
            clippedTotals: values.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent),
            helpExpanded: document.querySelector('.my-tezos-reading').open,
            panelTop: panel.getBoundingClientRect().top - body.getBoundingClientRect().top
          };
        }, view);
        assert(!geometry.pinnedBalances, 'Balances belong to Overview, leaving other tabs room to read');
        assert(geometry.chromeHeight <= (width <= 480 ? 210 : 190), `${width}: shared header must stay compact`);
        assert(geometry.bodyHeight >= height * (height < 500 ? 0.47 : 0.6), `${width} ${view}: fixed chrome crowds out reading space ${JSON.stringify(geometry)}`);
        assert(geometry.bodyOverflow <= 1 && geometry.panelOverflow <= 1, `${width} ${view}: horizontal overflow ${JSON.stringify(geometry)}`);
        assert.deepEqual(geometry.clippedTotals, [], `${width}: exact wallet totals must fit`);
        assert(!geometry.helpExpanded, `${view}: shared guide starts collapsed`);
        if (width <= 480) {
          assert(geometry.tabs.every(tab => tab.left >= 0 && tab.right <= width && tab.height >= 44 && !tab.clipped), `${width}: all seven tabs must be visible and readable ${JSON.stringify(geometry.tabs)}`);
        }
        assert(geometry.panelTop >= 0 && geometry.panelTop <= 56, `${view} ${geometry.panelTop}: a first visit starts at the panel, without inherited scroll or a repeated guide`);
        if (view === 'transactions') {
          await page.locator('#portfolio-activity-list .portfolio-activity-item').first().waitFor();
          const receipt = await page.locator('#portfolio-activity-list .portfolio-activity-item > a').first().evaluate(el => {
            const r = el.getBoundingClientRect();
            return { width: r.width, height: r.height, color: getComputedStyle(el).color };
          });
          assert(receipt.width >= 44 && receipt.height >= 44 && receipt.color !== 'rgb(0, 0, 238)', 'Source receipt is a readable touch target');
        }
        if (view === 'collection') {
          await page.waitForFunction(() => document.querySelector('#collection-status')?.dataset.state === 'complete');
          const profiles = page.locator('.collection-profile-details');
          await profiles.locator('summary').click();
          assert.equal(await profiles.evaluate(el => el.open), true);
          await page.locator('#collection-profiles').waitFor({ state: 'visible' });
          await profiles.locator('summary').click();
          const columns = await page.locator('#collection-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
          assert(width >= 360 && width <= 760 ? columns === 2 : width < 360 ? [1, 2].includes(columns) : columns >= 3, `${width}: artwork columns ${columns}`);
        }
        if (view === 'tezos-x' && width <= 480) {
          const columns = await page.locator('#tezosx-summary').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
          assert(columns <= 2, `${width} ${columns}: L2 summary does not squeeze four columns onto a phone`);
        }
        if (artifactsDir) {
          await mkdir(artifactsDir, { recursive: true });
          await page.evaluate(() => { document.getElementById('drawer-body').scrollTop = 0; });
          await page.screenshot({ path: path.join(artifactsDir, `my-tezos-${width}-${view}.png`) });
        }
        if (view === 'baker-signal') {
          // The live-signal suite tests the failed-read transition. Exercise its
          // presentation state here on the populated responsive/theme matrix.
          const contrast = await page.locator('.drawer-baker-schedule').evaluate(schedule => {
            const state = schedule.dataset.scheduleState;
            schedule.dataset.scheduleState = 'stale';
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 1;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            const color = value => {
              ctx.clearRect(0, 0, 1, 1);
              ctx.fillStyle = value;
              ctx.fillRect(0, 0, 1, 1);
              return [...ctx.getImageData(0, 0, 1, 1).data].map((value, index) => index === 3 ? value / 255 : value);
            };
            const over = (fg, bg) => fg.slice(0, 3).map((value, index) => value * fg[3] + bg[index] * (1 - fg[3]));
            const luminance = rgb => rgb.reduce((sum, value, index) => {
              const c = value / 255;
              return sum + (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][index];
            }, 0);
            const receipts = [...schedule.querySelectorAll('.drawer-schedule-right .drawer-operator-value')].map(node => {
              const ancestors = [];
              for (let current = node; current; current = current.parentElement) ancestors.unshift(current);
              const background = ancestors.reduce((back, current) => over(color(getComputedStyle(current).backgroundColor), back), [255, 255, 255]);
              const foreground = over(color(getComputedStyle(node).color), background);
              const a = luminance(foreground), b = luminance(background);
              return { text: node.textContent, ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05), foreground, background };
            });
            schedule.dataset.scheduleState = state;
            return receipts;
          });
          assert.equal(contrast.length, 3, 'All three retained schedule values need stale-state contrast coverage');
          assert(contrast.every(receipt => receipt.ratio >= 4.5), `${width} ${theme}: stale schedule values must remain readable: ${JSON.stringify(contrast)}`);
        }
      }
      // Each tab owns its reading position, including a second/cached visit.
      await page.locator('#my-tezos-tab-collection').click();
      const collectionScroll = await page.evaluate(() => {
        const body = document.getElementById('drawer-body');
        body.scrollTop = 620;
        return body.scrollTop;
      });
      assert(collectionScroll > 500);
      await page.locator('#my-tezos-tab-transactions').click();
      const transactionScroll = await page.evaluate(() => {
        const body = document.getElementById('drawer-body');
        body.scrollTop = 160;
        return body.scrollTop;
      });
      await page.locator('#my-tezos-tab-collection').click();
      assert.equal(await page.locator('#drawer-body').evaluate(el => el.scrollTop), collectionScroll);
      await page.locator('#my-tezos-tab-transactions').click();
      assert.equal(await page.locator('#drawer-body').evaluate(el => el.scrollTop), transactionScroll);
      // Two animation frames are enough to catch a deferred tab restore stomping on a new scroll.
      const immediateScroll = await page.evaluate(async () => {
        document.getElementById('my-tezos-tab-collection').click();
        const body = document.getElementById('drawer-body');
        body.scrollTop = 700;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return body.scrollTop;
      });
      assert.equal(immediateScroll, 700, 'A reader scroll immediately after tab selection is retained');
      await page.locator('#my-tezos-tab-story').click();
      const storyButton = await page.locator('#my-tezos-story-active-wallet').evaluate(el => ({ width: el.clientWidth, overflow: el.scrollHeight - el.clientHeight }));
      assert(storyButton.width > 100 && storyButton.overflow <= 1, 'Story shortcut must fit its complete label');
      await page.locator('#my-tezos-story-active-wallet').click();
      assert.equal(await page.locator('#my-tezos-wallet-scope').inputValue(), address);
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'my-tezos-story-content', 'Story handoff does not leave focus on its now-hidden button');
      await page.locator('#my-tezos-story-content').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#my-tezos-tab-story').getAttribute('aria-selected'), 'true');
      await page.locator('#my-tezos-tab-story').press('Home');
      assert.equal(await page.locator('#my-tezos-tab-overview').getAttribute('aria-selected'), 'true');
      await page.locator('#my-tezos-tab-overview').press('End');
      assert.equal(await page.locator('#my-tezos-tab-tezos-x').getAttribute('aria-selected'), 'true');
      await page.locator('.my-tezos-reading > summary').click();
      assert.equal(await page.locator('.my-tezos-reading').evaluate(el => el.open), true);
      await page.locator('#my-tezos-scope-description').waitFor({ state: 'visible' });
      await page.locator('#my-tezos-tab-overview').click();
      assert.equal(await page.locator('.drawer-account-details').evaluate(el => el.open), false, 'Account controls start collapsed');
      await page.locator('.drawer-account-details > summary').click();
      await page.locator('#my-baker-input').waitFor({ state: 'visible' });
      await page.locator('#my-tezos-manage-addresses').click();
      assert.equal(await page.locator('#my-tezos-tab-portfolio').getAttribute('aria-selected'), 'true');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'portfolio-wallets-title');
      await page.locator('#portfolio-add-address').waitFor({ state: 'visible' });
      assert.deepEqual(errors, [], `${width}: no uncaught browser errors`);
    } finally {
      await context.close();
    }
  }
  console.log('ok - My Tezos layouts, disclosures, exact totals, touch targets, Story scope, and per-tab reading positions');
}

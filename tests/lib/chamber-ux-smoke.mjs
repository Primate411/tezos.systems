import assert from 'node:assert/strict';

export async function smokeChamberUx(browser, baseUrl, { installFeatureMocks }) {
    for (const width of [1440, 390, 320]) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
        try {
            await installFeatureMocks(context, { whaleChamberMocks: true, ledgerFlowMocks: true });
            await context.addInitScript(() => {
                localStorage.setItem('tezos-systems-theme', 'clean');
                localStorage.setItem('tezos-toured', '1');
                localStorage.setItem('tezos-welcomed', '1');
            });
            const page = await context.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            // Rooms are short now: a smaller window keeps every one of them scrolling.
            await page.setViewportSize({ width, height: 700 });
            for (const route of ['capital', 'minerals', 'uranium', 'metals', 'whales', 'ecosystem']) {
                await page.goto(`${baseUrl}/${route}/`, { waitUntil: 'domcontentloaded' });
                await page.waitForFunction(() => Boolean(document.documentElement.dataset.chamberReady));
                await page.evaluate(() => document.fonts.ready);
                const room = page.locator('.chamber-room-scroll');
                await room.waitFor();
                const geometry = await room.evaluate(node => ({
                    vertical: /auto|scroll/.test(getComputedStyle(node).overflowY),
                    nested: [...node.children].filter(child => /auto|scroll/.test(getComputedStyle(child).overflowY) && child.scrollHeight > child.clientHeight + 10).map(child => child.className),
                    overflow: document.documentElement.scrollWidth > innerWidth + 1,
                    available: node.scrollHeight - node.clientHeight
                }));
                assert(geometry.vertical && geometry.available > 200, `${route} ${width}: main reading surface scrolls ${JSON.stringify(geometry)}`);
                assert.deepEqual(geometry.nested, [], `${route} ${width}: no second body scroller`);
                assert.equal(geometry.overflow, false, `${route} ${width}: no horizontal page overflow`);
                // Both the center and the dialog margin must advance this same scroller.
                const bounds = await room.boundingBox();
                for (const x of [bounds.x + bounds.width / 2, bounds.x + 3]) {
                    const before = await room.evaluate(node => node.scrollTop);
                    await page.mouse.move(x, bounds.y + Math.min(560, bounds.height - 80));
                    await page.mouse.wheel(0, 220);
                    await page.waitForFunction(before => document.querySelector('.chamber-room-scroll').scrollTop > before + 30, before);
                    const closeButton = page.locator('.chamber-content > .chamber-close');
                    const { focusVisible, ...chrome } = await closeButton.evaluate(node => { const s = getComputedStyle(node); return { focusVisible: node.matches(':focus-visible'), background: s.backgroundColor, border: s.borderTopWidth, outline: s.outlineWidth, shadow: s.boxShadow, position: s.position }; });
                    assert.deepEqual(chrome, { background: 'rgba(0, 0, 0, 0)', border: '0px', outline: focusVisible ? '2px' : '0px', shadow: 'none', position: 'sticky' }, `${route} ${width}: the scrolling exit stays bare with a keyboard-only outline`);
                    const close = await closeButton.boundingBox();
                    assert(close && close.y >= 0 && close.y < 70 && close.height >= 44, `${route} ${width}: visible, usable close control ${JSON.stringify(close)}`);
                    const rail = await page.locator('.market-room-tabs, .whale-watch-tabs, .ecosystem-tabs').boundingBox();
                    assert(rail.x + rail.width <= close.x, `${route} ${width}: the tab rail leaves the exit's column clear`);
                }
                // The bare exit still needs a shape-based keyboard cue. A glow
                // disappears in forced colors, leaving focus indistinguishable.
                const closeButton = page.locator('.chamber-content > .chamber-close');
                for (const forcedColors of ['none', 'active']) {
                    await page.emulateMedia({ forcedColors });
                    await page.keyboard.press('Tab');
                    await closeButton.focus();
                    const focus = await closeButton.evaluate(node => {
                        const style = getComputedStyle(node);
                        return { visible: node.matches(':focus-visible'), width: parseFloat(style.outlineWidth), style: style.outlineStyle };
                    });
                    assert(focus.visible && focus.width >= 2 && focus.style !== 'none',
                        `${route} ${width} ${forcedColors}: exit retains a visible keyboard outline ${JSON.stringify(focus)}`);
                }
                await page.emulateMedia({ forcedColors: 'none' });
                await closeButton.evaluate(node => node.blur());
                if (route === 'capital') {
                    const reading = await room.evaluate(node => node.scrollTop = 520);
                    const tabs = page.locator('.capital-tabs [role="tab"]');
                    await tabs.nth(1).click();
                    await tabs.nth(0).click();
                    assert.equal(await room.evaluate(node => node.scrollTop), reading, 'Returning to a view restores its reading position');
                    const retained = await page.evaluate(async () => {
                        const { quietlySyncHtml, quietlyMutate } = await import('/js/core/quiet-refresh.js');
                        const body = document.getElementById('capital-chamber-body');
                        const detail = body.querySelector('[data-quiet-key="snapshot-sources"]');
                        detail.open = true;
                        const copy = body.cloneNode(true);
                        copy.querySelector('[data-quiet-key="snapshot-sources"]').open = false;
                        quietlySyncHtml(body, copy.innerHTML);
                        const reconciled = detail.isConnected && detail.open;
                        quietlyMutate(body, () => { body.innerHTML = copy.innerHTML; });
                        return { reconciled, rebuilt: body.querySelector('[data-quiet-key="snapshot-sources"]').open };
                    });
                    assert.deepEqual(retained, { reconciled: true, rebuilt: true }, 'Open source receipts survive both reconciliation paths');
                }
                // Tab names stay short enough that the whole row is in view.
                const tabs = await page.locator('.market-room-tabs, .whale-watch-tabs, .ecosystem-tabs').evaluate(rail => ({ content: rail.scrollWidth, room: rail.clientWidth }));
                assert(tabs.content <= tabs.room + 1, `${route} ${width}: every tab fits without scrolling ${JSON.stringify(tabs)}`);
            }
            await page.setViewportSize({ width, height: 900 });
            for (const [route, selector, ceiling] of [
                ['tezoscrp', '#tezoscrp-hall-search', 850],
                ['history', '#history-modal .time-range-btn >> nth=0', 420],
                ['tz4', '[data-tz4-search]', 1000],
                ['ledger-flow', '#ledger-flow-input', 600]
            ]) {
                await page.goto(`${baseUrl}/${route}/`, { waitUntil: 'domcontentloaded' });
                await page.waitForFunction(() => Boolean(document.documentElement.dataset.chamberReady));
                await page.evaluate(() => document.fonts.ready);
                const control = page.locator(selector);
                await control.waitFor();
                const rect = await control.boundingBox();
                assert(rect.y < ceiling, `${route} ${width}: primary control is near the entrance: ${rect.y}`);
                if (route === 'history') {
                    const chart = await page.locator('#history-modal .chart-section canvas').first().evaluate(canvas => ({ top: canvas.getBoundingClientRect().top, opacity: getComputedStyle(canvas.closest('.chart-section')).opacity, height: canvas.clientHeight }));
                    assert(chart.top < 800 && chart.height > 40 && chart.opacity === '1', `History shows an actual settled chart in the first viewport: ${JSON.stringify(chart)}`);
                    const exit = await page.locator('#history-modal .chamber-close').boundingBox();
                    for (const action of await page.locator('#history-modal [data-chamber-header] button').all()) {
                        const box = await action.boundingBox();
                        if (!box) continue;
                        assert(box.x + box.width <= exit.x || box.y >= exit.y + exit.height || box.y + box.height <= exit.y, `History ${width}: share controls do not overlap the exit`);
                    }
                }
                if (route === 'tezoscrp') {
                    const broken = await page.locator('#tezoscrp-title').evaluate(node => {
                        const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode();
                        return [...text.textContent.matchAll(/\S+/g)].filter(match => {
                            const range = document.createRange(); range.setStart(text, match.index); range.setEnd(text, match.index + match[0].length);
                            return new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size !== 1;
                        }).map(match => match[0]);
                    });
                    assert.deepEqual(broken, [], `${width}: the title keeps whole words`);
                }
            }
            await page.goto(`${baseUrl}/health/`, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => Boolean(document.documentElement.dataset.chamberReady));
            const setup = page.locator('#health-block-filter-toggle');
            await setup.waitFor();
            assert(await page.locator('#hero-search-css').evaluate(link => Boolean(link.sheet)), 'Standalone Passing Blocks loads its shared control and receipt styles');
            assert.notEqual(await setup.evaluate(node => getComputedStyle(node).color), 'rgb(0, 0, 0)', 'Setup has a theme-aware visible label');
            await setup.click();
            const menu = page.locator('#health-block-filter-menu');
            await menu.waitFor();
            const box = await menu.boundingBox();
            assert(box.width > 200 && box.x >= 0 && box.x + box.width <= width + 1, `Health ${width}: Setup is a contained usable menu`);
            if (width < 760) {
                const exit = await page.locator('.health-content > .chamber-close').boundingBox();
                assert(box.y >= exit.y + exit.height, `Health ${width}: Setup stays below the visible exit`);
                for (const pill of await menu.locator('.live-head-filter-pill').all()) {
                    assert((await pill.boundingBox()).height >= 44, `Health ${width}: activity filters have full touch targets`);
                }
            }
            await page.keyboard.press('Escape');
            await page.goto(`${baseUrl}/anthology/`, { waitUntil: 'domcontentloaded' });
            await page.locator('.protocol-anthology-library').waitFor();
            assert.deepEqual(errors, [], `${width}: no uncaught browser errors`);
        } finally { await context.close(); }
    }
}

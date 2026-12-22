import assert from 'node:assert/strict';

const A = 'PsViennaAZVMmEM7Fm8VfaY6fyRkyLiN7Cv96jM2yJywf24zK1N';
const B = 'PtViennaBpBo7SqMhW2PbXBeBDnKS4QyyaBb3pQNkAx86WL8Ezc';

function proposalFixture(revision, now) {
    const period = {
        index: 189, epoch: 103, kind: 'proposal', status: 'active',
        firstLevel: 16277089, lastLevel: 16478688,
        startTime: new Date(now - 86400000).toISOString(), endTime: new Date(now + 86400000).toISOString(),
        proposalsCount: 2, totalVotingPower: 1_000_000_000_000, totalBakers: 187, upvotesQuorum: 5,
        topUpvotes: revision ? 4 : 3, topVotingPower: revision ? 52_000_000_000 : 39_000_000_000
    };
    const operations = [];
    function upvote(hash, n, power, duplicated = false) {
        const suffix = String.fromCharCode(65 + Math.floor(n / 9)) + (1 + n % 9);
        operations.push({
            type: 'proposal', id: 1000 + operations.length, level: period.firstLevel + n,
            timestamp: new Date(now - 3600000 + n * 6000).toISOString(), hash: 'op' + 'a'.repeat(47) + suffix,
            period: { index: period.index, epoch: period.epoch, kind: period.kind }, proposal: { hash },
            delegate: { alias: 'Baker ' + n, address: 'tz1' + 'b'.repeat(31) + suffix },
            votingPower: power * 1_000_000, duplicated
        });
    }
    // The first baker backs both variants in one operation. A has more bakers, B has more power.
    upvote(A, 1, 1000);
    upvote(B, 1, 1000);
    upvote(A, 1, 1000, true);
    for (let i = 2; i <= 24; i++) upvote(A, i, 1000);
    upvote(B, 25, 19000);
    upvote(B, 26, 19000);
    if (revision) upvote(B, 27, 13000);
    if (revision >= 2) upvote(A, 28, 28000);
    if (revision === 3) {
        // Baker 24 signs again for B, several blocks after their first upvote for A.
        upvote(B, 24, 1000);
        Object.assign(operations.at(-1), { hash: 'opLater', level: period.firstLevel + 29, timestamp: new Date(now).toISOString() });
    }
    const proposals = [A, B].map(hash => {
        const votes = operations.filter(op => !op.duplicated && op.proposal.hash === hash);
        return {
            hash, initiator: votes[0].delegate, firstPeriod: 189, lastPeriod: 189, epoch: 103,
            status: 'active', upvotes: votes.length, votingPower: votes.reduce((sum, op) => sum + op.votingPower, 0)
        };
    });
    return { period, epoch: { index: 103, status: 'voting', periods: [period], proposals }, operations };
}

// A settled two-variant Proposal window for suites that only need it rendered.
export async function installProposalWindow(context) {
    const fixture = proposalFixture(0, Date.now());
    await context.route(/\/v1\/(voting\/periods\/current|voting\/epochs\/(current|103)|operations\/proposals)(\?|$)/, route => {
        const url = new URL(route.request().url());
        if (url.searchParams.has('level.ge')) return route.fallback();
        if (url.pathname.endsWith('/proposals')) return route.fulfill({ json: fixture.operations });
        return route.fulfill({ json: url.pathname.includes('/epochs/') ? fixture.epoch : fixture.period });
    });
}

export function installChamberClock() {
    let visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { get: () => visibility });
    Object.defineProperty(document, 'hidden', { get: () => visibility === 'hidden' });
    window.__chamberVisibility = state => {
        visibility = state;
        document.dispatchEvent(new Event('visibilitychange'));
    };
    const timers = new Map(), interval = window.setInterval.bind(window), clear = window.clearInterval.bind(window);
    window.setInterval = (callback, delay, ...args) => {
        if (delay !== 15000) return interval(callback, delay, ...args);
        const id = -(timers.size + 1);
        timers.set(id, () => callback(...args));
        return id;
    };
    window.clearInterval = id => { timers.delete(id); clear(id); };
    window.__chamberTick = () => Promise.all([...timers.values()].map(run => run()));
}

export async function smokeL1Proposals(browser, baseUrl, { installFeatureMocks }) {
    for (const [width, height, theme] of [[1440, 900, 'dark'], [390, 844, 'clean']]) {
        const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
        try {
            await installFeatureMocks(context);
            const now = Date.now();
            let fixture = proposalFixture(0, now), failed = false, reads = 0;
            await context.route(/\/v1\/(voting\/periods\/current|voting\/epochs\/(current|103)|operations\/proposals)(\?|$)/, route => {
                const url = new URL(route.request().url());
                // Home's Network Health requests a block range on the same endpoint.
                if (url.searchParams.has('level.ge')) return route.fallback();
                if (failed) return route.fulfill({ status: 503, json: {} });
                if (url.pathname.endsWith('/proposals')) {
                    reads++;
                    assert.equal(url.searchParams.get('period'), '189');
                    return route.fulfill({ json: fixture.operations });
                }
                return route.fulfill({ json: url.pathname.includes('/epochs/') ? fixture.epoch : fixture.period });
            });
            await context.addInitScript(theme => {
                localStorage.setItem('tezos-systems-theme', theme);
                localStorage.setItem('tezos-toured', '1');
                localStorage.setItem('tezos-welcomed', '1');
                localStorage.setItem('tezos-systems-my-tezos-dismissed', '1');
            }, theme);
            await context.addInitScript(installChamberClock);
            const page = await context.newPage(), errors = [];
            page.on('pageerror', error => errors.push(error.message));
            await page.goto(`${baseUrl}/chamber/`, { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(() => document.documentElement.dataset.chamberReady === 'chamber');
            assert.equal(await page.locator('body').getAttribute('data-theme'), theme);
            const room = page.locator('#chamber-modal.active');
            assert.equal(await room.locator('#chamber-proposals #proposal-standings').count(), 1,
                `${width}: a populated proposal window must show the race instead of an empty ballot state`);
            assert.match(await room.locator('#proposal-standings .pr-kicker').innerText(), /1M ꜩ/,
                'Eligible power preserves the tez unit even under uppercase heading styles');
            const candidates = room.locator('.proposal-candidate');
            assert.deepEqual(await candidates.evaluateAll(rows => rows.map(row => row.dataset.hash)), [B, A]);
            assert.match(await candidates.first().innerText(), /Vienna B/i);
            assert.match(await candidates.first().innerText(), /3\.90%/);
            assert.match(await candidates.last().innerText(), /Vienna A/i);
            assert.match(await candidates.last().innerText(), /2\.40%/);
            const summary = await room.locator('#proposal-summary').innerText();
            for (const part of [/Vienna B/i, /5%/, /Exploration/i]) assert.match(summary, part);
            assert.doesNotMatch(await room.innerText(), /No active vote in this epoch|No proposals submitted/);
            const roll = room.locator('#proposal-supporters #proposal-roll');
            await roll.locator('.proposal-baker').first().waitFor();
            await page.evaluate(() => document.fonts.ready);
            assert.equal(await roll.locator('.proposal-baker').count(), 26);
            assert.equal(await room.locator('.pr-seats circle').count(), 187);
            assert.equal(await room.locator('.pr-seats [data-color="none"]').count(), 161);
            assert.equal(await room.locator('.pr-seats [data-color="multi"]').count(), 1);
            assert.match(await candidates.first().innerText(), /Drops Exploration and Cooldown/i);
            assert.match(await candidates.last().innerText(), /Keeps all five stages/i);
            assert.ok(await candidates.last().evaluate(el => el.getBoundingClientRect().bottom <= innerHeight),
                'Both variants and their differences must be visible before scrolling');
            const jump = room.locator('#proposal-jump'), expand = room.locator('#proposal-expand');
            assert.match(await jump.innerText(), /Baker 26.*Vienna B/i);
            assert.ok(await jump.evaluate(e => e.getBoundingClientRect().bottom < innerHeight));
            assert.equal(await roll.locator('.proposal-baker:visible').count(), 6);
            assert.match(await expand.innerText(), /show all 26/i);
            assert.ok(await roll.evaluate(e => e.scrollHeight === e.clientHeight), 'No secondary scroll trap');
            assert.ok(await roll.locator('time').first().isVisible(), 'Phone readers also see UTC');
            await jump.click();
            assert.ok(await room.locator('#proposal-search').evaluate(el => {
                const box = el.getBoundingClientRect();
                return box.top >= 68 && box.bottom <= innerHeight;
            }), 'Vote shortcut lands below the fixed exit');
            await expand.click();
            assert.equal(await roll.locator('.proposal-baker:visible').count(), 26);
            assert.ok(await roll.evaluate(e => e.scrollHeight === e.clientHeight));
            const shared = roll.locator(`[data-address="${fixture.operations[0].delegate.address}"]`);
            for (const label of [/Baker 1\b/i, /Vienna A/i, /Vienna B/i]) assert.match(await shared.innerText(), label);
            const overflow = await room.locator('#chamber-proposals, #proposal-standings, .proposal-candidate, #proposal-roll, .proposal-baker').evaluateAll(nodes =>
                nodes.filter(el => el.scrollWidth > el.clientWidth + 2 || el.getBoundingClientRect().right > innerWidth + 1)
                    .map(el => el.id || el.className));
            assert.deepEqual(overflow, [], `${width}: proposal results and baker rows must fit`);
            await room.locator('#proposal-filter').selectOption(A);
            const search = room.locator('#proposal-search');
            const layout = await search.evaluate(input => {
                const style = getComputedStyle(input);
                const context = document.createElement('canvas').getContext('2d');
                context.font = style.fontSize + ' ' + style.fontFamily;
                const available = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
                const left = selector => document.querySelector(selector).getBoundingClientRect().left;
                return {
                    searchFits: context.measureText(input.placeholder).width + 20 <= available,
                    headerOffset: Math.abs(left('#chamber-proposals .chamber-title') - left('#proposal-summary'))
                };
            });
            assert.ok(layout.searchFits, `${width}: search prompt needs room for the clear control`);
            assert.ok(layout.headerOffset < 2, `${width}: clipped search text or misaligned heading ${JSON.stringify(layout)}`);
            await search.fill('Baker 23');
            const visible = roll.locator('.proposal-baker:visible');
            await page.waitForFunction(() => document.querySelectorAll('.proposal-baker:not([hidden])').length === 1);
            assert.match(await visible.innerText(), /Baker 23/i);
            await search.fill('Baker');
            await expand.click();
            await page.waitForFunction(() => document.querySelectorAll('.proposal-baker:not([hidden])').length === 24);
            const before = await page.evaluate(() => {
                const find = selector => document.querySelector('#chamber-modal ' + selector);
                const scroller = [find('.chamber-body'), find('.chamber-content')].find(el =>
                    el.scrollHeight > el.clientHeight + 80 && /auto|scroll/.test(getComputedStyle(el).overflowY));
                const input = find('#proposal-search'), roll = find('#proposal-roll');
                input.focus({ preventScroll: true });
                input.setSelectionRange(1, 4);
                const anchor = roll.querySelectorAll('li:not([hidden])')[8];
                scroller.scrollTop += anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 110;
                window.__proposalScroller = scroller;
                const kept = ['#chamber-proposals', '#proposal-search', '#proposal-filter', '#proposal-roll', '.proposal-candidate', '.proposal-baker[data-address]:not([hidden])'].map(find);
                window.__proposalState = () => ({
                    retained: kept.every(el => el.isConnected), focus: document.activeElement.id,
                    selection: [input.selectionStart, input.selectionEnd], query: input.value, filter: find('#proposal-filter').value,
                    page: scrollY, room: scroller.scrollTop, rowY: anchor.getBoundingClientRect().top,
                    expanded: find('#proposal-expand').getAttribute('aria-expanded'), url: location.href
                });
                return window.__proposalState();
            });
            assert.ok(before.room > 0 && before.expanded === 'true' && before.retained);
            assert.equal(before.focus, 'proposal-search');
            assert.deepEqual(before.selection, [1, 4]);
            assert.equal(before.filter, A);
            fixture = proposalFixture(1, now);
            await page.evaluate(() => window.__chamberTick());
            await page.waitForFunction(() => document.querySelector('.proposal-candidate').innerText.includes('5.20%'));
            await page.waitForFunction(() => document.querySelectorAll('.proposal-baker').length === 27);
            const after = await page.evaluate(async () => {
                const state = window.__proposalState(), roll = window.__proposalScroller;
                roll.scrollTop += 45;
                const moved = roll.scrollTop;
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                const settled = [...document.querySelectorAll('#chamber-proposals, .proposal-candidate, .proposal-baker:not([hidden])')]
                    .every(node => getComputedStyle(node).opacity === '1' && getComputedStyle(node).transform === 'none');
                return { state, moved, final: roll.scrollTop, settled };
            });
            assert.deepEqual(after.state, before, `${width}: quiet refresh preserves the reader's position and search`);
            assert.ok(after.moved > before.room && after.final === after.moved && after.settled);
            assert.equal(await visible.count(), 24);
            failed = true;
            await page.evaluate(() => window.__chamberTick());
            await page.waitForFunction(() => /delayed/i.test(document.querySelector('#proposal-freshness').innerText));
            assert.match(await candidates.first().innerText(), /5\.20%/);
            assert.deepEqual(await page.evaluate(() => window.__proposalState()), { ...before, room: after.moved, rowY: before.rowY - 45 });
            failed = false;
            fixture = proposalFixture(2, now);
            const previous = reads;
            const hidden = await page.evaluate(async () => {
                // Count calls before the shared TzKT queue can defer their network dispatch.
                const fetch = window.fetch, attempts = [];
                window.fetch = (resource, options) => {
                    const url = resource.url || String(resource);
                    if (/\/voting\/|\/operations\/proposals/.test(url)) attempts.push(url);
                    return fetch(resource, options);
                };
                try {
                    window.__chamberVisibility('hidden');
                    await window.__chamberTick();
                    return attempts;
                } finally { window.fetch = fetch; }
            });
            assert.deepEqual(hidden, []);
            await page.evaluate(() => window.__chamberVisibility('visible'));
            await page.waitForFunction(() => /\btied?\b/i.test(document.querySelector('#proposal-summary').innerText)
                && document.querySelectorAll('.proposal-baker').length === 28);
            assert.equal(reads, previous + 1, 'One catch-up reads the new support list');
            assert.doesNotMatch(await room.locator('#proposal-freshness').innerText(), /delayed/i);
            const caughtUp = await page.evaluate(() => window.__proposalState());
            assert.ok(caughtUp.room > after.moved && Math.abs(caughtUp.rowY - (before.rowY - 45)) <= 1,
                'The same vote stays in view after a matching prepend');
            assert.deepEqual(caughtUp, { ...before, room: caughtUp.room, rowY: caughtUp.rowY });
            await room.locator('#proposal-filter').selectOption('');
            await search.fill('');
            fixture = proposalFixture(3, now);
            await room.locator('#proposal-refresh').click();
            await page.waitForFunction(() => document.querySelector('#proposal-roll .pr-choices a')?.href.endsWith('/opLater'));
            assert.match(await jump.innerText(), /Baker 24.*Vienna B/i);
            assert.equal(await roll.locator('li').count(), 29);
            assert.equal(await room.locator('.pr-seats strong').textContent(), '28', 'One baker, two separate operations');
            await search.fill('Baker 24');
            assert.equal(await visible.count(), 2);
            assert.match(await visible.first().innerText(), /Vienna B/i);
            assert.match(await visible.last().innerText(), /Vienna A/i);
            assert.equal(await visible.first().locator('time').getAttribute('datetime'), fixture.operations.at(-1).timestamp);
            fixture.period.status = 'success';
            await page.evaluate(() => window.__chamberTick());
            const currentPeriod = room.getByRole('button', { name: 'View current period' });
            await currentPeriod.waitFor();
            assert.equal(await visible.count(), 2, 'Period rollover keeps the prior filtered receipts in place');
            fixture = proposalFixture(0, now);
            await currentPeriod.click();
            await room.locator('#proposal-jump').filter({ hasText: 'Baker 26' }).waitFor();
            const supportsNotifications = width === 1440;
            if (!supportsNotifications) await page.addInitScript(() => { delete window.Notification; });
            await page.goto(`${baseUrl}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
            const alerts = page.locator('#governance-alert-strip');
            await alerts.locator('a[href="/feed.xml"]').waitFor({ state: 'visible' });
            assert.equal(await alerts.locator('[data-governance-alert-action="notify"]').count(), supportsNotifications ? 1 : 0);
            const category = page.locator('#chambers-grid [data-chamber-category="governance"] .chamber-category-toggle').first();
            await category.waitFor({ state: 'visible' });
            if (await category.getAttribute('aria-expanded') !== 'true') await category.click();
            const launcher = page.locator('#chamber-entry-card');
            await launcher.hover();
            await page.waitForFunction(() => /Vienna B/i.test(document.querySelector('#chamber-entry-hero')?.textContent || ''));
            const text = (await launcher.innerText()).replace(/\s+/g, ' ');
            assert.match(text, /Candidates\s*2/i);
            assert.match(text, /3\.90%/);
            assert.doesNotMatch(text, /No Proposal/i);
            await launcher.locator('.chamber-expand-cue').click();
            await room.locator('#proposal-roll .proposal-baker').first().waitFor();
            assert.match(await room.locator('#proposal-summary').innerText(), /Vienna B/i);
            assert.deepEqual(errors, []);
        } finally { await context.close(); }
    }
}

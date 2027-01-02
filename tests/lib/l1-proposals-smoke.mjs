import assert from 'node:assert/strict';

const A = 'PsViennaAZVMmEM7Fm8VfaY6fyRkyLiN7Cv96jM2yJywf24zK1N';
const B = 'PtViennaBpBo7SqMhW2PbXBeBDnKS4QyyaBb3pQNkAx86WL8Ezc';

export function proposalFixture(revision, now) {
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

// The voting list is fixed for the period: everyone who upvotes in any revision,
// then bakers who never do, the largest first.
const WAITING = 'tz1' + 'w'.repeat(30) + '001';
function votingList(now) {
    const backers = new Map(proposalFixture(2, now).operations.map(op => [op.delegate.address, op]));
    const rest = [300_000, 200_000, 83_000, ...Array(156).fill(2000)];
    return [
        ...rest.map((power, index) => ({
            delegate: { alias: 'Waiting ' + (index + 1), address: 'tz1' + 'w'.repeat(30) + String(index + 1).padStart(3, '0') },
            votingPower: power * 1_000_000 + (index ? 0 : 2_000_000_000), status: 'none'
        })),
        ...[...backers.values()].map(({ delegate, votingPower }) => ({ delegate, votingPower, status: 'upvoted' }))
    ];
}
const ROSTER = /\/v1\/voting\/periods\/189\/voters(\?|$)/;

// A settled Proposal window, with two variants unless told otherwise, for suites
// that only need it rendered. Returns its open period.
export async function installProposalWindow(context, { proposals = 2 } = {}) {
    const fixture = proposalFixture(0, Date.now());
    const kept = fixture.epoch.proposals.splice(0).slice(0, proposals);
    fixture.epoch.proposals.push(...kept);
    fixture.operations = fixture.operations.filter(op => kept.some(p => p.hash === op.proposal.hash));
    fixture.period.proposalsCount = proposals;
    await context.route(ROSTER, route => route.fulfill({ json: votingList(Date.now()) }));
    await context.route(/\/v1\/(voting\/periods\/current|voting\/epochs\/(current|103)|operations\/proposals)(\?|$)/, route => {
        const url = new URL(route.request().url());
        if (url.searchParams.has('level.ge')) return route.fallback();
        if (url.pathname.endsWith('/proposals')) return route.fulfill({ json: fixture.operations });
        return route.fulfill({ json: url.pathname.includes('/epochs/') ? fixture.epoch : fixture.period });
    });
    return fixture.period;
}

/** A list row lines up with its panel: no box of its own, nothing cut at the edge. */
export async function assertRowFits(row, label) {
    const fit = await row.evaluate(node => {
        const panel = node.closest('.room-panel'), style = getComputedStyle(panel), box = panel.getBoundingClientRect();
        const [name, answer] = [...node.children].map(child => child.getBoundingClientRect());
        return {
            left: name.left - box.left - parseFloat(style.paddingLeft) - parseFloat(style.borderLeftWidth),
            right: box.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth) - answer.right,
            text: getComputedStyle(node).textAlign, sides: getComputedStyle(node).borderLeftWidth,
            cut: [...node.children].some(child => child.scrollWidth > child.clientWidth + 1)
        };
    });
    assert.ok(Math.abs(fit.left) <= 1 && Math.abs(fit.right) <= 1 && fit.sides === '0px' && fit.text !== 'center' && !fit.cut,
        `${label}: your baker reads as a plain row ${JSON.stringify(fit)}`);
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
            let fixture = proposalFixture(0, now), failed = false, reads = 0, rosterReads = 0;
            // One reader saved a wallet that delegates to Baker 24, the other a baker who has not chosen.
            const delegator = width === 1440, saved = delegator ? 'tz1' + 'd'.repeat(33) : WAITING;
            await context.route(ROSTER, route => { rosterReads++; return route.fulfill({ json: votingList(now) }); });
            await context.route(`**/v1/accounts/${saved}`, route => route.fulfill({ json: delegator
                ? { type: 'user', address: saved, delegate: fixture.operations.find(op => op.delegate.alias === 'Baker 24').delegate }
                : { type: 'delegate', address: saved } }));
            await context.addInitScript(saved => {
                if (location.pathname === '/chamber/') localStorage.setItem('tezos-systems-my-baker-address', saved);
                else localStorage.removeItem('tezos-systems-my-baker-address');
            }, saved);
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
            const candidates = room.locator('.proposal-candidate');
            assert.deepEqual(await candidates.evaluateAll(rows => rows.map(row => row.dataset.hash)), [B, A]);
            assert.match(await candidates.first().innerText(), /Vienna B/i);
            assert.match(await candidates.first().innerText(), /3\.90%/);
            assert.match(await candidates.first().innerText(), /ꜩ from \d+ bakers?/, 'Support names its unit and the number of bakers');
            assert.match(await candidates.last().innerText(), /Vienna A/i);
            assert.match(await candidates.last().innerText(), /2\.40%/);
            const summary = await room.locator('#proposal-summary').innerText();
            for (const part of [/Vienna B/i, /more support/]) assert.match(summary, part);
            assert.match(await room.locator('#proposal-standings').innerText(), /5% an upgrade needs/);
            assert.doesNotMatch(await room.innerText(), /No active vote in this epoch|No proposals submitted/);
            const roll = room.locator('#proposal-supporters #proposal-roll');
            await roll.locator('.proposal-baker[data-address]').first().waitFor();
            await page.evaluate(() => document.fonts.ready);
            assert.equal(await roll.locator('.proposal-baker').count(), 26);
            assert.equal(await room.locator('.pr-seats circle').count(), 187);
            assert.equal(await room.locator('.pr-seats [data-color="none"]').count(), 161);
            assert.equal(await room.locator('.pr-seats [data-color="multi"]').count(), 1);
            if (width >= 1024) assert.ok(await candidates.last().evaluate(el => el.getBoundingClientRect().bottom <= innerHeight),
                'Both variants must be visible before scrolling');
            // 26 bakers hold 62,000 of 1,000,000 tez; the one who backs both counts once.
            const tally = room.locator('.vote-tally');
            await tally.locator('[data-tally-left]').waitFor();
            assert.equal(await tally.locator('.vote-count').innerText(), '26 of 187 bakers · 6.2% of power');
            assert.equal(await tally.locator('[data-tally-left]').innerText(), 'Largest still to choose: Waiting 1, Waiting 2');
            const mine = room.locator('#proposal-standings .chamber-my-baker');
            assert.match(await mine.innerText(), delegator ? /Your baker, Baker 24\s+Backs Vienna A/ : /Your baker, Waiting 1\s+Not yet/);
            await assertRowFits(mine, `${width} proposal`);
            const order = await room.evaluate(node => ['.chamber-reading-copy', '.vote-tally', '.vote-clock', '#proposal-standings'].map(part => node.querySelector(part).getBoundingClientRect().top));
            assert.ok(order.every((top, index) => !index || top > order[index - 1]) && order[1] < height,
                `${width}: turnout sits under the answer, above the standings ${order}`);
            const waiting = room.locator('#chamber-still-to-choose');
            assert.equal(await waiting.evaluate(node => node.open), false, 'The full list stays folded until asked for');
            await tally.locator('[data-tally-left]').click();
            assert.ok(await waiting.evaluate(node => {
                const top = node.getBoundingClientRect().top;
                return node.open && document.activeElement === node.querySelector('summary') && top > 0 && top < innerHeight;
            }), `${width}: the line about missing bakers opens their list and takes the reader there`);
            assert.match(await waiting.locator('.chamber-row').first().innerText(), /Waiting 1\s+302K/);
            assert.match(await waiting.locator('.chamber-more').innerText(), /Show all 161 bakers/);
            await waiting.locator('.chamber-more').click();
            assert.equal(await waiting.locator('.chamber-row:visible').count(), 161);
            await room.locator('.chamber-content').evaluate(node => { node.scrollTop = 0; });
            const expand = room.locator('#proposal-expand');
            const newest = roll.locator('.proposal-baker').first();
            assert.match(await newest.innerText(), /Baker 26[\s\S]*Vienna B/i);
            assert.equal(await roll.locator('.proposal-baker:visible').count(), 6);
            assert.match(await expand.innerText(), /show all 26/i);
            assert.ok(await roll.evaluate(e => e.scrollHeight === e.clientHeight), 'No secondary scroll trap');
            assert.ok(await roll.locator('time').first().isVisible(), 'Phone readers also see UTC');
            await expand.click();
            assert.equal(await roll.locator('.proposal-baker:visible').count(), 26);
            assert.ok(await roll.evaluate(e => e.scrollHeight === e.clientHeight));
            const shared = roll.locator(`[data-address="${fixture.operations[0].delegate.address}"]`);
            for (const label of [/Baker 1\b/i, /Vienna A/i, /Vienna B/i]) assert.match(await shared.innerText(), label);
            const overflow = await room.locator('#chamber-proposals, #proposal-standings, .proposal-candidate, #proposal-roll, .proposal-baker').evaluateAll(nodes =>
                nodes.filter(el => el.scrollWidth > el.clientWidth + 2 || el.getBoundingClientRect().right > innerWidth + 1)
                    .map(el => el.id || el.className));
            assert.deepEqual(overflow, [], `${width}: proposal results and baker rows must fit`);
            // Plain explainers: the draft first, then the race's own order, closed until asked.
            const explainers = room.locator('.proposal-explainer');
            assert.deepEqual(await explainers.locator('summary strong').allTextContents(), ['Post-quantum accounts', 'Vienna B', 'Vienna A']);
            assert.equal(await room.locator('.proposal-explainer[open]').count(), 0);
            await explainers.first().locator('summary').click();
            assert.match(await explainers.first().innerText(), /cannot recover a key you lose[\s\S]*Bakers do not vote on it directly[\s\S]*merge request 228/);
            const spill = await explainers.first().evaluate(node => node.scrollWidth - node.clientWidth);
            assert.ok(spill <= 1, `${width}: explainer overflow ${spill}`);
            await room.locator('#proposal-filter').selectOption(A);
            const search = room.locator('#proposal-search');
            const layout = await search.evaluate(input => {
                const style = getComputedStyle(input);
                const context = document.createElement('canvas').getContext('2d');
                context.font = style.fontSize + ' ' + style.fontFamily;
                const available = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
                const middle = selector => {
                    const box = document.querySelector(selector).getBoundingClientRect();
                    return box.top + box.height / 2;
                };
                const left = selector => document.querySelector(selector).getBoundingClientRect().left;
                return {
                    searchFits: context.measureText(input.placeholder).width + 20 <= available,
                    shareGap: middle('#chamber-share-vote') - middle('#chamber-proposals .chamber-title'),
                    headerOffset: Math.abs(left('#chamber-proposals .chamber-title') - left('#proposal-summary'))
                };
            });
            assert.ok(width < 390 || Math.abs(layout.shareGap) < 10, `${width}: Share belongs beside the title, not on a row of its own`);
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
            assert.equal(await tally.locator('.vote-count').innerText(), '27 of 187 bakers · 7.5% of power');
            assert.deepEqual([await waiting.locator('.chamber-row:visible').count(), rosterReads], [160, 1],
                `${width}: a refresh keeps the opened list and never reads the fixed voting list again`);
            assert.equal(await room.locator('.proposal-explainer[open]').count(), 1, `${width}: a refresh keeps the opened explainer open`);
            assert.deepEqual(after.state, before, `${width}: quiet refresh preserves the reader's position and search`);
            assert.ok(after.moved > before.room && after.final === after.moved && after.settled);
            assert.equal(await visible.count(), 24);
            failed = true;
            await page.evaluate(() => window.__chamberTick());
            await page.waitForFunction(() => /^late/i.test(document.querySelector('#proposal-freshness').innerText));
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
            assert.doesNotMatch(await room.locator('#proposal-freshness').innerText(), /^late/i);
            const caughtUp = await page.evaluate(() => window.__proposalState());
            assert.ok(caughtUp.room > after.moved && Math.abs(caughtUp.rowY - (before.rowY - 45)) <= 1,
                'The same vote stays in view after a matching prepend');
            assert.deepEqual(caughtUp, { ...before, room: caughtUp.room, rowY: caughtUp.rowY });
            await room.locator('#proposal-filter').selectOption('');
            await search.fill('');
            fixture = proposalFixture(3, now);
            await page.evaluate(() => window.__chamberTick());
            await page.waitForFunction(() => document.querySelector('#proposal-roll .pr-choices a')?.href.endsWith('/opLater'));
            assert.match(await newest.innerText(), /Baker 24[\s\S]*Vienna B/i);
            assert.equal(await roll.locator('li').count(), 29);
            assert.equal(await room.locator('.pr-seats strong').textContent(), '28', 'One baker, two separate operations');
            if (delegator) assert.match(await mine.innerText(), /Backs both/);
            await search.fill('Baker 24');
            assert.equal(await visible.count(), 2);
            assert.match(await visible.first().innerText(), /Vienna B/i);
            assert.match(await visible.last().innerText(), /Vienna A/i);
            assert.equal(await visible.first().locator('time').getAttribute('datetime'), fixture.operations.at(-1).timestamp);
            fixture.period.status = 'success';
            await page.evaluate(() => window.__chamberTick());
            const currentPeriod = room.getByRole('button', { name: 'See what comes next' });
            await currentPeriod.waitFor();
            assert.equal(await visible.count(), 2, 'Period rollover keeps the prior filtered receipts in place');
            assert.equal(await room.locator('#chamber-share-vote').isDisabled(), true, 'A closed race cannot be shared as live');
            assert.match(await tally.innerText(), /Largest absent: Waiting 1/, 'Nobody is still to choose once it has closed');
            fixture = proposalFixture(0, now);
            await currentPeriod.click();
            await newest.filter({ hasText: 'Baker 26' }).waitFor();
            await page.goto(`${baseUrl}/chamber/?explain=post-quantum-accounts`, { waitUntil: 'domcontentloaded' });
            const asked = room.locator('#explain-post-quantum-accounts[open]');
            await asked.waitFor();
            await page.waitForFunction(() => {
                const top = document.querySelector('#explain-post-quantum-accounts').getBoundingClientRect().top;
                return top >= 0 && top < innerHeight / 3;
            }, null, { timeout: 10000 });
            await asked.locator('summary').click();
            await page.evaluate(() => window.__chamberTick());
            assert.equal(await room.locator('.proposal-explainer[open]').count(), 0, `${width}: a refresh reopened an explainer the reader closed`);
            const supportsNotifications = width === 1440;
            if (!supportsNotifications) await page.addInitScript(() => { delete window.Notification; });
            await page.goto(`${baseUrl}/?theme=${theme}`, { waitUntil: 'domcontentloaded' });
            const beacon = page.locator('#governance-signal');
            await beacon.waitFor({ state: 'visible' });
            await beacon.click();
            const alerts = page.locator('#governance-signal-popover');
            await alerts.locator('a[href="/feed.xml"]').waitFor({ state: 'visible' });
            assert.equal(await alerts.locator('[data-governance-alert-action="notify"]').count(), supportsNotifications ? 1 : 0);
            await page.keyboard.press('Escape');
            await alerts.waitFor({ state: 'hidden' });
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

// The vote arrives seconds after first paint. It must light up beside the
// protocol chip without moving, covering or re-announcing anything.
export async function smokeGovernanceBeacon(browser, baseUrl, { installFeatureMocks }) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    try {
        await installFeatureMocks(context);
        const now = Date.now();
        let fixture = proposalFixture(0, now);
        await context.route(/\/v1\/(voting\/periods\/current|voting\/epochs\/(current|103))(\?|$)/, route => route.fulfill({
            json: route.request().url().includes('/epochs/') ? fixture.epoch : fixture.period
        }));
        const { firstLevel, lastLevel } = fixture.period;
        const config = { started_at_level: String(Math.floor((firstLevel + lastLevel) / 2) - 100), period_length: '4800' };
        await context.route(/\/v1\/contracts\?address\.in=/, route => route.fulfill({
            json: new URL(route.request().url()).searchParams.get('address.in').split(',').map((address, index) => ({
                address, storage: { config, voting_context: index ? null : { period_index: '0', period: { proposal: { winner_candidate: '00', max_upvotes_voting_power: '1' } } } }
            }))
        }));
        await context.addInitScript(() => {
            for (const key of ['tezos-toured', 'tezos-welcomed', 'tezos-systems-my-tezos-dismissed']) localStorage.setItem(key, '1');
        });
        const page = await context.newPage(), errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(`${baseUrl}/?theme=aurora`, { waitUntil: 'domcontentloaded' });
        await page.locator('#governance-signal[data-layers="2"]').waitFor({ state: 'visible' });
        assert.match(await page.locator('#governance-signal').innerText(), /L1\s*2 proposals[\s\S]*L2\s*Fast proposal/);

        // Live Pulse hands the open L1 window to the beacon rather than repeating it.
        await page.waitForFunction(() => {
            const signals = [...document.querySelectorAll('#pulse-ticker-strip [data-pulse-run="live"] [data-hot-signal-id]')];
            return signals.length && signals.every(node => node.dataset.hotSignalId !== 'live-governance-proposal');
        });

        // Abyss carries the widest title face; Clean is the light theme; NERV squares every corner.
        for (const theme of ['aurora', 'abyss', 'clean', 'nerv']) {
            await page.evaluate(async name => (await import('/js/ui/theme.js')).setTheme(name), theme);
            for (const width of [1440, 1161, 1024, 941, 900, 769, 600, 430, 390, 375, 320]) {
                await page.setViewportSize({ width, height: 900 });
                const layout = await page.evaluate(async () => {
                    await document.fonts.ready;
                    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                    const beacon = document.getElementById('governance-signal');
                    const glides = [document.querySelector('.header-title-row'), document.querySelector('.header-protocol-group')];
                    await Promise.all(glides.flatMap(node => node.getAnimations()).map(glide => glide.finished.catch(() => {})));
                    const box = selector => document.querySelector(selector).getBoundingClientRect();
                    const read = () => ['.header .title', '#header-protocol-chip', '.header .controls', '.top-continuity-row', '#pulse-ticker-strip', '#live-head']
                        .map(selector => { const { x, y, width: w } = box(selector); return [selector, x, y, w].join(); });
                    const lit = read();
                    beacon.hidden = true;
                    const dark = read();
                    beacon.hidden = false;
                    beacon.style.animation = 'none';
                    const own = beacon.getBoundingClientRect();
                    beacon.style.animation = '';
                    const docked = beacon.dataset.shed.includes('dock');
                    const covered = ['.header .title', '.header .controls', ...(docked ? [] : ['#header-protocol-chip'])].filter(selector => {
                        const other = box(selector);
                        return own.left < other.right - 1 && other.left < own.right - 1 && own.top < other.bottom - 1 && other.top < own.bottom - 1;
                    });
                    const chip = box('#header-protocol-chip'), title = box('.header .title');
                    const start = title.bottom > chip.top + 1 ? title.left : chip.left;
                    const pair = {
                        offCentre: Math.abs((start + own.right) / 2 - document.documentElement.clientWidth / 2),
                        offLine: Math.max(Math.abs(own.top - chip.top), Math.abs(own.bottom - chip.bottom)),
                        gap: own.left - chip.right
                    };
                    const face = node => { const { borderTopColor, borderTopLeftRadius, backgroundImage } = getComputedStyle(node); return [borderTopLeftRadius, ...(innerWidth > 768 ? [] : [borderTopColor, backgroundImage])].join(); };
                    const matched = face(beacon) === face(document.getElementById('header-protocol-chip'));
                    const ring = getComputedStyle(beacon.querySelector('.gov-signal-ring')).clipPath;
                    return { docked, pair, matched, ring, lit, dark, covered, right: own.right, view: document.documentElement.clientWidth };
                });
                assert.deepEqual(layout.lit, layout.dark, `${theme} ${width}: a live vote never moves the page`);
                assert.deepEqual(layout.covered, [], `${theme} ${width}: the beacon clears its neighbours`);
                assert.ok(layout.right <= layout.view, `${theme} ${width}: the beacon stays on screen`);
                assert.match(layout.ring, /^circle/, `${theme}: square-cornered themes keep the ring round`);
                if (width <= 430) assert.equal(layout.docked, false, `${theme} ${width}: phones have room for the pair`);
                if (width <= 800 && !layout.docked) {
                    assert.ok(layout.pair.offCentre <= 1, `${theme} ${width}: chip and beacon centre as one pair (${layout.pair.offCentre}px off)`);
                    assert.ok(layout.pair.offLine <= 0.5, `${theme} ${width}: chip and beacon share one line (${layout.pair.offLine}px off)`);
                    assert.ok(layout.pair.gap >= 4 && layout.pair.gap <= 10, `${theme} ${width}: the pair keeps an even gap (${layout.pair.gap}px)`);
                    assert.ok(layout.matched, `${theme} ${width}: the beacon wears the chip's tile`);
                }
            }
        }

        await page.setViewportSize({ width: 1440, height: 900 });
        await page.locator('#governance-signal').click();
        const popover = page.locator('#governance-signal-popover');
        await popover.waitFor({ state: 'visible' });
        assert.match(await popover.innerText(), /Vienna B[\s\S]*3\.9% support · 5% needed[\s\S]*Vienna A/);
        assert.equal(await popover.locator('a[href="/chamber/"]').count(), 1);
        assert.equal(await popover.locator('a[href="/l2chamber/"]').count(), 1);
        await popover.locator('a[href="/feed.xml"]').focus();
        await page.evaluate(() => {
            window.__beaconNodes = ['#governance-signal .gov-signal-ring', '#governance-signal-popover .gov-signal-item', '#governance-signal-popover a[href="/feed.xml"]']
                .map(selector => [selector, document.querySelector(selector)]);
        });
        fixture = proposalFixture(1, now);
        await page.evaluate(() => window.dispatchEvent(new CustomEvent('my-baker-updated')));
        await popover.getByText('5.2%').waitFor();
        assert.ok(await page.evaluate(() => window.__beaconNodes.every(([selector, node]) => document.querySelector(selector) === node)
            && document.activeElement === window.__beaconNodes[2][1]
            && document.getElementById('governance-signal-popover').matches(':popover-open')), 'A refresh keeps the open details, nodes and focus');
        await page.keyboard.press('Escape');
        await popover.waitFor({ state: 'hidden' });

        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(await page.evaluate(() => [['#governance-signal', null], ['.gov-signal-light', '::before']]
            .map(([selector, pseudo]) => getComputedStyle(document.querySelector(selector), pseudo).animationName).join()), 'none,none');

        fixture = proposalFixture(1, now);
        fixture.period.endTime = new Date(now - 1000).toISOString();
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.getElementById('governance-signal').dataset.l1 === 'false');
        assert.doesNotMatch(await page.locator('#governance-signal').textContent(), /L1/, 'A closed window goes dark');
        assert.deepEqual(errors, []);
    } finally { await context.close(); }
}

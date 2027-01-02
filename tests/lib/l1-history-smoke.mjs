// The way through L1 Governance's past: the stage before this one, every round,
// a closed proposal round and one baker's record, all from the room in use.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { installChamberClock, proposalFixture } from './l1-proposals-smoke.mjs';

const read = async path => JSON.parse(await fs.readFile(new URL(`../../data/${path}`, import.meta.url), 'utf8'));

/** Round 103 a day later: the proposals are settled and bakers are voting on the winner. */
function settledRound(faithful) {
    const now = Date.now();
    const { period, epoch, operations } = proposalFixture(0, now);
    Object.assign(period, { status: 'success', endTime: new Date(now - 3600000).toISOString() });
    epoch.proposals.forEach((proposal, index) => { proposal.status = index ? 'active' : 'skipped'; });
    // The newest upvote comes from a baker with a long record of their own.
    const known = operations.at(-1);
    known.delegate = { alias: 'Faithful Baker', address: faithful };
    const open = {
        index: 190, epoch: 103, kind: 'exploration', status: 'active', firstLevel: 16478689, lastLevel: 16680288,
        startTime: new Date(now - 3600000).toISOString(), endTime: new Date(now + 9e8).toISOString(),
        totalBakers: 187, totalVotingPower: period.totalVotingPower, ballotsQuorum: 50, supermajority: 80,
        yayBallots: 1, yayVotingPower: 1e9, nayBallots: 0, nayVotingPower: 0, passBallots: 0, passVotingPower: 0
    };
    epoch.periods = [period, open];
    const upvoters = [...new Map(operations.map(op => [op.delegate.address, op])).values()]
        .map(({ delegate, votingPower }) => ({ delegate, votingPower, status: 'upvoted' }));
    const held = upvoters.reduce((sum, voter) => sum + voter.votingPower, 0);
    const rest = period.totalBakers - upvoters.length;
    const absent = Array.from({ length: rest }, (_, index) => ({
        delegate: { alias: `Absent ${index + 1}`, address: 'tz1' + 'w'.repeat(30) + String(index + 1).padStart(3, '0') },
        votingPower: Math.floor((period.totalVotingPower - held) / rest) + (index ? 0 : (period.totalVotingPower - held) % rest), status: 'none'
    }));
    const list = [...absent, ...upvoters];
    const ballot = { id: 1, level: 16478690, timestamp: open.startTime, period: { index: 190, epoch: 103, kind: 'exploration' },
        proposal: { hash: epoch.proposals[1].hash }, delegate: known.delegate, votingPower: 1e9, vote: 'yay' };
    return { epoch, open, operations, ballot, voters: { 189: list, 190: list.map(voter => voter.delegate.address === faithful ? { ...voter, status: 'voted_yay' } : { ...voter, status: 'none' }) } };
}

export async function smokeGovernanceHistory(browser, baseUrl, { installFeatureMocks }) {
    const [signals, votes, careers] = await Promise.all([read('baker-governance-signals.json'), read('governance-votes.json'), read('maxis-careers.json')]);
    const [faithful, usual] = Object.entries(signals.records).filter(([, record]) => record.currentBallotPeriodStreak > 20)
        .sort((a, b) => b[1].currentBallotPeriodStreak - a[1].currentBallotPeriodStreak)[0];
    const seoul = votes.epochs.find(epoch => epoch.index === 78);
    for (const [width, height, theme] of [[1440, 900, 'valley'], [390, 844, 'clean'], [320, 700, 'matrix']]) {
        const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
        try {
            await installFeatureMocks(context);
            const round = settledRound(faithful), asked = [], errors = [];
            // The live ballot's amounts must match its voting list.
            round.ballot.votingPower = round.voters[190].find(voter => voter.status === 'voted_yay').votingPower;
            round.open.yayVotingPower = round.ballot.votingPower;
            context.on('request', request => asked.push(request.url()));
            await context.route(/\/v1\/(voting\/|operations\/(proposals|ballots))/, route => {
                const url = new URL(route.request().url()), { pathname } = url;
                if (url.searchParams.has('level.ge') || url.searchParams.has('level')) return route.fallback();
                const list = pathname.match(/periods\/(\d+)\/voters/);
                const offset = Number(url.searchParams.get('offset') || 0);
                if (list) return round.voters[list[1]] ? route.fulfill({ json: round.voters[list[1]].slice(offset) }) : route.fulfill({ status: 404, json: {} });
                if (pathname.endsWith('/operations/proposals')) return route.fulfill({ json: round.operations });
                if (pathname.endsWith('/operations/ballots')) return route.fulfill({ json: [round.ballot] });
                if (/epochs\/78$/.test(pathname)) return route.fulfill({ json: seoul });
                if (/epochs\/(103|current)$/.test(pathname)) return route.fulfill({ json: round.epoch });
                if (pathname.endsWith('/periods/current')) return route.fulfill({ json: round.open });
                return route.fallback();
            });
            await context.addInitScript(theme => {
                for (const key of ['tezos-toured', 'tezos-welcomed', 'tezos-systems-my-tezos-dismissed']) localStorage.setItem(key, '1');
                localStorage.setItem('tezos-systems-theme', theme);
            }, theme);
            await context.addInitScript(installChamberClock);
            const page = await context.newPage();
            page.setDefaultTimeout(15000);
            page.on('pageerror', error => errors.push(error.message));
            await page.goto(`${baseUrl}/chamber/`, { waitUntil: 'domcontentloaded' });
            const room = page.locator('#chamber-modal.active');
            const fits = async (label, root = '#chamber-modal') => {
                const wrong = await page.evaluate(root => {
                    const shell = document.querySelector(`${root} .chamber-content`);
                    const shown = [...shell.querySelectorAll('a, button, small, li, span')].filter(node => node.offsetParent && node.textContent.trim());
                    return { over: shell.scrollWidth - shell.clientWidth, small: shown.filter(node => parseFloat(getComputedStyle(node).fontSize) < 10).map(node => node.textContent.trim()),
                        cut: [...shell.querySelectorAll('.vote-steps li, .vote-round > summary > strong')].filter(node => node.offsetParent && node.scrollWidth > node.clientWidth + 1).map(node => node.textContent) };
                }, root);
                assert.ok(wrong.over <= 1 && !wrong.small.length && !wrong.cut.length, `${width} ${label}: text must fit and stay readable ${JSON.stringify(wrong)}`);
            };

            // One line says how the proposals ended, before the vote itself.
            const before = room.locator('.vote-before');
            await room.locator('.current-vote-row').first().waitFor();
            assert.equal((await before.locator('button').first().innerText()).replace(/\s+/g, ' '), 'Proposal: Vienna B won with 3 bakers, Vienna A had 24');
            await room.locator('.current-vote-row', { hasText: `Voted in ${usual.currentBallotPeriodStreak} straight ballots` }).waitFor();
            await room.locator('.vote-round').first().waitFor({ state: 'attached' });
            await fits('live vote');
            assert.ok(await room.locator('.vote-steps button').first().evaluate(button => {
                const { left, top, width } = button.getBoundingClientRect();
                const hit = y => document.elementFromPoint(left + width / 2, y) === button;
                return hit(top - 10) && hit(top + 24);
            }), `${width}: a finished step is easy to tap`);
            assert.deepEqual([/periods\/189\/voters|operations\/proposals\?.*period=189/, /maxis-careers/].map(part => asked.filter(url => part.test(url)).length), [0, 0],
                `${width}: an older stage and a baker's history are read only when opened`);

            // The same stage from the line and from the step above it.
            await before.locator('button').first().click();
            const past = room.locator('.vote-past');
            await past.waitFor();
            await room.locator('.proposal-baker[data-address]').first().waitFor();
            assert.match(await room.locator('#proposal-summary').innerText(), /Vienna B won this round\.\s+Proposal round, .+ It went on to the first vote\./);
            assert.match(await room.locator('.room-panel', { hasText: 'Bakers who chose' }).innerText(), /26\s+of 187[\s\S]*Did not choose/);
            assert.match(await room.locator('#chamber-still-to-choose summary').innerText(), /Bakers who did not choose/);
            assert.equal(await room.locator('#chamber-share-vote').count(), 0, 'A closed round is not shared as the live race');
            const newest = room.locator(`.proposal-baker[data-address="${faithful}"]`);
            assert.match(await newest.innerText(), new RegExp(`Faithful Baker\\s+Voted in ${usual.currentBallotPeriodStreak} straight ballots`));
            await room.locator('[data-tally-left]').waitFor();
            const settled = asked.length;
            await page.evaluate(async () => { await window.__chamberTick(); window.__chamberVisibility('hidden'); window.__chamberVisibility('visible'); });
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            assert.deepEqual(asked.slice(settled).filter(url => /\/v1\/voting|operations\/proposals/.test(url)), [], 'A closed round is never read again');
            await fits('closed round');
            await past.locator('.current-period').click();
            await past.waitFor({ state: 'detached' });
            await room.locator('.current-vote-row').first().waitFor();

            // Every round, the failed ones too.
            await room.locator('.vote-before [data-all-rounds]').click();
            const log = room.locator('#chamber-vote-log'), rounds = log.locator('.vote-round');
            await rounds.first().waitFor();
            const expected = votes.epochs.filter(epoch => epoch.proposals.length).length;
            assert.equal(await rounds.count(), 6);
            assert.match(await log.locator('.vote-log-context').innerText(), new RegExp(`^${expected} rounds had a proposal`));
            await fits('every round');
            const find = async query => { await log.locator('[data-vote-log-search]').fill(query); return rounds.allInnerTexts(); };
            assert.ok((await find('Voted down')).some(text => /Qena/.test(text)), 'A vote that failed is as easy to find as one that passed');
            assert.ok((await find('Too few voters')).length > 0 && (await find('Too little support')).length > 0);
            assert.match((await find('Seoul'))[0], /Seoul\s+Went live/);
            await rounds.first().locator('summary').click();
            assert.deepEqual(await rounds.first().locator('.vote-log-row > span').allInnerTexts(), ['Proposal', 'Exploration', 'Cooldown', 'Promotion', 'Adoption']);
            await fits('opened round');
            await rounds.first().locator('.vote-log-row').last().click();
            await past.waitFor();
            assert.match(await room.locator('[data-chamber-verdict]').innerText(), /Seoul went live\./);
            assert.match(await past.locator('.vote-before').innerText(), /^Promotion: Passed, 100% yes, 59% turnout$/);
            assert.equal(await past.locator('[data-all-rounds]').count(), 1);
            await fits('a stage without a vote');
            await past.locator('.current-period').click();
            await room.locator('.current-vote-row').first().waitFor();

            // One baker's record opens over the room and leaves it as it was.
            const name = room.locator('.current-vote-row a[data-baker]');
            await name.click();
            const record = page.locator('#baker-record-modal.active');
            await record.locator('[data-stage-period="175"]').waitFor();
            const career = careers.records[faithful];
            assert.match(await record.locator('.baker-record-answer').innerText(), new RegExp(`^Voted in ${career.completedBallotPeriodsParticipated} of \\d+ ballots\\.$`));
            assert.equal(await record.locator('.baker-record-marks .is-voted').count(), career.completedBallotPeriodsParticipated);
            assert.equal(asked.filter(url => /maxis-careers/.test(url)).length, 1);
            await fits('baker record', '#baker-record-modal');
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => !document.querySelector('#baker-record-modal.active') && document.activeElement?.matches('#chamber-modal a[data-baker]'));
            assert.equal(await page.locator('#baker-record-modal.active').count(), 0);
            assert.ok(await room.isVisible() && await name.evaluate(node => node === document.activeElement), `${width}: Escape closes the record alone and returns to the name`);
            assert.deepEqual(errors, []);
        } finally {
            await context.close();
        }
    }
}

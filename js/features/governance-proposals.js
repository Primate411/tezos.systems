import { escapeHtml as esc, formatLiveCountdown, formatUtcDateTime, matchesTextQuery } from '../core/utils.js';
import { proposalOperationRows, proposalRace, proposalSupporters, supportPercent } from '../core/proposal-race.mjs';
import { explainersFor } from '../core/proposal-explainers.mjs';
import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { getChamberScrollContainer } from '../ui/chamber-accessibility.js';
import { renderChamberHeader } from '../ui/chamber-header.js';
import { renderChamberDisclosure, renderChamberRows, renderChamberVerdict } from '../ui/chamber-reading.js';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const exact = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });
const fullPower = value => value === null ? 'Unavailable' : `${exact.format(value / 1e6)} ꜩ`;
export const formatProposalPower = value => value === null || value < 10000 ? fullPower(value) : `${compact.format(value / 1e6)} ꜩ`;
const out = 'target="_blank" rel="noopener"';

export function raceSummary({ leader, tied, gap, candidates, period }) {
    if (!candidates.length) return ['No upgrade proposed yet.', 'Bakers can still suggest one before this round closes.'];
    if (tied) return ['Two upgrades are tied.', 'If it ends this way, the round starts again.'];
    if (!leader) return ['The count is not in yet.', 'Waiting for the voting totals.'];
    const title = candidates.length === 1 ? `${leader.name} is the only proposal.` : `${leader.name} is ahead.`;
    if (gap === null) return [title, 'The support it needs could not be read.'];
    return [title, gap > 0
        ? `It needs ${formatProposalPower(gap)} more support to go on to the first vote.`
        : `It has the ${period.upvotesQuorum}% support it needs. If it stays ahead, it goes on to the first vote.`];
}

/** The five official stages of an upgrade, in order. */
export const STAGES = [
    { key: 'proposal', label: 'Proposal', detail: 'Bakers suggest upgrades and back the ones they like. Only the leader goes on, and only with enough support.' },
    { key: 'exploration', label: 'Exploration', detail: 'The first vote. It needs enough voters, and 80% of the yes and no votes must be yes.' },
    { key: 'testing', label: 'Cooldown', detail: 'No voting. The upgrade is tested and reviewed.' },
    { key: 'promotion', label: 'Promotion', detail: 'The final vote, with the same rules as the first.' },
    { key: 'adoption', label: 'Adoption', detail: 'Everyone gets time to update, then the upgrade goes live.' }
];

/** Where the upgrade is, and how long this stage still runs. */
export function renderStageClock(stage, endTime, kicker = 'Time left') {
    const active = STAGES.findIndex(({ key }) => key === stage);
    return `<section class="vote-clock" id="governance-phase-hero" aria-label="Stage and time left">
        <div class="governance-phase-main"><span class="feature-kicker">${esc(kicker)}</span>
            <strong${endTime ? ` data-live-countdown="${esc(endTime)}" data-live-ended="Closing"` : ''}>${endTime ? esc(formatLiveCountdown(endTime)) : 'Not known'}</strong>
            <p>${endTime ? `Until about ${esc(formatUtcDateTime(endTime))} UTC` : 'The end time could not be read.'}</p></div>
        <ol class="vote-steps">${STAGES.map(({ key, label }, index) => `<li class="${index < active ? 'complete' : index === active ? 'active' : ''}" data-stage="${key}"${index === active ? ' aria-current="step"' : ''}>${label}</li>`).join('')}</ol>
    </section>`;
}

/** Name, share button and the time of the last check, for every stage. */
export function renderVoteHeader({ share = '', meta = '' } = {}) {
    return renderChamberHeader({
        room: 'chamber', glyph: 'tz', title: 'Tezos L1 Governance', titleId: 'chamber-title', meta,
        actions: share ? `<button type="button" class="chamber-share-btn" id="chamber-share-vote" aria-label="${esc(share)}">Share</button>` : ''
    });
}

const pendingText = text => `<span data-text-pending="true">${text}</span>`;

/**
 * Who has taken part, in one line, and the largest bakers still missing in
 * another. The second opens the full list lower down. `missing` holds names,
 * largest first; without them the count still stands.
 */
export function renderTally({ voted, total, percent, missing = null, word, pending = false }) {
    if (!pending && (!Number.isSafeInteger(voted) || !Number.isSafeInteger(total) || total < 1)) return '';
    const left = total - voted;
    const names = missing?.slice(0, 2).map(esc).join(', ');
    const rest = pending ? pendingText('Largest still to vote: Baker name, Baker name')
        : left < 1 ? 'Every baker has taken part.'
            : names ? `<button type="button" data-tally-left>Largest <span data-tally-word>${word}</span>: <b>${names}</b></button>`
                : `${left} baker${left === 1 ? '' : 's'} <span data-tally-word>${word}</span>`;
    return `<div class="vote-tally">
        <p class="vote-count">${pending ? pendingText('00') : voted} of ${total} bakers${pending ? ` · ${pendingText('00.0%')} of power` : Number.isFinite(percent) ? ` · ${percent.toFixed(1)}% of power` : ''}</p>
        <p>${rest}</p>
    </div>`;
}

/** The counts stay when a period ends, but nobody is "still to vote" any more. */
export function closeTally(root) {
    root.querySelectorAll('[data-tally-word]').forEach(node => { node.textContent = 'absent'; });
}

const savedBakers = new Map();

/**
 * The saved account may be a baker, or someone who delegates to one.
 * Returns null when nothing is saved; `address` is '' for an account without a
 * baker and undefined when the lookup failed.
 */
export async function findMyBaker(read) {
    const saved = localStorage.getItem('tezos-systems-my-baker-address');
    if (!saved) return null;
    if (!savedBakers.has(saved)) {
        const account = await read(`accounts/${encodeURIComponent(saved)}`).catch(() => null);
        if (!account?.type) return { saved };
        savedBakers.set(saved, { saved, address: account.type === 'delegate' ? saved : account.delegate?.address || '' });
    }
    return savedBakers.get(saved);
}

/** `name` and `answer` describe the baker found on the voting list, if any. */
export function renderMyBaker(mine, name, answer) {
    if (!mine) return '';
    if (name) return `<div class="chamber-row chamber-my-baker"><span>Your baker, ${esc(name)}</span><strong>${esc(answer)}</strong></div>`;
    const note = mine.address ? 'Your baker cannot vote this time.'
        : mine.address === '' ? 'Your saved account has no baker.' : 'Your baker could not be looked up right now.';
    return `<p class="room-note chamber-my-baker">${note}</p>`;
}

function renderMyBacker({ candidates }, bakers, roster, mine) {
    if (!mine) return '';
    if (mine.pending) return `<div class="chamber-row chamber-my-baker"><span>${pendingText('Your baker, name')}</span><strong>${pendingText('Not yet')}</strong></div>`;
    const own = list => list?.find(row => row.address === mine.saved) || list?.find(row => row.address === mine.address);
    const backer = own(bakers);
    if (backer) {
        const backed = candidates.filter(p => backer.supports.has(p.hash)).map(p => p.name);
        return renderMyBaker(mine, bakerName(backer), `Backs ${backed.length === 2 && candidates.length === 2 ? 'both' : backed.join(', ')}`);
    }
    const voter = own(roster);
    // Without the voting list, an absent baker may simply not be known yet.
    if (voter) return renderMyBaker(mine, bakerName(voter), 'Not yet');
    return renderMyBaker(roster || mine.address === '' ? mine : {});
}

/** Everyone on the voting list who has not backed anything, largest first. */
function stillToChoose(roster, bakers) {
    if (!roster || !bakers) return null;
    const chosen = new Set(bakers.map(b => b.address));
    return roster.filter(b => !chosen.has(b.address));
}

function renderStillToChoose({ period }, bakers, roster) {
    const left = period.totalBakers - (bakers?.length || 0);
    if (!Number.isInteger(left) || left < 1) return '';
    const waiting = stillToChoose(roster, bakers);
    const list = waiting && renderChamberRows('l1-still-to-choose', waiting.map(b => `<div class="chamber-row" data-quiet-key="waiting-${esc(b.address)}">
        <a href="https://tzkt.io/${encodeURIComponent(b.address)}" title="${esc(b.address)}" ${out}>${esc(bakerName(b))}</a><strong title="${fullPower(b.power)}">${formatProposalPower(b.power)}</strong></div>`), { noun: 'bakers' });
    return `<div class="chamber-more-detail">${renderChamberDisclosure('l1-still-to-choose', 'Bakers still to choose',
        list ? list.rows + list.more : `<p class="room-note">${roster === null ? 'The list could not be read right now.' : 'Reading the list.'}</p>`,
        { id: 'chamber-still-to-choose', hint: bakers ? String(left) : '' })}</div>`;
}

function renderStandings(race, myBaker) {
    const { candidates, period, threshold } = race;
    const target = threshold === null ? null : period.upvotesQuorum;
    const scale = Math.max(target || 100, ...candidates.map(p => Math.ceil(p.percent || 0)));
    return `<section id="proposal-standings" class="room-panel" aria-label="Support for each upgrade">
        <h3>Support</h3>
        ${candidates.map(p => `<article class="proposal-candidate" data-color="${p.color}" data-hash="${esc(p.hash)}">
            <div class="pr-pair"><h4><a href="https://api.tzkt.io/v1/voting/proposals/${encodeURIComponent(p.hash)}" ${out} title="${esc(p.hash)}" aria-label="${esc(p.name)} on TzKT">${esc(p.name)} ↗</a></h4><strong>${esc(supportPercent(p, race))}</strong></div>
            <div class="pr-track" aria-hidden="true"><i style="width:${100 * (p.percent || 0) / scale}%"></i>${target !== null ? `<b style="left:${100 * target / scale}%"></b>` : ''}</div>
            <p title="${fullPower(p.power)}">${formatProposalPower(p.power)} from ${esc(p.upvotes ?? '—')} baker${p.upvotes === 1 ? '' : 's'}</p>
        </article>`).join('')}
        ${target !== null ? `<p class="room-note">The line marks the ${target}% an upgrade needs.</p>` : ''}
        ${myBaker}
    </section>`;
}

/** What each live proposal means, as disclosures whose summary is already the answer. */
export function renderExplainers(proposals, open = new URLSearchParams(window.location.search).get('explain')) {
    const day = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
    const items = explainersFor(proposals);
    if (!items.length) return '';
    return `<section id="proposal-explained" class="proposal-explained" tabindex="-1" aria-labelledby="proposal-explained-title">
        <h3 id="proposal-explained-title">What it would change</h3>
        ${items.map(({ id, name, status, answer, points, sources, checked }) => answer ? `<details class="proposal-explainer" id="explain-${esc(id)}" data-chamber-disclosure data-quiet-key="explain-${esc(id)}"${open === id ? ' open' : ''}>
            <summary><strong>${esc(name)}</strong><span>${esc(answer)}</span><small>${esc(status)}</small></summary>
            <dl>${points.map(([term, text]) => `<div><dt>${esc(term)}</dt><dd>${esc(text)}</dd></div>`).join('')}</dl>
            <p>${sources.map(({ label, href }) => `<a href="${esc(href)}" ${out}>${esc(label)} ↗</a>`).join('')}<small>Checked ${esc(day.format(new Date(checked)))}</small></p>
        </details>` : `<div class="proposal-explainer" data-quiet-key="explain-${esc(id)}"><strong>${esc(name)}</strong><span>No plain explanation has been written for this one yet.</span></div>`).join('')}
    </section>`;
}

/** Only a link or a tap that asks for one place ever moves the reader. */
function scrollToPlace(root, target) {
    const scroller = getChamberScrollContainer(root);
    scroller.scrollTop += target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 80;
}

/** A link to one explainer opens there. */
export function showRequestedExplainer(root) {
    const id = new URLSearchParams(window.location.search).get('explain');
    const target = id && root.querySelector(`#explain-${CSS.escape(id)}`);
    if (target) scrollToPlace(root, target);
}

/** The reader asked for a folded list: open it, go there and put focus on it. */
export function openFoldedList(root, fold) {
    if (!fold) return;
    fold.open = true;
    fold.querySelector('summary').focus({ preventScroll: true });
    scrollToPlace(root, fold);
}

// Concentric rows form a chamber. Allocate seats by arc length, then fill
// in angular order so each group occupies a continuous wedge across rows.
function chamberSeats(total, groups) {
    if (total < 1 || total > 1000) return '';
    const rows = Math.max(1, Math.round(Math.sqrt(total / 4)));
    const step = 100 / (rows + 0.5);
    const seats = [];
    let remaining = total;
    for (let row = 0; row < rows; row++) {
        const radius = 74 + step * row;
        const count = Math.round(remaining * radius / ((rows - row) * (radius + step * (rows - row - 1) / 2)));
        remaining -= count;
        for (let i = 0; i < count; i++) {
            const angle = Math.PI * (i + 0.5) / count;
            seats.push({ angle, x: 180 - Math.cos(angle) * radius, y: 173 - Math.sin(angle) * radius });
        }
    }
    seats.sort((a, b) => a.angle - b.angle);
    const colors = groups.flatMap(g => Array(g.count).fill(g.color));
    return `<svg viewBox="0 0 360 180" aria-hidden="true">${seats.map(({x, y}, i) =>
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${Math.min(6, step * 0.39).toFixed(1)}" data-color="${colors[i]}"/>`
    ).join('')}</svg>`;
}

function renderTurnout({ period, candidates }, bakers) {
    const total = period.totalBakers;
    if (!Number.isInteger(total) || total < 1) return `<p class="room-note">${bakers ? 'The number of bakers could not be read.' : 'Counting bakers.'}</p>`;
    // Every seat is known before the votes are: draw them unclaimed, then colour them.
    const pending = !bakers;
    const value = count => pending ? '<span data-text-pending="true">00</span>' : count;
    bakers ||= [];
    const groups = candidates.map(p => ({
        label: p.name + (candidates.length > 1 ? ' only' : ''), color: p.color,
        count: bakers.filter(b => b.supports.size === 1 && b.supports.has(p.hash)).length
    }));
    if (candidates.length > 1) groups.push({
        label: candidates.length === 2 ? 'Both' : 'Multiple', color: 'multi', count: bakers.filter(b => b.supports.size > 1).length
    });
    groups.push({ label: 'Not yet', color: 'none', count: total - bakers.length });
    const seats = chamberSeats(total, groups);
    return `<div class="pr-seats">${seats}
            <div><strong>${value(bakers.length)}</strong>of ${total}</div>
        </div>
        <ul>${groups.map(g => `<li data-color="${g.color}"><span>${esc(g.label)}</span><strong>${value(g.count)}</strong></li>`).join('')}</ul>
        <p class="room-note">${seats ? 'Each dot is one baker. ' : ''}A baker can back more than one. What counts is how much tez stands behind them.</p>`;
}

const PREVIEW_ROWS = 6;
const voteClock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const bakerName = ({ alias, address }) => alias || `${address.slice(0, 9)}…${address.slice(-5)}`;

function voteTime(timestamp) {
    const value = Date.parse(timestamp);
    return Number.isFinite(value)
        ? `<time datetime="${esc(timestamp)}">${esc(voteClock.format(value))}</time>`
        : '—';
}

function bakerRow(row, candidates, hidden) {
    const { address, hash, proposals } = row;
    const links = candidates.filter(p => proposals.includes(p.hash)).map(p =>
        `<a href="https://tzkt.io/${encodeURIComponent(hash)}" ${out} data-color="${p.color}" data-proposal="${esc(p.hash)}"
            title="See this vote on TzKT">${esc(p.name)} ↗</a>`);
    return `<li class="proposal-baker" data-quiet-key="upvote-${esc(hash)}" data-address="${esc(address)}"${hidden ? ' hidden' : ''}>
        <a class="pr-baker" href="https://tzkt.io/${encodeURIComponent(address)}" title="${esc(address)}" ${out}>${esc(bakerName(row))}</a>
        <span class="pr-choices">${links.join('')}</span>
        ${voteTime(row.timestamp)}
        <span class="pr-weight" title="${fullPower(row.power)}">${formatProposalPower(row.power)}</span>
    </li>`;
}

function renderRoll(candidates, actions, { query, filter, expanded }) {
    let count = 0;
    const rows = actions?.map(row => {
        const matched = (!filter || row.proposals.includes(filter)) && matchesTextQuery(query, bakerName(row), row.address);
        if (matched) count++;
        return bakerRow(row, candidates, !matched || (!expanded && count > PREVIEW_ROWS));
    }).join('') ?? Array.from({ length: PREVIEW_ROWS }, () => `<li class="proposal-baker" aria-hidden="true">
        <a class="pr-baker"><span data-text-pending="true">Baker name</span></a><span class="pr-choices"><a><span data-text-pending="true">Proposal ↗</span></a></span>
        <time><span data-text-pending="true">Dec 01, 00:00</span></time><span class="pr-weight"><span data-text-pending="true">0.0M</span></span></li>`).join('');
    const showAll = count > PREVIEW_ROWS;
    return `<ul id="proposal-roll" aria-label="Bakers who backed an upgrade, newest first">${rows}</ul>
        <p class="pr-empty room-note">${actions ? 'Nobody matched.' : ''}</p>
        <button type="button" class="chamber-more" id="proposal-expand" aria-controls="proposal-roll" aria-expanded="${expanded}"${!actions ? ' disabled style="visibility:hidden"' : showAll ? '' : ' hidden'}>${expanded ? 'Show fewer' : `Show all ${count}`}</button>`;
}

function renderSupporters({ candidates }, actions, state) {
    return `<section id="proposal-supporters" class="room-panel" aria-labelledby="proposal-roll-title">
        <h3 id="proposal-roll-title">Latest backers</h3>
        <div class="room-filters">
            <input id="proposal-search" type="search" aria-label="Find a baker" placeholder="Find a baker" autocomplete="off">
            <select id="proposal-filter" aria-label="Upgrade"><option value="">All upgrades</option>
                ${candidates.map(p => `<option value="${esc(p.hash)}"${p.hash === state.filter ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
        </div>
        <div id="proposal-results">${renderRoll(candidates, actions, state)}</div>
    </section>`;
}

function renderResults(race, bakers, actions, state, roster, mine) {
    const { period, candidates } = race;
    const [sentence, note] = raceSummary(race);
    const total = period.totalVotingPower;
    // A baker may back several proposals, but their tez takes part once.
    const power = bakers?.reduce((sum, baker) => sum + baker.power, 0);
    return `${renderVoteHeader({ share: 'Share where the upgrades stand', meta: `<span id="proposal-freshness">${esc(state.status)}</span>` })}
    <div id="proposal-summary">${renderChamberVerdict({ key: 'chamber', state: 'observed', sentence, note })}</div>
    ${candidates.length ? renderTally({
        voted: bakers?.length, total: period.totalBakers, percent: total > 0 ? 100 * power / total : null,
        missing: stillToChoose(roster, bakers)?.map(bakerName), word: 'still to choose',
        pending: !bakers && Number.isSafeInteger(period.totalBakers)
    }) : ''}
    ${renderStageClock('proposal', period.endTime)}
    ${candidates.length ? `<div class="pr-grid">
        ${renderStandings(race, renderMyBacker(race, bakers, roster, mine))}
        <section class="room-panel pr-turnout"><h3>Bakers who have chosen</h3>${renderTurnout(race, bakers)}</section>
    </div>` : ''}
    ${renderExplainers(candidates)}
    ${candidates.length ? renderSupporters(race, actions, state) + renderStillToChoose(race, bakers, roster) : ''}`;
}

async function readSupporters(race, read, visible) {
    if (!race.candidates.length) return [];
    const operations = [];
    const limit = 1000;
    for (let offset = 0; offset < 10000 && visible(); offset += limit) {
        const page = await read(`operations/proposals?period=${race.period.index}&sort.asc=id&limit=${limit}&offset=${offset}`);
        if (!Array.isArray(page)) throw new Error('Upvotes unavailable');
        operations.push(...page);
        if (page.length < limit) return proposalSupporters(race, operations);
    }
    throw new Error('Incomplete upvote history');
}

// The chamber is the only scroller. When the reader has moved beyond the
// first row, keep their operation at the same pixel as newer rows arrive.
function captureReadingPosition(root) {
    const list = root.querySelector('#proposal-roll');
    if (!list) return null;
    const scroller = getChamberScrollContainer(root);
    const close = root.closest('.chamber-content')?.querySelector('.chamber-close');
    const band = close ? parseFloat(getComputedStyle(close, '::before').height) : 0;
    const edge = scroller.getBoundingClientRect().top + (band || 0);
    const selection = document.getSelection();
    const selected = selection?.rangeCount && !selection.isCollapsed && list.contains(selection.anchorNode)
        ? selection.getRangeAt(0).cloneRange() : null;
    const preserveRow = list.getBoundingClientRect().top < edge;
    if (!preserveRow && !selected) return null;
    const row = [...list.querySelectorAll('li:not([hidden])')].find(el => el.getBoundingClientRect().bottom > edge);
    const offset = () => (row?.isConnected && !row.hidden ? row.getBoundingClientRect().top : list.getBoundingClientRect().bottom);
    const before = offset();
    return () => {
        if (selected && !selected.collapsed && selected.startContainer.isConnected) {
            selection.removeAllRanges();
            selection.addRange(selected);
        }
        if (preserveRow && list.isConnected && (!row || (row.isConnected && !row.hidden))) {
            scroller.scrollTop += offset() - before;
        }
    };
}

/** A finished period keeps its page, but its live card would be wrong. */
export function closeGovernanceShare(root) {
    const button = root.querySelector('#chamber-share-vote');
    if (button) Object.assign(button, { disabled: true }).dataset.shareClosed = '1';
}

export function showProposalRace(root, race, read, interval, openCurrentPeriod, share, readRoster) {
    let stopped = false;
    let pending = false;
    let catchUp = false;
    let lastGood = '';
    let actions = null;
    let expanded = false;
    // The voting list is fixed for the whole period, so one good read lasts.
    let roster;
    let mine = localStorage.getItem('tezos-systems-my-baker-address') ? { pending: true } : null;
    const visible = () => !stopped && document.visibilityState === 'visible' && root.closest('#chamber-modal.active');
    const view = status => ({
        query: root.querySelector('#proposal-search')?.value || '',
        filter: root.querySelector('#proposal-filter')?.value || '',
        expanded, interval, status
    });

    const readVotingList = async ({ period }) => {
        const voters = await readRoster(period, visible).catch(() => null);
        return voters && voters.map(({ delegate, votingPower }) => ({ ...delegate, power: votingPower }));
    };

    async function refresh(first = false) {
        if (!visible()) return;
        if (pending) { catchUp = true; return; }
        pending = true;
        try {
            let next = race;
            if (!first) {
                const epoch = await read(`voting/epochs/${race.period.epoch}`);
                if (!visible()) return;
                if (epoch.index !== race.period.epoch) throw new Error('Unexpected epoch');
                const period = epoch.periods?.find(p => p.index === race.period.index);
                if (!period?.status || period.kind !== 'proposal') throw new Error('Missing proposal period');
                if (period.status !== 'active') {
                    root.querySelector('#proposal-freshness').textContent = 'Round closed';
                    const clock = root.querySelector('.governance-phase-main');
                    clock.querySelector('.feature-kicker').textContent = 'Round closed';
                    clock.querySelector('strong').remove();
                    clock.querySelector('p').innerHTML = '<button type="button" class="chamber-more" id="proposal-refresh">See what comes next</button>';
                    closeGovernanceShare(root);
                    closeTally(root);
                    root.querySelector('#proposal-summary p').textContent = 'This round has closed.';
                    root.querySelector('#proposal-summary .chamber-reading-note').textContent = 'These are the last counts seen here. The final result may differ.';
                    stopped = true;
                    clearInterval(timer);
                    document.removeEventListener('visibilitychange', onVisibility);
                    return;
                }
                next = proposalRace(epoch, { ...period, epoch: epoch.index });
            }
            const bakers = await readSupporters(next, read, visible);
            if (!visible()) return;
            const rows = proposalOperationRows(bakers);
            const checked = new Date().toISOString().slice(11, 16) + ' UTC';
            const paint = () => {
                const restore = captureReadingPosition(root);
                quietlySyncHtml(root, renderResults(next, bakers, rows, view(`Checked ${checked}`), roster, mine));
                restore?.();
            };
            // Only a complete, reconciled response may advance the check time.
            paint();
            actions = rows;
            race = next;
            lastGood = checked;
            // The votes never wait for these two: one names who is missing, one finds your baker.
            if (!next.candidates.length) return;
            const [list, found] = await Promise.all([roster || readVotingList(next), findMyBaker(read)]);
            if (!visible() || (list === roster && found === mine)) return;
            roster = list;
            mine = found;
            paint();
        } catch {
            if (!visible()) return;
            root.querySelector('#proposal-freshness').textContent = lastGood
                ? `Late, last checked ${lastGood}` : 'Slow to answer, trying again';
        } finally {
            pending = false;
            if (catchUp) { catchUp = false; refresh(); }
        }
    }

    function updateRoll() {
        const results = root.querySelector('#proposal-results');
        if (results) quietlySyncHtml(results, renderRoll(race.candidates, actions, view()));
    }
    function filterRows(event) {
        if (!event.target.matches(event.type === 'input' ? '#proposal-search' : '#proposal-filter')) return;
        expanded = false;
        updateRoll();
    }
    function onClick(event) {
        if (event.target.closest('#proposal-expand')) {
            expanded = !expanded;
            updateRoll();
        } else if (event.target.closest('[data-tally-left]')) {
            openFoldedList(root, root.querySelector('#chamber-still-to-choose'));
        } else if (event.target.closest('#proposal-refresh') && stopped) {
            openCurrentPeriod();
        } else if (event.target.closest('#chamber-share-vote')) {
            // The race on screen, not the one the room opened with.
            share(event.target.closest('#chamber-share-vote'), race);
        }
    }
    const onVisibility = () => { if (visible()) refresh(); };
    root.innerHTML = renderResults(race, null, null, view('Checking…'), roster, mine);
    requestAnimationFrame(() => { if (!stopped) showRequestedExplainer(root); });
    root.addEventListener('click', onClick);
    root.addEventListener('input', filterRows);
    root.addEventListener('change', filterRows);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(() => refresh(), interval);
    refresh(true);
    return () => {
        stopped = true;
        clearInterval(timer);
        document.removeEventListener('visibilitychange', onVisibility);
        root.removeEventListener('click', onClick);
        root.removeEventListener('input', filterRows);
        root.removeEventListener('change', filterRows);
    };
}

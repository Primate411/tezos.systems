import { escapeHtml as esc, formatLiveCountdown, formatUtcDateTime, matchesTextQuery } from '../core/utils.js';
import { proposalOperationRows, proposalRace, proposalSupporters, supportPercent } from '../core/proposal-race.mjs';
import { explainersFor } from '../core/proposal-explainers.mjs';
import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { getChamberScrollContainer } from '../ui/chamber-accessibility.js';
import { renderChamberHeader } from '../ui/chamber-header.js';
import { renderChamberVerdict } from '../ui/chamber-reading.js';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const exact = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });
const fullPower = value => value === null ? 'Unavailable' : `${exact.format(value / 1e6)} ꜩ`;
export const formatProposalPower = value => value === null || value < 10000 ? fullPower(value) : `${compact.format(value / 1e6)} ꜩ`;
const out = 'target="_blank" rel="noopener"';

export function raceSummary({ leader, tied, gap, candidates, period }) {
    if (!candidates.length) return ['No proposals submitted yet', 'The window is open. Bakers can submit and upvote protocols.'];
    if (tied) return ['Tied for the lead', 'A tie at the close starts a new Proposal period.'];
    if (!leader) return ['Standings unavailable', 'Waiting for voting power totals from TzKT.'];
    const title = candidates.length === 1 ? leader.name : `${leader.name} leads`;
    if (gap === null) return [title, 'Proposal threshold unavailable.'];
    const threshold = `${period.upvotesQuorum}%`;
    return [title, gap > 0
        ? `Needs ${formatProposalPower(gap)} more to reach the ${threshold} threshold for Exploration.`
        : `${threshold} threshold met. ${leader.name} advances to Exploration if it holds the sole lead.`];
}

function renderStandings(race) {
    const { candidates, period, threshold } = race;
    const target = threshold === null ? null : period.upvotesQuorum;
    const scale = Math.max(target || 100, ...candidates.map(p => Math.ceil(p.percent || 0)));
    const shared = candidates.length === 2 && candidates[0].change && candidates[0].change === candidates[1].change;
    const source = candidates.find(p => p.href);
    const sameSubmitter = shared && source.initiator?.alias && candidates.every(p => p.initiator?.address === source.initiator.address);
    const rows = candidates.map(p => {
        const by = p.initiator?.alias || p.initiator?.address;
        const description = [!shared && p.change, p.difference].filter(Boolean).join(' ');
        return `<article class="proposal-candidate" data-color="${p.color}" data-hash="${esc(p.hash)}">
            <div class="pr-pair"><h3>${esc(p.name)}</h3><strong>${esc(supportPercent(p, race))}</strong></div>
            <div class="pr-track" aria-hidden="true"><i style="width:${100 * (p.percent || 0) / scale}%"></i>${target !== null ? `<b style="left:${100 * target / scale}%"></b>` : ''}</div>
            <div class="pr-pair pr-totals"><span title="${fullPower(p.power)}">${formatProposalPower(p.power)} · ${esc(p.upvotes ?? '—')} upvote${p.upvotes === 1 ? '' : 's'}</span>
                <a href="https://api.tzkt.io/v1/voting/proposals/${encodeURIComponent(p.hash)}" ${out} title="${esc(p.hash)}" aria-label="${esc(p.name)} on TzKT">${esc(p.hash.slice(0, 9))}… ↗</a>
            </div>
            ${description ? `<p>${esc(description)}</p>` : ''}
            ${by && !sameSubmitter ? `<small>Submitted by ${esc(by)}</small>` : ''}
        </article>`;
    }).join('');
    const eligible = Number.isSafeInteger(period.totalVotingPower) && period.totalVotingPower > 0
        ? ` · <bdi>${formatProposalPower(period.totalVotingPower)}</bdi>` : '';
    return `<section id="proposal-standings" class="pr-panel" aria-label="Proposal standings">
        <div class="pr-pair pr-kicker"><span>Eligible power${eligible}</span><span>${target !== null ? `${target}% threshold` : 'Threshold unknown'}</span></div>
        ${rows}
        ${source ? `<div class="pr-context">${shared ? `<p><strong>Both versions</strong> · ${esc(source.change)}</p>` : ''}
            ${sameSubmitter ? `<small>Submitted by ${esc(source.initiator.alias)}</small>` : ''}
            <a href="${esc(source.href)}" ${out}>Tezos Agora ↗</a>
            <a href="https://research-development.nomadic-labs.com/vienna-announcement.html" ${out}>Full changes ↗</a></div>` : ''}
    </section>`;
}

/** What each live proposal means, as disclosures whose summary is already the answer. */
export function renderExplainers(proposals, open = new URLSearchParams(window.location.search).get('explain')) {
    const day = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
    const items = explainersFor(proposals);
    if (!items.length) return '';
    return `<section id="proposal-explained" class="proposal-explained" tabindex="-1" aria-labelledby="proposal-explained-title">
        <h3 id="proposal-explained-title">In plain words</h3>
        ${items.map(({ id, name, status, answer, points, sources, checked }) => answer ? `<details class="proposal-explainer" id="explain-${esc(id)}" data-chamber-disclosure data-quiet-key="explain-${esc(id)}"${open === id ? ' open' : ''}>
            <summary><small>${esc(status)}</small><strong>${esc(name)}</strong><span>${esc(answer)}</span></summary>
            <dl>${points.map(([term, text]) => `<div><dt>${esc(term)}</dt><dd>${esc(text)}</dd></div>`).join('')}</dl>
            <p>${sources.map(({ label, href }) => `<a href="${esc(href)}" ${out}>${esc(label)} ↗</a>`).join('')}<small>Checked against these on ${esc(day.format(new Date(checked)))}</small></p>
        </details>` : `<div class="proposal-explainer" data-quiet-key="explain-${esc(id)}"><small>${esc(status)}</small><strong>${esc(name)}</strong><span>No plain explanation has been written for this proposal yet.</span></div>`).join('')}
    </section>`;
}

/** A link to one explainer opens there; nothing else ever moves the reader. */
export function showRequestedExplainer(root) {
    const id = new URLSearchParams(window.location.search).get('explain');
    const target = id && root.querySelector(`#explain-${CSS.escape(id)}`);
    if (!target) return;
    const scroller = getChamberScrollContainer(root);
    scroller.scrollTop += target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 80;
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
    if (!Number.isInteger(total) || total < 1) return `<div class="pr-pending">Baker turnout ${bakers ? 'unavailable' : 'pending'}</div>`;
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
    groups.push({ label: 'No upvote', color: 'none', count: total - bakers.length });
    const seats = chamberSeats(total, groups);
    return `<div class="pr-seats">${seats}
            <div><strong>${value(bakers.length)}</strong>of ${total}</div>
        </div>
        <ul>${groups.map(g => `<li data-color="${g.color}"><span>${esc(g.label)}</span><strong>${value(g.count)}</strong></li>`).join('')}</ul>
        <p>${seats ? 'One dot per eligible baker. ' : ''}Bakers can back multiple proposals. Voting power decides the lead.</p>`;
}

const PREVIEW_ROWS = 6;
const voteClock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
const bakerName = ({ alias, address }) => alias || `${address.slice(0, 9)}…${address.slice(-5)}`;

function voteTime(timestamp) {
    const value = Date.parse(timestamp);
    return Number.isFinite(value)
        ? `<time datetime="${esc(timestamp)}">${esc(voteClock.format(value))} UTC</time>`
        : 'Time unavailable';
}

function renderLatest(candidates, row) {
    if (!candidates.length) return '';
    const choices = row && candidates.filter(p => row.proposals.includes(p.hash))
        .map(p => `<b data-color="${p.color}">${esc(p.name)}</b>`).join(' + ');
    return `<button type="button" id="proposal-jump" aria-controls="proposal-supporters">
        <span class="pr-latest-label">Latest upvote ${row ? voteTime(row.timestamp) : ''}</span>
        <span class="pr-latest-vote">${row ? `${esc(bakerName(row))} → ${choices}` : '<span data-text-pending="true">Checking baker records…</span>'}</span>
        <span class="pr-jump-label">Votes ↓</span>
    </button>`;
}

function bakerRow(row, candidates, hidden) {
    const { address, hash, proposals } = row;
    const links = candidates.filter(p => proposals.includes(p.hash)).map(p =>
        `<a href="https://tzkt.io/${encodeURIComponent(hash)}" ${out} data-color="${p.color}" data-proposal="${esc(p.hash)}"
            title="View upvote on TzKT">${esc(p.name)} ↗</a>`);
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
        <time><span data-text-pending="true">Dec 01, 00:00:00 UTC</span></time><span class="pr-weight"><span data-text-pending="true">0.0M</span></span></li>`).join('');
    const showAll = count > PREVIEW_ROWS;
    return `<div class="pr-roll-tools">
            <span>Newest first · ${actions ? `${expanded ? count : Math.min(count, PREVIEW_ROWS)} of ${count}` : 'Checking…'}</span>
            <button type="button" id="proposal-expand" aria-controls="proposal-roll" aria-expanded="${expanded}"${!actions ? ' disabled style="visibility:hidden"' : showAll ? '' : ' hidden'}>${expanded ? 'Show fewer' : `Show all ${count}`}</button>
        </div>
        <div class="pr-fields pr-kicker"><span>Baker</span><span>Upvotes · TzKT</span><span>Voted</span><span>Voting power</span></div>
        <ul id="proposal-roll" aria-label="Upvote operations, newest first">${rows}</ul>
        <p class="pr-empty">${actions ? 'No matching upvotes' : ''}</p>`;
}

function renderSupporters({ candidates }, actions, state) {
    return `<section id="proposal-supporters" tabindex="-1" aria-labelledby="proposal-roll-title">
        <div class="pr-tools">
            <h3 id="proposal-roll-title">Baker upvotes</h3>
            <input id="proposal-search" type="search" aria-label="Search baker name or address" placeholder="Find baker" autocomplete="off">
            <select id="proposal-filter" aria-label="Filter by proposal"><option value="">All proposals</option>
                ${candidates.map(p => `<option value="${esc(p.hash)}"${p.hash === state.filter ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
        </div>
        <div id="proposal-results">${renderRoll(candidates, actions, state)}</div>
    </section>`;
}

function renderResults(race, bakers, actions, state) {
    const { period, candidates } = race;
    const [sentence, note] = raceSummary(race);
    const end = period.endTime;
    const stamp = end ? `<strong>Time left · <span data-live-countdown="${esc(end)}" data-live-ended="Closing">${esc(formatLiveCountdown(end))}</span></strong>
        <span>Est. close ${esc(formatUtcDateTime(end))} UTC</span>` : 'Close time unavailable';
    return `<div class="pr-heading">
        ${renderChamberHeader({ room: 'chamber', strip: ['Tezos.Systems', 'L1 Governance', `Epoch ${period.epoch}`], title: 'Protocol proposals',
            chips: '<button type="button" class="chamber-share-btn" id="chamber-share-vote" aria-label="Share proposal standings">Share</button>' })}
        <div class="pr-clock">${stamp}</div>
    </div>
    <div id="proposal-summary">${renderChamberVerdict({ key: 'chamber', state: 'observed', sentence, note })}</div>
    <div class="pr-activity">
        ${renderLatest(candidates, actions?.[0])}
        <div class="pr-sync">
            <div><span id="proposal-freshness">${esc(state.status)}</span>
                <span>TzKT · every ${state.interval / 1000}s</span></div>
            <button type="button" id="proposal-refresh" aria-label="Refresh proposal standings and upvotes">Refresh</button>
        </div>
    </div>
    ${candidates.length ? `<div class="pr-grid">
        ${renderStandings(race)}
        <section class="pr-panel pr-turnout"><h3 class="pr-kicker">Baker turnout</h3>${renderTurnout(race, bakers)}</section>
    </div>` : `<p>The network is waiting for the first submission. Prior epoch proposals remain available below as historical receipts.</p>`}
    ${renderExplainers(candidates)}
    <div class="pr-rule"><span>Only a sole leader${race.threshold !== null ? ` with at least ${period.upvotesQuorum}% of eligible power` : ' meeting the proposal threshold'} advances to Exploration. Otherwise, a new Proposal period starts. <a href="https://octez.tezos.com/docs/active/voting.html" ${out}>Rules ↗</a></span></div>
    ${candidates.length ? renderSupporters(race, actions, state) : ''}`;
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

export function showProposalRace(root, race, read, interval, openCurrentPeriod, share) {
    let stopped = false;
    let pending = false;
    let catchUp = false;
    let lastGood = '';
    let actions = null;
    let expanded = false;
    const visible = () => !stopped && document.visibilityState === 'visible' && root.closest('#chamber-modal.active');
    const view = status => ({
        query: root.querySelector('#proposal-search')?.value || '',
        filter: root.querySelector('#proposal-filter')?.value || '',
        expanded, interval, status
    });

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
                    root.querySelector('#proposal-freshness').textContent = 'Period closed';
                    root.querySelector('#proposal-freshness').nextElementSibling.textContent = 'Last observed standings';
                    const button = root.querySelector('#proposal-refresh');
                    button.textContent = 'View current period';
                    button.removeAttribute('aria-label');
                    root.querySelector('.pr-clock').textContent = 'Proposal period closed';
                    closeGovernanceShare(root);
                    root.querySelector('#proposal-summary p').textContent = 'Final tally pending';
                    root.querySelector('#proposal-summary .chamber-reading-note').textContent = 'Select View current period to check the next stage.';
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
            const checked = new Date().toISOString().slice(11, 19) + ' UTC';
            // Only a complete, reconciled response may advance the check time.
            const restore = captureReadingPosition(root);
            quietlySyncHtml(root, renderResults(next, bakers, rows, view(`Checked ${checked}`)));
            restore?.();
            actions = rows;
            race = next;
            lastGood = checked;
        } catch {
            if (!visible()) return;
            root.querySelector('#proposal-freshness').textContent = lastGood
                ? `Delayed · last ${lastGood}` : 'TzKT delayed · retrying';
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
        } else if (event.target.closest('#proposal-jump')) {
            const section = root.querySelector('#proposal-supporters');
            section.focus({ preventScroll: true });
            section.scrollIntoView({ block: 'start' });
        } else if (event.target.closest('#proposal-refresh') && stopped) {
            openCurrentPeriod();
        } else if (event.target.closest('#chamber-share-vote')) {
            // The race on screen, not the one the room opened with.
            share(event.target.closest('#chamber-share-vote'), race);
        } else if (event.target.closest('#proposal-refresh') && !pending && visible()) {
            root.querySelector('#proposal-freshness').textContent = 'Checking TzKT…';
            refresh();
        }
    }
    const onVisibility = () => { if (visible()) refresh(); };
    root.innerHTML = renderResults(race, null, null, view('Checking TzKT…'));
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

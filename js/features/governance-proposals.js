import { escapeHtml as esc, formatLiveCountdown, formatUtcDateTime, matchesTextQuery } from '../core/utils.js';
import { proposalRace, proposalSupporters, supportPercent } from '../core/proposal-race.mjs';
import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { renderChamberHeader } from '../ui/chamber-header.js';
import { renderChamberVerdict } from '../ui/chamber-reading.js';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
const exact = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });
const fullPower = value => value === null ? 'Unavailable' : `${exact.format(value / 1e6)} ꜩ`;
const power = value => value === null || value < 10000 ? fullPower(value) : `${compact.format(value / 1e6)} ꜩ`;
const out = 'target="_blank" rel="noopener"';

function raceSummary({ leader, tied, gap, candidates, period }) {
    if (!candidates.length) return ['No proposals submitted yet', 'The window is open. Bakers can submit and upvote protocols.'];
    if (tied) return ['Tied for the lead', 'A tie at the close starts a new Proposal period.'];
    if (!leader) return ['Standings unavailable', 'Waiting for voting power totals from TzKT.'];
    const title = candidates.length === 1 ? leader.name : `${leader.name} leads`;
    if (gap === null) return [title, 'Proposal threshold unavailable.'];
    const threshold = `${period.upvotesQuorum}%`;
    return [title, gap > 0
        ? `Needs ${power(gap)} more to reach the ${threshold} threshold for Exploration.`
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
            <div class="pr-pair pr-totals"><span title="${fullPower(p.power)}">${power(p.power)} · ${esc(p.upvotes ?? '—')} upvote${p.upvotes === 1 ? '' : 's'}</span>
                <a href="https://api.tzkt.io/v1/voting/proposals/${encodeURIComponent(p.hash)}" ${out} title="${esc(p.hash)}" aria-label="${esc(p.name)} on TzKT">${esc(p.hash.slice(0, 9))}… ↗</a>
            </div>
            ${description ? `<p>${esc(description)}</p>` : ''}
            ${by && !sameSubmitter ? `<small>Submitted by ${esc(by)}</small>` : ''}
        </article>`;
    }).join('');
    const eligible = Number.isSafeInteger(period.totalVotingPower) && period.totalVotingPower > 0
        ? ` · <bdi>${power(period.totalVotingPower)}</bdi>` : '';
    return `<section id="proposal-standings" class="pr-panel" aria-label="Proposal standings">
        <div class="pr-pair pr-kicker"><span>Eligible power${eligible}</span><span>${target !== null ? `${target}% threshold` : 'Threshold unknown'}</span></div>
        ${rows}
        ${source ? `<div class="pr-context">${shared ? `<p><strong>Both versions</strong> · ${esc(source.change)}</p>` : ''}
            ${sameSubmitter ? `<small>Submitted by ${esc(source.initiator.alias)}</small>` : ''}
            <a href="${esc(source.href)}" ${out}>Tezos Agora ↗</a>
            <a href="https://research-development.nomadic-labs.com/vienna-announcement.html" ${out}>Full changes ↗</a></div>` : ''}
    </section>`;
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
    if (!bakers || !Number.isInteger(total) || total < 1) return `<div class="pr-pending">Baker turnout ${bakers ? 'unavailable' : 'pending'}</div>`;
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
            <div><strong>${bakers.length}</strong>of ${total}</div>
        </div>
        <ul>${groups.map(g => `<li data-color="${g.color}"><span>${esc(g.label)}</span><strong>${g.count}</strong></li>`).join('')}</ul>
        <p>${seats ? 'One dot per eligible baker. ' : ''}Bakers can back multiple proposals. Voting power decides the lead.</p>`;
}

function bakerRow(baker, candidates, query, filter) {
    const { address, alias, supports } = baker;
    const name = alias || `${address.slice(0, 9)}…${address.slice(-5)}`;
    const hidden = (filter && !supports.has(filter)) || !matchesTextQuery(query, name, address);
    const first = supports.values().next().value;
    const links = candidates.filter(p => supports.has(p.hash)).map(p => {
        const vote = supports.get(p.hash);
        return `<a href="https://tzkt.io/${encodeURIComponent(vote.hash)}" ${out} data-color="${p.color}" data-proposal="${esc(p.hash)}"
            title="${esc(formatUtcDateTime(vote.timestamp))} UTC · View upvote on TzKT">${esc(p.name)} ↗</a>`;
    });
    return `<li class="proposal-baker" data-address="${esc(address)}"${hidden ? ' hidden' : ''}>
        <a class="pr-baker" href="https://tzkt.io/${encodeURIComponent(address)}" title="${esc(address)}" ${out}>${esc(name)}</a>
        <span class="pr-choices">${links.join('')}</span>
        <time datetime="${esc(first.timestamp)}">${esc(formatUtcDateTime(first.timestamp))}</time>
        <span class="pr-weight" title="${fullPower(baker.power)}">${power(baker.power)}</span>
    </li>`;
}

function renderSupporters(race, bakers, query, filter) {
    const { candidates } = race;
    const rows = bakers?.map(b => bakerRow(b, candidates, query, filter)).join('') || '';
    return `<section id="proposal-supporters">
        <div class="pr-tools">
            <h3>Baker upvotes</h3>
            <input id="proposal-search" type="search" aria-label="Search baker name or address" placeholder="Find baker" autocomplete="off">
            <select id="proposal-filter" aria-label="Filter by proposal"><option value="">All proposals</option>
                ${candidates.map(p => `<option value="${esc(p.hash)}"${p.hash === filter ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
        </div>
        <div class="pr-fields pr-kicker"><span>Baker</span><span>Upvotes · TzKT</span><span>First upvote · UTC</span><span>Voting power</span></div>
        <ul id="proposal-roll" tabindex="0" aria-label="Bakers in order of first upvote">${rows}</ul>
        <p class="pr-empty">${bakers ? 'No matching bakers' : 'Waiting for baker records from TzKT.'}</p>
    </section>`;
}

function renderResults(race, bakers, { query = '', filter = '', status = '' } = {}) {
    const { period, candidates } = race;
    const [sentence, note] = raceSummary(race);
    const end = period.endTime;
    const stamp = end ? `<strong>Time left · <span data-live-countdown="${esc(end)}" data-live-ended="Closing">${esc(formatLiveCountdown(end))}</span></strong>
        <span>Est. close ${esc(formatUtcDateTime(end))} UTC</span>` : 'Close time unavailable';
    return `<div class="pr-heading">
        ${renderChamberHeader({ room: 'chamber', strip: ['Tezos.Systems', 'L1 Governance', `Epoch ${period.epoch}`], title: 'Protocol proposals' })}
        <div class="pr-clock">${stamp}</div>
    </div>
    <div id="proposal-summary">${renderChamberVerdict({ key: 'chamber', state: 'observed', sentence, note })}</div>
    ${candidates.length ? `<div class="pr-grid">
        ${renderStandings(race)}
        <section class="pr-panel pr-turnout"><h3 class="pr-kicker">Baker turnout</h3>${renderTurnout(race, bakers)}</section>
    </div>` : `<p>The network is waiting for the first submission. Prior epoch proposals remain available below as historical receipts.</p>`}
    <div class="pr-rule"><span>Only a sole leader${race.threshold !== null ? ` with at least ${period.upvotesQuorum}% of eligible power` : ' meeting the proposal threshold'} advances to Exploration. Otherwise, a new Proposal period starts. <a href="https://octez.tezos.com/docs/active/voting.html" ${out}>Rules ↗</a></span>
        <span id="proposal-freshness" role="status">${esc(status)}</span></div>
    ${candidates.length ? renderSupporters(race, bakers, query, filter) : ''}`;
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

export function showProposalRace(root, race, read, interval) {
    let stopped = false;
    let pending = false;
    let catchUp = false;
    let lastGood = false;
    const visible = () => !stopped && document.visibilityState === 'visible' && root.closest('#chamber-modal.active');
    const search = () => root.querySelector('#proposal-search')?.value || '';
    const filter = () => root.querySelector('#proposal-filter')?.value || '';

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
                if (period && period.status !== 'active') {
                    root.querySelector('#proposal-freshness').textContent = 'Period closed · reopen for results';
                    root.querySelector('.pr-clock').textContent = 'Proposal period closed';
                    root.querySelector('#proposal-summary p').textContent = 'Final tally pending';
                    root.querySelector('#proposal-summary .chamber-reading-note').textContent = 'Last observed standings. Reopen the Chamber to see the next stage.';
                    stopped = true;
                    clearInterval(timer);
                    document.removeEventListener('visibilitychange', onVisibility);
                    return;
                }
                if (!period) throw new Error('Missing proposal period');
                next = proposalRace(epoch, { ...period, epoch: epoch.index });
            }
            const bakers = await readSupporters(next, read, visible);
            if (!visible()) return;
            quietlySyncHtml(root, renderResults(next, bakers, {
                query: search(), filter: filter(), status: 'TzKT · checked ' + new Date().toISOString().slice(11, 16) + ' UTC'
            }));
            lastGood = true;
        } catch {
            if (!visible()) return;
            root.querySelector('#proposal-freshness').textContent = lastGood ? 'TzKT refresh delayed' : 'Baker records delayed · retrying';
        } finally {
            pending = false;
            if (catchUp) { catchUp = false; refresh(); }
        }
    }
    function filterRows() {
        const hash = filter(), query = search();
        for (const row of root.querySelectorAll('.proposal-baker')) {
            row.hidden = !matchesTextQuery(query, row.dataset.address, row.querySelector('.pr-baker').textContent)
                || Boolean(hash && !row.querySelector(`[data-proposal="${CSS.escape(hash)}"]`));
        }
    }
    const onVisibility = () => { if (visible()) refresh(); };
    root.innerHTML = renderResults(race, null, { status: 'Checking TzKT' });
    root.addEventListener('input', filterRows);
    root.addEventListener('change', filterRows);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = window.setInterval(() => refresh(), interval);
    refresh(true);
    return () => {
        stopped = true;
        clearInterval(timer);
        document.removeEventListener('visibilitychange', onVisibility);
        root.removeEventListener('input', filterRows);
        root.removeEventListener('change', filterRows);
    };
}

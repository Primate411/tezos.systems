/**
 * Every past proposal and vote in the L1 Governance room: the list of rounds,
 * and how often each baker usually votes. Opening a stage is chamber.js's job;
 * this file only says which one was asked for, with data attributes.
 */
import { loadDataAsset } from '../core/data-assets.js';
import { readGovernanceSignals } from '../core/governance-careers.js';
import { STAGES, ballotFigures, isBallotKind, readRounds, stageKey, stageResult, usualRecord } from '../core/governance-record.mjs';
import { escapeHtml as esc, matchesTextQuery } from '../core/utils.js';
import { renderChamberDisclosure, renderChamberRows } from '../ui/chamber-reading.js';

const ROUND_PREVIEW = 6;
const day = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const month = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', year: 'numeric' });
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const power = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/** "Dec 17 – 31, 2026" */
export function stageDates({ startTime, endTime }) {
    const [start, end] = [Date.parse(startTime), Date.parse(endTime)];
    return start <= end ? day.formatRange(start, end) : '';
}

/** Any control carrying these opens that stage. The open one leads to the live room. */
export const stageAttributes = (epoch, { index, status }) => status === 'active' ? 'data-stage-now'
    : `data-stage-epoch="${Number(epoch)}" data-stage-period="${Number(index)}"`;

// ─── How often each baker votes ───

let usual = null;
let usualPending = null;

/** One small read per visit. Lists draw without it and fill in once it arrives. */
export function loadUsualRecords() {
    usualPending ||= loadDataAsset('governanceSignals').then(readGovernanceSignals)
        .then(({ careerByAddress, careerGeneratedAt }) => { usual = { careerByAddress, at: Date.parse(careerGeneratedAt) }; })
        .catch(error => {
            usualPending = null;
            console.warn('Chamber: voting records unavailable', error);
        });
    return usualPending;
}

/** Under an old vote, so today's streak is not read as the streak of that day. */
export const USUAL_TODAY = 'Under each name is how often that baker votes as of now.';

/**
 * A baker's usual record, or '' while unknown. Only today's bakers are in the
 * file, so anyone on an older voting list who is missing from it has stopped.
 */
export function usualNote(address, closedAt = '') {
    if (!usual) return '';
    return usualRecord(usual.careerByAddress.get(address))
        || (Date.parse(closedAt) < usual.at && !usual.careerByAddress.has(address) ? 'No longer a baker' : '');
}

/** A name that opens the baker's whole record. As a link it still works on its own. */
export function bakerLink(address, name, className = '') {
    return `<a class="baker-open${className ? ` ${className}` : ''}" href="https://tzkt.io/${encodeURIComponent(address)}" target="_blank" rel="noopener" data-baker="${esc(address)}" aria-haspopup="dialog" title="${esc(address)}">${esc(name)}</a>`;
}

// ─── Finished lists ───

/** Finished votes are read-only: show a few, newest first, and the rest on ask. Returns a repaint. */
export function showArchivedVotes(list, items, renderRow, { search, matches, describe, expanded = false } = {}) {
    const toggle = document.createElement('button');
    Object.assign(toggle, { type: 'button', className: 'chamber-more current-vote-toggle' });
    toggle.setAttribute('aria-controls', list.id);
    list.after(toggle);
    function render() {
        const query = search?.value.trim();
        const rows = (query ? items.filter(item => matches(item, query)) : [...items]).reverse();
        describe?.(rows);
        toggle.hidden = rows.length <= ROUND_PREVIEW;
        toggle.textContent = expanded ? 'Show fewer' : `Show all ${rows.length}`;
        toggle.setAttribute('aria-expanded', String(expanded));
        list.innerHTML = (expanded ? rows : rows.slice(0, ROUND_PREVIEW)).map(row => renderRow(row, query)).join('') || '<p class="room-note">Nothing matched.</p>';
    }
    toggle.addEventListener('click', () => { expanded = !expanded; render(); });
    search?.addEventListener('input', () => { expanded = false; render(); });
    render();
    return render;
}

// ─── Every proposal and vote ───

export function renderAllRounds() {
    return renderChamberDisclosure('l1-history', 'All proposals and votes', `
        <section id="chamber-vote-log" aria-label="Every round, newest first">
            <div class="room-filters"><input type="search" data-vote-log-search placeholder="Find an upgrade" aria-label="Find an upgrade" autocomplete="off"></div>
            <p class="room-note vote-log-context"><span data-text-pending="true">Reading past votes</span></p>
            <div id="chamber-history-list" class="vote-log-table"></div>
        </section>`, { id: 'chamber-all-rounds' });
}

const STAGE_NAMES = Object.fromEntries(STAGES.map(({ key, label }) => [key, label]));

function stageFigures(period, proposals) {
    if (isBallotKind(period.kind)) return ballotFigures(period);
    if (period.kind !== 'proposal' || !(period.totalVotingPower > 0)) return '';
    const percent = 100 * proposals[0].votingPower / period.totalVotingPower;
    return `${percent < 0.05 ? '<0.1' : percent.toFixed(1)}% support`;
}

function renderStageRow(round, period, nameOf, viewing) {
    return `<button type="button" class="chamber-row vote-log-row" data-quiet-key="stage-${period.index}" ${stageAttributes(round.epoch, period)}${period.index === viewing ? ' aria-current="true"' : ''}>
        <span>${esc(STAGE_NAMES[stageKey(period.kind)] || period.kind)}</span><strong>${esc(stageResult(period, round.proposals, nameOf))}</strong>
        <small>${esc(stageDates(period))}</small><small>${esc(stageFigures(period, round.proposals))}</small>
    </button>`;
}

const PROPOSAL_FATES = { accepted: 'Went live', active: 'In the vote', rejected: 'Did not pass' };

function renderProposalRow(round, proposal, nameOf) {
    const { alias, address = '' } = proposal.initiator || {};
    const by = alias || (address ? `${address.slice(0, 8)}…` : '');
    // TzKT calls a winner that failed its ballot "skipped" when a later round replaced it.
    const fate = PROPOSAL_FATES[proposal.status] || (proposal === round.proposals[0] && round.stages.length > 1 ? 'Did not pass' : 'Not chosen');
    return `<div class="chamber-row" title="${esc(proposal.hash)}"><span>${esc(nameOf(proposal))}</span><strong>${plural(proposal.upvotes ?? 0, 'baker')}</strong>
        <small>${fate}${by ? `, by ${esc(by)}` : ''}</small><small>${power.format((proposal.votingPower || 0) / 1e6)} ꜩ</small></div>`;
}

const roundMatches = (round, query, nameOf) => matchesTextQuery(query, round.result, String(round.epoch), month.format(Date.parse(round.startTime)),
    ...round.proposals.flatMap(proposal => [nameOf(proposal), proposal.hash, proposal.initiator?.alias]));

/** Fills the list. `viewing` is the past stage on screen: its round arrives open. */
export async function fillAllRounds(container, { fresh, viewing = null, history, nameOf }) {
    const context = container.querySelector('.vote-log-context');
    const list = container.querySelector('.vote-log-table');
    const { rounds, empty } = readRounds(await history, fresh, nameOf);
    if (!rounds.length) { context.textContent = 'Past votes could not be read right now.'; return; }
    const opened = new Set(viewing === null ? [] : [fresh.index]);
    // A round the reader opened stays open when the list is searched or extended.
    list.addEventListener('toggle', ({ target }) => {
        const epoch = Number(target.dataset?.round);
        if (epoch) opened[target.open ? 'add' : 'delete'](epoch);
    }, true);
    const renderRound = (round, query) => {
        const others = round.proposals.length - 1;
        const found = query && !matchesTextQuery(query, round.name) && round.proposals.find(p => matchesTextQuery(query, nameOf(p), p.hash));
        const list = renderChamberRows(`round-${round.epoch}`, round.proposals.map(p => renderProposalRow(round, p, nameOf)), { limit: 4, noun: 'proposals' });
        return `<details class="vote-round" data-round="${round.epoch}" data-quiet-key="round-${round.epoch}"${opened.has(round.epoch) ? ' open' : ''}>
            <summary class="chamber-row"><span>${esc(round.name)}</span><strong>${esc(round.result)}</strong>
                <small>${esc(month.format(Date.parse(round.startTime)))}${found ? `, with ${esc(nameOf(found))}` : others ? `, ${others + 1} proposals` : ''}</small><small>${round.result === 'Went live' ? '' : esc(STAGE_NAMES[stageKey(round.last.kind)] || '')}</small></summary>
            <div class="vote-round-body"><div>${round.stages.map(period => renderStageRow(round, period, nameOf, viewing)).join('')}</div>
                <h4>${others ? 'Proposals' : 'Proposal'}</h4><div>${list.rows}${list.more}</div></div>
        </details>`;
    };
    showArchivedVotes(list, rounds, renderRound, {
        search: container.querySelector('[data-vote-log-search]'),
        matches: (round, query) => roundMatches(round, query, nameOf),
        expanded: viewing !== null && rounds.findIndex(round => round.epoch === fresh.index) < rounds.length - ROUND_PREVIEW,
        describe: rows => { context.textContent = rows.length === rounds.length ? `${rounds.length} rounds had a proposal, ${empty} had none.` : `${rows.length} of ${rounds.length} rounds`; }
    });
}

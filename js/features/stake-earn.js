/**
 * What would I earn? One balance, compared across every funded baker.
 *
 * A Staking Chamber panel. The Baker Directory's reader supplies the bakers;
 * one more TzKT read supplies every staking-edge change. It loads when opened,
 * recalculates while typing, and never polls.
 */
import { API_URLS } from '../core/config.js';
import { fetchStakingAPY } from '../core/api.js';
import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { escapeHtml, pluralize } from '../core/utils.js';
import { shortAddress } from '../core/wallet.js';
import { fetchDirectoryBakers } from './leaderboard.js';
import { fetchJson } from './rewards-tracker.js';
import { earningRows, edgeHistories, formatEdge, matchingRows, parseBalance } from './stake-earn-model.mjs';

const SHOWN = 10;
const HISTORY_LIMIT = 10000;
const month = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const state = { status: 'idle', amount: '1,000', search: '', all: false, data: null };

function tez(value) {
    return `${value.toLocaleString('en-US', { maximumFractionDigits: value >= 100 ? 0 : 2 })} XTZ`;
}

async function readTerms() {
    const [{ bakers, delegationLimit }, operations, rates, head] = await Promise.all([
        fetchDirectoryBakers(),
        fetchJson(`${API_URLS.tzkt}/operations/set_delegate_parameters?status=applied&limit=${HISTORY_LIMIT}&select=level,timestamp,sender,edgeOfBakingOverStaking,activationCycle`),
        fetchStakingAPY(),
        fetchJson(`${API_URLS.tzkt}/head`)
    ]);
    if (!Array.isArray(operations) || operations.length >= HISTORY_LIMIT) throw new Error('Staking edge history is incomplete');
    if (!(rates?.stakeAPY > 0) || !(rates?.delegateAPY > 0)) throw new Error('Reward rates unavailable');
    if (!Number.isInteger(Number(head?.cycle))) throw new Error('Current cycle unavailable');
    return {
        bakers, delegationLimit,
        histories: edgeHistories(operations),
        rates: { stake: rates.stakeAPY, delegate: rates.delegateAPY, stale: rates._quality?.status === 'stale' },
        cycle: Number(head.cycle)
    };
}

function renderHistory({ history, next, edge }) {
    if (edge === null && !history.length) return '<span class="staking-earn-edge">None set</span>';
    const changes = history.filter(({ from }) => from !== null).length;
    const last = history[0];
    const label = next ? `${next.from === null ? '' : `${formatEdge(next.from)} → `}${formatEdge(next.edge)} in cycle ${next.cycle}`
        : changes ? `${changes} ${pluralize(changes, 'change')}, last ${month.format(new Date(last.time))}`
            : last ? `Unchanged since ${month.format(new Date(last.time))}` : 'Never changed';
    const now = `<strong>${edge === null ? '–' : formatEdge(edge)}</strong>`;
    if (!changes) return `<span class="staking-earn-edge">${now} <small${next ? ' data-tone="watch"' : ''}>${label}</small></span>`;
    return `<details class="staking-earn-edge" data-chamber-disclosure><summary>${now} <small${next ? ' data-tone="watch"' : ''}>${label}</small></summary>
        <ul>${history.map(({ from, edge: to, time, cycle }) => `<li>${from === null ? `Started at ${formatEdge(to)}` : `${formatEdge(from)} → ${formatEdge(to)}`}<small>${month.format(new Date(time))}, in force from cycle ${cycle}</small></li>`).join('')}</ul></details>`;
}

function renderRow(row) {
    const value = (amount, note) => amount === null ? `<span class="staking-earn-none">${note}</span>` : `≈ ${tez(amount)}`;
    return `
        <tr data-quiet-key="earn-${escapeHtml(row.address)}">
            <th scope="row"><a href="/#baker=${encodeURIComponent(row.address)}">${escapeHtml(row.name || shortAddress(row.address))}</a></th>
            <td data-label="Staked, a year">${value(row.staked, row.stakedNote)}</td>
            <td data-label="Delegated, a year">${value(row.delegated, row.delegatedNote)}</td>
            <td data-label="Staking edge">${renderHistory(row)}</td>
        </tr>`;
}

function renderNote(stale = false) {
    return `<p class="staking-check-note">Estimates from ${stale ? 'the last good' : 'current'} network averages; a baker that misses blocks pays less, and nothing here is guaranteed. The edge is the baker’s cut of staking rewards and is set on chain. Delegation fees are not on chain, so delegated figures are before that fee: ask the baker. Staked XTZ takes about 4 days to unstake and can be slashed; delegated XTZ stays spendable.</p>`;
}

/** The finished table's own shape, so nothing below it moves when the terms arrive. */
function loadingHtml() {
    const held = (text) => `<span data-text-pending="true">${text}</span>`;
    const row = `<tr><th scope="row">${held('Baker name')}</th><td data-label="Staked, a year">${held('≈ 00.00 XTZ')}</td><td data-label="Delegated, a year">${held('≈ 00.00 XTZ')}</td><td data-label="Staking edge">${held('0% 0 changes, last Jan 00')}</td></tr>`;
    return `
        <dl class="staking-check-facts">
            <div><dt>Staked, before the baker’s edge</dt><dd>${held('≈ 00.00 XTZ a year (0%)')}</dd></div>
            <div><dt>Delegated, before the baker’s fee</dt><dd>${held('≈ 00.00 XTZ a year (0%)')}</dd></div>
        </dl>
        <table class="staking-earn-table" aria-busy="true">
            <caption>Reading every baker’s terms, highest staked result first, then most staking room</caption>
            <thead><tr><th scope="col">Baker</th><th scope="col">Staked, a year</th><th scope="col">Delegated, a year</th><th scope="col">Staking edge</th></tr></thead>
            <tbody>${row.repeat(SHOWN)}</tbody>
        </table>
        <button type="button" class="staking-earn-more" disabled>Show all</button>
        ${renderNote()}`;
}

function resultHtml() {
    if (state.status === 'error') return `<p class="staking-check-status" data-tone="error">The baker terms did not load completely, so there is nothing to compare yet. <button type="button" data-staking-earn-retry>Try again</button></p>`;
    const balance = parseBalance(state.amount);
    if (!state.data) return loadingHtml();
    if (!balance) return '<p class="staking-check-status" data-tone="error">Enter an amount of XTZ above zero.</p>';
    const { rates } = state.data;
    const rows = earningRows({ ...state.data, balance });
    const found = matchingRows(rows, state.search);
    const shown = state.all || state.search ? found : found.slice(0, SHOWN);
    return `
        <dl class="staking-check-facts">
            <div><dt>Staked, before the baker’s edge</dt><dd>≈ ${tez(balance * rates.stake / 100)} a year (${rates.stake}%)</dd></div>
            <div><dt>Delegated, before the baker’s fee</dt><dd>≈ ${tez(balance * rates.delegate / 100)} a year (${rates.delegate}%)</dd></div>
        </dl>
        ${found.length ? `<table class="staking-earn-table">
            <caption>${found.length} of ${state.data.bakers.length} bakers have room for ${tez(balance)}${state.search ? ' and match your search' : ''}, highest staked result first, then most staking room</caption>
            <thead><tr><th scope="col">Baker</th><th scope="col">Staked, a year</th><th scope="col">Delegated, a year</th><th scope="col">Staking edge</th></tr></thead>
            <tbody>${shown.map(renderRow).join('')}</tbody>
        </table>` : '<p class="staking-check-status">No baker with room matches.</p>'}
        ${shown.length < found.length || (state.all && !state.search) ? `<button type="button" class="staking-earn-more" data-staking-earn-all>${state.all ? `Show the first ${SHOWN}` : `Show all ${found.length}`}</button>` : ''}
        ${renderNote(rates.stale)}`;
}

function update() {
    const target = document.getElementById('staking-earn-result');
    if (target) quietlySyncHtml(target, resultHtml());
}

export async function loadStakeEarn() {
    if (state.data || state.status === 'reading') return;
    state.status = 'reading';
    update();
    try {
        state.data = await readTerms();
        state.status = 'ready';
    } catch (error) {
        console.warn('Baker terms unavailable:', error);
        state.status = 'error';
    }
    update();
}

export function renderStakeEarn() {
    return `
        <form class="staking-check-form staking-earn-form" data-staking-earn>
            <label>Amount in XTZ<input name="amount" type="text" inputmode="decimal" value="${escapeHtml(state.amount)}" autocomplete="off"></label>
            <label>Find a baker<input name="search" type="search" value="${escapeHtml(state.search)}" placeholder="Name or address" autocomplete="off" spellcheck="false"></label>
        </form>
        <div id="staking-earn-result" class="staking-check-result">${resultHtml()}</div>`;
}

export function handleStakeEarnInput(input) {
    state[input.name] = input.value;
    update();
}

export function handleStakeEarnClick(target) {
    if (target.closest('[data-staking-earn-retry]')) loadStakeEarn();
    else if (target.closest('[data-staking-earn-all]')) {
        state.all = !state.all;
        update();
    }
}

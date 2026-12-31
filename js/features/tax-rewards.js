/**
 * Rewards for taxes, inside My Tezos.
 *
 * Reads one wallet and one period on request, asks which senders are the
 * baker's payout wallets, and writes a CSV on this device. Nothing here polls,
 * and nothing leaves the browser except the public TzKT reads.
 */
import { API_URLS } from '../core/config.js';
import { downloadFile, csvText, escapeHtml, groupDigits, pluralize } from '../core/utils.js';
import { includedMyTezosEntries, shortAddress } from '../core/wallet.js';
import { fetchJson, sumBakerEarned } from './rewards-tracker.js';
import {
    TAX_CURRENCIES,
    payoutRows,
    protocolRewardRows,
    rankPayoutSenders,
    sumRows,
    taxCurrency,
    taxPeriod,
    taxTable,
    taxYearPeriod,
    taxYears
} from './tax-rewards-model.mjs';

const PAGE = 1000;
// Thirty pages covers a busy seller's year. Beyond it the visitor is asked for
// a shorter period, because a cut-off list would silently leave income out.
const MAX_PAGES = 30;
const CURRENCY_KEY = 'tezos-systems-tax-currency';
const ACCOUNT_KEY = 'tezos-systems-my-baker-address';
const DAY_MS = 86_400_000;

let root = null;
let reading = null;
let result = null;

export class TooManyTransfers extends Error {}

function savedCurrency() {
    try { return taxCurrency(localStorage.getItem(CURRENCY_KEY)).id; } catch { return TAX_CURRENCIES[0].id; }
}

function wallets() {
    const active = localStorage.getItem(ACCOUNT_KEY) || '';
    const saved = includedMyTezosEntries();
    const entries = saved.some((entry) => entry.address === active) || !active ? saved : [{ address: active }, ...saved];
    return { active, entries };
}

function formatMoney(value, currencyId) {
    const { id, digits } = taxCurrency(currencyId);
    return digits > 2
        ? `${value.toFixed(digits)} ${id.toUpperCase()}`
        : value.toLocaleString('en-US', { style: 'currency', currency: id.toUpperCase(), minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function formatXtz(mutez) {
    return `${(mutez / 1e6).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })} XTZ`;
}

async function readList(path) {
    const list = await fetchJson(`${API_URLS.tzkt}${path}`);
    if (!Array.isArray(list)) throw new Error('TzKT returned an unexpected reply');
    return list;
}

export async function readTransfers(address, period, currency, { isCurrent, onPage }) {
    const base = `/operations/transactions?target=${encodeURIComponent(address)}&status=applied&amount.gt=0`
        + `&timestamp.ge=${new Date(period.start).toISOString()}&timestamp.lt=${new Date(period.end).toISOString()}`
        + `&sort.asc=id&limit=${PAGE}&select=id,level,timestamp,sender,amount,hash,quote&quote=${currency}`;
    const transfers = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
        const cursor = transfers.length ? `&offset.cr=${transfers.at(-1).id}` : '';
        const rows = await readList(base + cursor);
        if (!isCurrent()) return transfers;
        transfers.push(...rows);
        if (rows.length < PAGE) return transfers;
        onPage(transfers.length);
    }
    throw new TooManyTransfers();
}

/** Rewards per cycle as the chain paid them. Also read by the Your Tezos year card. */
export async function readProtocolRewards({ address, period, currency }) {
    const account = encodeURIComponent(address);
    // Cycles last a day or longer, so the days since the start always cover them.
    const limit = Math.min(10_000, Math.ceil((Date.now() - period.start) / DAY_MS) + 10);
    const list = `sort.desc=cycle&limit=${limit}`;
    const [cycles, staking, baking, delegating] = await Promise.all([
        readList(`/cycles?sort.desc=index&limit=${limit}&select=index,firstLevel,lastLevel,endTime,quote&quote=${currency}`),
        readList(`/rewards/stakers/${account}?${list}&select=cycle,baker,rewards`),
        readList(`/rewards/bakers/${account}?${list}`),
        readList(`/rewards/delegators/${account}?${list}&select=cycle,baker`)
    ]);
    return { cycles, staking, baking, delegating };
}

async function readRewards(request, controls) {
    const { address, period, currency } = request;
    const [{ cycles, staking, baking, delegating }, transfers] = await Promise.all([
        readProtocolRewards(request),
        readTransfers(address, period, currency, controls)
    ]);
    const shared = { cycles, period, currency };
    const bakers = [...new Map([...delegating, ...staking]
        .filter((row) => row.baker?.address).map((row) => [row.baker.address, row.baker])).values()];
    return {
        ...request,
        cycles,
        transfers,
        protocol: [
            ...protocolRewardRows({ ...shared, rows: staking, type: 'Staking reward', amountOf: (row) => row.rewards }),
            ...protocolRewardRows({ ...shared, rows: baking, type: 'Baking reward', amountOf: sumBakerEarned })
        ],
        isBaker: baking.length > 0,
        senders: rankPayoutSenders(transfers, { bakers, address }),
        confirmed: new Set()
    };
}

function renderForm() {
    const { active, entries } = wallets();
    const years = taxYears();
    root.innerHTML = `
        <form class="my-tezos-tax-form">
            <label ${entries.length > 1 ? '' : 'hidden'}><span>Wallet</span><select name="wallet">${entries.map(({ address, label }) =>
                `<option value="${escapeHtml(address)}"${address === active ? ' selected' : ''}>${escapeHtml(label || shortAddress(address))}</option>`).join('')}</select></label>
            <label><span>Period</span><select name="year">${years.map((year) => `<option value="${year}">${year}</option>`).join('')}<option value="custom">Other dates</option></select></label>
            <label><span>Currency</span><select name="currency">${TAX_CURRENCIES.map(({ id, label }) =>
                `<option value="${id}"${id === savedCurrency() ? ' selected' : ''}>${label} (${id.toUpperCase()})</option>`).join('')}</select></label>
            <label data-tax-dates hidden><span>From</span><input type="date" name="from" value="${years[0]}-01-01"></label>
            <label data-tax-dates hidden><span>To</span><input type="date" name="to" value="${years[0]}-12-31"></label>
            <button class="glass-button portfolio-refresh" type="submit">Find rewards</button>
        </form>
        <p class="my-tezos-tax-status" role="status"></p>
        <div class="my-tezos-tax-result"></div>`;
    root.querySelector('form').addEventListener('submit', (event) => {
        event.preventDefault();
        findRewards(event.currentTarget);
    });
    root.querySelector('form').addEventListener('change', ({ target }) => {
        if (target.name === 'year') root.querySelectorAll('[data-tax-dates]').forEach((field) => { field.hidden = target.value !== 'custom'; });
        // A result belongs to the choices that produced it.
        clearResult();
    });
}

function setStatus(message, tone = '') {
    const status = root.querySelector('.my-tezos-tax-status');
    status.textContent = message;
    status.dataset.tone = tone;
}

function clearResult() {
    reading = null;
    result = null;
    root.querySelector('.my-tezos-tax-result').replaceChildren();
    root.querySelector('form').removeAttribute('aria-busy');
    setStatus('');
}

async function findRewards(form) {
    clearResult();
    const fields = new FormData(form);
    const year = fields.get('year');
    const period = year === 'custom' ? taxPeriod({ from: fields.get('from'), to: fields.get('to') }) : taxYearPeriod(year);
    if (!period || period.start > Date.now()) {
        setStatus('Choose a start date in the past and an end date after it.', 'error');
        return;
    }
    const request = { address: fields.get('wallet'), period, currency: fields.get('currency') };
    try { localStorage.setItem(CURRENCY_KEY, request.currency); } catch {}
    const run = reading = {};
    const isCurrent = () => reading === run && root.isConnected;
    form.setAttribute('aria-busy', 'true');
    setStatus('Reading rewards and incoming payments from TzKT…');
    try {
        const next = await readRewards(request, { isCurrent, onPage: (count) => {
            if (isCurrent()) setStatus(`Reading incoming payments from TzKT… ${groupDigits(count)} so far`);
        } });
        if (!isCurrent()) return;
        result = next;
        setStatus('');
        renderResult();
    } catch (error) {
        if (!isCurrent()) return;
        setStatus(error instanceof TooManyTransfers
            ? `This wallet received more than ${groupDigits(PAGE * MAX_PAGES)} payments in that period. Choose shorter dates so that none are left out.`
            : 'TzKT did not answer, so there is nothing to export yet. Try again.', 'error');
        if (!(error instanceof TooManyTransfers)) console.warn('Tax rewards unavailable:', error);
    } finally {
        if (reading === run) form.removeAttribute('aria-busy');
    }
}

function senderReasons(sender) {
    const every = sender.everyDays === null ? '' : sender.everyDays <= 1 ? ', about daily' : `, about every ${Math.round(sender.everyDays)} days`;
    return [
        sender.knownPayer === 'baker' ? 'Your baker’s own address' : sender.knownPayer === 'name' ? 'Named like a payout wallet' : '',
        `${groupDigits(sender.count)} ${pluralize(sender.count, 'payment')} on ${groupDigits(sender.days)} ${pluralize(sender.days, 'day')}${every}`,
        sender.count > 1 ? `${sender.steadyAmounts ? 'steady, ' : ''}usually ${formatXtz(sender.typicalMutez)}` : '',
        `total ${formatXtz(sender.totalMutez)}`
    ].filter(Boolean).join(' · ');
}

function renderSender(sender) {
    return `<li><label>
        <input type="checkbox" value="${escapeHtml(sender.address)}">
        <span class="my-tezos-tax-sender-name">${escapeHtml(sender.alias || shortAddress(sender.address))}${sender.likely ? ' <span class="my-tezos-tax-likely">Suggested</span>' : ''}</span>
        <span class="my-tezos-tax-sender-facts">${escapeHtml(senderReasons(sender))}</span>
    </label><a href="https://tzkt.io/${encodeURIComponent(sender.address)}" target="_blank" rel="noopener" aria-label="${escapeHtml(sender.alias || sender.address)} on TzKT">${escapeHtml(shortAddress(sender.address))} ↗</a></li>`;
}

function totalLine(rows) {
    const total = sumRows(rows);
    const missing = total.unpriced ? ` · ${groupDigits(total.unpriced)} without a price` : '';
    return `${formatXtz(total.mutez)} · ${formatMoney(total.value, result.currency)} at the time${missing}`;
}

function selectedRows() {
    return [...result.protocol, ...payoutRows({ ...result, senders: result.confirmed })];
}

function renderResult() {
    const { protocol, senders } = result;
    const suggested = senders.filter((sender) => sender.likely);
    const others = senders.filter((sender) => !sender.likely);
    const box = root.querySelector('.my-tezos-tax-result');
    box.innerHTML = `
        <section class="my-tezos-tax-part">
            <h4>Paid by the protocol</h4>
            <p>${protocol.length
                ? `${groupDigits(protocol.length)} finished ${pluralize(protocol.length, 'cycle')} · ${totalLine(protocol)}`
                : 'No staking or baking rewards in this period.'}</p>
            ${result.isBaker ? '<p class="my-tezos-tax-note">Baking rewards are gross: payouts to your delegators are not taken off.</p>' : ''}
        </section>
        <fieldset class="my-tezos-tax-part">
            <legend>Paid by your baker for delegating</legend>
            <p>${suggested.length
                ? 'Bakers send these from a wallet they choose, so tick every sender that is your baker’s payout wallet. Suggestions go by name, regular timing and steady amounts.'
                : others.length
                    ? 'No sender in this period looks like a payout wallet. If your baker does pay you, open the list and tick the sender.'
                    : 'No incoming XTZ payments in this period.'}</p>
            <ul class="my-tezos-tax-senders">${suggested.map(renderSender).join('')}</ul>
            ${others.length ? `<details><summary>${groupDigits(others.length)} ${suggested.length ? 'other ' : ''}${pluralize(others.length, 'sender')}</summary><ul class="my-tezos-tax-senders">${others.map(renderSender).join('')}</ul></details>` : ''}
        </fieldset>
        <div class="my-tezos-tax-export">
            <p role="status"></p>
            <button class="glass-button portfolio-refresh" type="button">Download CSV</button>
        </div>
        <p class="my-tezos-tax-note">Amounts and prices come from TzKT, with the price at the block that paid you. Dates are UTC. The current cycle is left out until it ends, and payouts made in tokens are not included. This is a record of receipts, not tax advice.</p>`;
    const update = () => {
        const rows = selectedRows();
        const payouts = rows.length - protocol.length;
        box.querySelector('.my-tezos-tax-export p').textContent = rows.length
            ? `${groupDigits(rows.length)} ${pluralize(rows.length, 'row')}: ${groupDigits(protocol.length)} from the protocol, ${groupDigits(payouts)} from your baker. ${totalLine(rows)}`
            : 'Nothing to export yet.';
        box.querySelector('.my-tezos-tax-export button').disabled = !rows.length;
    };
    box.querySelector('fieldset').addEventListener('change', ({ target }) => {
        if (target.checked) result.confirmed.add(target.value);
        else result.confirmed.delete(target.value);
        update();
    });
    box.querySelector('.my-tezos-tax-export button').addEventListener('click', () => {
        const { address, period, currency } = result;
        downloadFile(`tezos-rewards-${address.slice(0, 8)}-${period.from}-to-${period.to}-${currency}.csv`,
            csvText(taxTable(selectedRows(), currency)), 'text/csv;charset=utf-8');
    });
    update();
}

export function openTaxRewards(container) {
    if (root === container && container.childElementCount) return;
    root = container;
    renderForm();
    window.addEventListener('my-baker-updated', () => {
        reading = null;
        result = null;
        renderForm();
    });
}

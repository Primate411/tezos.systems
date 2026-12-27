/**
 * Why am I not getting rewards? One address in, one plain reason out.
 *
 * Lives in a Staking Chamber panel. Reads only when asked, keeps nothing, and
 * never polls. The chamber redraws its room in place, so this module hands it
 * the panel's current markup instead of owning a detached corner of the page.
 */
import { API_URLS } from '../core/config.js';
import { fetchProtocolConstants } from '../core/api.js';
import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { isTezDomainName, resolveTezDomainAddress } from '../core/tezos-domains.js';
import { escapeHtml, pluralize } from '../core/utils.js';
import { MY_TEZOS_ADDRESS_KEY, isTezosAddress, shortAddress } from '../core/wallet.js';
import { estimateDelegatorReward, fetchJson } from './rewards-tracker.js';
import { PAYOUT_WINDOW_DAYS, rewardsVerdict, stakeProtocol } from './stake-check-model.mjs';
import { rankPayoutSenders } from './tax-rewards-model.mjs';

const RESULT_ID = 'staking-check-result';
let run = 0;
let state = { status: 'idle' };

function savedAddress() {
    try { return localStorage.getItem(MY_TEZOS_ADDRESS_KEY)?.trim() || ''; } catch { return ''; }
}

async function readAddress(input) {
    if (isTezosAddress(input)) return input;
    if (!isTezDomainName(input)) return null;
    return resolveTezDomainAddress(input);
}

/** Payout-wallet suggestions from the tax tool, with when each one last paid. */
function payoutSenders(transfers, bakers, address) {
    const last = new Map();
    for (const { sender, timestamp } of transfers) {
        if (sender?.address) last.set(sender.address, Math.max(last.get(sender.address) || 0, Date.parse(timestamp)));
    }
    return rankPayoutSenders(transfers, { bakers, address }).map((sender) => ({ ...sender, lastTime: last.get(sender.address) }));
}

async function readWallet(address) {
    const read = (path) => fetchJson(`${API_URLS.tzkt}${path}`);
    const list = async (path) => {
        const rows = await read(path);
        if (!Array.isArray(rows)) throw new Error('TzKT returned an unexpected reply');
        return rows;
    };
    const [account, head, constants] = await Promise.all([read(`/accounts/${address}`), read('/head'), fetchProtocolConstants()]);
    const protocol = stakeProtocol(constants);
    const cycle = Number(head?.cycle);
    if (!account?.type || !protocol || !Number.isInteger(cycle)) throw new Error('Incomplete account, head or protocol constants');
    const bakerAddress = account.type === 'delegate' ? '' : account.delegate?.address || '';
    const since = new Date(Date.now() - PAYOUT_WINDOW_DAYS * 86_400_000).toISOString();
    const [baker, staking, delegating, transfers, unstakes] = await Promise.all([
        bakerAddress ? read(`/delegates/${bakerAddress}`) : null,
        account.stakedBalance > 0 ? list(`/rewards/stakers/${address}?sort.desc=cycle&limit=40&select=cycle,rewards`) : [],
        bakerAddress ? list(`/rewards/delegators/${address}?sort.desc=cycle&limit=40`) : [],
        bakerAddress ? list(`/operations/transactions?target=${address}&status=applied&amount.gt=0&timestamp.ge=${since}&sort.desc=id&limit=1000&select=id,timestamp,sender,amount`) : [],
        account.unstakedBalance > 0 ? list(`/staking/unstake_requests?staker=${address}&sort.desc=id&limit=100`) : []
    ]);
    return rewardsVerdict({
        account, baker, cycle, protocol,
        staking: staking.map((row) => ({ cycle: row.cycle, mutez: Number(row.rewards) || 0 })),
        delegating: delegating.map((row) => ({ cycle: row.cycle, mutez: estimateDelegatorReward(row) })),
        senders: payoutSenders(transfers, [...delegating.map((row) => row.baker), account.delegate].filter(Boolean), address),
        unstakes: unstakes.filter((row) => !['finalized', 'restaked'].includes(row.status))
            .map((row) => ({ ...row, ready: cycle >= Number(row.unlockCycle) }))
    });
}

function resultHtml() {
    if (state.status === 'idle') return '';
    if (state.status === 'reading') {
        return `<p class="staking-check-status" role="status">Reading ${escapeHtml(state.label)} from TzKT…</p>`;
    }
    if (state.status === 'error') return `<p class="staking-check-status" data-tone="error" role="alert">${escapeHtml(state.message)}</p>`;
    const { verdict, address } = state;
    const external = verdict.next?.href.startsWith('https:');
    return `
        <article class="staking-check-answer" data-tone="${verdict.tone}" data-reason="${verdict.id}">
            <h3>${escapeHtml(verdict.title)}</h3>
            <p>${escapeHtml(verdict.detail)}</p>
            ${verdict.next ? `<a href="${escapeHtml(verdict.next.href)}"${external ? ' target="_blank" rel="noopener"' : ''}>${escapeHtml(verdict.next.label)}${external ? ' ↗' : ''}</a>` : ''}
        </article>
        ${verdict.checks.length ? `<dl class="staking-check-facts" aria-label="${verdict.checks.length} ${pluralize(verdict.checks.length, 'check')}">${verdict.checks.map(({ label, value, tone }) =>
            `<div data-tone="${tone}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>` : ''}
        <p class="staking-check-note">Read from TzKT for <a href="https://tzkt.io/${encodeURIComponent(address)}" target="_blank" rel="noopener">${escapeHtml(shortAddress(address))} ↗</a>. A baker’s payout rules are not on chain, so payouts are recognized by sender name and rhythm. Payouts made in tokens are not counted.</p>`;
}

/** The panel's body, as it stands now. */
export function renderStakeCheck() {
    return `
        <form class="staking-check-form" data-staking-check-form>
            <label for="staking-check-address">Your address or .tez name</label>
            <input id="staking-check-address" name="address" type="text" value="${escapeHtml(savedAddress())}" placeholder="tz1… or name.tez" autocomplete="off" autocapitalize="off" spellcheck="false" required>
            <button type="submit">Check rewards</button>
        </form>
        <div id="${RESULT_ID}" class="staking-check-result" aria-live="polite">${resultHtml()}</div>`;
}

function show(next) {
    state = next;
    const target = document.getElementById(RESULT_ID);
    if (target) quietlySyncHtml(target, resultHtml());
}

export async function submitStakeCheck(form) {
    const input = String(new FormData(form).get('address') || '').trim();
    const request = ++run;
    const current = () => request === run;
    show({ status: 'reading', label: isTezosAddress(input) ? shortAddress(input) : input });
    try {
        const address = await readAddress(input);
        if (!current()) return;
        if (!address) {
            show({ status: 'error', message: isTezDomainName(input) ? `${input} does not point to an address.` : 'That is not a Tezos address. It starts with tz1, tz2, tz3, tz4 or KT1, or is a name that ends in .tez.' });
            return;
        }
        const verdict = await readWallet(address);
        if (current()) show({ status: 'ready', verdict, address });
    } catch (error) {
        if (!current()) return;
        console.warn('Rewards check unavailable:', error);
        show({ status: 'error', message: 'TzKT did not answer completely, so there is no answer yet. Try again.' });
    }
}

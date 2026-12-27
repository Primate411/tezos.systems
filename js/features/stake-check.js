/**
 * Two questions about one address: why am I not getting rewards, and where is
 * the XTZ I unstaked?
 *
 * Each lives in its own Staking Chamber panel. Reads only when asked, keeps nothing, and
 * never polls. The chamber redraws its room in place, so this module hands it
 * the panel's current markup instead of owning a detached corner of the page.
 */
import { API_URLS } from '../core/config.js';
import { fetchProtocolConstants } from '../core/api.js';
import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { isTezDomainName, resolveTezDomainAddress } from '../core/tezos-domains.js';
import { escapeHtml, formatLiveCountdown, pluralize } from '../core/utils.js';
import { MY_TEZOS_ADDRESS_KEY, isTezosAddress, shortAddress } from '../core/wallet.js';
import { estimateDelegatorReward, fetchJson } from './rewards-tracker.js';
import { PAYOUT_WINDOW_DAYS, bakerSwitchImpact, formatTez, rewardsVerdict, stakeProtocol, unstakeTimeline } from './stake-check-model.mjs';
import { rankPayoutSenders } from './tax-rewards-model.mjs';

const FINISHED_SHOWN = 3;
// The two panels share the address last typed, but answer separately.
let typed = '';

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

const read = (path) => fetchJson(`${API_URLS.tzkt}${path}`);

async function list(path) {
    const rows = await read(path);
    if (!Array.isArray(rows)) throw new Error('TzKT returned an unexpected reply');
    return rows;
}

async function readStart(address) {
    const [account, head, constants] = await Promise.all([read(`/accounts/${address}`), read('/head'), fetchProtocolConstants()]);
    const protocol = stakeProtocol(constants);
    const cycle = Number(head?.cycle);
    if (!account?.type || !protocol || !Number.isInteger(cycle)) throw new Error('Incomplete account, head or protocol constants');
    return { account, protocol, cycle };
}

async function readRewardsReason(address) {
    const { account, protocol, cycle } = await readStart(address);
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

async function readUnstaking(address) {
    const { account, protocol, cycle } = await readStart(address);
    const [unstakes, current] = await Promise.all([
        list(`/staking/unstake_requests?staker=${address}&sort.desc=id&limit=100`),
        read(`/cycles/${cycle}`)
    ]);
    const cycleEnd = Date.parse(current?.endTime);
    if (!Number.isFinite(cycleEnd)) throw new Error('Cycle end unavailable');
    const all = unstakes.map((row) => unstakeTimeline(row, cycle));
    const open = all.filter(({ state }) => state === 'frozen' || state === 'ready');
    return {
        open,
        finished: all.filter((request) => !open.includes(request)).slice(0, FINISHED_SHOWN),
        impact: account.type === 'delegate' ? null : bakerSwitchImpact({ account, unstakes, protocol, cycle, cycleEnd })
    };
}

function resultHtml({ render, state }) {
    if (state.status === 'idle') return '';
    if (state.status === 'reading') {
        return `<p class="staking-check-status" role="status">Reading ${escapeHtml(state.label)} from TzKT…</p>`;
    }
    if (state.status === 'error') return `<p class="staking-check-status" data-tone="error" role="alert">${escapeHtml(state.message)}</p>`;
    return render(state.answer, state.address);
}

function source(address) {
    return `Read from TzKT for <a href="https://tzkt.io/${encodeURIComponent(address)}" target="_blank" rel="noopener">${escapeHtml(shortAddress(address))} ↗</a>.`;
}

function renderVerdict(verdict, address) {
    const external = verdict.next?.href.startsWith('https:');
    return `
        <article class="staking-check-answer" data-tone="${verdict.tone}" data-reason="${verdict.id}">
            <h3>${escapeHtml(verdict.title)}</h3>
            <p>${escapeHtml(verdict.detail)}</p>
            ${verdict.next ? `<a href="${escapeHtml(verdict.next.href)}"${external ? ' target="_blank" rel="noopener"' : ''}>${escapeHtml(verdict.next.label)}${external ? ' ↗' : ''}</a>` : ''}
        </article>
        ${verdict.checks.length ? `<dl class="staking-check-facts" aria-label="${verdict.checks.length} ${pluralize(verdict.checks.length, 'check')}">${verdict.checks.map(({ label, value, tone }) =>
            `<div data-tone="${tone}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>` : ''}
        <p class="staking-check-note">${source(address)} A baker’s payout rules are not on chain, so payouts are recognized by sender name and rhythm. Payouts made in tokens are not counted.</p>`;
}

const STATE_LABEL = { frozen: 'Frozen', ready: 'Ready to finalize', finalized: 'Finalized', restaked: 'Staked again' };

function renderRequest(request) {
    return `
        <article class="staking-unstake" data-state="${request.state}" data-quiet-key="unstake-${request.id}">
            <header>
                <h3>${escapeHtml(formatTez(request.amount))}<small>${request.baker ? ` from ${escapeHtml(request.baker)}` : ''}</small></h3>
                <span>${STATE_LABEL[request.state]}${request.state === 'frozen' ? ` · <span data-live-countdown="${escapeHtml(request.unlockTime)}" data-live-seconds="false" data-live-ended="unlocking" data-live-suffix=" left">${escapeHtml(formatLiveCountdown(request.unlockTime, { includeSeconds: false, endedText: 'unlocking' }))} left</span>` : ''}</span>
            </header>
            <ol>${request.steps.map((step) => `<li data-step="${step.state}"${step.state === 'now' ? ' aria-current="step"' : ''}><strong>${escapeHtml(step.label)}</strong><span>${escapeHtml(step.detail)}</span></li>`).join('')}</ol>
            ${request.notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('')}
        </article>`;
}

function renderUnstaking({ open, finished, impact }, address) {
    return `
        ${open.length ? open.map(renderRequest).join('') : `<p class="staking-check-status">Nothing is being unstaked at this address.</p>`}
        ${impact ? `<article class="staking-check-answer" data-tone="${impact.tone}" data-reason="switch"><h3>${escapeHtml(impact.title)}</h3><p>${escapeHtml(impact.detail)}</p></article>` : ''}
        ${finished.length ? `<details class="staking-unstake-past" data-chamber-disclosure data-quiet-key="unstake-past"><summary>${finished.length} recent finished ${pluralize(finished.length, 'request')}</summary>${finished.map(renderRequest).join('')}</details>` : ''}
        <p class="staking-check-note">${source(address)} Unlock times are estimates from the block schedule; the cycle number is exact.</p>`;
}

const TOOLS = {
    rewards: { button: 'Check rewards', read: readRewardsReason, render: renderVerdict, state: { status: 'idle' }, run: 0 },
    unstake: { button: 'Show timeline', read: readUnstaking, render: renderUnstaking, state: { status: 'idle' }, run: 0 }
};

/** One panel's body, as it stands now. */
export function renderStakeTool(id) {
    const tool = TOOLS[id];
    return `
        <form class="staking-check-form" data-staking-tool="${id}">
            <label for="staking-${id}-address">Your address or .tez name</label>
            <input id="staking-${id}-address" name="address" type="text" value="${escapeHtml(typed || savedAddress())}" placeholder="tz1… or name.tez" autocomplete="off" autocapitalize="off" spellcheck="false" required>
            <button type="submit">${tool.button}</button>
        </form>
        <div id="staking-${id}-result" class="staking-check-result" aria-live="polite">${resultHtml(tool)}</div>`;
}

export async function submitStakeTool(form) {
    const id = form.dataset.stakingTool;
    const tool = TOOLS[id];
    const input = String(new FormData(form).get('address') || '').trim();
    const request = ++tool.run;
    const show = (state) => {
        if (request !== tool.run) return;
        tool.state = state;
        const target = document.getElementById(`staking-${id}-result`);
        if (target) quietlySyncHtml(target, resultHtml(tool));
    };
    show({ status: 'reading', label: isTezosAddress(input) ? shortAddress(input) : input });
    try {
        const address = await readAddress(input);
        if (!address) {
            show({ status: 'error', message: isTezDomainName(input) ? `${input} does not point to an address.` : 'That is not a Tezos address. It starts with tz1, tz2, tz3, tz4 or KT1, or is a name that ends in .tez.' });
            return;
        }
        typed = input;
        show({ status: 'ready', answer: await tool.read(address), address });
    } catch (error) {
        console.warn('Stake check unavailable:', error);
        show({ status: 'error', message: 'TzKT did not answer completely, so there is no answer yet. Try again.' });
    }
}

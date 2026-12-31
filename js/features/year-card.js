/**
 * "Your Tezos 2026": paste an address, get one picture of its year.
 *
 * Reuses the readers behind Rewards for taxes, the same payout-sender rules,
 * and the site's share window. Reads happen only on request, and the address
 * stays in the part of the link after #, which browsers never send to a server.
 */
import '../core/tzkt-throttle.js';
import { API_URLS } from '../core/config.js';
import { isTezDomainName, isTezosAddress, resolveTezDomainAddress, resolveTezReverseName } from '../core/tezos-domains.js';
import { escapeHtml, groupDigits, pluralize } from '../core/utils.js';
import { shortAddress } from '../core/wallet.js';
import { loadHtml2Canvas, showShareModal } from '../ui/share.js';
import { fetchJson, sumBakerEarned } from './rewards-tracker.js';
import { readProtocolRewards, readTransfers, TooManyTransfers } from './tax-rewards.js';
import { rankPayoutSenders, taxYearPeriod } from './tax-rewards-model.mjs';
import { buildYear, countVotes, finishedCycleSet, formatTez, mainBaker, yearCardWords, yearShareText } from './year-card-model.mjs';

const YEAR = 2026;
const period = taxYearPeriod(YEAR);
const root = document.getElementById('year-card');
const form = root.querySelector('form');
const status = root.querySelector('[role="status"]');
const stage = root.querySelector('.year-stage');
let run = 0;
let state = null;

const say = (message, tone = '') => { status.textContent = message; status.dataset.tone = tone; };

/** Votes the account cast itself, or the ones its main baker cast for it. */
async function readVotes(address) {
    const range = `delegate=${encodeURIComponent(address)}&status=applied&timestamp.ge=${new Date(period.start).toISOString()}`
        + `&timestamp.lt=${new Date(period.end).toISOString()}&limit=1000&select=timestamp,period`;
    const [ballots, proposals] = await Promise.all(['ballots', 'proposals'].map((kind) => fetchJson(`${API_URLS.tzkt}/operations/${kind}?${range}`)));
    if (!Array.isArray(ballots) || !Array.isArray(proposals)) throw new Error('TzKT returned an unexpected reply');
    return countVotes(ballots, proposals, period);
}

async function readYear(input, isCurrent) {
    const address = isTezosAddress(input) ? input : isTezDomainName(input) ? await resolveTezDomainAddress(input) : null;
    if (!address) return { problem: isTezDomainName(input) ? 'That .tez name does not point to an address.' : 'Paste a Tezos address that starts with tz, or a .tez name.' };
    say(`Reading ${YEAR}…`);
    const rewards = await readProtocolRewards({ address, period, currency: 'usd' });
    if (!isCurrent()) return null;
    const finished = finishedCycleSet(rewards.cycles, period);
    const baker = mainBaker([...rewards.delegating, ...rewards.staking], finished);
    const isBaker = rewards.baking.some((row) => finished.has(Number(row.cycle)));
    // Votes, names and payouts are extras. One that cannot be read is left off the card.
    const [votes, name, transfers] = await Promise.all([
        isBaker || baker ? readVotes(isBaker ? address : baker.address).catch(() => null) : null,
        isTezosAddress(input) ? resolveTezReverseName(address).catch(() => null) : input,
        !isBaker && baker ? readTransfers(address, period, 'usd', { isCurrent, onPage: (count) => isCurrent() && say(`Reading payments… ${groupDigits(count)} so far`) })
            .catch((error) => (error instanceof TooManyTransfers ? [] : Promise.reject(error))) : []
    ]);
    const bakers = [...new Map([...rewards.delegating, ...rewards.staking].filter((row) => row.baker?.address).map((row) => [row.baker.address, row.baker])).values()];
    return {
        address, votes, baker, transfers, rewards,
        name: name || shortAddress(address),
        senders: rankPayoutSenders(transfers, { bakers, address }).filter((sender) => sender.likely),
        confirmed: new Set()
    };
}

function currentYear() {
    const { rewards, transfers, votes, confirmed } = state;
    return buildYear({ ...rewards, transfers, votes, confirmed: [...confirmed], period, amountOf: sumBakerEarned });
}

/** The picture. Flat shapes only, so the page and the saved image match. */
function cardMarkup(words, year) {
    const when = year.complete ? String(YEAR) : `${YEAR}, through ${new Date(year.through).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })}`;
    return `<div class="year-picture">
        <svg class="year-hills" viewBox="0 0 1200 630" aria-hidden="true">
            <path fill="#1b2a47" d="M700 630 880 520 930 545 1070 300 1200 455V630Z"/>
            <path fill="#dbe9ff" d="M1070 300 1026 377 1056 364 1076 388 1098 362 1125 366Z"/>
            <path fill="#23365a" d="M0 594 260 560 560 588 800 520 1010 560 1200 500V630H0Z"/>
            <path fill="#e9f2ff" d="M0 618 300 604 620 600 860 566 1200 556V630H0Z"/>
        </svg>
        <p class="year-name"><b>${escapeHtml(state.name)}</b><span>Tezos ${escapeHtml(when)}</span></p>
        <p class="year-lead"><strong>${escapeHtml(words.headline)}</strong><span>${escapeHtml(words.under)}</span></p>
        <ul class="year-figures">${words.figures.map(([label, value, detail]) => `<li><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(detail || '')}</small></li>`).join('')}</ul>
        <p class="year-seal">tezos.systems/${YEAR}</p>
    </div>`;
}

function fitPicture() {
    const frame = stage.querySelector('.year-frame');
    if (frame) frame.firstElementChild.style.transform = `scale(${frame.clientWidth / 1200})`;
}

function senderChoice(sender) {
    return `<li><label><input type="checkbox" value="${escapeHtml(sender.address)}"${state.confirmed.has(sender.address) ? ' checked' : ''}>
        <span><b>${escapeHtml(sender.alias || shortAddress(sender.address))}</b><small>${groupDigits(sender.count)} ${pluralize(sender.count, 'payment')}, ${formatTez(sender.totalMutez)}</small></span></label></li>`;
}

function draw() {
    const year = currentYear();
    if (!year) {
        stage.replaceChildren();
        say(`This address did not bake, stake or delegate in ${YEAR}, so there is no card to draw.`);
        return;
    }
    const words = yearCardWords(year, { bakerName: state.baker?.name || '' });
    const label = `${state.name}, Tezos ${YEAR}: ${words.headline} ${words.under}. ${words.figures.map(([name, value]) => `${name}: ${value}`).join('. ')}`;
    stage.innerHTML = `
        <div class="year-frame" role="img" aria-label="${escapeHtml(label)}">${cardMarkup(words, year)}</div>
        <div class="year-actions"><button type="button" class="year-share">Share this card</button></div>
        ${state.senders.length ? `<fieldset class="year-payouts"><legend>Did your baker pay you?</legend>
            <p>Bakers pay delegators from a wallet they choose. Tick the ones that are your baker’s and they join the card.</p>
            <ul>${state.senders.map(senderChoice).join('')}</ul></fieldset>` : ''}
        <details class="year-method"><summary>What is counted</summary><p>Rewards come from cycles that finished in ${YEAR} (UTC), read from TzKT. ${year.role === 'baked' ? 'Baking rewards are before anything paid out to delegators. ' : ''}The current cycle joins once it ends. Votes count once for each voting period.</p></details>`;
    fitPicture();
    stage.querySelector('.year-share').addEventListener('click', ({ currentTarget }) => share(currentTarget, words));
    stage.querySelector('.year-payouts')?.addEventListener('change', ({ target }) => {
        if (target.checked) state.confirmed.add(target.value); else state.confirmed.delete(target.value);
        const { value } = target;
        draw();
        [...stage.querySelectorAll('.year-payouts input')].find((input) => input.value === value)?.focus({ preventScroll: true });
    });
}

async function share(button, words) {
    button.disabled = true;
    let picture = null;
    try {
        picture = stage.querySelector('.year-picture').cloneNode(true);
        picture.style.cssText = 'position:fixed;top:0;left:-9999px;transform:none';
        document.body.append(picture);
        await loadHtml2Canvas();
        const canvas = await window.html2canvas(picture, { backgroundColor: '#0d1628', scale: 2, useCORS: true, width: 1200, height: 630, logging: false });
        await showShareModal(canvas, yearShareText(words, YEAR), `Your Tezos ${YEAR}`, null, { context: `year-${YEAR}`, url: `https://tezos.systems/${YEAR}/` });
    } catch (error) {
        console.warn('Year card share unavailable:', error);
        say('The picture could not be made. Try again.', 'error');
    } finally {
        picture?.remove();
        button.disabled = false;
    }
}

async function start(input) {
    const mine = run += 1;
    const isCurrent = () => mine === run;
    state = null;
    stage.replaceChildren();
    form.setAttribute('aria-busy', 'true');
    say('Looking up that account…');
    try {
        const next = await readYear(input, isCurrent);
        if (!isCurrent() || !next) return;
        if (next.problem) { say(next.problem, 'error'); return; }
        state = next;
        history.replaceState(history.state, '', `#${next.address}`);
        say('');
        draw();
    } catch (error) {
        if (!isCurrent()) return;
        console.warn('Year card unavailable:', error);
        say('Your year did not load. Check your connection and try again.', 'error');
    } finally {
        if (isCurrent()) form.removeAttribute('aria-busy');
    }
}

form.addEventListener('submit', (event) => {
    event.preventDefault();
    start(form.elements.address.value.trim());
});
window.addEventListener('resize', fitPicture);
const linked = decodeURIComponent(location.hash.slice(1));
if (isTezosAddress(linked) || isTezDomainName(linked)) {
    form.elements.address.value = linked;
    start(linked);
}

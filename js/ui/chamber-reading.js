/** Shared reading cues. Source clocks are evidence clocks, never fetch clocks. */
import { escapeHtml } from '../core/utils.js';
import { quietlyMutate, quietlySyncHtml, quietlySyncElement } from '../core/quiet-refresh.js';

// The pill is drawn only for these; it says what is wrong, not a severity word.
const STATE_WORDS = { watch: 'Some figures are late', partial: 'Some figures are missing', unavailable: 'Not available', degraded: 'Needs attention' };
const STATES = new Set(['snapshot', 'archive', 'observed', 'partial', 'watch', 'unavailable', 'guide', 'healthy', 'degraded']);

export function relativeChamberAge(value, now = Date.now()) {
    const timestamp = typeof value === 'number' ? value : Date.parse(value || '');
    if (!Number.isFinite(timestamp)) return 'time unavailable';
    const seconds = Math.floor((now - timestamp) / 1000);
    if (seconds < -60) return 'clock ahead';
    if (seconds < 60) return 'just now';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
}

export function renderChamberStamp(value, label = 'Observed') {
    const timestamp = typeof value === 'number' ? value : Date.parse(value || '');
    const iso = Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '';
    return `<span class="chamber-reading-clock" aria-live="off">${escapeHtml(label)} <time data-chamber-stamp${iso ? ` datetime="${iso}" title="${iso}"` : ''}>${relativeChamberAge(iso)}</time></span>`;
}

/** A refresh failed: the last good reading stays, and its one small time says so. */
export function markRoomDelayed(room) {
    const clock = room.querySelector('.chamber-header-meta .chamber-reading-clock');
    if (!clock || clock.dataset.delayed) return;
    clock.dataset.delayed = 'true';
    clock.firstChild.textContent = 'Delayed, ';
    clock.title = 'The last update failed. This is the most recent reading.';
}

/** Preserve a feature's failure/source wording while advancing only its age. */
export function renderAgeingLabel(label, value, previousAge) {
    const template = String(label).replace(previousAge, '{age}');
    const [before, after] = template.split('{age}');
    if (after === undefined) return escapeHtml(label);
    return `<span>${escapeHtml(before)}${renderChamberStamp(value, '')}${escapeHtml(after)}</span>`;
}

const FIGURE_NOTES = {
    // [explanation, true when the detail belongs in it too]
    'A block every': ['The average gap between recent blocks.', true],
    'Final after': ['After two more blocks a payment cannot be undone.', true],
    'Bakers signing': ['How much of the expected voting power signed recent blocks.', true],
    'Running for': ['Tezos started in June 2018.', true],
    'Bakers switched': ['They now sign with a tz4 key, which lets many signatures travel as one.'],
    'Baking power on tz4': ['Bakers with more tez count for more, so this can differ from the share of bakers.', true],
    'Waiting to activate': ['Bakers who have chosen a tz4 key that has not started yet.'],
    'Halfway point': ['When half of all bakers would be on tz4 if the last 90 days’ pace held. An estimate, not a promise.', true],
    'Running off vote': ['Every block carries a vote. This average moves slowly, and payouts stop while it is above 50%.'],
    'Blocks voting off': ['The baker of each block votes off, on or pass. This is the share that said off.', true],
    'Blocks voting on': ['The share of recent blocks whose baker wants Liquidity Baking to pay out.'],
    'Blocks passing': ['Their bakers took no side, so they do not move the average.'],
    'Total staked': ['Tez locked to help secure the network, by bakers and by people staking with them.', true],
    'Staking pays, a year': ['What the network pays stakers at today’s rate. It moves as more or less tez is staked.'],
    'Stablecoins': ['Tokens made to hold one dollar, on Tezos and Etherlink together.', true],
    'Tezos operations': ['Everything recorded on Tezos itself in the last full day, not only payments.'],
    'Etherlink transactions': ['Etherlink is the fast lane that settles on Tezos.'],
    'Addresses': ['Every address ever used on Etherlink. One person can have many.', true],
    'Cost of a transfer': ['What sending XTZ on Etherlink costs at the current gas price.'],
    'Block time': ['How long Etherlink takes to add a block.'],
    'Live auctions': ['Names with bids open right now.'],
    'Waiting to be claimed': ['The auction is over. The winner still has to collect the name.', true],
    'Expiring in 30 days': ['If the owner does not renew, anyone can take the name.'],
    'Used a known app': ['Wallets that opened one of the apps we have checked by hand.', true],
    'App interactions': ['Each time one of those wallets used an app.'],
    'Came back': ['Wallets active last week that were also active the week before.'],
    'Active bakers': ['Bakers with enough tez to make blocks today.'],
    'Total staking balance': ['All the tez standing behind bakers, staked or delegated.'],
    'Using tz4 keys': ['A newer kind of signing key that makes blocks lighter.'],
    'Other accounts': ['Everyone this account sent tez to or got tez from in this period.'],
    'First funded by': ['Who sent this account its first tez. It does not prove who owns it.'],
    'Token against gold': ['What the token trades at compared with the guide price of gold.'],
    'Uranium, per pound': ['The price of physical uranium. The token is priced on its own.'],
    'Senders': ['Addresses that sent at least 1,000 tez in one go. One person can have many.'],
    'Receivers': ['Addresses that got at least 1,000 tez in one go. One person can have many.'],
    'Awards given': ['Every award listed by Tezos Commons since October 2020.'],
    'Support to advance': ['The share of voting power a proposal needs to reach the final vote.'],
    'Health Score': ['How much of the expected voting power signed recent blocks.'],
    'Staking Ratio': ['How much of all tez is staked.']
};

let notesBound = false;
/** Escape puts an open note away without also closing the room behind it. */
function closeFigureNote(event) {
    if (event.key !== 'Escape') return;
    const open = document.querySelector('[data-figure-note]:is(:focus, :hover):not(.is-put-away)');
    if (!open) return;
    event.stopPropagation();
    open.blur();
    // The pointer may still rest on it: stay away until it leaves.
    open.classList.add('is-put-away');
    open.addEventListener('pointerleave', () => open.classList.remove('is-put-away'), { once: true });
    if (!open.matches(':hover')) open.classList.remove('is-put-away');
}

function renderFigure(key, [label, value, detail = ''], text) {
    const [explanation, tuck] = FIGURE_NOTES[label] || [];
    if (explanation && !notesBound) { notesBound = true; window.addEventListener('keydown', closeFigureNote, true); }
    const name = escapeHtml(label), id = `${escapeHtml(`note-${key}-${label}`).replace(/[^\w-]+/g, '-')}`;
    return `<span${explanation ? ` data-figure-note tabindex="0" aria-describedby="${id}"` : ''}><span>${name}</span> <strong data-chamber-arrival="value" data-chamber-arrival-key="${escapeHtml(`${key}-${label}`)}">${text(value ?? 'Unavailable')}</strong>${detail && !tuck ? `<small>${text(detail)}</small>` : ''}${explanation ? `<span class="chamber-figure-note" role="tooltip" id="${id}">${tuck && detail ? `<b>${text(detail)}.</b> ` : ''}${escapeHtml(explanation)}</span>` : ''}</span>`;
}


/**
 * All text is escaped; no verdict infers a score from unrelated metrics.
 * `sentence` is the room's headline: the answer, in a few words. `note` is one
 * plain line under it. `receipts` are the three or four figures worth reading
 * first, as [label, value, detail]. The state is always announced, and drawn
 * only when it changes how far the reading can be trusted.
 *
 * A figure listed in FIGURE_NOTES explains itself on hover, focus or tap. Put
 * what a visitor may wonder there. A detail that changes how the number reads,
 * such as "Before the baker’s fee", stays in sight.
 */
export function renderChamberVerdict({ key, state = 'snapshot', stateLabel = '', sentence, note = '', receipts = [], timestamp, clockLabel = 'Generated', pending = false }) {
    // A pending summary carries representative copy, so it wraps like the answer.
    const text = value => pending ? `<span data-text-pending="true" aria-hidden="true">${escapeHtml(value)}</span>` : escapeHtml(value);
    const status = STATES.has(state) ? state : 'unavailable';
    return `<section class="chamber-reading-verdict" data-quiet-key="verdict-${escapeHtml(key)}" data-chamber-verdict="${escapeHtml(key)}" data-state="${status}" aria-label="Room summary">
        <span class="chamber-reading-state">${escapeHtml(stateLabel || STATE_WORDS[status] || status)}</span>
        <div class="chamber-reading-copy"><p>${text(sentence)}</p>${note ? `<p class="chamber-reading-note">${escapeHtml(note)}</p>` : ''}<div class="chamber-reading-receipts">${receipts.map(figure => renderFigure(key, figure, text)).join('')}${timestamp !== undefined ? renderChamberStamp(timestamp, clockLabel) : ''}</div></div>
    </section>`;
}

export function syncChamberVerdict(root, model) {
    const panel = root?.querySelector(`[data-chamber-verdict="${CSS.escape(model.key)}"]`);
    if (panel) quietlySyncElement(panel, renderChamberVerdict(model));
}

export function setChamberReadingState(root, state) {
    const panel = root?.querySelector('.chamber-reading-verdict');
    if (!panel || !STATES.has(state) || panel.dataset.state === state) return;
    quietlyMutate(panel, () => {
        panel.dataset.state = state;
        panel.querySelector('.chamber-reading-state').firstChild.nodeValue = STATE_WORDS[state] || state;
    });
}

const GUIDES = {
    capital: ['These figures measure different things and cannot be added together.', [['Value in DeFi', 'What people have deposited in tracked apps'], ['Stablecoins', 'Dollar-like tokens held on each chain'], ['Trading', 'What changed hands in the period shown']]],
    minerals: ['Check which form of a mineral a figure describes: ore, metal and compounds have different prices.', [['Catalog', 'The 60 minerals on the official US list'], ['Supply', 'Yearly figures from the US Geological Survey, in their own units'], ['Prices', 'Monthly averages for the ten that have a matching series']]],
    metals: ['A guide price, a monthly average and a token price are different things. None of them shows that a token is backed.', [['Price now', 'A public guide price with its own time'], ['Monthly average', 'Published by the IMF once a month has ended'], ['Gold token', 'What the token trades at, not what gold trades at']]],
    uranium: ['The price of a uranium token is not the price of uranium. Check the unit and the date before comparing them.', [['xU3O8', 'The token and what it trades at'], ['U3O8', 'Physical uranium, priced by the pound'], ['Storage', 'What the issuer’s dated reports say, not proof from the chain']]],
    'ledger-flow': ['This shows the transfers that were read for one account, not its whole history or who owns it.', [['Complete', 'Every transfer in the period was read'], ['Partial', 'Only the newest were read; totals cover those'], ['In and out', 'Everything sent and received, not profit']]],
};

export function renderChamberGuide(key) {
    const guide = GUIDES[key];
    if (!guide) return '';
    return renderChamberDisclosure(`guide-${key}`, 'How to read this', `<div class="chamber-reading-guide"><p>${escapeHtml(guide[0])}</p><dl>${guide[1].map(([label, target]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(target)}</dd></div>`).join('')}</dl></div>`);
}

/** Content is trusted renderer markup; labels and keys are always escaped. */
export function renderChamberDisclosure(key, label, content, { hint = '', id = '' } = {}) {
    return `<details class="chamber-disclosure"${id ? ` id="${escapeHtml(id)}"` : ''} data-chamber-disclosure data-quiet-key="${escapeHtml(key)}"><summary>${escapeHtml(label)}${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</summary><div class="chamber-disclosure-content">${content}</div></details>`;
}

// Long lists show their first rows; the reader's choice to open one survives
// every background render because it lives here, not in the markup.
const openLists = new Set();
let listsBound = false;

function toggleList(event) {
    const button = event.target.closest?.('[data-chamber-more]');
    if (!button) return;
    const key = button.dataset.chamberMore;
    const open = !openLists.has(key);
    if (open) openLists.add(key); else openLists.delete(key);
    const rest = document.getElementById(button.getAttribute('aria-controls'));
    if (rest) rest.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'Show fewer' : button.dataset.label;
}

/** True once the reader has opened the whole list. */
export const chamberRowsOpen = key => openLists.has(key);

/** `rows` are trusted renderer markup. `tag` keeps table bodies valid. */
export function renderChamberRows(key, rows, { limit = 8, noun = '', tag = 'div' } = {}) {
    if (!listsBound) { listsBound = true; document.addEventListener('click', toggleList); }
    const id = `chamber-rows-${escapeHtml(key)}`;
    const open = openLists.has(key);
    const label = `Show all ${rows.length.toLocaleString('en-US')}${noun ? ` ${noun}` : ''}`;
    const first = rows.slice(0, limit).join('');
    if (rows.length <= limit) return { rows: first, more: '' };
    return {
        rows: `${first}<${tag} class="chamber-more-rows" id="${id}" data-quiet-key="${id}"${open ? '' : ' hidden'}>${rows.slice(limit).join('')}</${tag}>`,
        more: `<button type="button" class="chamber-more" data-chamber-more="${escapeHtml(key)}" data-label="${escapeHtml(label)}" data-quiet-key="more-${escapeHtml(key)}" aria-controls="${id}" aria-expanded="${open}">${open ? 'Show fewer' : escapeHtml(label)}</button>`
    };
}

// One visible-room clock; no polling, layout measurement, or background-tab work.
const readingRooms = new Set();
let stampTimer = null;
let visibilityBound = false;

export function updateChamberStamps(root, now = Date.now()) {
    if (document.visibilityState !== 'visible' || !root?.isConnected || root.closest('[inert], [aria-hidden="true"]')) return;
    const changed = [...root.querySelectorAll('time[data-chamber-stamp]')]
        .map(node => [node, relativeChamberAge(node.getAttribute('datetime'), now)])
        .filter(([node, label]) => node.textContent !== label);
    if (!changed.length) return;
    quietlyMutate(root, () => changed.forEach(([node, label]) => {
        if (node.firstChild?.nodeType === Node.TEXT_NODE) node.firstChild.nodeValue = label;
        else node.textContent = label;
    }));
}

// Commit the exact receipt immediately. Only the ink on changed, visible
// readings settles. No intermediate numbers, duplicate text, or moving boxes.
const valueObservers = new Map();
const valueSettles = new Map();
const readingValue = /^(?:[~≈<>+−–$€£¥ꜩ#-]\s*)*\d[\d.,\s]*[KMBT]?(?:\s*(?:%|ꜩ|xtz|ctez|ms|s|gwei|tzbtc|pp|votes?|blocks?|bakers?))?$/i;

function settleChangedValues(records) {
    if (document.visibilityState !== 'visible' || quietMotion.matches) return;
    const previous = new Map();
    for (const record of records) {
        const text = record.type === 'characterData';
        const node = text ? record.target.parentElement : record.target;
        if (!node?.isConnected || node.childElementCount || previous.has(node)) continue;
        const old = text ? record.oldValue : record.removedNodes.length === 1 && record.removedNodes[0].nodeValue;
        if (old && readingValue.test(old.trim())) previous.set(node, old.trim());
    }
    // Finish all layout reads before starting any effects.
    const visible = [];
    const selection = document.getSelection();
    for (const [node, old] of previous) {
        const value = node.textContent.trim();
        if (value === old || !readingValue.test(value) || !node.matches('strong, b, output, [data-chamber-arrival="value"], [class*="value"], [class*="number"]')
            || node.closest('time, [hidden], [aria-hidden="true"], [inert], [data-live-countdown], [data-health-age], [aria-busy="true"], input, select, button, a, [contenteditable]')
            || selection?.containsNode(node, true)) continue;
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.bottom <= 0 || rect.right <= 0 || rect.top >= innerHeight || rect.left >= innerWidth) continue;
        const hit = document.elementFromPoint((Math.max(0, rect.left) + Math.min(innerWidth, rect.right)) / 2,
            (Math.max(0, rect.top) + Math.min(innerHeight, rect.bottom)) / 2);
        if (hit !== node && !hit?.contains(node)) continue;

        const { color } = getComputedStyle(node);
        visible.push({ node, color });
        if (visible.length === 6) break;
    }
    for (const { node, color } of visible) {
        valueSettles.get(node)?.cancel();
        const settle = node.animate([
            { offset: 0, easing: 'ease-out' },
            { offset: .2, color: `color-mix(in srgb, ${color} 65%, var(--accent-cyan, ${color}))`,
                textShadow: `0 0 .38em color-mix(in srgb, ${color} 26%, transparent)`,
                easing: 'cubic-bezier(.2,.65,.28,1)' },
            { offset: 1 }
        ], { id: 'chamber-value-settle', duration: 480 });
        valueSettles.set(node, settle);
        settle.onfinish = settle.oncancel = () => {
            if (valueSettles.get(node) === settle) valueSettles.delete(node);
        };
    }
}

function stopValueSettles(root) {
    for (const [node, animation] of valueSettles) {
        if (!root || root.contains(node)) animation.cancel();
    }
}

let quietMotion;

function syncReadingClock() {
    if (document.visibilityState !== 'visible') stopValueSettles();
    if (stampTimer !== null) clearInterval(stampTimer);
    stampTimer = null;
    if (document.visibilityState !== 'visible' || !readingRooms.size) return;
    readingRooms.forEach(root => updateChamberStamps(root));
    stampTimer = setInterval(() => readingRooms.forEach(root => updateChamberStamps(root)), 30000);
}

export function startChamberReading(root) {
    if (!root) return;
    if (readingRooms.has(root)) return;
    readingRooms.add(root);
    if (root.animate) {
        if (!quietMotion) {
            quietMotion = window.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
            quietMotion.addEventListener('change', () => { if (quietMotion.matches) stopValueSettles(); });
        }
        const observer = new MutationObserver(settleChangedValues);
        observer.observe(root, { childList: true, characterData: true, characterDataOldValue: true, subtree: true });
        valueObservers.set(root, observer);
    }
    if (!visibilityBound) {
        visibilityBound = true;
        document.addEventListener('visibilitychange', syncReadingClock);
    }
    syncReadingClock();
}

export function stopChamberReading(root) {
    valueObservers.get(root)?.disconnect();
    valueObservers.delete(root);
    stopValueSettles(root);
    readingRooms.delete(root);
    syncReadingClock();
}

// Arrival polish is opt-in and first-paint only. A refresh always settles
// immediately; it never flashes a number, replays a row, or creates a fake tick.
const arrivedRoots = new WeakSet();
export function chamberArrivalAllowed(root, { quiet = true } = {}) {
    return !quiet && document.visibilityState === 'visible' && root?.isConnected
        && !root.closest('[inert], [aria-hidden="true"]')
        && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function reveal(nodes, duration) {
    nodes.slice(0, 12).forEach(node => node.animate?.([{ opacity: 0.7 }, { opacity: 1 }], { duration, easing: 'ease-out' }));
}

export function enterChamberRows(root, options) {
    if (!chamberArrivalAllowed(root, options)) return;
    reveal([...root.querySelectorAll('[data-chamber-arrival="row"]')], 220);
}

export function settleChamberValues(root, options) {
    if (!chamberArrivalAllowed(root, options)) return;
    reveal([...root.querySelectorAll('[data-chamber-arrival="value"]')], 180);
}

export function settleChamberArrival(root, { quiet = true } = {}) {
    if (!root) return;
    const first = !arrivedRoots.has(root);
    arrivedRoots.add(root);
    if (!first || !chamberArrivalAllowed(root, { quiet })) return;
    enterChamberRows(root, { quiet });
    settleChamberValues(root, { quiet });
}

export function syncChamberReading(root, html, { quiet = false } = {}) {
    if (quiet) quietlySyncHtml(root, html);
    else root.innerHTML = html;
    settleChamberArrival(root, { quiet });
}

/** Shared reading cues. Source clocks are evidence clocks, never fetch clocks. */
import { escapeHtml } from '../core/utils.js';
import { quietlyMutate, quietlySyncHtml, quietlySyncElement } from '../core/quiet-refresh.js';

const STATES = new Set(['snapshot', 'archive', 'observed', 'partial', 'watch', 'unavailable', 'guide', 'healthy', 'degraded']);

export function relativeChamberAge(value, now = Date.now()) {
    const timestamp = typeof value === 'number' ? value : Date.parse(value || '');
    if (!Number.isFinite(timestamp)) return 'time unavailable';
    const seconds = Math.floor((now - timestamp) / 1000);
    if (seconds < -60) return 'clock ahead';
    if (seconds < 60) return 'under 1m ago';
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
}

export function renderChamberStamp(value, label = 'Observed') {
    const timestamp = typeof value === 'number' ? value : Date.parse(value || '');
    const iso = Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '';
    return `<span class="chamber-reading-clock" aria-live="off">${escapeHtml(label)} <time data-chamber-stamp${iso ? ` datetime="${iso}" title="${iso}"` : ''}>${relativeChamberAge(iso)}</time></span>`;
}

/** Preserve a feature's failure/source wording while advancing only its age. */
export function renderAgeingLabel(label, value, previousAge) {
    const template = String(label).replace(previousAge, '{age}');
    const [before, after] = template.split('{age}');
    if (after === undefined) return escapeHtml(label);
    return `<span>${escapeHtml(before)}${renderChamberStamp(value, '')}${escapeHtml(after)}</span>`;
}

/**
 * All text is escaped; no verdict infers a score from unrelated metrics.
 * `sentence` answers the room's question first; `note` keeps the reading
 * boundary (what the numbers do not prove) visible as a secondary line.
 */
export function renderChamberVerdict({ key, state = 'snapshot', sentence, note = '', receipts = [], timestamp, clockLabel = 'Generated', pending = false }) {
    // A pending summary carries representative copy, so it wraps like the answer.
    const text = value => pending ? `<span data-text-pending="true" aria-hidden="true">${escapeHtml(value)}</span>` : escapeHtml(value);
    const status = STATES.has(state) ? state : 'unavailable';
    return `<section class="chamber-reading-verdict" data-quiet-key="verdict-${escapeHtml(key)}" data-chamber-verdict="${escapeHtml(key)}" data-state="${status}" aria-label="Room summary">
        <span class="chamber-reading-state">${escapeHtml(status)}</span>
        <div class="chamber-reading-copy"><p>${text(sentence)}</p>${note ? `<p class="chamber-reading-note">${escapeHtml(note)}</p>` : ''}<div class="chamber-reading-receipts">${receipts.map(([label, value]) => `<span><span>${escapeHtml(label)}</span> <strong data-chamber-arrival="value" data-chamber-arrival-key="${escapeHtml(`${key}-${label}`)}">${text(value ?? 'Unavailable')}</strong></span>`).join('')}${timestamp !== undefined ? renderChamberStamp(timestamp, clockLabel) : ''}</div></div>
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
        panel.querySelector('.chamber-reading-state').firstChild.nodeValue = state;
    });
}

const GUIDES = {
    capital: ['TVL, stablecoin supply, and trading activity measure different things. Compare matching sources and windows; they are not one pool of capital.', [['TVL', 'Value in tracked DeFi protocols'], ['Stablecoins', 'Tracked stablecoin value on each chain'], ['Volume', 'Trading flow over its stated window']]],
    minerals: ['Read the material and its product form first. The full federal list is broader than the price history, and a listed mineral need not have a token or a market quote.', [['Atlas', '60 official critical minerals'], ['Supply', 'Annual USGS observations; original units'], ['Markets', '10 matching monthly product series']]],
    metals: ['A monthly average, an indicative quote, and a token price are different observations. Missing prices stay missing; none of these numbers proves token backing.', [['History', 'Completed-month IMF USD / troy oz'], ['Indications', 'Separate Gold API observation clock'], ['VNXAU', 'Token, issuer, and procedure receipts kept apart']]],
    uranium: ['A token-market quote is not a physical uranium price. Read the unit, observation date, and evidence scope before comparing either with a custody statement.', [['xU3O8', 'Token venue price and liquidity'], ['U3O8', 'Physical reference in its source unit'], ['Custody', 'Dated attributed evidence, not chain proof']]],
    'ledger-flow': ['This is an account’s returned transfer window, not its complete economic history or a map of common ownership.', [['Exact', 'Complete returned window under the disclosed limits'], ['Sample', 'Bounded rows; totals cover that sample only'], ['Flows', 'Gross sent and received, not profit']]],
};

export function renderChamberGuide(key) {
    const guide = GUIDES[key];
    if (!guide) return '';
    return renderChamberDisclosure(`guide-${key}`, 'How to read this', `<div class="chamber-reading-guide"><p>${escapeHtml(guide[0])}</p><dl>${guide[1].map(([label, target]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(target)}</dd></div>`).join('')}</dl></div>`);
}

/** Content is trusted renderer markup; labels and keys are always escaped. */
export function renderChamberDisclosure(key, label, content) {
    return `<details class="chamber-disclosure" data-chamber-disclosure data-quiet-key="${escapeHtml(key)}"><summary>${escapeHtml(label)}</summary><div class="chamber-disclosure-content">${content}</div></details>`;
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

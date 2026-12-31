import { pendingText } from '../ui/text-loading.js';
import { chamberFrame, framePlanFor } from '../ui/chamber-frame.js';
import framePlan from '../ui/chamber-plans/whales.mjs';
import { relativeChamberAge, renderAgeingLabel, renderChamberDisclosure, renderChamberRows, renderChamberVerdict, settleChamberArrival } from '../ui/chamber-reading.js';
import { renderChamberHeader } from '../ui/chamber-header.js';
import { createPageScrollLock, getChamberScrollContainer, requestChamberClose } from '../ui/chamber-accessibility.js';
/**
 * Whale Watch Chamber
 *
 * The generated /data/whale-watch.json artifact is the complete shared source
 * for the 24-hour overview, flow stories, dormant cohort, and awakenings.
 * Direct TzKT reads remain a bounded, current Live Tape. Those two clocks are
 * labelled independently and never combined into an "economic volume" claim.
 */

import { GENERATED_PROOFBOOK_SCHEDULE_LABEL } from '../core/freshness-contracts.mjs';
import { versionedAsset } from '../core/asset-version.js';
import { escapeHtml, formatUtcDateTime } from '../core/utils.js';
import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { createChamberSnapshotCache } from '../core/chamber-snapshot-cache.js';
import {
    activateChamberDialog,
    deactivateChamberDialog,
    findChamberLauncher,
    wireChamberLauncher
} from '../ui/chamber-accessibility.js';
import { ensureChamberStylesheet } from '../ui/chamber-styles.js';
import {
    formatWhaleAmount,
    getWhaleAddressLabel,
    getWhaleOperationContext,
    getWhaleSnapshot,
    refreshWhaleData,
    whaleOperationAmountPresentation,
    whaleOperationGroupHash,
    whaleOperationId,
    whaleOperationThresholdAmount
} from './whales.js';
import {
    disableAwakeningNotifications,
    formatDormancy,
    getAwakeningNotificationState,
    getSleepingGiantsSnapshot,
    refreshSleepingGiantsData,
    requestAwakeningNotifications
} from './sleeping-giants.js';

const CSS_URL = versionedAsset('/css/whale-chamber.min.css');
const ARTIFACT_URL = '/data/whale-watch.json';
const snapshotCache = createChamberSnapshotCache({ key: 'whales', validateSnapshot: validateArtifact });
const LIVE_REFRESH_MS = 20_000;
const ARTIFACT_REFRESH_MS = 5 * 60_000;
const GIANT_MONITOR_MS = 5 * 60_000;
const VIEWS = Object.freeze([
    { id: 'overview', label: '24 hours' },
    { id: 'live', label: 'Live' },
    { id: 'dormant', label: 'Asleep' },
    { id: 'awakenings', label: 'Woken up' }
]);
const VIEW_IDS = new Set(VIEWS.map(({ id }) => id));
const FILTER_TYPES = new Set(['all', 'transaction', 'stake', 'unstake', 'delegation']);
const MINIMUMS = new Set([1000, 10000, 100000, 1000000]);

let currentView = 'overview';
let minimumXtz = 1000;
let operationType = 'all';
let searchQuery = '';
let lastArtifact = null;
let savedArtifact = false;
let openEpoch = 0;
let chamberRefreshWork = null;
let activeForcedRefresh = false;
let queuedForcedRefresh = null;
let artifactError = '';
let liveError = '';
let artifactFetch = null;
let refreshTimer = null;
let refreshDeferred = false;
let visibilityReady = false;
let lastArtifactRead = 0;
let lastGiantMonitor = 0;
const pageScroll = createPageScrollLock();
let whaleWatchFocusedBeforeOpen = null;
const artifactSubscribers = new Set();

function whaleWatchArtifactPhase() {
    if (lastArtifact) return artifactError || savedArtifact ? 'last-good' : 'ready';
    if (artifactFetch) return 'loading';
    return artifactError ? 'unavailable' : 'idle';
}

export function peekWhaleWatchArtifactState() {
    return Object.freeze({
        phase: whaleWatchArtifactPhase(),
        artifact: lastArtifact,
        refreshing: Boolean(artifactFetch),
        refreshFailed: Boolean(artifactError),
        cached: savedArtifact,
        error: artifactError || '',
        fetchedAt: lastArtifactRead || null,
        scheduleLabel: GENERATED_PROOFBOOK_SCHEDULE_LABEL
    });
}

function publishWhaleWatchArtifactState() {
    if (document.visibilityState !== 'visible') return;
    if (!artifactSubscribers.size) return;
    const state = peekWhaleWatchArtifactState();
    [...artifactSubscribers].forEach((listener) => {
        try {
            listener(state);
        } catch (error) {
            console.warn('Whale Watch artifact subscriber failed', error);
        }
    });
}

export function subscribeWhaleWatchArtifact(listener) {
    if (typeof listener !== 'function') return () => {};
    artifactSubscribers.add(listener);
    try {
        listener(peekWhaleWatchArtifactState());
    } catch (error) {
        console.warn('Whale Watch artifact subscriber failed', error);
    }
    return () => artifactSubscribers.delete(listener);
}

function number(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function compact(value, maximumFractionDigits = 1) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return 'Unavailable';
    return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits }).format(parsed);
}

function exact(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed.toLocaleString('en-US') : 'Unavailable';
}

function xtz(mutez, digits = 1) {
    const parsed = Number(mutez);
    return Number.isFinite(parsed) ? `${formatWhaleAmount(parsed, digits)} ꜩ` : 'Amount unavailable';
}

function short(value, head = 10, tail = 5) {
    const text = String(value || 'Unknown');
    return text.length > head + tail + 3 ? `${text.slice(0, head)}…${text.slice(-tail)}` : text;
}

function formatDate(value, includeTime = true) {
    const timestamp = Date.parse(value || '');
    if (!Number.isFinite(timestamp)) return 'Unavailable';
    return new Date(timestamp).toLocaleString('en-US', includeTime
        ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
        : { year: 'numeric', month: 'short', day: 'numeric' });
}

function ageLabel(value) {
    const timestamp = Date.parse(value || '');
    if (!Number.isFinite(timestamp)) return 'not yet refreshed';
    const elapsed = Math.max(0, Date.now() - timestamp);
    if (elapsed < 60_000) return 'just now';
    if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)}m ago`;
    if (elapsed < 86_400_000) return `${Math.floor(elapsed / 3_600_000)}h ago`;
    return `${Math.floor(elapsed / 86_400_000)}d ago`;
}

function receiptHref(hash, address = '') {
    const target = hash || address;
    return target ? `https://tzkt.io/${encodeURIComponent(target)}` : 'https://tzkt.io';
}

function ensureWhaleCss() {
    return ensureChamberStylesheet('whale-chamber-css', CSS_URL);
}

function validateArtifact(value) {
    if (!value || value.kind !== 'tezos-whale-watch' || value.version !== 1) {
        throw new Error('Whale Watch artifact v1 is required.');
    }
    if (!value.generatedAt || !Array.isArray(value.transfers24h?.topFlowStories)
        || !Array.isArray(value.transfers24h?.thresholds)
        || !Array.isArray(value.dormant?.records)
        || !Array.isArray(value.awakenings)) {
        throw new Error('Whale Watch artifact is missing required receipt collections.');
    }
    const generatedAt = Date.parse(value.generatedAt);
    const windowSince = Date.parse(value.transfers24h?.window?.since || '');
    const windowUntil = Date.parse(value.transfers24h?.window?.until || '');
    if (!Number.isFinite(generatedAt)
        || value.coverage?.largeAccounts?.complete !== true
        || value.coverage?.transfers24h?.complete !== true
        || value.transfers24h?.complete !== true
        || windowUntil !== generatedAt
        || windowUntil - windowSince !== 86_400_000) {
        throw new Error('Whale Watch artifact requires complete ledgers and an exact generated-at 24-hour window.');
    }
    const minimumDormantDays = Number(value.methodology?.minimumDormantDays);
    if (!Number.isFinite(minimumDormantDays) || minimumDormantDays < 1) {
        throw new Error('Whale Watch artifact is missing its dormancy threshold.');
    }
    if (value.awakenings.some((event) => {
        const rawType = String(event?.receipt?.type || '').toLowerCase();
        const semanticType = rawType === 'staking'
            ? String(event?.receipt?.action || '').toLowerCase()
            : rawType;
        const amount = event?.receipt?.amountMutez;
        const previousActivity = Date.parse(event?.previousActivityTime || '');
        const awakenedAt = Date.parse(event?.awakenedAt || '');
        const receiptDormantDays = Math.floor((awakenedAt - previousActivity) / 86_400_000);
        return !event?.receipt?.hash
            || !event.receipt.timestamp
            || event.awakenedAt !== event.receipt.timestamp
            || String(event.receipt.status || '').toLowerCase() !== 'applied'
            || !Number.isFinite(previousActivity)
            || previousActivity >= awakenedAt
            || awakenedAt > generatedAt
            || !Number.isFinite(Number(event.dormantDays))
            || Number(event.dormantDays) < minimumDormantDays
            || Number(event.dormantDays) !== receiptDormantDays
            || (event.movedAmountMutez ?? null) !== (amount ?? null)
            || (amount != null && (!Number.isFinite(Number(amount))
                || Number(amount) < 0
                || !['transaction', 'stake', 'unstake'].includes(semanticType)));
    })) {
        throw new Error('Whale Watch awakenings require an applied receipt with a type-safe moved amount.');
    }
    return value;
}

async function fetchWhaleArtifact({ force = false } = {}) {
    if (!force && lastArtifact && Date.now() - lastArtifactRead < ARTIFACT_REFRESH_MS) return lastArtifact;
    if (artifactFetch) return artifactFetch;
    artifactFetch = fetch(ARTIFACT_URL, { cache: 'no-cache' })
        .then(async (response) => {
            if (!response.ok) throw new Error(`Shared Whale Watch snapshot unavailable (${response.status})`);
            const text = await response.text();
            const artifact = validateArtifact(JSON.parse(text));
            if (lastArtifact && Date.parse(artifact.generatedAt) < Date.parse(lastArtifact.generatedAt)) {
                throw new Error('Shared archive is older than the retained receipt.');
            }
            void snapshotCache.save(text, null, { snapshot: artifact });
            return artifact;
        })
        .then((artifact) => {
            lastArtifact = artifact;
            savedArtifact = false;
            artifactError = '';
            lastArtifactRead = Date.now();
            return artifact;
        })
        .catch((error) => {
            artifactError = error?.message || String(error);
            if (lastArtifact) return lastArtifact;
            throw error;
        })
        .finally(() => {
            artifactFetch = null;
            publishWhaleWatchArtifactState();
        });
    publishWhaleWatchArtifactState();
    return artifactFetch;
}

export function getWhaleWatchArtifact(options = {}) {
    return fetchWhaleArtifact(options);
}

function isWhaleRoute() {
    return window.location.pathname.replace(/\/+$/, '') === '/whales';
}

function leaveWhaleRoute() {
    if (!isWhaleRoute()) return;
    window.history.replaceState(
        { ...(window.history.state || {}), tezosSystemsRoute: 'home' },
        '',
        '/'
    );
    window.dispatchEvent(new CustomEvent('tezos:routechange', {
        detail: { entryId: 'home', route: '/', replace: true, current: false }
    }));
}

function readRouteState() {
    if (!isWhaleRoute()) return;
    const params = new URL(window.location.href).searchParams;
    const view = params.get('view');
    const minimum = Number(params.get('min'));
    const type = params.get('type');
    // The old Flow Stories view is the list that now opens the room.
    if (view === 'flows') currentView = 'overview';
    if (VIEW_IDS.has(view)) currentView = view;
    if (MINIMUMS.has(minimum)) minimumXtz = minimum;
    if (FILTER_TYPES.has(type)) operationType = type;
    searchQuery = (params.get('q') || '').slice(0, 80);
}

function updateRouteState() {
    if (!isWhaleRoute()) return;
    const url = new URL(window.location.href);
    url.searchParams.set('view', currentView);
    if (minimumXtz === 1000) url.searchParams.delete('min');
    else url.searchParams.set('min', String(minimumXtz));
    if (operationType === 'all') url.searchParams.delete('type');
    else url.searchParams.set('type', operationType);
    if (searchQuery) url.searchParams.set('q', searchQuery);
    else url.searchParams.delete('q');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function liveOperations() {
    return getWhaleSnapshot().operations || [];
}

function addressSearchText(operation) {
    return [
        operation?.sender?.address,
        operation?.sender?.alias,
        operation?.target?.address,
        operation?.target?.alias,
        operation?.baker?.address,
        operation?.baker?.alias,
        operation?.hash,
        operation?.id,
        operation?.type
    ].filter(Boolean).join(' ').toLowerCase();
}

function matchesType(operation) {
    if (operationType === 'all') return true;
    return operation?.type === operationType;
}

function filteredLiveOperations() {
    const query = searchQuery.trim().toLowerCase();
    return liveOperations().filter((operation) => (
        (whaleOperationThresholdAmount(operation) ?? -1) >= minimumXtz * 1e6
        && matchesType(operation)
        && (!query || addressSearchText(operation).includes(query))
    ));
}

function filtersMarkup({ showType = true, placeholder = 'Name, address or hash' } = {}) {
    return `
        <div class="room-filters" aria-label="Whale Watch filters">
            <input id="whale-watch-search" data-whale-filter="search" type="search" aria-label="Find a move" value="${escapeHtml(searchQuery)}" maxlength="80" autocomplete="off" placeholder="${escapeHtml(placeholder)}">
            <select id="whale-watch-minimum" aria-label="Smallest move shown" data-whale-filter="minimum">
                ${[1000, 10000, 100000, 1000000].map((value) => `<option value="${value}"${minimumXtz === value ? ' selected' : ''}>${compact(value)}+ tez</option>`).join('')}
            </select>
            ${showType ? `<select id="whale-watch-type" aria-label="Kind of move" data-whale-filter="type">
                <option value="all"${operationType === 'all' ? ' selected' : ''}>All kinds</option>
                <option value="transaction"${operationType === 'transaction' ? ' selected' : ''}>Transfers</option>
                <option value="stake"${operationType === 'stake' ? ' selected' : ''}>Stakes</option>
                <option value="unstake"${operationType === 'unstake' ? ' selected' : ''}>Unstakes</option>
                <option value="delegation"${operationType === 'delegation' ? ' selected' : ''}>Delegations</option>
            </select>` : ''}
        </div>`;
}

/** The clock of whichever source the open view reads. */
function freshnessMarkup() {
    const live = getWhaleSnapshot();
    const isLive = currentView === 'live';
    const failed = isLive ? liveError || live.error : artifactError;
    const readAt = isLive ? live.updatedAt : lastArtifact?.generatedAt;
    const text = readAt
        ? failed ? `Delayed, ${relativeChamberAge(readAt)}`
            : `Updated ${relativeChamberAge(readAt)}`
        : failed ? 'Unavailable' : '';
    const label = text ? readAt ? renderAgeingLabel(text, readAt, relativeChamberAge(readAt)) : escapeHtml(text) : '<span data-text-pending="true">Updated 5h ago</span>';
    return `<span id="whale-watch-freshness" class="whale-watch-freshness${failed ? ' is-stale' : ''}" role="status" aria-live="polite">${label}</span>`;
}

function whaleReading(transfer, live) {
    const key = 'whales';
    if (currentView === 'live') {
        const failed = Boolean(liveError || live.error);
        if (!live.updatedAt) return failed
            ? { key, state: 'unavailable', sentence: 'The live feed is not answering.', note: 'Trying again automatically.' }
            : { key, state: 'partial', pending: true, sentence: '00 large moves just now.', note: 'Reading the latest transfers, stakes and delegations.' };
        const count = filteredLiveOperations().length;
        return {
            key, state: failed ? 'watch' : 'observed',
            sentence: `${exact(count)} recent large ${count === 1 ? 'move' : 'moves'}.`,
            note: 'The latest transfers, stakes and delegations. Refreshes every 20 seconds.'
        };
    }
    if (!transfer) return artifactError
        ? { key, state: 'unavailable', sentence: 'The last day of transfers is unavailable.' }
        : { key, state: 'partial', pending: true, sentence: '000 large transfers in the last day.',
            note: 'Every transfer of 1,000 tez or more.',
            receipts: [['Moved in total', '00.00M ꜩ'], ['Biggest', '000.00K ꜩ'], ['Senders', '000'], ['Receivers', '000']] };
    const state = artifactError || savedArtifact ? 'watch' : 'archive';
    if (currentView === 'dormant') {
        const { eligibleCount, eligibleBalanceMutez } = lastArtifact.dormant;
        return {
            key, state, sentence: `${exact(eligibleCount)} large ${eligibleCount === 1 ? 'account has' : 'accounts have'} gone quiet.`,
            note: `No activity for ${exact(lastArtifact.methodology.minimumDormantDays)} days or more, holding ${xtz(eligibleBalanceMutez, 2)} together.`
        };
    }
    if (currentView === 'awakenings') {
        const count = normalizedAwakenings().length;
        return {
            key, state, sentence: count ? `${exact(count)} quiet ${count === 1 ? 'account' : 'accounts'} woke up.` : 'No quiet account has woken up.',
            note: 'A large account moving again after at least a year.'
        };
    }
    const end = formatUtcDateTime(transfer.window?.until).replace(', ', ' at ');
    return {
        key, state,
        sentence: `${exact(transfer.operationCount)} large ${transfer.operationCount === 1 ? 'transfer' : 'transfers'} in the last day.`,
        note: `Every transfer of ${exact(transfer.minimumXtz)} tez or more, up to ${end} UTC.`,
        receipts: [
            ['Moved in total', xtz(transfer.grossObservedMutez, 2), 'the same tez can move twice'],
            ['Biggest', transfer.largestOperation ? xtz(transfer.largestOperation.amountMutez, 2) : 'None'],
            ['Senders', exact(transfer.uniqueSenders)],
            ['Receivers', exact(transfer.uniqueTargets)]
        ]
    };
}

function headerMarkup() {
    return `
        <div class="whale-watch-header">
            ${renderChamberHeader({ room: 'whales', glyph: 'whl', title: 'Whale Watch', titleId: 'whale-watch-title', meta: freshnessMarkup() })}
            ${VIEWS.filter((view) => view.id !== currentView).map((view) => `<div id="whale-watch-panel-${view.id}" role="tabpanel" aria-labelledby="whale-watch-tab-${view.id}" tabindex="0" hidden inert aria-hidden="true"></div>`).join('')}
        </div>
        <nav class="whale-watch-tabs chamber-tabs" role="tablist" aria-label="Whale Watch views">
            ${VIEWS.map((view) => `<button id="whale-watch-tab-${view.id}" class="chamber-tab" type="button" role="tab" aria-selected="${currentView === view.id}" aria-controls="whale-watch-panel-${view.id}" tabindex="${currentView === view.id ? '0' : '-1'}" data-whale-view="${view.id}">${escapeHtml(view.label)}</button>`).join('')}
        </nav>
        ${renderChamberVerdict(whaleReading(lastArtifact?.transfers24h, getWhaleSnapshot()))}`;
}

function viewMarkup(id, content) {
    return `<section class="whale-watch-view" id="whale-watch-panel-${id}" role="tabpanel" aria-labelledby="whale-watch-tab-${id}" tabindex="0">${content}</section>`;
}

function emptyMarkup(text) {
    return `<p class="whale-watch-empty">${escapeHtml(text)}</p>`;
}

function thresholdTableMarkup(rows = []) {
    return `
        <div class="room-table-wrap"><table class="room-table chamber-table">
            <thead><tr><th>At least</th><th class="is-number">Transfers</th><th class="is-number">Moved in total</th></tr></thead>
            <tbody>${rows.map((row) => `<tr><td>${compact(row.thresholdXtz)} tez</td><td class="is-number">${exact(row.operationCount)}</td><td class="is-number">${xtz(row.grossObservedMutez, 2)}</td></tr>`).join('')}</tbody>
        </table></div>`;
}

function overviewMarkup() {
    if (!lastArtifact) return unavailableMarkup('The last day of transfers is unavailable.', artifactError);
    const { topFlowStories, thresholds } = lastArtifact.transfers24h;
    const query = searchQuery.trim().toLowerCase();
    const stories = topFlowStories.filter((story) => (
        number(story.grossObservedMutez) >= minimumXtz * 1e6
        && (!query || storySearchText(story).includes(query))
    ));
    const list = renderChamberRows('whales-day', stories.map(flowStoryMarkup), { noun: 'moves' });
    return viewMarkup('overview', `
        <section class="room-panel whale-watch-stories">
            <h3>Biggest moves</h3>
            ${filtersMarkup({ showType: false })}
            ${list.rows || emptyMarkup('No move matches.')}${list.more}
        </section>
        <div class="chamber-more-detail">
            ${renderChamberDisclosure('whales-sizes', 'Transfers by size', thresholdTableMarkup(thresholds))}
            ${methodMarkup()}
        </div>`);
}

function methodMarkup() {
    return renderChamberDisclosure('whales-method', 'How this is counted', `
        <p>The day is a complete count from TzKT, rebuilt every six hours. The live feed is a sample of the latest moves, not a total.</p>
        <p>One action can move tez through several accounts. Those steps are shown together, and each step counts toward the total, so the total is not economic volume.</p>
        <p>Delegating does not move tez. Those rows show the balance behind the delegation.</p>
        <p>Names come from TzKT. A name does not prove who owns an account.</p>
        <p><a href="${ARTIFACT_URL}" target="_blank" rel="noopener">Full data file ↗</a></p>`);
}

function operationParties(operation) {
    const sender = getWhaleAddressLabel(operation?.sender?.address, operation?.sender?.alias);
    const targetAddress = operation?.target?.address || operation?.baker?.address;
    const targetAlias = operation?.target?.alias || operation?.baker?.alias;
    const target = targetAddress ? getWhaleAddressLabel(targetAddress, targetAlias) : { name: 'No target', icon: '—' };
    return { sender, target, senderAddress: operation?.sender?.address || '', targetAddress: targetAddress || '' };
}

function liveOperationMarkup(operation) {
    const context = getWhaleOperationContext(operation);
    const parties = operationParties(operation);
    const id = whaleOperationId(operation);
    const hash = whaleOperationGroupHash(operation);
    const amount = whaleOperationAmountPresentation(operation);
    const amountValue = amount.value === null ? '—' : xtz(amount.value, 2);
    return `
        <article class="chamber-row whale-watch-tape-row" data-chamber-arrival="row" data-quiet-key="whale-watch-op-${escapeHtml(id)}">
            <span><span title="${escapeHtml(parties.senderAddress)}">${escapeHtml(parties.sender.name)}</span> → <span title="${escapeHtml(parties.targetAddress)}">${escapeHtml(parties.target.name)}</span></span>
            <strong>${amountValue}</strong>
            <small>${escapeHtml(context.label)} · ${escapeHtml(formatDate(operation.timestamp))}</small>
            <a href="${escapeHtml(receiptHref(hash, parties.senderAddress))}" target="_blank" rel="noopener" title="${escapeHtml(amount.label)}" aria-label="Open operation ${escapeHtml(id)} on TzKT">↗</a>
        </article>`;
}

const PENDING_TAPE = `<article class="chamber-row whale-watch-tape-row" aria-hidden="true">
            <span data-text-pending="true">tz1abc…defg → tz1abc…defg</span>
            <strong><span data-text-pending="true">00.00K ꜩ</span></strong>
            <small><span data-text-pending="true">Transfer · Jan 00, 00:00 AM</span></small>
            <span data-text-pending="true">↗</span>
        </article>`.repeat(10);

function liveMarkup() {
    const operations = filteredLiveOperations();
    const snapshot = getWhaleSnapshot();
    const failed = liveError || snapshot.error;
    const list = renderChamberRows('whales-live', operations.map(liveOperationMarkup), { limit: 10, noun: 'moves' });
    return viewMarkup('live', `
        <section class="room-panel">
            <h3>Latest moves</h3>
            ${filtersMarkup()}
            <div class="whale-watch-tape" id="whale-watch-live-tape">${list.rows || (snapshot.updatedAt || failed ? emptyMarkup(snapshot.updatedAt ? 'No move matches.' : 'The live feed is not answering. Trying again automatically.') : PENDING_TAPE)}</div>
            ${list.more}
        </section>
        <div class="chamber-more-detail">${methodMarkup()}</div>`);
}

function artifactOperationFlow(operation) {
    const sender = operation.senderAlias || short(operation.sender);
    const target = operation.targetAlias || short(operation.target);
    return `<li data-quiet-key="flow-leg-${escapeHtml(String(operation.id || `${operation.hash}-${operation.timestamp}`))}"><span>${escapeHtml(sender)} → ${escapeHtml(target)}</span><strong>${xtz(operation.amountMutez, 2)}</strong></li>`;
}

function storySearchText(story) {
    return [story.hash, ...story.operations.flatMap((operation) => [operation.sender, operation.senderAlias, operation.target, operation.targetAlias])].filter(Boolean).join(' ').toLowerCase();
}

function flowStoryMarkup(story) {
    const [first] = story.operations;
    const last = story.operations.at(-1);
    const steps = story.operationCount;
    return `
        <article class="chamber-row whale-watch-story" data-quiet-key="flow-story-${escapeHtml(story.hash)}">
            <span>${escapeHtml(first.senderAlias || short(first.sender))} → ${escapeHtml(last.targetAlias || short(last.target))}</span>
            <strong>${xtz(story.grossObservedMutez, 2)}</strong>
            <small>${escapeHtml(formatDate(story.timestamp))}</small>
            <a href="${escapeHtml(receiptHref(story.hash))}" target="_blank" rel="noopener" aria-label="Open this move on TzKT">↗</a>
            ${steps > 1 ? `<details class="whale-watch-legs" data-quiet-key="flow-steps-${escapeHtml(story.hash)}"><summary>${exact(steps)} linked steps</summary><ol>${story.operations.map(artifactOperationFlow).join('')}</ol></details>` : ''}
        </article>`;
}

function artifactAccountType(record) {
    const value = String(record.accountType || 'account').replaceAll('-', ' ');
    return value.replace(/^\w/, (character) => character.toUpperCase());
}

function dormantMarkup() {
    if (!lastArtifact) return unavailableMarkup('The list of quiet accounts is unavailable.', artifactError);
    const query = searchQuery.trim().toLowerCase();
    const records = lastArtifact.dormant.records;
    const rows = records.filter((record) => (
        !query || [record.address, record.alias, record.accountType, record.lastActivityLevel].filter(Boolean).join(' ').toLowerCase().includes(query)
    ));
    const list = renderChamberRows('whales-quiet', rows.map((record) => `
        <a class="chamber-row whale-watch-dormant-row" data-quiet-key="dormant-${escapeHtml(record.address)}" href="${escapeHtml(receiptHref('', record.address))}" target="_blank" rel="noopener" title="Last active at block ${exact(record.lastActivityLevel)}">
            <span>${escapeHtml(record.alias || short(record.address, 14, 6))}</span>
            <strong>${xtz(record.balanceMutez, 2)}</strong>
            <small>${escapeHtml(artifactAccountType(record))}, last active ${escapeHtml(formatDate(record.lastActivityTime, false))}</small>
            <small>quiet for ${escapeHtml(formatDormancy(number(record.dormantDays)))}</small>
        </a>`), { noun: 'accounts' });
    return viewMarkup('dormant', `
        <section class="room-panel">
            <h3>Quiet accounts</h3>
            ${records.length > 8 || query ? `<div class="room-filters"><input id="whale-watch-search" data-whale-filter="search" type="search" aria-label="Find an account" value="${escapeHtml(searchQuery)}" maxlength="80" autocomplete="off" placeholder="Name or address"></div>` : ''}
            <div class="whale-watch-dormant-list">${list.rows || emptyMarkup('No account matches.')}</div>${list.more}
        </section>
        <div class="chamber-more-detail">${methodMarkup()}</div>`);
}

function normalizedAwakenings() {
    const shared = (lastArtifact?.awakenings || []).map((event) => ({ ...event, source: 'shared archive' }));
    const local = (getSleepingGiantsSnapshot().awakenings || []).map((event) => ({
        id: `local:${event.operation?.id || event.operation?.hash || event.address}:${event.awakenedAt}`,
        address: event.address,
        alias: event.alias || null,
        accountType: event.accountType?.id || event.type || 'account',
        balanceBeforeMutez: event.holdingBalance,
        balanceAfterMutez: null,
        dormantDays: event.dormantDays,
        awakenedAt: event.awakenedAt,
        movedAmountMutez: event.movedAmount,
        receipt: event.operation,
        source: 'local observation'
    }));
    const seen = new Set();
    return [...shared, ...local].filter((event) => {
        const key = String(event.receipt?.id || event.receipt?.hash || event.id);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    }).sort((a, b) => Date.parse(b.awakenedAt || '') - Date.parse(a.awakenedAt || ''));
}

function awakeningMarkup(event) {
    const moved = event.movedAmountMutez === null || event.movedAmountMutez === undefined
        ? 'No tez moved'
        : `${xtz(event.movedAmountMutez, 2)} moved`;
    const receipt = event.receipt || {};
    return `
        <article class="chamber-row whale-watch-awakening" data-quiet-key="awakening-${escapeHtml(String(event.id || receipt.id || receipt.hash))}">
            <a href="${escapeHtml(receiptHref(receipt.hash || receipt.operationGroupHash, event.address))}" target="_blank" rel="noopener">${escapeHtml(event.alias || short(event.address, 14, 6))} ↗</a>
            <strong>${escapeHtml(moved)}</strong>
            <small>${escapeHtml(formatDate(event.awakenedAt))}, after ${escapeHtml(formatDormancy(number(event.dormantDays)))} quiet</small>
            <small>held ${xtz(event.balanceBeforeMutez, 2)} before</small>
        </article>`;
}

function notificationMarkup() {
    const state = getAwakeningNotificationState();
    if (!state.supported) return '';
    const denied = state.permission === 'denied';
    return `
        <p class="whale-watch-notification">
            <span>${state.enabled ? 'This browser will tell you when one wakes up, while the site is open.' : denied ? 'Alerts are blocked in your browser settings.' : 'Want to know when one wakes up?'}</span>
            ${state.enabled
                ? '<button type="button" data-whale-action="disable-notifications">Turn off alerts</button>'
                : denied ? '' : '<button type="button" data-whale-action="enable-notifications">Turn on alerts</button>'}
        </p>`;
}

function awakeningsMarkup() {
    if (!lastArtifact) return unavailableMarkup('The list of woken accounts is unavailable.', artifactError);
    const list = renderChamberRows('whales-woken', normalizedAwakenings().map(awakeningMarkup), { noun: 'accounts' });
    return viewMarkup('awakenings', `
        ${list.rows ? `<section class="room-panel"><h3>Woken up</h3><div class="whale-watch-awakenings">${list.rows}</div>${list.more}</section>` : ''}
        ${notificationMarkup()}
        <div class="chamber-more-detail">${methodMarkup()}</div>`);
}

function unavailableMarkup(title, error = '') {
    if (!error && !lastArtifact) return viewMarkup(escapeHtml(currentView), chamberFrame(framePlanFor(framePlan, currentView, () => renderBody({ quiet: true })), { label: 'Reading whale archive' }));
    return viewMarkup(escapeHtml(currentView), `<div class="whale-watch-unavailable"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(error || 'No saved copy is available.')}</p><button type="button" data-whale-action="refresh">Try again</button></div>`);
}

function activeViewMarkup() {
    if (currentView === 'live') return liveMarkup();
    if (currentView === 'dormant') return dormantMarkup();
    if (currentView === 'awakenings') return awakeningsMarkup();
    return overviewMarkup();
}

function chamberMarkup() {
    return `${headerMarkup()}<main class="whale-watch-main">${activeViewMarkup()}</main>`;
}

function captureLiveTapeAnchor(body) {
    if (currentView !== 'live' || getChamberScrollContainer(body).scrollTop <= 0) return null;
    const viewportTop = getChamberScrollContainer(body).getBoundingClientRect().top;
    const rows = [...body.querySelectorAll('#whale-watch-live-tape [data-quiet-key]')];
    const row = rows.find((candidate) => candidate.getBoundingClientRect().bottom > viewportTop + 1);
    // A first load or empty result has no prior row to anchor. Do not treat
    // changes to header or footer height as transfers prepended to the tape.
    if (!row) return null;
    return {
        key: row.getAttribute('data-quiet-key'),
        offset: row.getBoundingClientRect().top - viewportTop,
        scrollTop: getChamberScrollContainer(body).scrollTop,
        scrollHeight: getChamberScrollContainer(body).scrollHeight
    };
}

function restoreLiveTapeAnchor(body, anchor) {
    if (!anchor) return;
    const viewportTop = getChamberScrollContainer(body).getBoundingClientRect().top;
    const row = [...body.querySelectorAll('#whale-watch-live-tape [data-quiet-key]')]
        .find((candidate) => candidate.getAttribute('data-quiet-key') === anchor.key);
    if (row) {
        getChamberScrollContainer(body).scrollTop += row.getBoundingClientRect().top - viewportTop - anchor.offset;
        return;
    }
    getChamberScrollContainer(body).scrollTop = anchor.scrollTop + Math.max(0, getChamberScrollContainer(body).scrollHeight - anchor.scrollHeight);
}

function renderBody({ quiet = false } = {}) {
    const body = document.getElementById('whale-watch-body');
    if (!body) return;
    const markup = chamberMarkup();
    if (quiet && body.dataset.whaleWatchRendered === '1') {
        const tapeAnchor = captureLiveTapeAnchor(body);
        const activeInput = body.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement
            ? document.activeElement
            : null;
        const inputSelection = activeInput && Number.isFinite(activeInput.selectionStart)
            ? { start: activeInput.selectionStart, end: activeInput.selectionEnd, direction: activeInput.selectionDirection }
            : null;
        quietlySyncHtml(body, markup);
        restoreLiveTapeAnchor(body, tapeAnchor);
        if (activeInput?.isConnected && inputSelection) {
            try {
                activeInput.setSelectionRange(inputSelection.start, inputSelection.end, inputSelection.direction || 'none');
            } catch { /* non-text input type */ }
        }
    } else body.innerHTML = markup;
    body.dataset.whaleWatchRendered = '1';
    settleChamberArrival(body, { quiet });
}

function entryFooterMarkup() {
    return document.querySelector('#whale-watch-entry-front > .chamber-entry-footer')?.outerHTML || '';
}

function entryMarkup() {
    const transfer = lastArtifact?.transfers24h;
    const dormant = lastArtifact?.dormant;
    return `
        <div class="whale-watch-entry-copy">
            <div class="whale-watch-entry-title-line"><h2 class="stat-label" id="whale-watch-entry-title">Whale Watch</h2><span class="whale-watch-entry-chip">TzKT receipts</span></div>
            <div class="stat-value whale-watch-entry-value">${transfer ? `${exact(transfer.operationCount)} large transfers` : artifactError ? 'Unavailable' : pendingText('000 large transfers')}</div>
            <div class="stat-description">Large transfers, sleeping accounts and the ones that woke up</div>
        </div>
        <div class="whale-watch-entry-sonar" aria-hidden="true"><i></i><i></i><i></i><b>🐋</b></div>
        <div class="whale-watch-entry-metrics">
            <div><span>Largest · archive</span><strong${!lastArtifact && !artifactError ? ' data-text-pending="true"' : ''}>${transfer?.largestOperation ? xtz(transfer.largestOperation.amountMutez, 2) : lastArtifact ? 'None returned' : artifactError ? 'Unavailable' : 'Loading'}</strong></div>
            <div><span>Operation groups</span><strong${!lastArtifact && !artifactError ? ' data-text-pending="true"' : ''}>${transfer ? exact(transfer.operationGroupCount) : '—'}</strong></div>
            <div><span>Dormant accounts</span><strong${!lastArtifact && !artifactError ? ' data-text-pending="true"' : ''}>${dormant ? exact(dormant.eligibleCount) : '—'}</strong></div>
        </div>
        <div class="whale-watch-entry-rails"><span>24 hours</span><span>Live</span><span>Asleep</span><span>Woken up</span></div>
        ${entryFooterMarkup()}`;
}

function ensureEntryCard() {
    const existing = document.getElementById('whale-watch-entry-card');
    if (existing) return existing;
    const grid = document.getElementById('chambers-grid');
    if (!grid) return null;
    const card = document.createElement('article');
    card.id = 'whale-watch-entry-card';
    card.className = 'stat-card chamber-entry-card chamber-entry-wide chamber-entry-live whale-watch-entry-card';
    card.dataset.chamberEntrySize = 'wide';
    card.innerHTML = `<button class="card-copy-link" type="button" data-copy-hash="#whales" aria-label="Copy Whale Watch direct link" title="Copy Whale Watch link">&#128279;</button><div class="card-inner"><div class="card-front chamber-entry-front whale-watch-entry-front" id="whale-watch-entry-front">${entryMarkup()}</div></div>`;
    grid.appendChild(card);
    return card;
}

export function updateWhaleWatchEntry({ quiet = false } = {}) {
    const front = document.getElementById('whale-watch-entry-front');
    if (!front) return;
    if (quiet || front.childNodes.length) quietlySyncHtml(front, entryMarkup());
    else front.innerHTML = entryMarkup();
    front.dataset.whaleWatchRendered = '1';
    const card = document.getElementById('whale-watch-entry-card');
    if (card) {
        card.dataset.updatedLabel = lastArtifact
            ? artifactError
                ? `Last-good archive · ${ageLabel(lastArtifact.generatedAt)} · refresh failed · ${GENERATED_PROOFBOOK_SCHEDULE_LABEL}`
                : `Archive generated ${ageLabel(lastArtifact.generatedAt)} · ${GENERATED_PROOFBOOK_SCHEDULE_LABEL}`
            : 'Archive freshness unavailable';
        card.classList.toggle('chamber-data-stale', Boolean(artifactError) || !lastArtifact);
    }
    window.syncChamberEntryFooters?.(card);
    wireEntry(card);
}

function wireEntry(card) {
    if (!card) return;
    wireChamberLauncher(card, {
        open: openWhaleChamber,
        label: 'Open Whale Watch Chamber',
        titleSelector: '#whale-watch-entry-title, .stat-label'
    });
}

function ensureOverlay() {
    let overlay = document.getElementById('whale-watch-modal');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'whale-watch-modal';
    overlay.className = 'modal-overlay chamber-overlay whale-watch-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `
        <div class="modal-content modal-large chamber-content whale-watch-content" role="dialog" aria-modal="true" aria-labelledby="whale-watch-title">
            <button class="modal-close chamber-close" type="button" aria-label="Close Whale Watch Chamber">&times;</button>
            <div class="whale-watch-body" id="whale-watch-body"></div>
        </div>`;
    overlay.querySelector('.chamber-close').addEventListener('click', closeWhaleChamber);
    overlay.addEventListener('click', (event) => {
        if (event.target === overlay) closeWhaleChamber();
    });
    bindBodyEvents(overlay.querySelector('.whale-watch-body'));
    document.body.appendChild(overlay);
    return overlay;
}

function bindBodyEvents(body) {
    if (!body || body.dataset.whaleWatchEventsWired === '1') return;
    body.dataset.whaleWatchEventsWired = '1';
    body.addEventListener('click', async (event) => {
        const viewButton = event.target.closest('[data-whale-view]');
        if (viewButton && VIEW_IDS.has(viewButton.dataset.whaleView)) {
            currentView = viewButton.dataset.whaleView;
            updateRouteState();
            renderBody();
            document.getElementById(`whale-watch-tab-${currentView}`)?.focus({ preventScroll: true });
            return;
        }
        const action = event.target.closest('[data-whale-action]')?.dataset.whaleAction;
        if (action === 'refresh') await refreshWhaleChamber({ quiet: true, forceArtifact: true });
        if (action === 'enable-notifications') {
            await requestAwakeningNotifications();
            if (getAwakeningNotificationState().enabled) {
                try {
                    await refreshSleepingGiantsData({ checkForAwakenings: false });
                    lastGiantMonitor = Date.now();
                } catch {
                    // Notification permission remains explicit even if seeding fails.
                }
            }
            renderBody({ quiet: true });
        }
        if (action === 'disable-notifications') {
            disableAwakeningNotifications();
            renderBody({ quiet: true });
        }
    });
    body.addEventListener('change', (event) => {
        const filter = event.target.dataset.whaleFilter;
        if (filter === 'minimum' && MINIMUMS.has(Number(event.target.value))) minimumXtz = Number(event.target.value);
        if (filter === 'type' && FILTER_TYPES.has(event.target.value)) operationType = event.target.value;
        if (filter) {
            updateRouteState();
            renderBody({ quiet: true });
        }
    });
    body.addEventListener('input', (event) => {
        if (event.target.dataset.whaleFilter !== 'search') return;
        searchQuery = event.target.value.slice(0, 80);
        updateRouteState();
        renderBody({ quiet: true });
    });
    body.addEventListener('keydown', (event) => {
        const tab = event.target.closest('[role="tab"][data-whale-view]');
        if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const index = VIEWS.findIndex(({ id }) => id === tab.dataset.whaleView);
        let next = index;
        if (event.key === 'ArrowLeft') next = (index - 1 + VIEWS.length) % VIEWS.length;
        if (event.key === 'ArrowRight') next = (index + 1) % VIEWS.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = VIEWS.length - 1;
        currentView = VIEWS[next].id;
        updateRouteState();
        renderBody();
        document.getElementById(`whale-watch-tab-${currentView}`)?.focus({ preventScroll: true });
    });
}

async function monitorAwakeningsIfEnabled() {
    if (!getAwakeningNotificationState().enabled || Date.now() - lastGiantMonitor < GIANT_MONITOR_MS) return;
    try {
        await refreshSleepingGiantsData({ checkForAwakenings: true });
        lastGiantMonitor = Date.now();
    } catch {
        // The generated shared archive remains the visible last-good source.
    }
}

export async function refreshWhaleChamber({ quiet = true, forceArtifact = false, initial = false } = {}) {
    const initialPaint = initial && !lastArtifact;
    const mayRender = () => document.visibilityState === 'visible'
        || (initialPaint && document.getElementById('whale-watch-modal')?.classList.contains('active'));
    if (!mayRender()) {
        refreshDeferred = true;
        return { artifact: lastArtifact, live: getWhaleSnapshot() };
    }
    if (chamberRefreshWork) {
        // A user-requested archive retry must not disappear behind an ordinary
        // live-tape tick. Coalesce simultaneous retries into one follow-up.
        if (!forceArtifact || activeForcedRefresh) return chamberRefreshWork;
        if (!queuedForcedRefresh) {
            queuedForcedRefresh = chamberRefreshWork.then(() => refreshWhaleChamber({ quiet: true, forceArtifact: true }))
                .finally(() => { queuedForcedRefresh = null; });
        }
        return queuedForcedRefresh;
    }
    activeForcedRefresh = forceArtifact;
    chamberRefreshWork = (async () => {
        // The generated archive has its own clock and must not wait for live APIs.
        const artifactPromise = fetchWhaleArtifact({ force: forceArtifact }).catch(() => lastArtifact).then((artifact) => {
            // Split the requested first paint only; background catch-ups still
            // reconcile once, after the live lanes have settled below.
            if (!initial) return artifact;
            if (!mayRender()) { refreshDeferred = true; return artifact; }
            if (document.visibilityState === 'visible') updateWhaleWatchEntry({ quiet: true });
            if (document.getElementById('whale-watch-modal')?.classList.contains('active')) renderBody({ quiet: true });
            return artifact;
        });
        const livePromise = document.visibilityState !== 'visible' ? Promise.resolve(getWhaleSnapshot())
            : refreshWhaleData({ initial: liveOperations().length === 0 })
            .then((snapshot) => {
                liveError = '';
                return snapshot;
            })
            .catch((error) => {
                liveError = error?.message || String(error);
                return getWhaleSnapshot();
            });
        const monitor = document.visibilityState === 'visible' ? monitorAwakeningsIfEnabled() : null;
        const [artifact, live] = await Promise.all([artifactPromise, livePromise, monitor]).then(([shared, tape]) => [shared, tape]);
        refreshDeferred = document.visibilityState !== 'visible';
        if (document.visibilityState === 'visible') {
            publishWhaleWatchArtifactState();
            updateWhaleWatchEntry({ quiet: true });
            if (document.getElementById('whale-watch-modal')?.classList.contains('active')) renderBody({ quiet: true });
        }
        return { artifact, live };
    })().finally(() => { chamberRefreshWork = null; activeForcedRefresh = false; });
    return chamberRefreshWork;
}

function stopRefreshTimer() {
    if (refreshTimer) window.clearInterval(refreshTimer);
    refreshTimer = null;
}

function startRefreshTimer() {
    stopRefreshTimer();
    refreshTimer = window.setInterval(() => {
        if (document.visibilityState !== 'visible') {
            refreshDeferred = true;
            return;
        }
        refreshWhaleChamber({ quiet: true });
    }, number(window.__WHALE_WATCH_REFRESH_MS__, LIVE_REFRESH_MS));
}

function bindVisibilityRefresh() {
    if (visibilityReady) return;
    visibilityReady = true;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        const open = document.getElementById('whale-watch-modal')?.classList.contains('active');
        if (!refreshDeferred && !open) return;
        refreshDeferred = false;
        refreshWhaleChamber({ quiet: true });
    });
}

export async function openWhaleChamber(requestedView = '', { isCurrent = () => true } = {}) {
    if (!isCurrent()) return;
    bindVisibilityRefresh();
    const opening = ++openEpoch;
    const cached = !lastArtifact ? snapshotCache.read() : null;
    await ensureWhaleCss();
    if (!isCurrent()) return;
    if (opening !== openEpoch) return;
    readRouteState();
    const normalizedView = requestedView === 'giants' ? 'dormant' : requestedView;
    if (VIEW_IDS.has(normalizedView)) currentView = normalizedView;
    else if (window.location.hash === '#giants') currentView = 'dormant';
    else if (window.location.hash === '#whales' && !isWhaleRoute()) currentView = 'overview';
    const overlay = ensureOverlay();
    const body = overlay.querySelector('.whale-watch-body');
    if (!overlay.classList.contains('active')) {
        whaleWatchFocusedBeforeOpen = document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
    }
    overlay.classList.add('active');
    pageScroll.lock();
    renderBody();
    getChamberScrollContainer(body).scrollTop = 0;
    activateChamberDialog(overlay, {
        close: closeWhaleChamber,
        dialogSelector: '.whale-watch-content',
        titleId: 'whale-watch-title',
        label: 'Whale Watch Chamber',
        initialFocusSelector: '.chamber-close'
    });
    const retained = await cached;
    if (opening !== openEpoch || !overlay.classList.contains('active')) return;
    if (!lastArtifact && retained) {
        lastArtifact = retained.snapshot;
        savedArtifact = true;
        renderBody({ quiet: true });
    }
    await refreshWhaleChamber({ quiet: true, forceArtifact: savedArtifact || !lastArtifact, initial: true });
    if (!isCurrent() || !overlay.classList.contains('active')) return;
    if (opening === openEpoch && overlay.classList.contains('active')) startRefreshTimer();
}

export function closeWhaleChamber({ preserveRoute = false } = {}) {
    const overlay = document.getElementById('whale-watch-modal');
    if (!requestChamberClose(overlay)) return;
    openEpoch += 1;
    stopRefreshTimer();
    overlay?.classList.remove('active');
    deactivateChamberDialog(overlay, { restoreFocus: !preserveRoute });
    pageScroll.unlock();
    const remembered = whaleWatchFocusedBeforeOpen;
    const isVisibleFocusTarget = (element) => Boolean(
        element?.isConnected
        && element !== document.body
        && element.getClientRects().length
        && getComputedStyle(element).visibility !== 'hidden'
    );
    const focusTarget = [
        remembered,
        findChamberLauncher('#whale-watch-entry-card'),
        document.getElementById('features-gear'),
        document.getElementById('whale-toggle')
    ].find(isVisibleFocusTarget) || null;
    whaleWatchFocusedBeforeOpen = null;
    if (!preserveRoute) leaveWhaleRoute();
    if (!preserveRoute && focusTarget) {
        requestAnimationFrame(() => requestAnimationFrame(() => {
            if (isVisibleFocusTarget(focusTarget)) focusTarget.focus({ preventScroll: true });
        }));
    }
}

export function initWhaleChamber() {
    ensureWhaleCss().catch((error) => console.warn('Whale Watch styles unavailable', error));
    bindVisibilityRefresh();
    const card = ensureEntryCard();
    wireEntry(card);
    window.openWhaleChamber = openWhaleChamber;
    window.closeWhaleChamber = closeWhaleChamber;
    if (lastArtifact) updateWhaleWatchEntry();
    else if (document.visibilityState === 'visible') {
        fetchWhaleArtifact()
            .catch(() => null)
            .then(() => {
                if (document.visibilityState === 'visible') updateWhaleWatchEntry({ quiet: true });
                else refreshDeferred = true;
            });
    } else refreshDeferred = true;
}

export async function refreshChamberPreview({ isCurrent }) {
    await fetchWhaleArtifact();
    if (isCurrent()) updateWhaleWatchEntry({ quiet: true });
}

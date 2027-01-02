import { loadingRows, pendingText, settlePendingText } from '../ui/text-loading.js';
import { chamberFrame } from '../ui/chamber-frame.js';
import tapePlan from '../ui/chamber-plans/stake.mjs';
import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { startChamberPolling } from '../core/chamber-polling.js';
import { renderChamberDisclosure, renderChamberVerdict, syncChamberVerdict } from '../ui/chamber-reading.js';
import { renderChamberChip, renderChamberHeader } from '../ui/chamber-header.js';
import { createPageScrollLock, requestChamberClose } from '../ui/chamber-accessibility.js';
/**
 * Staking Chamber
 * A compact launcher and complete applied stake/unstake tape above 10,000 tez.
 */

import { API_URLS } from '../core/config.js';
import { versionedAsset } from '../core/asset-version.js';
import { fetchHistoricalData, fetchIssuance, fetchStakingAPY, fetchStakingRatio, fetchWithDeadline } from '../core/api.js';
import { siteMapRoute } from '../core/site-map.js';
import { siteMapJourneyLinks } from '../core/site-journey.js';
import { STAKING_GUIDE_COPY } from '../core/staking-guide-content.mjs';
import { loadStats, loadStatsTimestamp } from '../core/storage.js';
import { csvText, downloadFile, escapeHtml, formatFreshnessStamp, matchesTextQuery, pluralize, setDataFreshnessState } from '../core/utils.js';
import { activateChamberDialog, deactivateChamberDialog, wireChamberLauncher } from '../ui/chamber-accessibility.js';
import { ensureChamberStylesheet } from '../ui/chamber-styles.js';
import { openCardHistoryModal } from '../ui/history-intent.js';

const STAKING_CSS_URL = versionedAsset('/css/staking-chamber.min.css');
const LARGE_MOVE_THRESHOLD_XTZ = 10_000;
const LARGE_MOVE_THRESHOLD_MUTEZ = LARGE_MOVE_THRESHOLD_XTZ * 1e6;
const ENTRY_SCAN_LIMIT = 1_000;
const ARCHIVE_SCAN_LIMIT = 10_000;
const TABLE_PAGE_SIZE = 50;
const FIRST_ROWS = 8;
const ENTRY_REFRESH_MS = 2 * 60 * 1000;
const MOVES_REFRESH_MS = 60_000;
const OVERVIEW_REFRESH_MS = 5 * 60_000;
const ARCHIVE_STORAGE_KEY = 'tezos-systems-staking-large-moves-v2';
const ENTRY_STALE_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const STAKING_HOT_SIGNAL_TTL_MS = DAY_MS;

let entryPromise = null;
let entryData = null;
let entryCheckedAt = 0;
let stopEntryPolling;
let entryStatsBound = false;
let archivePromise = null;
let archiveRows = null;
let archiveCheckedAt = 0;
let stopRoomPolling;
let movesDelayed = false;
let overviewDelayed = false;
let archiveViewCount = TABLE_PAGE_SIZE;
let archiveAction = 'all';
let archiveSort = 'newest';
let archiveQuery = '';
let archiveCacheLoaded = false;
let archiveBoundaries = { stake: 0, unstake: 0 };
let overviewData = null;
let roomRequest = 0;
const pageScroll = createPageScrollLock();
let moverTrail = null;
let moverTrailRequest = 0;
let moverTrailReturnFocus = null;
const openPanels = new Set();
let firstPanel = null;
let stakeCheck = null;
let stakeCheckLoad = null;
let stakeCheckFailed = false;
const richRowCache = new Map();
const moverTrailCache = new Map();

function ensureStakingStyles() {
    return ensureChamberStylesheet('staking-chamber-css', STAKING_CSS_URL);
}

function amountMutez(row) {
    const amount = Number(row?.amount);
    return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function isLargeMove(row) {
    return amountMutez(row) > LARGE_MOVE_THRESHOLD_MUTEZ;
}

function compactAddress(address) {
    const value = String(address || '');
    if (value.length <= 15) return value || 'Unknown';
    return `${value.slice(0, 7)}…${value.slice(-5)}`;
}

function accountLabel(account) {
    return account?.alias || compactAddress(account?.address);
}

function formatExactXtz(mutez, options = {}) {
    if (mutez === null || mutez === undefined || mutez === '') return '—';
    const amount = Number(mutez) / 1e6;
    if (!Number.isFinite(amount)) return '—';
    return `${amount.toLocaleString('en-US', {
        minimumFractionDigits: options.minimumFractionDigits || 0,
        maximumFractionDigits: 6
    })} ꜩ`;
}

function formatCompactXtz(mutez) {
    if (mutez === null || mutez === undefined || mutez === '') return '—';
    const amount = Number(mutez) / 1e6;
    if (!Number.isFinite(amount)) return '—';
    const absolute = Math.abs(amount);
    if (absolute >= 1e9) return `${(amount / 1e9).toFixed(absolute >= 1e10 ? 1 : 2)}B ꜩ`;
    if (absolute >= 1e6) return `${(amount / 1e6).toFixed(absolute >= 1e7 ? 1 : 2)}M ꜩ`;
    if (absolute >= 1e3) return `${(amount / 1e3).toFixed(absolute >= 1e5 ? 0 : 1)}K ꜩ`;
    return formatExactXtz(mutez);
}

function formatCount(value) {
    if (value === null || value === undefined || value === '') return '—';
    return Number(value || 0).toLocaleString('en-US');
}

function formatRatio(value, digits = 2) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? `${number.toFixed(digits)}%` : '—';
}

function formatRate(value, digits = 1) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? `~${number.toFixed(digits)}%` : 'Unavailable';
}

function requestedPanel() {
    if (typeof window === 'undefined') return null;
    const view = new URLSearchParams(window.location.search).get('view');
    return PANELS.find((panel) => panel.view === view) || null;
}

function updatePanelRoute(view, open) {
    if (typeof window === 'undefined' || !/^\/stake\/?$/.test(window.location.pathname)) return;
    const url = new URL(window.location.href);
    if (open) url.searchParams.set('view', view);
    else if (url.searchParams.get('view') === view) url.searchParams.delete('view');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function guideFreshness(overview) {
    const quality = overview?.stakingAPYQuality || {};
    const status = quality.status || 'unavailable';
    const observedAt = quality.observedAt || quality.checkedAt || null;
    if (overviewDelayed) return { status: 'stale', label: 'Rate inputs delayed' };
    if (status === 'live') return { status, label: `live inputs · ${formatAge(observedAt)}` };
    if (status === 'stale') return { status, label: `last good inputs · ${formatAge(observedAt)}` };
    return { status: 'unavailable', label: 'rate inputs unavailable' };
}

function guideIssuanceDetail(overview) {
    const protocol = Number(overview?.protocolIssuanceRate);
    const lb = Number(overview?.lbIssuanceRate);
    if (!Number.isFinite(protocol) || protocol <= 0) return 'Protocol and LB inputs unavailable';
    if (overview?.lbSubsidyDisabled === true) return `${protocol.toFixed(2)}% protocol · 0.00% LB (disabled)`;
    if (Number.isFinite(lb) && lb >= 0) return `${protocol.toFixed(2)}% protocol · ${lb.toFixed(2)}% LB`;
    return `${protocol.toFixed(2)}% protocol · LB state unavailable`;
}

function renderGuideBody(overview = null) {
    const copy = STAKING_GUIDE_COPY;
    const freshness = guideFreshness(overview);
    const totalDelegated = overview?.totalDelegated === null || overview?.totalDelegated === undefined
        ? 'Unavailable'
        : formatCompactXtz(Number(overview.totalDelegated) * 1e6);
    const totalIssuance = Number(overview?.currentIssuanceRate);
    return `
                <p class="staking-guide-intro">${escapeHtml(copy.intro)}</p>

                <section class="staking-guide-role-grid" aria-label="Tezos staking roles">
                    ${copy.roles.map((role) => `
                        <article data-staking-role="${escapeHtml(role.id)}">
                            <span>${escapeHtml(role.label)}</span>
                            <strong>${escapeHtml(role.summary)}</strong>
                            <p>${escapeHtml(role.detail)}</p>
                        </article>
                    `).join('')}
                </section>

                <section class="staking-guide-economics" aria-labelledby="staking-guide-economics-title">
                    <div class="staking-guide-section-head">
                        <div><span>Live network context</span><h2 id="staking-guide-economics-title">Rates and participation</h2></div>
                        <span class="staking-guide-freshness" data-quality="${escapeHtml(freshness.status)}">${escapeHtml(freshness.label)}</span>
                    </div>
                    <div class="staking-guide-metric-grid">
                        <div><span>Direct-staking gross rate</span><strong>${escapeHtml(formatRate(overview?.stakeAPY))}</strong><small>Before the selected baker's edge</small></div>
                        <div><span>Delegation gross context</span><strong>${escapeHtml(formatRate(overview?.delegateAPY))}</strong><small>Before the baker's off-chain policy</small></div>
                        <div><span>Issuance rate</span><strong>${escapeHtml(Number.isFinite(totalIssuance) && totalIssuance > 0 ? `${totalIssuance.toFixed(2)}%` : 'Unavailable')}</strong><small>${escapeHtml(guideIssuanceDetail(overview))}</small></div>
                        <div><span>Total delegated</span><strong>${escapeHtml(totalDelegated)}</strong><small>Liquid delegation, separate from frozen stake</small></div>
                    </div>
                    <p class="staking-guide-rate-note">${escapeHtml(copy.apyNote)}</p>
                </section>

                <section class="staking-guide-comparison" aria-labelledby="staking-guide-comparison-title">
                    <div class="staking-guide-section-head"><div><span>Role comparison</span><h2 id="staking-guide-comparison-title">Delegation vs direct staking</h2></div></div>
                    <div class="staking-guide-table-wrap">
                        <table>
                            <thead><tr><th scope="col">Question</th><th scope="col">Delegation</th><th scope="col">Direct staking</th></tr></thead>
                            <tbody>${copy.comparisonRows.map((row) => `<tr><th scope="row">${escapeHtml(row.label)}</th><td>${escapeHtml(row.delegation)}</td><td>${escapeHtml(row.staking)}</td></tr>`).join('')}</tbody>
                        </table>
                    </div>
                    <p class="staking-guide-edge-note">${escapeHtml(copy.edgeNote)}</p>
                </section>

                <div class="staking-guide-lower-grid">
                    <section aria-labelledby="staking-guide-start-title">
                        <div class="staking-guide-section-head"><div><span>Start carefully</span><h2 id="staking-guide-start-title">How to begin</h2></div></div>
                        <ol>${copy.steps.map((step) => `<li><strong>${escapeHtml(step.label)}</strong><span>${escapeHtml(step.detail)}</span></li>`).join('')}</ol>
                    </section>
                    <section aria-labelledby="staking-guide-context-title">
                        <div class="staking-guide-section-head"><div><span>Tezos context</span><h2 id="staking-guide-context-title">What remains true</h2></div></div>
                        <ul>${copy.context.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
                    </section>
                </div>

                <section class="staking-guide-faq" aria-labelledby="staking-guide-faq-title">
                    <div class="staking-guide-section-head"><div><span>Common questions</span><h2 id="staking-guide-faq-title">Staking FAQ</h2></div></div>
                    <div>${copy.faq.map((item, index) => `<details data-chamber-disclosure data-quiet-key="staking-faq-${index}"><summary>${escapeHtml(item.question)}</summary><p>${escapeHtml(item.answer)}</p></details>`).join('')}</div>
                </section>

                <nav class="staking-guide-actions" aria-label="Staking next steps">
                    <a href="/#calculator">Calculate reward scenarios</a>
                    <a href="/leaderboard/">Browse the Baker Directory</a>
                    <a href="https://stake.tezos.com" target="_blank" rel="noopener">Open the official staking app ↗</a>
                    <a href="https://docs.tez.capital" target="_blank" rel="noopener">Run a baker with Tez Capital docs ↗</a>
                </nav>
    `;
}

function renderPanel({ id, title, summary, body }, overview) {
    const open = openPanels.has(id);
    return `
        <details class="chamber-disclosure staking-guide-panel" id="${id}" data-chamber-disclosure data-quiet-key="${id}"${open ? ' open' : ''}>
            <summary>${escapeHtml(title)}<small>${escapeHtml(summary)}</small></summary>
            <div class="chamber-disclosure-content staking-guide-body">${body(overview)}</div>
        </details>
    `;
}

/** A panel opened by its own address comes first; the others follow the room's answer. */
function renderPanels(place, overview = overviewData) {
    return PANELS.filter((panel) => (panel === firstPanel) === (place === 'first'))
        .map((panel) => renderPanel(panel, overview)).join('');
}

let stakeEarn = null;
let stakeEarnLoad = null;
let stakeEarnFailed = false;

function paintPanels(load) {
    for (const { id, body } of PANELS.filter((panel) => panel.load === load)) {
        const element = document.querySelector(`#${id} > .staking-guide-body`);
        if (element) quietlySyncHtml(element, body());
    }
}

function loadStakeCheck() {
    stakeCheckLoad ||= import('./stake-check.js').then((module) => {
        stakeCheck = module;
        stakeCheckFailed = false;
    }).catch((error) => {
        console.warn('Stake check unavailable:', error);
        stakeCheckLoad = null;
        stakeCheckFailed = true;
    }).then(() => paintPanels(loadStakeCheck));
}

function loadStakeEarn() {
    stakeEarnLoad ||= import('./stake-earn.js').then((module) => {
        stakeEarn = module;
        stakeEarnFailed = false;
    }).catch((error) => {
        console.warn('Earnings comparison unavailable:', error);
        stakeEarnLoad = null;
        stakeEarnFailed = true;
    }).then(() => {
        paintPanels(loadStakeEarn);
        return stakeEarn?.loadStakeEarn();
    });
}

function renderPanelLoading(failed) {
    return `<p class="staking-check-status" role="status">${failed ? 'This did not load. Close it and open it again.' : 'Loading…'}</p>`;
}

function renderCheckBody(tool) {
    if (stakeCheck) return stakeCheck.renderStakeTool(tool);
    return renderPanelLoading(stakeCheckFailed);
}

const PANELS = [
    {
        id: 'staking-guide', view: 'guide',
        title: STAKING_GUIDE_COPY.title,
        summary: 'Delegating or staking, the risks, and how to start',
        body: renderGuideBody
    },
    {
        id: 'staking-check', view: 'rewards',
        title: 'Why am I not getting rewards?',
        summary: 'Paste an address, get one plain reason',
        body: () => renderCheckBody('rewards'), load: loadStakeCheck
    },
    {
        id: 'staking-unstake', view: 'unstake',
        title: 'Where is the XTZ I unstaked?',
        summary: 'When it unlocks, and what changing baker does',
        body: () => renderCheckBody('unstake'), load: loadStakeCheck
    },
    {
        id: 'staking-earn', view: 'earn',
        title: 'What would I earn?',
        summary: 'Compare what each baker would pay you',
        body: () => (stakeEarn ? stakeEarn.renderStakeEarn() : renderPanelLoading(stakeEarnFailed)), load: loadStakeEarn
    }
];

function wirePanels() {
    for (const { id, view, load } of PANELS) {
        const panel = document.getElementById(id);
        if (!panel || panel.dataset.stakingPanelWired) continue;
        panel.dataset.stakingPanelWired = '1';
        if (panel.open) load?.();
        panel.addEventListener('toggle', (event) => {
            if (event.target !== panel) return;
            if (panel.open) openPanels.add(id);
            else openPanels.delete(id);
            updatePanelRoute(view, panel.open);
            if (panel.open) load?.();
        });
        panel.addEventListener('submit', (event) => {
            event.preventDefault();
            if (event.target.matches('[data-staking-tool]')) stakeCheck?.submitStakeTool(event.target);
        });
        panel.addEventListener('input', (event) => {
            if (event.target.closest('[data-staking-earn]')) stakeEarn?.handleStakeEarnInput(event.target);
        });
        panel.addEventListener('click', (event) => {
            if (id === 'staking-earn') stakeEarn?.handleStakeEarnClick(event.target);
        });
    }
}

function formatAge(timestamp) {
    const time = new Date(timestamp).getTime();
    const diff = Date.now() - time;
    if (!Number.isFinite(diff) || diff < 0) return 'just now';
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    const months = Math.floor(days / 30);
    if (months < 24) return `${months}mo ago`;
    return `${Math.floor(days / 365)}y ago`;
}

function formatDateTime(timestamp) {
    if (!timestamp) return 'no qualifying receipt';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return 'time unavailable';
    return date.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: date.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'UTC',
        timeZoneName: 'short'
    });
}

function safeHotId(value, fallback = 'move') {
    return String(value || fallback).replace(/[^a-z0-9-]/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase() || fallback;
}

function dispatchLargeMoveHotSignal(row) {
    if (typeof window === 'undefined' || typeof window.CustomEvent !== 'function' || !isLargeMove(row)) return;
    const occurredAt = new Date(row?.timestamp || '').getTime();
    const age = Date.now() - occurredAt;
    if (!Number.isFinite(age) || age < 0 || age >= STAKING_HOT_SIGNAL_TTL_MS) return;
    const amountXtz = amountMutez(row) / 1e6;
    const action = row?.action === 'unstake' ? 'unstake' : 'stake';
    const actor = accountLabel(row?.staker || row?.sender);
    const target = row?.baker ? ` with ${accountLabel(row.baker)}` : '';
    window.dispatchEvent(new CustomEvent('hot-signal', {
        detail: {
            id: `staking-${action}-${safeHotId(row?.hash || row?.id)}`,
            category: 'staking',
            kind: 'event',
            visual: 'staking',
            spectacle: amountXtz >= 1_000_000 ? 'peacock' : amountXtz >= 250_000 ? 'headliner' : 'curious',
            score: amountXtz >= 1_000_000 ? 128 : amountXtz >= 250_000 ? 114 : 98,
            title: action === 'unstake' ? 'Large unstake' : 'Large stake',
            icon: action === 'unstake' ? '↘' : '↗',
            text: `${actor} ${action === 'unstake' ? 'unstaked' : 'staked'} ${formatCompactXtz(row.amount)}${target}.`,
            detail: `Applied ${action} · block ${formatCount(row?.level)}`,
            route: '/stake/',
            createdAt: occurredAt,
            ttlMs: STAKING_HOT_SIGNAL_TTL_MS
        }
    }));
}

function normalizeRichRow(row, fallbackAction = '') {
    const staker = row?.staker || row?.sender || null;
    return {
        id: Number(row?.id) || 0,
        level: Number(row?.level) || 0,
        timestamp: row?.timestamp || null,
        hash: row?.hash || '',
        action: row?.action || fallbackAction,
        amount: amountMutez(row),
        staker,
        baker: row?.baker || null,
        status: row?.status || 'applied'
    };
}

function normalizeCompactRow(row, action) {
    return {
        id: Number(row?.id) || 0,
        timestamp: row?.timestamp || null,
        amount: amountMutez(row),
        action
    };
}

// The list of past moves is long, so it is 'enrichment': the headline's reads go first.
function readStakingOperations(params, priority = 'normal') {
    return fetchWithDeadline(`${API_URLS.tzkt}/operations/staking?${params}`, {
        cache: 'no-store', __tezosSystemsSurface: '#staking-chamber-modal.active, #staking-entry-card', __tezosSystemsPriority: priority
    }, 20_000, async response => {
        if (!response.ok) throw new Error(`TzKT staking HTTP ${response.status}`);
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error('TzKT staking response was not an array');
        return rows;
    });
}

async function fetchStakingPage({ action, limit, cursor = null, afterId = 0, rich = false, staker = '', priority }) {
    const params = new URLSearchParams();
    params.set('action', action);
    params.set('status', 'applied');
    params.set('sort.desc', 'id');
    params.set('limit', String(limit));
    if (cursor) params.set('offset.cr', String(cursor));
    if (afterId) params.set('id.gt', String(afterId));
    if (staker) params.set('staker', staker);
    params.set('select', rich
        ? 'id,level,timestamp,hash,staker,sender,baker,action,amount,status'
        : 'id,timestamp,amount');
    return readStakingOperations(params, priority);
}

async function scanLatestLargeMove(action) {
    let cursor = null;
    while (true) {
        const rows = await fetchStakingPage({ action, limit: ENTRY_SCAN_LIMIT, cursor });
        const match = rows.find(isLargeMove);
        if (match) {
            const [hydrated] = await hydrateRows([normalizeCompactRow(match, action)]);
            return normalizeRichRow(hydrated, action);
        }
        if (rows.length < ENTRY_SCAN_LIMIT) return null;
        const next = Number(rows.at(-1)?.id) || 0;
        if (!next || next === cursor) return null;
        cursor = next;
    }
}

async function fetchLatestLargeMoves({ force = false } = {}) {
    if (!force && entryData && Date.now() - entryCheckedAt < ENTRY_REFRESH_MS) return entryData;
    if (entryPromise) return entryPromise;
    entryPromise = Promise.all([
        scanLatestLargeMove('stake'),
        scanLatestLargeMove('unstake')
    ]).then(([stake, unstake]) => {
        entryData = { stake, unstake };
        entryCheckedAt = Date.now();
        [stake, unstake].filter(Boolean).forEach((row) => richRowCache.set(row.id, row));
        [stake, unstake].filter(Boolean).forEach(dispatchLargeMoveHotSignal);
        return entryData;
    }).finally(() => {
        entryPromise = null;
    });
    return entryPromise;
}

function emitArchiveProgress(progress) {
    const status = document.getElementById('staking-archive-progress');
    if (!status) return;
    const mode = progress.incremental ? 'Checking new' : 'Scanning';
    status.textContent = `${mode} ${formatCount(progress.scanned)} applied ${pluralize(progress.scanned, 'operation')} · ${formatCount(progress.matches)} moves over 10K found`;
}

async function scanActionArchive(action, sharedProgress, afterId, isCurrent) {
    const rows = [];
    let cursor = null;
    let newestId = afterId;
    while (true) {
        if (isCurrent && !isCurrent()) return;
        const page = await fetchStakingPage({ action, limit: ARCHIVE_SCAN_LIMIT, cursor, afterId, priority: 'enrichment' });
        const normalized = page.map((row) => normalizeCompactRow(row, action));
        rows.push(...normalized.filter(isLargeMove));
        newestId = Math.max(newestId, ...normalized.map((row) => row.id));
        sharedProgress.scanned += normalized.length;
        sharedProgress.matches += normalized.filter(isLargeMove).length;
        if (!isCurrent) emitArchiveProgress(sharedProgress);
        if (page.length < ARCHIVE_SCAN_LIMIT) break;
        const next = Number(page.at(-1)?.id) || 0;
        if (!next || next === cursor) throw new Error(`TzKT ${action} cursor did not advance`);
        cursor = next;
    }
    return { rows, newestId };
}

function loadStoredArchive() {
    if (archiveCacheLoaded) return;
    archiveCacheLoaded = true;
    try {
        const stored = JSON.parse(localStorage.getItem(ARCHIVE_STORAGE_KEY) || 'null');
        if (stored?.version !== 2 || !Array.isArray(stored.rows)) return;
        const rows = stored.rows
            .map((row) => normalizeRichRow(row, row?.action))
            .filter((row) => row.id && isLargeMove(row));
        rows.forEach((row) => richRowCache.set(row.id, row));
        archiveRows = rows.sort((a, b) => b.id - a.id);
        archiveCheckedAt = Number(stored.checkedAt) || 0;
        archiveBoundaries = {
            stake: Number(stored.boundaries?.stake) || 0,
            unstake: Number(stored.boundaries?.unstake) || 0
        };
    } catch {
        localStorage.removeItem(ARCHIVE_STORAGE_KEY);
    }
}

function saveStoredArchive() {
    try {
        localStorage.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify({
            version: 2,
            checkedAt: archiveCheckedAt,
            boundaries: archiveBoundaries,
            rows: archiveRows || []
        }));
    } catch {
        // The in-memory archive remains usable when storage is unavailable.
    }
}

async function fetchLargeMoveArchive({ force = false, isCurrent } = {}) {
    loadStoredArchive();
    if (!force && archiveRows && Date.now() - archiveCheckedAt < MOVES_REFRESH_MS) return archiveRows;
    if (archivePromise && !isCurrent) return archivePromise;
    const hasStoredArchive = Array.isArray(archiveRows) && (archiveBoundaries.stake > 0 || archiveBoundaries.unstake > 0);
    const progress = { scanned: 0, matches: 0, incremental: hasStoredArchive };
    if (!isCurrent) emitArchiveProgress(progress);
    const request = Promise.all([
        scanActionArchive('stake', progress, hasStoredArchive ? archiveBoundaries.stake : 0, isCurrent),
        scanActionArchive('unstake', progress, hasStoredArchive ? archiveBoundaries.unstake : 0, isCurrent)
    ]).then(async ([stakes, unstakes]) => {
        if (isCurrent && !isCurrent()) return;
        const additions = await hydrateRows([...stakes.rows, ...unstakes.rows], isCurrent, 'enrichment');
        if (isCurrent && !isCurrent()) return;
        if (!archiveRows || additions.length) {
            const unique = new Map((archiveRows || []).map(row => [row.id, row]));
            for (const row of additions) unique.set(row.id, row);
            archiveRows = [...unique.values()].sort((a, b) => b.id - a.id);
        }
        archiveCheckedAt = Date.now();
        const advanced = stakes.newestId > archiveBoundaries.stake || unstakes.newestId > archiveBoundaries.unstake;
        archiveBoundaries = {
            stake: Math.max(archiveBoundaries.stake, stakes.newestId),
            unstake: Math.max(archiveBoundaries.unstake, unstakes.newestId)
        };
        if (advanced || !isCurrent) saveStoredArchive();
        return archiveRows;
    }).finally(() => {
        if (archivePromise === request) archivePromise = null;
    });
    if (!isCurrent) archivePromise = request;
    return request;
}

async function hydrateRows(rows, isCurrent, priority) {
    const missing = rows.filter((row) => row?.id && !richRowCache.has(row.id));
    for (let offset = 0; offset < missing.length; offset += TABLE_PAGE_SIZE) {
        if (isCurrent && !isCurrent()) return;
        const ids = missing.slice(offset, offset + TABLE_PAGE_SIZE).map((row) => row.id);
        if (!ids.length) continue;
        const params = new URLSearchParams();
        params.set('id.in', ids.join(','));
        params.set('select', 'id,level,timestamp,hash,staker,sender,baker,action,amount,status');
        const payload = await readStakingOperations(params, priority);
        payload.forEach((row) => {
            const normalized = normalizeRichRow(row);
            if (normalized.id) richRowCache.set(normalized.id, normalized);
        });
    }
    const unresolved = rows.filter((row) => row?.id && !richRowCache.has(row.id));
    if (unresolved.length) {
        throw new Error(`TzKT omitted ${unresolved.length} requested staking receipt${unresolved.length === 1 ? '' : 's'}`);
    }
    return rows.map((row) => richRowCache.get(row.id) || row);
}

function sevenDayRatioChange(rows, currentRatio, observedAt) {
    const points = (Array.isArray(rows) ? rows : [])
        .map((row) => ({ time: new Date(row?.timestamp).getTime(), value: Number(row?.staking_ratio) }))
        .filter((point) => Number.isFinite(point.time) && point.time < observedAt && Number.isFinite(point.value) && point.value > 0)
        .sort((a, b) => a.time - b.time);
    if (!points.length || !Number.isFinite(currentRatio)) return null;
    return { delta: currentRatio - points[0].value, from: points[0].time };
}

async function fetchOverview() {
    const cached = loadStats() || {};
    const cachedAt = loadStatsTimestamp();
    const [live, history, apy, issuance] = await Promise.all([
        fetchStakingRatio(),
        fetchHistoricalData('7d'),
        fetchStakingAPY(),
        fetchIssuance()
    ]);
    const liveRatio = Number.isFinite(live?.stakingRatio);
    const ratioCached = !liveRatio && Number.isFinite(cached.stakingRatio);
    const stakingRatio = liveRatio ? live.stakingRatio : ratioCached ? cached.stakingRatio : null;
    const statsTimestamp = ratioCached ? cachedAt : Date.parse(live?._quality?.observedAt || '');
    const change = sevenDayRatioChange(history, stakingRatio, statsTimestamp);
    const totalStaked = live?.totalStaked ?? cached.totalStaked ?? null;
    const totalStakers = live?.totalStakers ?? cached.totalStakers ?? null;
    return {
        ...live,
        stakingRatio,
        totalStaked,
        totalStakers,
        totalDelegated: live?.totalDelegated ?? cached?.totalDelegated ?? null,
        delegateAPY: apy?.delegateAPY ?? cached?.delegateAPY ?? null,
        stakeAPY: apy?.stakeAPY ?? cached?.stakeAPY ?? null,
        stakingAPYQuality: apy?._quality || null,
        currentIssuanceRate: issuance?.total ?? cached?.currentIssuanceRate ?? null,
        protocolIssuanceRate: issuance?.protocol ?? cached?.protocolIssuanceRate ?? null,
        lbIssuanceRate: issuance?.lb ?? cached?.lbIssuanceRate ?? null,
        lbSubsidyDisabled: issuance?.lbDisabled ?? cached?.lbSubsidyDisabled ?? null,
        issuanceQuality: issuance?._quality || null,
        ratioDelta7d: change?.delta ?? null,
        ratioFrom: change?.from,
        statsTimestamp,
        ratioCached,
        stakersCachedAt: live?.totalStakers == null && totalStakers != null ? cachedAt : null
    };
}

/** The room's answer. The rate and the two newest moves arrive separately, so each fills in when it lands. */
function headline(overview, latest, { delayed = false } = {}) {
    const waiting = !overview;
    const ratio = Number.isFinite(overview?.stakingRatio) ? formatRatio(overview.stakingRatio) : null;
    const delta = Number(overview?.ratioDelta7d);
    const change = !Number.isFinite(overview?.ratioDelta7d) ? ''
        : Math.abs(delta) < 0.005 ? 'The share has not moved in the last 7 days.'
            : `The share is ${delta > 0 ? 'up' : 'down'} ${Math.abs(delta).toFixed(2)} points in the last 7 days.`;
    const move = action => {
        const row = latest?.[action];
        if (row) return [`Latest big ${action}`, formatCompactXtz(row.amount), formatAge(row.timestamp)];
        return [`Latest big ${action}`, latest === null ? 'Unavailable' : waiting ? '000.0K ꜩ' : '…', ''];
    };
    const staked = overview?.totalStaked === null || overview?.totalStaked === undefined ? null : Number(overview.totalStaked) * 1e6;
    return {
        key: 'staking-chamber',
        state: waiting ? 'partial' : overview.ratioCached || delayed ? 'delayed' : 'observed',
        pending: waiting,
        sentence: waiting ? '00.00% of all tez is staked.' : ratio ? `${ratio} of all tez is staked.` : 'The staked share is unavailable.',
        note: waiting ? '' : overview.ratioCached ? `Saved reading from ${formatDateTime(overview.statsTimestamp)}.` : change,
        receipts: [
            ['Total staked', waiting ? '000.00M ꜩ' : formatCompactXtz(staked), waiting ? '0,000 stakers' : `${formatCount(overview.totalStakers)} stakers`],
            ['Staking pays, a year', waiting ? '0.00%' : formatRate(overview.stakeAPY), 'Before the baker’s fee'],
            move('stake'),
            move('unstake')
        ]
    };
}

function updateEntryRatio(stats, cachedAt = null) {
    const ratio = Number(stats?.stakingRatio);
    const value = document.getElementById('staking-entry-ratio');
    if (value && Number.isFinite(ratio) && ratio > 0) {
        value.textContent = formatRatio(ratio);
        const label = value.previousElementSibling;
        if (label) label.textContent = cachedAt ? `Cached · ${formatDateTime(cachedAt)}` : 'Network staked';
    }
}

function renderEntryMove(action, row) {
    if (!row) {
        return `
            <div class="staking-entry-move is-empty" data-staking-action="${action}">
                <span class="staking-entry-action">${action}</span>
                <strong>No qualifying move</strong>
                <small>Complete scan found no ${action} over 10K ꜩ</small>
            </div>
        `;
    }
    const actor = row.staker;
    const baker = row.baker;
    const actorName = accountLabel(actor);
    const bakerName = accountLabel(baker);
    const detail = actor?.address === baker?.address
        ? `${actorName} · own stake`
        : `${actorName} → ${bakerName}`;
    return `
        <button class="staking-entry-move" type="button" data-staking-action="${escapeHtml(action)}" data-staking-amount="${row.amount}" aria-label="Open ${escapeHtml(action)} by ${escapeHtml(actorName)} for ${escapeHtml(formatExactXtz(row.amount))}">
            <span class="staking-entry-action">${escapeHtml(action)}</span>
            <strong title="${escapeHtml(formatExactXtz(row.amount))}">${escapeHtml(formatCompactXtz(row.amount))}</strong>
            <small title="${escapeHtml(actor?.address || '')}">${escapeHtml(detail)} · ${escapeHtml(formatAge(row.timestamp))}</small>
        </button>
    `;
}

function renderEntryData(card, data) {
    const tape = card.querySelector('#staking-entry-tape');
    if (tape) quietlySyncHtml(tape, `${renderEntryMove('stake', data?.stake)}${renderEntryMove('unstake', data?.unstake)}`);
    card.dataset.updatedLabel = formatFreshnessStamp(entryCheckedAt, { source: 'TzKT' });
    card.setAttribute('aria-busy', 'false');
    setDataFreshnessState(card, entryCheckedAt, ENTRY_STALE_MS);
    window.syncChamberEntryFooters?.(document.getElementById('chambers-grid'));
}

function renderEntryError(card) {
    if (entryData) {
        renderEntryData(card, entryData);
        card.dataset.updatedLabel = `delayed · ${formatFreshnessStamp(entryCheckedAt, { source: 'TzKT' })}`;
        card.classList.add('chamber-data-stale');
        window.syncChamberEntryFooters?.(document.getElementById('chambers-grid'));
        return;
    }
    const tape = card.querySelector('#staking-entry-tape');
    settlePendingText(card.querySelector('.staking-entry-ratio'));
    if (tape) quietlySyncHtml(tape, '<div class="staking-entry-state">Large-move tape is temporarily unavailable.</div>');
    card.dataset.updatedLabel = 'TzKT delayed · tap to retry';
    card.setAttribute('aria-busy', 'false');
    card.classList.add('chamber-data-stale');
    window.syncChamberEntryFooters?.(document.getElementById('chambers-grid'));
}

async function refreshEntryCard({ force = false } = {}) {
    const card = document.getElementById('staking-entry-card');
    if (!card || document.visibilityState !== 'visible') return;
    card.setAttribute('aria-busy', 'true');
    try {
        const latest = await fetchLatestLargeMoves({ force });
        if (document.visibilityState === 'visible') renderEntryData(card, latest);
    } catch (error) {
        console.warn('Staking Chamber entry refresh failed', error);
        if (document.visibilityState === 'visible') renderEntryError(card);
    }
}

function ensureEntryCard() {
    const grid = document.getElementById('chambers-grid');
    if (!grid) return null;
    let card = document.getElementById('staking-entry-card');
    if (!card) {
        card = document.createElement('div');
        card.id = 'staking-entry-card';
        card.className = 'stat-card chamber-entry-card staking-entry-card chamber-entry-live';
        card.setAttribute('aria-busy', 'true');
        card.dataset.updatedLabel = 'Opening TzKT tape';
        card.innerHTML = `
            <button class="card-copy-link" type="button" data-copy-hash="#staking" aria-label="Copy Staking Chamber direct link" title="Copy Staking Chamber link">🔗</button>
            <div class="card-inner">
                <div class="card-front staking-entry-front">
                    <div class="staking-entry-head">
                        <div>
                            <h2 class="stat-label">Staking Chamber</h2>
                            <span class="staking-entry-threshold">&gt;10K ꜩ</span>
                        </div>
                        <div class="staking-entry-ratio"><span>Network staked</span><strong id="staking-entry-ratio">${pendingText('00.00%')}</strong></div>
                    </div>
                    <div class="staking-entry-tape" id="staking-entry-tape">
                        ${['stake', 'unstake'].map(action => `<div class="staking-entry-move" data-staking-action="${action}"><span class="staking-entry-action">${action}</span><strong>${pendingText('00.0K ꜩ')}</strong><small>${pendingText('tz1abc…defg → Baker · 0h ago')}</small></div>`).join('')}
                    </div>
                </div>
                <div class="card-back" aria-hidden="true">
                    <h2 class="stat-label">Staking Chamber</h2>
                    <div class="stat-value">&gt;10K ꜩ</div>
                    <p class="stat-description">Stakes and unstakes over 10,000 tez.</p>
                </div>
            </div>
        `;
        grid.appendChild(card);
    }

    wireChamberLauncher(card, {
        open: openStakingChamber,
        label: 'Open Staking Chamber',
        titleSelector: '.stat-label'
    });
    card.dataset.stakingWired = '1';
    return card;
}

function bindEntryStats() {
    if (entryStatsBound) return;
    entryStatsBound = true;
    window.addEventListener('stats-updated', (event) => {
        const stats = event?.detail?.stats || event?.detail;
        if (stats && typeof stats === 'object') updateEntryRatio(stats);
        if (!entryData && !entryPromise) refreshEntryCard();
    });
}

function startEntryRefresh() {
    if (stopEntryPolling) return;
    stopEntryPolling = startChamberPolling({
        intervalMs: ENTRY_REFRESH_MS,
        isOpen: () => !document.querySelector('#staking-chamber-modal.active'),
        refresh: () => refreshEntryCard({ force: true })
    });
}

function ensureOverlay() {
    let overlay = document.getElementById('staking-chamber-modal');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'staking-chamber-modal';
    overlay.className = 'modal-overlay chamber-overlay staking-chamber-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'staking-chamber-title');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `
        <div class="modal-content modal-large chamber-content staking-chamber-content">
            <button class="modal-close chamber-close" type="button" aria-label="Close Staking Chamber">&times;</button>
            <div class="chamber-body staking-chamber-body"></div>
        </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('.chamber-close')?.addEventListener('click', closeStakingChamber);
    overlay.addEventListener('click', (event) => {
        if (event.target === overlay) closeStakingChamber();
    });
    return overlay;
}

function stakingHeader({ chip = '', meta }) {
    return renderChamberHeader({
        room: 'staking',
        glyph: 'stk',
        title: 'Staking',
        titleId: 'staking-chamber-title',
        titleTag: 'h1',
        chips: chip ? renderChamberChip(chip, { tone: 'historical' }) : '',
        meta
    });
}

/** The visitor's four questions, folded; the one they came for sits on top. */
function toolRows(place, overview = overviewData) {
    const rows = renderPanels(place, overview);
    return rows ? `<div class="chamber-more-detail" data-quiet-key="staking-tools-${place}">${rows}</div>` : '';
}

function renderLoadingRoom() {
    const body = document.querySelector('#staking-chamber-modal .staking-chamber-body');
    if (!body) return;
    // Only the archive is pending. Readers can already inspect independently fetched moves.
    body.innerHTML = `
        ${stakingHeader({ meta: '<span id="staking-archive-progress">Reading every move over 10,000 ꜩ</span>' })}
        ${toolRows('first')}
        ${renderChamberVerdict(headline(null))}
        <div id="staking-mover-slot">${renderMoverTrailPanel()}</div>
        ${toolRows('rest')}
        <div id="staking-tape" class="staking-tape">${chamberFrame(tapePlan, { label: 'Building the complete stake and unstake tape' })}</div>
        ${renderNativeWayfinder()}
    `;
    body.dataset.chamberFramed = '';
    wireInternalRoomLinks(body);
    wirePanels();
}

let loadingLatest;

/** The answer needs one reading and one page of moves, not the complete list still being built. */
function patchLoadingHeadline() {
    const room = document.getElementById('staking-chamber-modal');
    if (room?.classList.contains('active') && !room.querySelector('#staking-archive-rows')) syncChamberVerdict(room, headline(overviewData, loadingLatest));
}

function patchLoadingOverview(overview) {
    patchLoadingHeadline();
    const guideBody = document.querySelector('#staking-guide > .staking-guide-body');
    if (guideBody) quietlySyncHtml(guideBody, renderGuideBody(overview));
}

function filteredArchiveRows() {
    const rows = Array.isArray(archiveRows) ? [...archiveRows] : [];
    const filtered = rows.filter((row) => {
        if (archiveAction !== 'all' && row.action !== archiveAction) return false;
        return matchesTextQuery(
            archiveQuery,
            row.id,
            row.hash,
            row.action,
            row.staker?.alias,
            row.staker?.address,
            row.baker?.alias,
            row.baker?.address
        );
    });
    if (archiveSort === 'oldest') filtered.sort((a, b) => a.id - b.id);
    else if (archiveSort === 'largest') filtered.sort((a, b) => b.amount - a.amount || b.id - a.id);
    else filtered.sort((a, b) => b.id - a.id);
    return filtered;
}

function exportArchiveCsv() {
    const rows = filteredArchiveRows();
    const header = [
        'operation_id',
        'level',
        'timestamp_utc',
        'action',
        'amount_xtz',
        'staker_address',
        'staker_alias',
        'baker_address',
        'baker_alias',
        'hash',
        'tzkt_url'
    ];
    const lines = rows.map((row) => [
        row.id,
        row.level,
        row.timestamp,
        row.action,
        row.amount / 1e6,
        row.staker?.address,
        row.staker?.alias,
        row.baker?.address,
        row.baker?.alias,
        row.hash,
        `https://tzkt.io/${row.hash}`
    ]);
    downloadFile(`tezos-staking-moves-over-10k-${new Date().toISOString().slice(0, 10)}.csv`,
        csvText([header, ...lines]), 'text/csv;charset=utf-8');
}

function renderOperationRow(row, { moverTrailRow = false } = {}) {
    const action = row.action === 'unstake' ? 'unstake' : 'stake';
    const address = row.staker?.address || '';
    const label = accountLabel(row.staker);
    const ownStake = address && address === row.baker?.address;
    const baker = row.baker?.address
        ? `<a href="#baker=${encodeURIComponent(row.baker.address)}" title="Open baker profile">${escapeHtml(accountLabel(row.baker))}</a>` : 'an unknown baker';
    return `
        <article class="staking-operation-row${moverTrailRow ? ' is-mover-trail' : ''}" data-quiet-key="${moverTrailRow ? 'trail' : 'move'}-${row.id}" data-staking-operation="${row.id}" data-staking-action="${action}">
            <div class="staking-operation-actor">
                ${address && !moverTrailRow ? `<button class="staking-mover-focus" type="button" data-staking-mover="${escapeHtml(address)}" data-staking-mover-label="${escapeHtml(label)}" title="Show every move by ${escapeHtml(address)}">${escapeHtml(label)}</button>` : `<span class="staking-account-name">${escapeHtml(address ? label : 'Unknown account')}</span>`}
                <small>${action === 'stake' ? 'Staked' : 'Unstaked'} ${ownStake ? 'own baker funds' : `${action === 'stake' ? 'with' : 'from'} ${baker}`}</small>
            </div>
            <strong class="staking-operation-amount" title="${escapeHtml(formatExactXtz(row.amount))}">${action === 'stake' ? '+' : '−'}${escapeHtml(formatCompactXtz(row.amount))}</strong>
            <time class="staking-operation-time" datetime="${escapeHtml(row.timestamp)}" title="${escapeHtml(formatDateTime(row.timestamp))}">${escapeHtml(formatAge(row.timestamp))}</time>
            <a class="staking-operation-receipt" href="https://tzkt.io/${encodeURIComponent(row.hash)}" target="_blank" rel="noopener" aria-label="Open staking operation receipt on TzKT">↗</a>
        </article>
    `;
}

function renderArchiveState(message, className = '') {
    return `<div class="staking-archive-state ${className}" role="status">${className === 'is-loading' ? loadingRows(message) : escapeHtml(message)}</div>`;
}

// The archive commits only after every new receipt hydrates. Use those same
// rich rows for filtering and polling so no refresh flashes a loading panel.
function archiveTable() {
    const filtered = filteredArchiveRows();
    const visible = filtered.slice(0, archiveViewCount);
    const remaining = filtered.length - visible.length;
    return {
        html: visible.length
            ? visible.map(row => renderOperationRow(row)).join('')
            : renderArchiveState(`No ${archiveAction === 'all' ? '' : `${archiveAction} `}moves match this view.`),
        count: `${formatCount(visible.length)} of ${formatCount(filtered.length)} ${pluralize(filtered.length, 'move')}`,
        remaining,
        more: `Show ${formatCount(Math.min(TABLE_PAGE_SIZE, remaining))} more`
    };
}

function updateArchiveTable({ reset = false } = {}) {
    const container = document.getElementById('staking-archive-rows');
    if (!container || !archiveRows) return;
    if (reset) archiveViewCount = FIRST_ROWS;
    const table = archiveTable();
    quietlySyncHtml(container, table.html);
    document.getElementById('staking-archive-count').textContent = table.count;
    const more = document.getElementById('staking-load-more');
    more.hidden = !table.remaining;
    more.textContent = table.more;
    wireInternalRoomLinks(container);
}

function renderOtherRooms() {
    return siteMapJourneyLinks('staking-chamber', { limit: 4 })
        .map((entry) => `
            <li class="site-wayfinder-item">
                <a class="site-wayfinder-link" href="${escapeHtml(siteMapRoute(entry))}" data-site-wayfinder-entry="${escapeHtml(entry.id)}" data-site-journey data-journey-from="staking-chamber" data-journey-from-entry="staking-chamber" data-journey-to="${escapeHtml(entry.id)}" data-journey-surface="native-wayfinder" data-journey-reason="${escapeHtml(entry.journeyReason || 'related-destination')}">
                    <span class="site-wayfinder-link-title">${escapeHtml(entry.title)}</span>
                    <span class="site-wayfinder-link-detail">${escapeHtml(entry.detail || entry.group || 'Open on Tezos Systems')}</span>
                </a>
            </li>
        `)
        .join('');
}

function renderNativeWayfinder() {
    return `
        <nav class="site-wayfinder chamber-anim-fade" data-site-wayfinder-native data-staking-wayfinder aria-labelledby="staking-wayfinder-label">
            <div class="site-wayfinder-head">
                <span class="site-wayfinder-label" id="staking-wayfinder-label">Continue exploring</span>
            </div>
            <ul class="site-wayfinder-links">${renderOtherRooms()}</ul>
            <div class="site-wayfinder-actions" aria-label="More Tezos Systems destinations">
                <a class="site-wayfinder-action" href="/#site-map">View site map</a>
                <a class="site-wayfinder-action" href="/#search">Search Tezos Systems</a>
            </div>
        </nav>
    `;
}

function renderMoverTrailPanel() {
    if (!moverTrail) return '';
    if (moverTrail.loading) {
        return `
            <section class="staking-mover-panel" id="staking-mover-panel" aria-busy="true">
                <div class="staking-panel-head"><div><h2>${escapeHtml(moverTrail.label)}</h2></div><button type="button" data-staking-close-mover>Close</button></div>
                ${renderArchiveState('Reading every stake and unstake from this account…', 'is-loading')}
            </section>
        `;
    }
    if (moverTrail.error) {
        return `
            <section class="staking-mover-panel" id="staking-mover-panel">
                <div class="staking-panel-head"><div><h2>${escapeHtml(moverTrail.label)}</h2></div><button type="button" data-staking-close-mover>Close</button></div>
                ${renderArchiveState('This account’s moves could not be read just now.', 'is-error')}
                <button class="staking-retry-inline" type="button" data-staking-retry-mover>Try again</button>
            </section>
        `;
    }
    const rows = moverTrail.rows || [];
    const totalStake = rows.filter((row) => row.action === 'stake').reduce((sum, row) => sum + row.amount, 0);
    const totalUnstake = rows.filter((row) => row.action === 'unstake').reduce((sum, row) => sum + row.amount, 0);
    const visible = rows.slice(0, moverTrail.viewCount || TABLE_PAGE_SIZE);
    return `
        <section class="staking-mover-panel" id="staking-mover-panel">
            <div class="staking-panel-head">
                <div><h2>${escapeHtml(moverTrail.label)}</h2><small title="${escapeHtml(moverTrail.address)}">${moverTrail.delayed ? 'Not updated just now · ' : ''}${escapeHtml(moverTrail.address)}</small></div>
                <button type="button" data-staking-close-mover>Close</button>
            </div>
            <div class="staking-mover-summary">
                <div><span>Moves</span><strong>${formatCount(rows.length)}</strong></div>
                <div><span>Staked</span><strong>${escapeHtml(formatCompactXtz(totalStake))}</strong></div>
                <div><span>Unstaked</span><strong>${escapeHtml(formatCompactXtz(totalUnstake))}</strong></div>
                <a href="#ledger-flow=${encodeURIComponent(moverTrail.address)}">Where its tez goes →</a>
            </div>
            <div class="staking-mover-rows">${visible.map((row) => renderOperationRow(row, { moverTrailRow: true })).join('') || renderArchiveState('This account has not staked or unstaked.')}</div>
            ${rows.length > visible.length ? `<p class="staking-panel-note">Showing the newest ${formatCount(visible.length)} of ${formatCount(rows.length)} moves.</p>` : ''}
        </section>
    `;
}

function latestFromArchive() {
    return {
        stake: archiveRows.find(row => row.action === 'stake'),
        unstake: archiveRows.find(row => row.action === 'unstake')
    };
}

function renderRoom() {
    const body = document.querySelector('#staking-chamber-modal .staking-chamber-body');
    if (!body || !archiveRows || !overviewData) return;
    const quiet = Boolean(body.querySelector('#staking-archive-rows'));
    body.setAttribute('aria-busy', 'false');
    const latest = latestFromArchive();
    const content = body.closest('.staking-chamber-content');
    const top = content.getBoundingClientRect().top;
    // Compensate for new rows only when reading below the insertion point.
    const anchor = quiet && content.scrollTop > 0 && [...body.querySelectorAll(':scope > *, .staking-tape > *, .staking-operation-row, .staking-archive-foot, .staking-archive-controls, .staking-mover-summary, .chamber-more-detail > *')]
        .filter(node => !node.matches('.staking-tape, .staking-archive-panel, #staking-mover-slot'))
        .find(node => node.getBoundingClientRect().bottom > top);
    const anchorTop = anchor && anchor.getBoundingClientRect().top;
    if (!quiet) archiveViewCount = FIRST_ROWS;
    const table = archiveTable();
    const delayed = movesDelayed || overviewDelayed;
    quietlySyncHtml(body, `
        ${stakingHeader({ chip: movesDelayed ? 'Moves delayed' : overviewDelayed ? 'Rates delayed' : '', meta: `Checked ${escapeHtml(formatAge(archiveCheckedAt))}` })}
        ${toolRows('first')}
        ${renderChamberVerdict(headline(overviewData, latest, { delayed }))}
        <div id="staking-mover-slot">${renderMoverTrailPanel()}</div>
        ${toolRows('rest')}

        <div id="staking-tape" class="staking-tape">
        <section class="staking-archive-panel" aria-labelledby="staking-archive-title">
            <div class="staking-panel-head">
                <div>
                    <h2 id="staking-archive-title" tabindex="-1">Big moves</h2>
                    <small>Every stake and unstake over 10,000 ꜩ</small>
                </div>
            </div>
            <div class="staking-archive-controls">
                <div class="staking-action-filter" role="group" aria-label="Filter staking operations">
                    <button type="button" data-staking-filter="all" aria-pressed="${archiveAction === 'all'}">All</button>
                    <button type="button" data-staking-filter="stake" aria-pressed="${archiveAction === 'stake'}">Staked</button>
                    <button type="button" data-staking-filter="unstake" aria-pressed="${archiveAction === 'unstake'}">Unstaked</button>
                </div>
                <input type="search" id="staking-archive-search" aria-label="Find a move" value="${escapeHtml(archiveQuery)}" placeholder="Name, address or hash" autocomplete="off">
                <select id="staking-archive-sort" aria-label="Sort moves">
                    <option value="newest"${archiveSort === 'newest' ? ' selected' : ''}>Newest</option>
                    <option value="oldest"${archiveSort === 'oldest' ? ' selected' : ''}>Oldest</option>
                    <option value="largest"${archiveSort === 'largest' ? ' selected' : ''}>Largest</option>
                </select>
            </div>
            <div class="staking-archive-rows" id="staking-archive-rows" aria-live="polite">${table.html}</div>
            <div class="staking-archive-foot">
                <button type="button" id="staking-load-more"${table.remaining ? '' : ' hidden'}>${table.more}</button>
                <span id="staking-archive-count">${escapeHtml(table.count)}</span>
                <button type="button" id="staking-export-csv">Export CSV</button>
            </div>
        </section>
        </div>

        <div class="chamber-more-detail" data-quiet-key="staking-detail">
            ${renderChamberDisclosure('staking-method', 'What counts as a big move', `<p>Only stake and unstake operations people sent themselves, strictly over 10,000 ꜩ. Rewards, slashes, automatic baker staking and finalized unstakes are left out. These moves are not every holder’s, and staking does not change who owns the tez.</p><p>The list starts on ${escapeHtml(formatDateTime(archiveRows.at(-1)?.timestamp))} and holds ${formatCount(archiveRows.length)} moves, read from the <a href="https://api.tzkt.io/" target="_blank" rel="noopener">TzKT API ↗</a>. The staked share is own and external stake divided by supply.</p>`)}
            <button type="button" class="chamber-more" id="staking-ratio-history">Staked share over time</button>
        </div>

        ${renderNativeWayfinder()}
    `);
    if (anchor?.isConnected) {
        const shift = anchor.getBoundingClientRect().top - anchorTop;
        if (Math.abs(shift) >= 0.5) content.scrollTop += shift;
    }
    if (quiet) wireInternalRoomLinks(body);
    else wireRoomInteractions();
}

function renderRoomError(error, latest) {
    const body = document.querySelector('#staking-chamber-modal .staking-chamber-body');
    if (!body) return;
    body.setAttribute('aria-busy', 'false');
    quietlySyncHtml(body, `
        ${stakingHeader({ chip: 'Moves unavailable' })}
        ${toolRows('first')}
        ${renderChamberVerdict(headline(overviewData || {}, latest))}
        <div id="staking-mover-slot">${renderMoverTrailPanel()}</div>
        ${toolRows('rest')}
        <div class="staking-room-error" role="alert">
            <h2>The list of big moves did not load</h2>
            <p>TzKT did not finish the read. Everything above still works.</p>
            <button type="button" id="staking-room-retry">Try again</button>
        </div>
        ${renderNativeWayfinder()}
    `);
    wireInternalRoomLinks(body);
    document.getElementById('staking-room-retry')?.addEventListener('click', () => loadRoom({ force: true }));
    wirePanels();
}

function wireInternalRoomLinks(root = document) {
    root.querySelectorAll?.('a[href^="#ledger-flow="], a[href^="#baker="]').forEach((link) => {
        if (link.dataset.stakingRouteWired) return;
        link.dataset.stakingRouteWired = '1';
        link.addEventListener('click', () => closeStakingChamber());
    });
    root.querySelectorAll?.('[data-staking-mover]').forEach((button) => {
        if (button.dataset.stakingMoverWired) return;
        button.dataset.stakingMoverWired = '1';
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            moverTrailReturnFocus = button;
            loadMoverTrail(button.dataset.stakingMover, button.dataset.stakingMoverLabel);
        });
    });
}

// Assigned, not added: the button survives from the pending room into the finished one.
function wireRatioHistory() {
    const button = document.getElementById('staking-ratio-history');
    if (button) button.onclick = () => openCardHistoryModal('staking-ratio', 'all');
}

function wireRoomInteractions() {
    wirePanels();
    wireRatioHistory();
    document.querySelectorAll('[data-staking-filter]').forEach((button) => {
        button.addEventListener('click', () => {
            archiveAction = button.dataset.stakingFilter || 'all';
            document.querySelectorAll('[data-staking-filter]').forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
            updateArchiveTable({ reset: true });
        });
    });
    document.getElementById('staking-archive-sort')?.addEventListener('change', (event) => {
        archiveSort = event.target.value || 'newest';
        updateArchiveTable({ reset: true });
    });
    document.getElementById('staking-archive-search')?.addEventListener('input', (event) => {
        archiveQuery = event.target.value || '';
        updateArchiveTable({ reset: true });
    });
    document.getElementById('staking-export-csv')?.addEventListener('click', exportArchiveCsv);
    document.getElementById('staking-load-more')?.addEventListener('click', () => {
        archiveViewCount += TABLE_PAGE_SIZE;
        updateArchiveTable();
    });
    wireInternalRoomLinks(document.getElementById('staking-chamber-modal'));
    wireMoverTrailControls();
}

function wireMoverTrailControls() {
    document.querySelector('[data-staking-close-mover]')?.addEventListener('click', () => {
        moverTrailRequest++;
        const returnFocus = moverTrailReturnFocus;
        moverTrail = null;
        const slot = document.getElementById('staking-mover-slot');
        if (slot) slot.innerHTML = '';
        if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
        else document.getElementById('staking-archive-title')?.focus({ preventScroll: true });
        moverTrailReturnFocus = null;
    });
    document.querySelector('[data-staking-retry-mover]')?.addEventListener('click', () => {
        if (moverTrail?.address) loadMoverTrail(moverTrail.address, moverTrail.label, { force: true });
    });
}

async function fetchMoverTrail(address, { force = false, isCurrent } = {}) {
    const previous = force ? [] : moverTrailCache.get(address) || [];
    async function scanMoverAction(action) {
        const rows = [];
        let cursor = null;
        const afterId = previous.find(row => row.action === action)?.id || 0;
        while (true) {
            if (isCurrent && !isCurrent()) return;
            const page = await fetchStakingPage({
                action,
                limit: ARCHIVE_SCAN_LIMIT,
                cursor,
                afterId,
                rich: true,
                staker: address
            });
            rows.push(...page);
            if (page.length < ARCHIVE_SCAN_LIMIT) return rows;
            const next = Number(page.at(-1)?.id) || 0;
            if (!next || next === cursor) throw new Error(`TzKT ${action} mover cursor did not advance`);
            cursor = next;
        }
    }
    const [stakes, unstakes] = await Promise.all([
        scanMoverAction('stake'),
        scanMoverAction('unstake')
    ]);
    if (isCurrent && !isCurrent()) return;
    const unique = new Map(previous.map(row => [row.id, row]));
    [...stakes, ...unstakes].forEach((row) => {
        const normalized = normalizeRichRow(row);
        if (normalized.id && !unique.has(normalized.id)) unique.set(normalized.id, normalized);
    });
    const rows = [...unique.values()].sort((a, b) => b.id - a.id);
    moverTrailCache.set(address, rows);
    return rows;
}

async function loadMoverTrail(address, label, { force = false } = {}) {
    if (!address) return;
    const request = ++moverTrailRequest;
    moverTrail = { address, label: label || compactAddress(address), loading: true };
    const slot = document.getElementById('staking-mover-slot');
    if (slot) slot.innerHTML = renderMoverTrailPanel();
    wireMoverTrailControls();
    slot?.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
    try {
        const rows = await fetchMoverTrail(address, { force });
        if (request !== moverTrailRequest) return;
        moverTrail = { address, label: label || compactAddress(address), rows };
    } catch (error) {
        console.warn('Staking mover trail failed', error);
        if (request !== moverTrailRequest) return;
        moverTrail = { address, label: label || compactAddress(address), error: true };
    }
    const current = document.getElementById('staking-mover-slot');
    if (current) current.innerHTML = renderMoverTrailPanel();
    wireInternalRoomLinks(current);
    wireMoverTrailControls();
}

async function loadRoom({ force = false } = {}) {
    stopRoomPolling?.();
    const request = ++roomRequest;
    const active = () => request === roomRequest && document.getElementById('staking-chamber-modal')?.classList.contains('active');
    firstPanel = requestedPanel();
    movesDelayed = false;
    overviewDelayed = false;
    overviewData = null;
    loadingLatest = undefined;
    renderLoadingRoom();
    // Resolve the two latest receipts independently of the complete historical scan.
    const latestPromise = fetchLatestLargeMoves({ force }).then(latest => {
        if (active()) {
            loadingLatest = latest;
            patchLoadingHeadline();
        }
        return latest;
    }).catch(() => null); // The two cards keep waiting: the full scan fills them too.
    const overviewPromise = fetchOverview().then(overview => {
        if (active()) {
            overviewData = overview;
            patchLoadingOverview(overview);
        }
    });
    try {
        const [archive, latest] = await Promise.all([fetchLargeMoveArchive({ force }), latestPromise, overviewPromise]);
        if (!active()) return;
        archiveRows = archive;
        const merged = new Map(archiveRows.map((row) => [row.id, row]));
        [latest?.stake, latest?.unstake].filter((row) => row?.id && isLargeMove(row)).forEach((row) => {
            richRowCache.set(row.id, row);
            merged.set(row.id, normalizeRichRow(row, row.action));
        });
        archiveRows = [...merged.values()].sort((a, b) => b.id - a.id);
        renderRoom();
    } catch (error) {
        console.error('Staking Chamber load failed', error);
        const [latest] = await Promise.all([latestPromise, overviewPromise.catch(() => null)]);
        if (active()) renderRoomError(error, latest);
    }
    if (!active()) return;
    const stopMoves = startChamberPolling({ intervalMs: MOVES_REFRESH_MS, isOpen: active, refresh: refreshMoves });
    const stopOverview = startChamberPolling({ intervalMs: OVERVIEW_REFRESH_MS, isOpen: active, refresh: refreshOverview });
    stopRoomPolling = () => { stopMoves(); stopOverview(); };
}

async function refreshMoves({ isCurrent }) {
    const trail = moverTrail?.loading ? null : moverTrail;
    const currentTrail = () => isCurrent() && moverTrail === trail;
    const before = archiveRows?.length || 0;
    const [archive, detail] = await Promise.allSettled([
        fetchLargeMoveArchive({ force: true, isCurrent }),
        trail && fetchMoverTrail(trail.address, { isCurrent: currentTrail })
    ]);
    if (!isCurrent()) return;
    movesDelayed = archive.status === 'rejected';
    if (trail && currentTrail()) {
        trail.delayed = detail.status === 'rejected';
        if (!trail.delayed) {
            if (trail.rows) trail.viewCount = (trail.viewCount || TABLE_PAGE_SIZE) + detail.value.length - trail.rows.length;
            trail.rows = detail.value;
            trail.error = false;
        }
    }
    // Keep every already displayed row mounted when new receipts prepend.
    if (!movesDelayed) {
        archiveViewCount += Math.max(0, archiveRows.length - before);
        const card = document.getElementById('staking-entry-card');
        if (card) {
            entryCheckedAt = archiveCheckedAt;
            const previous = entryData;
            entryData = latestFromArchive();
            for (const action of ['stake', 'unstake']) {
                if (entryData[action] && previous?.[action]?.id !== entryData[action].id) dispatchLargeMoveHotSignal(entryData[action]);
            }
            renderEntryData(card, entryData);
        }
    }
    renderRoom();
}

async function refreshOverview({ isCurrent }) {
    const next = await fetchOverview().catch(() => null);
    if (!isCurrent()) return;
    // API fallbacks may resolve successfully with unavailable or cached fields.
    overviewDelayed = !next;
    if (next) {
        // A late rate provider must not freeze independently observed totals.
        const retain = keys => {
            overviewDelayed = true;
            if (overviewData) for (const key of keys) next[key] = overviewData[key];
        };
        if (next.ratioCached || !Number.isFinite(next.stakingRatio)) {
            retain(['stakingRatio', 'statsTimestamp', 'ratioCached', 'totalStaked', 'totalStakers', 'stakersCachedAt', 'totalDelegated', 'ratioDelta7d', 'ratioFrom']);
        } else {
            if (overviewData?.ratioDelta7d != null && next.ratioDelta7d == null) retain(['ratioDelta7d', 'ratioFrom']);
            if (overviewData?.totalStakers != null && (next.totalStakers == null || next.stakersCachedAt)) {
                retain(['totalStakers']);
                next.stakersCachedAt = overviewData.stakersCachedAt || overviewData.statsTimestamp;
            }
            if (overviewData?.totalDelegated != null && next.totalDelegated == null) retain(['totalDelegated']);
        }
        if (next.stakingAPYQuality?.status !== 'live') retain(['stakeAPY', 'delegateAPY', 'stakingAPYQuality']);
        if (next.issuanceQuality?.status !== 'live') retain(['currentIssuanceRate', 'protocolIssuanceRate', 'lbIssuanceRate', 'lbSubsidyDisabled', 'issuanceQuality']);
        overviewData = next;
        updateEntryRatio(next, next.ratioCached ? next.statsTimestamp : null);
    }
    if (archiveRows) renderRoom();
    else if (overviewData) patchLoadingOverview(overviewData);
}

export async function openStakingChamber({ isCurrent = () => true } = {}) {
    if (!isCurrent()) return;
    await ensureStakingStyles();
    if (!isCurrent()) return;
    const requested = requestedPanel();
    if (requested) openPanels.add(requested.id);
    const overlay = ensureOverlay();
    overlay.classList.add('active');
    activateChamberDialog(overlay, {
        close: closeStakingChamber,
        dialogSelector: '.staking-chamber-content',
        titleId: 'staking-chamber-title',
        restoreFocusSelector: '#staking-entry-card'
    });
    pageScroll.lock();
    const content = overlay.querySelector('.staking-chamber-content');
    if (content) content.scrollTop = 0;
    await loadRoom();
}

export function closeStakingChamber() {
    const overlay = document.getElementById('staking-chamber-modal');
    if (!requestChamberClose(overlay)) return;
    if (!overlay?.classList.contains('active')) return;
    stopRoomPolling?.();
    roomRequest++;
    overlay.classList.remove('active');
    deactivateChamberDialog(overlay);
    moverTrailRequest += 1;
    moverTrail = null;
    pageScroll.unlock();
}

export function initStakingChamber() {
    ensureStakingStyles().catch((error) => console.warn('Staking Chamber styles unavailable', error));
    const card = ensureEntryCard();
    if (!card) return;
    bindEntryStats();
    startEntryRefresh();
    updateEntryRatio(loadStats(), loadStatsTimestamp());
    // Headline stats may have arrived before this lazy launcher subscribed.
    // Reuse the shared cached/coalesced source without delaying the move tape.
    fetchStakingRatio().then(updateEntryRatio)
        .catch((error) => console.warn('Staking Chamber entry ratio unavailable', error));
    window.openStakingChamber = openStakingChamber;
    window.closeStakingChamber = closeStakingChamber;
    const queue = () => refreshEntryCard();
    if ('requestIdleCallback' in window) window.requestIdleCallback(queue, { timeout: 5000 });
    else window.setTimeout(queue, 2500);
}

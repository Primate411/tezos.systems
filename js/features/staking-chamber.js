import { loadingRows, pendingText, settlePendingText } from '../ui/text-loading.js';
import { chamberFrame } from '../ui/chamber-frame.js';
import tapePlan from '../ui/chamber-plans/stake.mjs';
import { quietlySyncHtml, quietlySyncElement } from '../core/quiet-refresh.js';
import { startChamberPolling } from '../core/chamber-polling.js';
import { renderChamberVerdict, syncChamberVerdict } from '../ui/chamber-reading.js';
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
let recentCounts = null;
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

function formatSignedXtz(mutez) {
    const value = Number(mutez) || 0;
    return `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatCompactXtz(Math.abs(value))}`;
}

function formatCount(value) {
    if (value === null || value === undefined || value === '') return '—';
    return Number(value || 0).toLocaleString('en-US');
}

function formatRatio(value, digits = 2) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? `${number.toFixed(digits)}%` : '—';
}

function formatRatioDelta(value) {
    if (value === null || value === undefined || value === '') return '—';
    const number = Number(value);
    if (!Number.isFinite(number)) return '—';
    return `${number > 0 ? '+' : ''}${number.toFixed(2)}pp`;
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

function renderPanel({ id, kicker, title, summary, action, body }, overview) {
    const open = openPanels.has(id);
    return `
        <details class="staking-guide-panel chamber-anim-fade" id="${id}" data-chamber-disclosure data-quiet-key="${id}"${open ? ' open' : ''}>
            <summary>
                <span class="staking-guide-summary-copy">
                    <span>${escapeHtml(kicker)}</span>
                    <strong>${escapeHtml(title)}</strong>
                    <small>${escapeHtml(summary)}</small>
                </span>
                <span class="staking-guide-summary-action" data-staking-panel-action>${open ? 'Close' : 'Open'} ${action}</span>
            </summary>
            <div class="staking-guide-body">${body(overview)}</div>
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
        id: 'staking-guide', view: 'guide', action: 'guide',
        kicker: STAKING_GUIDE_COPY.kicker, title: STAKING_GUIDE_COPY.title,
        summary: 'Role differences, live rate context, risks, and a careful start path',
        body: renderGuideBody
    },
    {
        id: 'staking-check', view: 'rewards', action: 'check',
        kicker: 'Check an address', title: 'Why am I not getting rewards?',
        summary: 'Paste an address and get one plain reason, read from the chain',
        body: () => renderCheckBody('rewards'), load: loadStakeCheck
    },
    {
        id: 'staking-unstake', view: 'unstake', action: 'timeline',
        kicker: 'Unstake timeline', title: 'Where is the XTZ I unstaked?',
        summary: 'Requested, frozen, ready, finalized, and what changing baker would do',
        body: () => renderCheckBody('unstake'), load: loadStakeCheck
    },
    {
        id: 'staking-earn', view: 'earn', action: 'comparison',
        kicker: 'Compare bakers', title: 'What would I earn?',
        summary: 'Staked or delegated, with each baker, and how each staking edge changed',
        body: () => (stakeEarn ? stakeEarn.renderStakeEarn() : renderPanelLoading(stakeEarnFailed)), load: loadStakeEarn
    }
];

function wirePanels() {
    for (const { id, view, action, load } of PANELS) {
        const panel = document.getElementById(id);
        if (!panel || panel.dataset.stakingPanelWired) continue;
        panel.dataset.stakingPanelWired = '1';
        if (panel.open) load?.();
        panel.addEventListener('toggle', (event) => {
            if (event.target !== panel) return;
            if (panel.open) openPanels.add(id);
            else openPanels.delete(id);
            const label = panel.querySelector('[data-staking-panel-action]');
            if (label) label.textContent = `${panel.open ? 'Close' : 'Open'} ${action}`;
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

function readStakingOperations(params) {
    return fetchWithDeadline(`${API_URLS.tzkt}/operations/staking?${params}`, {
        cache: 'no-store', __tezosSystemsSurface: '#staking-chamber-modal.active, #staking-entry-card'
    }, 20_000, async response => {
        if (!response.ok) throw new Error(`TzKT staking HTTP ${response.status}`);
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error('TzKT staking response was not an array');
        return rows;
    });
}

async function fetchStakingPage({ action, limit, cursor = null, afterId = 0, rich = false, staker = '' }) {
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
    return readStakingOperations(params);
}

/** Large moves since yesterday, or null when this newest page does not reach back that far. */
function countRecentLargeMoves(rows) {
    const cutoff = Date.now() - DAY_MS;
    const time = row => new Date(row?.timestamp).getTime();
    if (rows.length >= ENTRY_SCAN_LIMIT && !(time(rows.at(-1)) < cutoff)) return null;
    return rows.filter(row => time(row) >= cutoff && isLargeMove(row)).length;
}

async function scanLatestLargeMove(action, recent) {
    let cursor = null;
    while (true) {
        const rows = await fetchStakingPage({ action, limit: ENTRY_SCAN_LIMIT, cursor });
        if (!cursor) {
            recent[action] = countRecentLargeMoves(rows);
            if (Number.isFinite(recent.stake) && Number.isFinite(recent.unstake)) {
                recentCounts = { ...recent, checkedAt: Date.now() };
                patchLoadingHeadline();
            }
        }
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
    const recent = {};
    entryPromise = Promise.all([
        scanLatestLargeMove('stake', recent),
        scanLatestLargeMove('unstake', recent)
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
        const page = await fetchStakingPage({ action, limit: ARCHIVE_SCAN_LIMIT, cursor, afterId });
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
        const additions = await hydrateRows([...stakes.rows, ...unstakes.rows], isCurrent);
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

async function hydrateRows(rows, isCurrent) {
    const missing = rows.filter((row) => row?.id && !richRowCache.has(row.id));
    for (let offset = 0; offset < missing.length; offset += TABLE_PAGE_SIZE) {
        if (isCurrent && !isCurrent()) return;
        const ids = missing.slice(offset, offset + TABLE_PAGE_SIZE).map((row) => row.id);
        if (!ids.length) continue;
        const params = new URLSearchParams();
        params.set('id.in', ids.join(','));
        params.set('select', 'id,level,timestamp,hash,staker,sender,baker,action,amount,status');
        const payload = await readStakingOperations(params);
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

function ratioCard(overview, loading = false) {
    const pending = loading && !overview;
    const title = overview?.ratioCached ? 'Cached staked ratio' : 'Staked ratio';
    const when = overview?.statsTimestamp ? formatDateTime(overview.statsTimestamp) : 'time unavailable';
    const detail = pending ? 'Observed Jan 01, 00:00 AM UTC · own + external stake / supply' : !Number.isFinite(overview?.stakingRatio)
        ? 'Ratio unavailable' : `${overview.ratioCached ? 'Cached' : 'Observed'} ${when} · own + external stake / supply`;
    return `<div class="staking-overview-card is-primary" id="staking-ratio-card">
        <span>${title}</span>
        <strong${loading ? ' id="staking-loading-ratio"' : ''}>${pending ? '<span data-text-pending="true" aria-hidden="true">00.00%</span>' : escapeHtml(formatRatio(overview?.stakingRatio))}</strong>
        <small>${pending ? `<span data-text-pending="true" aria-hidden="true">${escapeHtml(detail)}</span>` : escapeHtml(detail)}</small>
    </div>`;
}

const VERDICT_NOTE = 'Large explicit moves show gross activity, not total inflows from all holders or a change in ownership.';

function overviewCards(overview, loading = false) {
    const pending = loading && !overview;
    const waiting = text => `<span data-text-pending="true" aria-hidden="true">${text}</span>`;
    return `${ratioCard(overview, loading)}
            <div class="staking-overview-card">
                <span>Total staked</span>
                <strong>${pending ? waiting('000.00M ꜩ') : escapeHtml(formatCompactXtz(overview.totalStaked === null || overview.totalStaked === undefined ? null : Number(overview.totalStaked) * 1e6))}</strong>
                <small>${pending ? waiting('0,000 stakers') : `${formatCount(overview.totalStakers)} stakers${overview.stakersCachedAt ? ` · cached ${escapeHtml(formatDateTime(overview.stakersCachedAt))}` : ''}`}</small>
            </div>
            <div class="staking-overview-card">
                <span>Ratio change · 7d window</span>
                <strong class="${pending || overview.ratioDelta7d === null || overview.ratioDelta7d === undefined ? '' : Number(overview.ratioDelta7d) >= 0 ? 'is-positive' : 'is-negative'}">${pending ? waiting('+0.00 pp') : escapeHtml(formatRatioDelta(overview.ratioDelta7d))}</strong>
                ${pending ? `<small>${waiting('Since Jan 01, 00:00 AM UTC')}</small>` : overview.ratioFrom ? `<small>Since ${escapeHtml(formatDateTime(overview.ratioFrom))}</small>` : ''}
                <button type="button" id="staking-ratio-history">Open all-time ratio history</button>
            </div>`;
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
                    <p class="stat-description">Large explicit stake and unstake receipts.</p>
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

/** Staking opens with the shared Network Health header anatomy. */
function stakingHeader({ chip, tone, meta }) {
    return renderChamberHeader({
        room: 'staking',
        strip: ['Tezos.Systems', 'Staking', 'Capital movement'],
        glyph: 'stk',
        title: 'Staking Chamber',
        titleId: 'staking-chamber-title',
        titleTag: 'h1',
        chips: renderChamberChip(chip, { tone, widest: 'Tape unavailable' }),
        summary: 'Who staked or unstaked more than 10,000 ꜩ',
        meta,
        className: 'chamber-anim-fade'
    });
}

function latestSection(latest, scanning = false) {
    const pending = ['stake', 'unstake'].map(action => `<article class="staking-latest-card" data-staking-action="${action}" aria-busy="true">
        <div><span>Latest ${action}</span><small><span data-text-pending="true" aria-hidden="true">00h ago</span></small></div>
        <strong><span data-text-pending="true" aria-hidden="true">00,000 ꜩ</span></strong>
        <span class="staking-account-links staking-latest-actor"><span class="staking-mover-focus" data-text-pending="true" aria-hidden="true">tz1000000…00000</span></span>
        <small><span data-text-pending="true" aria-hidden="true">to a baker · block 00,000,000</span></small>
    </article>`).join('');
    return `<section id="staking-latest" class="staking-latest-grid" aria-label="Latest large staking moves" aria-live="polite">
        ${latest ? renderLatestMoveCard('stake', latest.stake) + renderLatestMoveCard('unstake', latest.unstake) : scanning ? pending : ''}
    </section>`;
}

function renderLoadingRoom() {
    const body = document.querySelector('#staking-chamber-modal .staking-chamber-body');
    if (!body) return;
    // Only the archive is pending. Readers can already inspect independently fetched moves.
    body.innerHTML = `
        ${stakingHeader({ chip: 'Scanning', tone: 'current', meta: '<span id="staking-archive-progress">Building the complete &gt;10,000 ꜩ stake / unstake tape</span>' })}
        ${renderPanels('first')}
        ${latestSection(null, true)}
        <div id="staking-mover-slot">${renderMoverTrailPanel()}</div>
        ${renderChamberVerdict(recentCounts && Date.now() - recentCounts.checkedAt < ENTRY_REFRESH_MS ? headline(recentCounts.stake, recentCounts.unstake) : { ...headline('00', '00'), state: 'partial', pending: true })}
        ${renderPanels('rest')}
        <section class="chamber-stats staking-overview-grid" aria-label="Staking overview">${overviewCards(null, true)}</section>
        <div id="staking-tape" class="staking-tape">${chamberFrame(tapePlan, { label: 'Building the complete stake and unstake tape' })}</div>
        ${renderNativeWayfinder()}
    `;
    body.dataset.chamberFramed = '';
    wireInternalRoomLinks(body);
    wireRatioHistory();
    wirePanels();
}

function headline(stakes, unstakes) {
    const count = value => (typeof value === 'number' ? formatCount(value) : value);
    return {
        key: 'staking-chamber', state: 'observed', note: VERDICT_NOTE,
        sentence: `In the last 24 hours ${count(stakes)} ${pluralize(Number(stakes), 'stake')} and ${count(unstakes)} ${pluralize(Number(unstakes), 'unstake')} moved more than 10,000 ꜩ.`,
        receipts: [['Stake operations · 24h', count(stakes)], ['Unstake operations · 24h', count(unstakes)]]
    };
}

/** The answer needs one day of moves, not the complete tape still being built. */
function patchLoadingHeadline() {
    const room = document.getElementById('staking-chamber-modal');
    if (room?.classList.contains('active') && !room.querySelector('#staking-archive-rows')) syncChamberVerdict(room, headline(recentCounts.stake, recentCounts.unstake));
}

function patchLoadingOverview(overview) {
    const cards = document.querySelector('#staking-chamber-modal .staking-overview-grid');
    if (cards) quietlySyncHtml(cards, overviewCards(overview, true));
    const guideBody = document.querySelector('#staking-guide > .staking-guide-body');
    if (guideBody) quietlySyncHtml(guideBody, renderGuideBody(overview));
}

function archiveSummary(rows) {
    const now = archiveCheckedAt || Date.now();
    const cutoff24h = now - DAY_MS;
    const last24h = rows.filter((row) => new Date(row.timestamp).getTime() >= cutoff24h);
    const stakes24h = last24h.filter((row) => row.action === 'stake');
    const unstakes24h = last24h.filter((row) => row.action === 'unstake');
    const stakeVolume24h = stakes24h.reduce((sum, row) => sum + row.amount, 0);
    const unstakeVolume24h = unstakes24h.reduce((sum, row) => sum + row.amount, 0);
    return {
        stakeCount24h: stakes24h.length,
        unstakeCount24h: unstakes24h.length,
        stakeVolume24h,
        unstakeVolume24h,
        netVolume24h: stakeVolume24h - unstakeVolume24h,
        stakeCount: rows.filter((row) => row.action === 'stake').length,
        unstakeCount: rows.filter((row) => row.action === 'unstake').length,
        oldest: rows.at(-1)?.timestamp || null
    };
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

function accountActionLinks(account, className = '') {
    const address = account?.address || '';
    const label = accountLabel(account);
    if (!address) return `<span class="staking-account-name ${className}">Unknown account</span>`;
    const encoded = encodeURIComponent(address);
    return `
        <span class="staking-account-links ${className}" title="${escapeHtml(address)}">
            <button class="staking-mover-focus" type="button" data-staking-mover="${escapeHtml(address)}" data-staking-mover-label="${escapeHtml(label)}" title="Show this mover's full staking trail">${escapeHtml(label)}</button>
            <a href="#ledger-flow=${encoded}" title="Open ${escapeHtml(label)} in Ledger Flow">Flow</a>
            <a href="https://tzkt.io/${encoded}" target="_blank" rel="noopener" title="Open ${escapeHtml(address)} on TzKT">TzKT</a>
        </span>
    `;
}

function bakerLinks(baker) {
    const address = baker?.address || '';
    const label = accountLabel(baker);
    if (!address) return '<span>Unknown baker</span>';
    const encoded = encodeURIComponent(address);
    return `
        <span class="staking-baker-links" title="${escapeHtml(address)}">
            <a href="#baker=${encoded}" title="Open baker profile">${escapeHtml(label)}</a>
            <a href="https://tzkt.io/${encoded}" target="_blank" rel="noopener">TzKT</a>
        </span>
    `;
}

function renderOperationRow(row, { moverTrailRow = false } = {}) {
    const action = row.action === 'unstake' ? 'unstake' : 'stake';
    const ownStake = row.staker?.address && row.staker.address === row.baker?.address;
    return `
        <article class="staking-operation-row${moverTrailRow ? ' is-mover-trail' : ''}" data-quiet-key="${moverTrailRow ? 'trail' : 'move'}-${row.id}" data-staking-operation="${row.id}" data-staking-action="${action}">
            <span class="staking-action-badge">${action}</span>
            <strong class="staking-operation-amount" title="${escapeHtml(formatExactXtz(row.amount))}">${escapeHtml(formatExactXtz(row.amount))}</strong>
            <div class="staking-operation-actor">
                ${accountActionLinks(row.staker)}
                <small>${ownStake ? 'Own baker stake' : `to ${escapeHtml(accountLabel(row.baker))}`}</small>
            </div>
            <div class="staking-operation-baker">${bakerLinks(row.baker)}</div>
            <div class="staking-operation-time">
                <span>${escapeHtml(formatDateTime(row.timestamp))}</span>
                <small>block ${formatCount(row.level)}</small>
            </div>
            <a class="staking-operation-receipt" href="https://tzkt.io/${encodeURIComponent(row.hash)}" target="_blank" rel="noopener" aria-label="Open staking operation receipt on TzKT">Receipt ↗</a>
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
        count: `Showing ${formatCount(visible.length)} of ${formatCount(filtered.length)} complete >10K ${pluralize(filtered.length, 'move')}`,
        remaining,
        more: `Load ${formatCount(Math.min(TABLE_PAGE_SIZE, remaining))} older`
    };
}

function updateArchiveTable({ reset = false } = {}) {
    const container = document.getElementById('staking-archive-rows');
    if (!container || !archiveRows) return;
    if (reset) archiveViewCount = TABLE_PAGE_SIZE;
    const table = archiveTable();
    quietlySyncHtml(container, table.html);
    document.getElementById('staking-archive-count').textContent = table.count;
    const more = document.getElementById('staking-load-more');
    more.hidden = !table.remaining;
    more.textContent = table.more;
    wireInternalRoomLinks(container);
}

function renderLatestMoveCard(action, row) {
    if (!row) return `<article class="staking-latest-card" data-staking-action="${action}"><span>${action}</span><strong>None found</strong><small>No applied move over 10K.</small></article>`;
    return `
        <article class="staking-latest-card" data-staking-action="${escapeHtml(action)}">
            <div><span>Latest ${escapeHtml(action)}</span><small>${escapeHtml(formatAge(row.timestamp))}</small></div>
            <strong title="${escapeHtml(formatExactXtz(row.amount))}">${escapeHtml(formatExactXtz(row.amount))}</strong>
            ${accountActionLinks(row.staker, 'staking-latest-actor')}
            <small>${row.staker?.address === row.baker?.address ? 'Own stake' : `to ${escapeHtml(accountLabel(row.baker))}`} · block ${formatCount(row.level)}</small>
        </article>
    `;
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
                <span class="site-wayfinder-label" id="staking-wayfinder-label">Next from Staking Chamber</span>
            </div>
            <ul class="site-wayfinder-links">${renderOtherRooms()}</ul>
            <div class="site-wayfinder-actions" aria-label="More Tezos Systems destinations">
                <a class="site-wayfinder-action" href="/#chambers">All Chambers</a>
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
                <div class="staking-panel-head"><div><span>Mover trail</span><h2>${escapeHtml(moverTrail.label)}</h2></div><button type="button" data-staking-close-mover>Close</button></div>
                ${renderArchiveState('Reading this account’s complete explicit staking trail…', 'is-loading')}
            </section>
        `;
    }
    if (moverTrail.error) {
        return `
            <section class="staking-mover-panel" id="staking-mover-panel">
                <div class="staking-panel-head"><div><span>Mover trail</span><h2>${escapeHtml(moverTrail.label)}</h2></div><button type="button" data-staking-close-mover>Close</button></div>
                ${renderArchiveState('This mover trail is temporarily unavailable.', 'is-error')}
                <button class="staking-retry-inline" type="button" data-staking-retry-mover>Retry mover trail</button>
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
                <div><span>${moverTrail.delayed ? 'Mover trail delayed' : 'Complete mover trail'}</span><h2>${escapeHtml(moverTrail.label)}</h2><small title="${escapeHtml(moverTrail.address)}">${escapeHtml(moverTrail.address)}</small></div>
                <button type="button" data-staking-close-mover>Close</button>
            </div>
            <div class="staking-mover-summary">
                <div><span>Operations</span><strong>${formatCount(rows.length)}</strong></div>
                <div><span>Gross staked</span><strong>${escapeHtml(formatCompactXtz(totalStake))}</strong></div>
                <div><span>Gross unstaked</span><strong>${escapeHtml(formatCompactXtz(totalUnstake))}</strong></div>
                <a href="#ledger-flow=${encodeURIComponent(moverTrail.address)}">Open Ledger Flow →</a>
            </div>
            <div class="staking-mover-rows">${visible.map((row) => renderOperationRow(row, { moverTrailRow: true })).join('') || renderArchiveState('No explicit stake or unstake operations found.')}</div>
            ${rows.length > visible.length ? `<p class="staking-panel-note">Showing the newest ${formatCount(visible.length)} of ${formatCount(rows.length)} operations.</p>` : ''}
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
    const summary = archiveSummary(archiveRows);
    const latest = latestFromArchive();
    const content = body.closest('.staking-chamber-content');
    const top = content.getBoundingClientRect().top;
    // Compensate for new rows only when reading below the insertion point.
    const anchor = quiet && content.scrollTop > 0 && [...body.querySelectorAll(':scope > *, .staking-tape > *, .staking-operation-row, .staking-archive-foot, .staking-archive-controls, .staking-mover-summary')]
        .filter(node => !node.matches('.staking-tape, .staking-archive-panel, #staking-mover-slot'))
        .find(node => node.getBoundingClientRect().bottom > top);
    const anchorTop = anchor && anchor.getBoundingClientRect().top;
    if (!quiet) archiveViewCount = TABLE_PAGE_SIZE;
    const table = archiveTable();
    const delayed = movesDelayed || overviewDelayed;
    quietlySyncHtml(body, `
        ${stakingHeader({ chip: movesDelayed ? 'Tape delayed' : overviewDelayed ? 'Rates delayed' : 'Complete tape', tone: delayed ? 'historical' : 'live', meta: `${formatCount(archiveRows.length)} moves over 10,000 ꜩ since staking began` })}
        ${renderPanels('first')}
        ${latestSection(latest)}
        <div id="staking-mover-slot">${renderMoverTrailPanel()}</div>
        ${renderChamberVerdict(headline(summary.stakeCount24h, summary.unstakeCount24h))}
        ${renderPanels('rest')}
        <section class="chamber-stats staking-overview-grid chamber-anim-fade" aria-label="Staking overview">
            ${overviewCards(overviewData)}
        </section>

        <div id="staking-tape" class="staking-tape">
        <section class="staking-flow-strip chamber-anim-fade" aria-label="Large operation flow over the last 24 hours">
            <div data-staking-flow="stake"><span>&gt;10K gross stake · 24h</span><strong>${escapeHtml(formatCompactXtz(summary.stakeVolume24h))}</strong><small>${formatCount(summary.stakeCount24h)} ${pluralize(summary.stakeCount24h, 'operation')}</small></div>
            <div data-staking-flow="unstake"><span>&gt;10K gross unstake · 24h</span><strong>${escapeHtml(formatCompactXtz(summary.unstakeVolume24h))}</strong><small>${formatCount(summary.unstakeCount24h)} ${pluralize(summary.unstakeCount24h, 'operation')}</small></div>
            <div data-staking-flow="net"><span>&gt;10K net operation flow</span><strong class="${summary.netVolume24h >= 0 ? 'is-positive' : 'is-negative'}">${escapeHtml(formatSignedXtz(summary.netVolume24h))}</strong><small>Explicit operations only</small></div>
        </section>

        <section class="staking-archive-panel chamber-anim-fade" aria-labelledby="staking-archive-title">
            <div class="staking-panel-head">
                <div>
                    <span>Complete history</span>
                    <h2 id="staking-archive-title" tabindex="-1">All applied moves over 10,000 ꜩ</h2>
                    <small>${formatCount(archiveRows.length)} matching receipts · ${formatCount(summary.stakeCount)} ${pluralize(summary.stakeCount, 'stake')} / ${formatCount(summary.unstakeCount)} ${pluralize(summary.unstakeCount, 'unstake')} · back to ${escapeHtml(formatDateTime(summary.oldest))}</small>
                </div>
                <span class="staking-complete-badge">incremental receipt cache · ${escapeHtml(formatAge(archiveCheckedAt))}</span>
            </div>
            <div class="staking-archive-controls">
                <div class="staking-action-filter" role="group" aria-label="Filter staking operations">
                    <button type="button" data-staking-filter="all" aria-pressed="${archiveAction === 'all'}">All</button>
                    <button type="button" data-staking-filter="stake" aria-pressed="${archiveAction === 'stake'}">Stake</button>
                    <button type="button" data-staking-filter="unstake" aria-pressed="${archiveAction === 'unstake'}">Unstake</button>
                </div>
                <label class="staking-archive-search">Find
                    <input type="search" id="staking-archive-search" value="${escapeHtml(archiveQuery)}" placeholder="Alias, address, hash, or ID" autocomplete="off">
                </label>
                <label>Sort
                    <select id="staking-archive-sort">
                        <option value="newest"${archiveSort === 'newest' ? ' selected' : ''}>Newest</option>
                        <option value="oldest"${archiveSort === 'oldest' ? ' selected' : ''}>Oldest</option>
                        <option value="largest"${archiveSort === 'largest' ? ' selected' : ''}>Largest</option>
                    </select>
                </label>
                <button type="button" id="staking-export-csv">Export CSV</button>
            </div>
            <div class="staking-table-head" aria-hidden="true"><span>Action</span><span>Amount</span><span>Staker</span><span>Baker</span><span>When</span><span>Proof</span></div>
            <div class="staking-archive-rows" id="staking-archive-rows" aria-live="polite">${table.html}</div>
            <div class="staking-archive-foot">
                <span id="staking-archive-count">${escapeHtml(table.count)}</span>
                <button type="button" id="staking-load-more"${table.remaining ? '' : ' hidden'}>${table.more}</button>
            </div>
        </section>

        <section class="staking-method-panel chamber-anim-fade">
            <div>
                <span>Method</span>
                <p><strong>Strictly over 10,000 ꜩ.</strong> TzKT does not expose an amount filter here, so the first visit cursor-scans applied explicit <code>stake</code> and <code>unstake</code> receipts, filters the actual processed <code>amount</code>, then keeps a versioned local receipt cache. Later visits request only operation IDs newer than each action’s saved high-water mark. Exactly 10,000 ꜩ is excluded.</p>
                <p>Rewards, slashes, automatic baker staking, and unstake finalization are separate protocol events and are not presented as new user stake decisions.</p>
            </div>
            <nav aria-label="Staking Chamber sources and routes">
                <a href="https://api.tzkt.io/" target="_blank" rel="noopener">TzKT API ↗</a>
                <a href="/stake/?view=guide">How staking works</a>
                <a href="/stake/">Direct: /stake/</a>
            </nav>
        </section>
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
        ${stakingHeader({ chip: 'Tape unavailable', tone: 'historical', meta: 'The stake / unstake tape could not be completed' })}
        ${renderPanels('first')}
        ${latest ? latestSection(latest) : ''}
        <div id="staking-mover-slot">${renderMoverTrailPanel()}</div>
        ${renderPanels('rest')}
        <section class="chamber-stats staking-overview-grid">
            ${ratioCard(overviewData)}
        </section>
        <div class="staking-room-error" role="alert">
            <span>⚠</span>
            <h2>Complete staking history is temporarily unavailable</h2>
            <p>The data source could not complete this scan. Retry when the source is available. The guide stays available during the scan.</p>
            <details class="chamber-disclosure" data-chamber-disclosure data-quiet-key="staking-error"><summary>Source response</summary><p>${escapeHtml(error?.message || 'TzKT did not return a complete applied-operation scan.')}</p></details>
            <button type="button" id="staking-room-retry">Retry complete scan</button>
        </div>
        <section class="staking-method-panel">
            <nav><a href="https://tzkt.io/staking" target="_blank" rel="noopener">Open TzKT ↗</a><a href="/stake/?view=guide">How staking works</a><a href="/stake/">Direct: /stake/</a></nav>
        </section>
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
    renderLoadingRoom();
    // Resolve the two latest receipts independently of the complete historical scan.
    const latestPromise = fetchLatestLargeMoves({ force }).then(latest => {
        const grid = document.getElementById('staking-latest');
        if (active() && grid) {
            quietlySyncElement(grid, latestSection(latest));
            wireInternalRoomLinks(grid);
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

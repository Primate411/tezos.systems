import { pendingText } from '../ui/text-loading.js';
import { paintChamberFrame } from '../ui/chamber-frame.js';
import framePlan from '../ui/chamber-plans/ecosystem.mjs';
import { setChamberReadingState, renderAgeingLabel, renderChamberDisclosure, renderChamberRows, renderChamberVerdict, syncChamberReading } from '../ui/chamber-reading.js';
import { renderChamberHeader } from '../ui/chamber-header.js';
/**
 * Ecosystem Activity Chamber
 *
 * The browser reads generated first-party aggregates only. Contract discovery,
 * wallet deduplication, weekly bucketing, and historical backfills belong to
 * scripts/refresh-ecosystem-stats.mjs.
 */

import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { createChamberSnapshotCache } from '../core/chamber-snapshot-cache.js';
import { snapshotStatusMarkup, syncSnapshotStatus } from '../ui/chamber-skeleton.js';
import { versionedAsset } from '../core/asset-version.js';
import { GENERATED_PROOFBOOK_SCHEDULE_LABEL } from '../core/freshness-contracts.mjs';
import { sha256Text, stableJsonValue } from '../core/sha256.js?serialization=1';
import { assertSnapshotMatchesProjection } from '../core/snapshot-receipt.js';
import { fetchGeneratedSnapshot } from '../core/generated-snapshot.js';
import { escapeHtml, formatCompact, numeric, safeExternalUrl, sourceAgeLabel } from '../core/utils.js';
import {
    getChamberScrollContainer,
    activateChamberDialog,
    deactivateChamberDialog,
    requestChamberClose,
    wireChamberLauncher,
    createPageScrollLock
} from '../ui/chamber-accessibility.js';
import { ensureChamberStylesheet } from '../ui/chamber-styles.js';

const snapshotCache = createChamberSnapshotCache({
    key: 'ecosystem', validateSnapshot, validateSummary: validateEntrySummary,
    receiptFor: (summary) => summary.source
});

const ECOSYSTEM_CSS_URL = versionedAsset('/css/ecosystem.min.css');
const ECOSYSTEM_SNAPSHOT_URL = '/data/ecosystem-stats.json';
const ECOSYSTEM_ENTRY_SUMMARY_URL = '/data/ecosystem-entry-summary.json';
const DEFAULT_REFRESH_MS = 5 * 60 * 1000;
const STALE_AFTER_MS = 36 * 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const LAYERS = Object.freeze([
    { id: 'all', label: 'Everything', short: 'All' },
    { id: 'tezos', label: 'Tezos', short: 'L1' },
    { id: 'etherlink', label: 'Etherlink', short: 'L2' }
]);
const LAYER_IDS = new Set(LAYERS.map(({ id }) => id));
const RANGES = Object.freeze([
    { id: '12w', label: '12W', weeks: 12 },
    { id: '1y', label: '1Y', weeks: 52 },
    { id: '3y', label: '3Y', weeks: 156 },
    { id: 'all', label: 'All', weeks: Infinity }
]);
const RANGE_IDS = new Set(RANGES.map(({ id }) => id));
const CATEGORY_LABELS = Object.freeze({
    bridge: 'Bridge',
    defi: 'DeFi',
    gaming: 'Gaming',
    identity: 'Identity',
    nft: 'NFT',
    rwa: 'RWA',
    social: 'Social'
});

let currentLayer = 'all';
let currentRange = '1y';
let currentCategory = 'all';
let currentApp = '';
let lastSnapshot = null;
let lastEntrySummary = null;
let entryCheckedAt = 0;
let lastRefreshError = '';
let savedSnapshot = false;
let openEpoch = 0;
let chamberRefreshWork = null;
let pendingSnapshotRefresh = null;
let activeSnapshotFetch = null;
let activeEntryFetch = null;
let chamberTimer = null;
let visibilityReady = false;
let refreshDeferred = false;
let entryRefreshDeferred = false;
const pageScroll = createPageScrollLock();

function formatNumber(value, maximumFractionDigits = 0) {
    const number = numeric(value);
    return number === null
        ? 'Unavailable'
        : number.toLocaleString('en-US', { maximumFractionDigits });
}

function formatPct(value, { signed = false } = {}) {
    const number = numeric(value);
    if (number === null) return '—';
    return `${signed && number > 0 ? '+' : ''}${number.toFixed(1)}%`;
}

function formatWeek(value) {
    const timestamp = Date.parse(value);
    if (!Number.isFinite(timestamp)) return 'Unavailable';
    return new Date(timestamp).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
    });
}

function truncate(value, length = 24) {
    const text = String(value || '');
    return text.length <= length ? text : `${text.slice(0, length - 7)}…${text.slice(-6)}`;
}

async function verifyStableHash(payload, label, integrityFailure = `${label} failed its SHA-256 integrity receipt.`) {
    const { contentHash, ...unsigned } = payload || {};
    if (!/^[0-9a-f]{64}$/.test(contentHash || '')) throw new Error(`${label} content receipt is missing.`);
    const actual = await sha256Text(JSON.stringify(stableJsonValue(unsigned)));
    if (actual.toLowerCase() !== contentHash.toLowerCase()) throw new Error(integrityFailure);
}

async function validateEntrySummary(summary) {
    if (summary?.schemaVersion !== 1
        || !Number.isFinite(Date.parse(summary.generatedAt || ''))
        || summary.source?.path !== 'data/ecosystem-stats.json'
        || summary.source?.schemaVersion !== 1
        || summary.source?.generatedAt !== summary.generatedAt
        || !/^[0-9a-f]{64}$/.test(summary.source?.contentHash || '')
        || !/^[0-9a-f]{64}$/.test(summary.source?.fileSha256 || '')
        || !Array.isArray(summary.weeks)
        || summary.weeks.length === 0
        || !Array.isArray(summary.networkActivity?.weeks)
        || summary.networkActivity.weeks.length === 0
        || !summary.networkActivity?.partialWeek
        || !Array.isArray(summary.leaders?.all)
        || summary.leaders.all.length < 3) {
        throw new Error('Ecosystem launcher projection is missing required sections.');
    }
    await verifyStableHash(summary, 'Ecosystem launcher projection');
    return summary;
}

async function validateSnapshot(snapshot) {
    if (snapshot?.schemaVersion !== 1
        || !Number.isFinite(Date.parse(snapshot.generatedAt || ''))
        || !Array.isArray(snapshot.apps)
        || snapshot.apps.length < 10
        || !Array.isArray(snapshot.weeks)
        || snapshot.weeks.length === 0
        || !Array.isArray(snapshot.networkActivity?.weeks)
        || snapshot.networkActivity.weeks.length === 0
        || !snapshot.networkActivity?.partialWeek
        || !Array.isArray(snapshot.rankings?.all)
        || snapshot.rankings.all.length < 10
        || !snapshot.methodology
        || !snapshot.partialWeek
        || !snapshot.sourceReceipts) {
        throw new Error('Ecosystem snapshot is missing required generated sections.');
    }
    await verifyStableHash(
        snapshot,
        'Ecosystem snapshot',
        'Ecosystem snapshot failed its SHA-256 integrity receipt.'
    );
    return snapshot;
}

async function fetchJsonText(url) {
    const response = await fetch(url, {
        cache: 'no-cache',
        headers: { Accept: 'application/json' }
    });
    if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
    const text = await response.text();
    return { text, value: JSON.parse(text) };
}

async function fetchEntrySummary() {
    if (activeEntryFetch) return activeEntryFetch;
    activeEntryFetch = fetchJsonText(ECOSYSTEM_ENTRY_SUMMARY_URL)
        .then(({ value }) => validateEntrySummary(value))
        .finally(() => {
            activeEntryFetch = null;
        });
    return activeEntryFetch;
}

async function fetchSnapshot(summary = lastEntrySummary) {
    if (activeSnapshotFetch) return activeSnapshotFetch;
    const sourceReceipt = summary?.source || null;
    activeSnapshotFetch = fetchGeneratedSnapshot(ECOSYSTEM_SNAPSHOT_URL)
        .then(async ({ value, text, fileSha256 }) => {
            await validateSnapshot(value);
            await assertSnapshotMatchesProjection(value, text, sourceReceipt, { label: 'Ecosystem snapshot' });
            void snapshotCache.save(text, summary, { snapshot: value, fileSha256: fileSha256 || sourceReceipt?.fileSha256 || null });
            return value;
        })
        .finally(() => {
            activeSnapshotFetch = null;
        });
    return activeSnapshotFetch;
}

function ecosystemSnapshotHash(summary) {
    return String(summary?.source?.contentHash || '').toLowerCase();
}

async function resolveEcosystemSnapshotRefresh() {
    const checkedAt = Date.now();
    const queued = pendingSnapshotRefresh;
    if (queued && checkedAt - queued.checkedAt < refreshInterval()) return queued;
    let summary = lastEntrySummary;

    if (lastSnapshot || !summary || lastRefreshError || checkedAt - entryCheckedAt >= refreshInterval()) {
        try {
            summary = await fetchEntrySummary();
            lastEntrySummary = summary;
        } catch (error) {
            if (lastSnapshot || summary) throw error;
            console.warn('Ecosystem Activity summary poll failed during open; trying the complete snapshot:', error);
            summary = null;
        }
    }

    const projectedHash = ecosystemSnapshotHash(summary);
    const loadedHash = String(lastSnapshot?.contentHash || '').toLowerCase();
    if (lastSnapshot && projectedHash && projectedHash === loadedHash) {
        return { snapshot: lastSnapshot, changed: false, checkedAt };
    }
    if (lastSnapshot && projectedHash) {
        const projectedAt = Date.parse(summary?.source?.generatedAt || summary?.generatedAt || '');
        const loadedAt = Date.parse(lastSnapshot.generatedAt || '');
        if (!Number.isFinite(projectedAt) || !Number.isFinite(loadedAt) || projectedAt <= loadedAt) {
            throw new Error('Ecosystem launcher projection is not newer than the loaded snapshot; retaining last-good data.');
        }
    }

    // After a long absence recheck the projection. Reuse the verified bytes
    // only if both receipts still identify the queued publication.
    const fileSha256 = summary?.source?.fileSha256;
    if (fileSha256 && fileSha256 === queued?.fileSha256 && projectedHash === queued.snapshot.contentHash) {
        return { ...queued, checkedAt };
    }
    return { snapshot: await fetchSnapshot(summary), changed: true, fileSha256, checkedAt };
}

function ensureEcosystemCss() {
    return ensureChamberStylesheet('ecosystem-css', ECOSYSTEM_CSS_URL);
}

function layerLabel(layer = currentLayer) {
    return LAYERS.find(({ id }) => id === layer)?.label || 'All layers';
}

function categoryLabel(category) {
    return category === 'all' ? 'All categories' : (CATEGORY_LABELS[category] || category);
}

function metricFor(row, layer = currentLayer) {
    if (!row) return null;
    if (layer === 'all') return row.all || null;
    const metric = row.layers?.[layer] || row[layer] || null;
    return metric?.status === 'not-active' || metric?.status === 'not-tracked' ? null : metric;
}

function pctChange(current, previous) {
    const left = numeric(current);
    const right = numeric(previous);
    return left === null || right === null || right === 0
        ? null
        : ((left - right) / right) * 100;
}

function summarizeRows(rows, layer = currentLayer) {
    const usable = (rows || []).filter((row) => numeric(metricFor(row, layer)?.activeWallets) !== null);
    const latestRow = usable.at(-1) || null;
    const previousRow = usable.at(-2) || null;
    const latest = metricFor(latestRow, layer);
    const previous = metricFor(previousRow, layer);
    const yoyStart = latestRow ? new Date(Date.parse(latestRow.weekStart) - (52 * WEEK_MS)).toISOString() : '';
    const yoyRow = yoyStart ? usable.find((row) => row.weekStart === yoyStart) : null;
    const yoy = metricFor(yoyRow, layer);
    return {
        weekStart: latestRow?.weekStart || null,
        activeWallets: latest?.activeWallets ?? null,
        interactions: latest?.interactions ?? null,
        callsPerWallet: latest?.callsPerWallet ?? null,
        returningWalletRate: latest?.returningWalletRate ?? null,
        wowPct: pctChange(latest?.activeWallets, previous?.activeWallets),
        yoyPct: pctChange(latest?.activeWallets, yoy?.activeWallets)
    };
}

function appSummary(app, layer = currentLayer) {
    return summarizeRows(app?.weekly, layer);
}

function filteredApps(snapshot) {
    return snapshot.apps.filter((app) => (
        (currentCategory === 'all' || app.category === currentCategory)
        && (currentLayer === 'all' || app.layers.some((layer) => layer.id === currentLayer))
    ));
}

function rankedApps(snapshot) {
    return filteredApps(snapshot)
        .map((app) => ({ app, summary: appSummary(app) }))
        .filter(({ summary }) => summary.weekStart === snapshot.completeWeek.weekStart && numeric(summary.activeWallets) !== null)
        .sort((left, right) => (
            right.summary.activeWallets - left.summary.activeWallets
            || (right.summary.interactions || 0) - (left.summary.interactions || 0)
            || left.app.name.localeCompare(right.app.name, 'en')
        ))
        .map((item, index) => ({ rank: index + 1, ...item }));
}

function rangeRows(rows) {
    const range = RANGES.find(({ id }) => id === currentRange) || RANGES[1];
    return Number.isFinite(range.weeks) ? (rows || []).slice(-range.weeks) : [...(rows || [])];
}

function trendClass(value) {
    const number = numeric(value);
    if (number === null || number === 0) return '';
    return number > 0 ? ' is-up' : ' is-down';
}

function lineChart(rows, metricName, title, colorClass) {
    const data = rows
        .map((row) => ({ row, value: numeric(metricFor(row)?.[metricName]) }))
        .filter(({ value }) => value !== null);
    if (!data.length) {
        return `<div class="ecosystem-chart-empty">No ${escapeHtml(title.toLowerCase())} coverage in this range.</div>`;
    }
    const width = 760;
    const height = 210;
    const padX = 12;
    const padY = 18;
    const max = Math.max(...data.map(({ value }) => value));
    const min = Math.min(0, ...data.map(({ value }) => value));
    const span = Math.max(1, max - min);
    const x = (index) => padX + ((width - (2 * padX)) * (data.length === 1 ? 0.5 : index / (data.length - 1)));
    const y = (value) => padY + ((height - (2 * padY)) * (1 - ((value - min) / span)));
    const points = data.map(({ value }, index) => `${x(index).toFixed(2)},${y(value).toFixed(2)}`).join(' ');
    const area = `${padX},${height - padY} ${points} ${width - padX},${height - padY}`;
    const first = data[0];
    const last = data.at(-1);
    return `
        <figure class="ecosystem-chart">
            <figcaption>${escapeHtml(title)}</figcaption>
            <svg viewBox="${padX} ${padY} ${width - (2 * padX)} ${height - (2 * padY)}" role="img" aria-label="${escapeHtml(`${title} from ${formatWeek(first.row.weekStart)} through ${formatWeek(last.row.weekStart)}`)}" preserveAspectRatio="none">
                <polygon points="${area}" class="ecosystem-chart-area ${colorClass}"></polygon>
                <polyline points="${points}" class="ecosystem-chart-line ${colorClass}"></polyline>
            </svg>
            <span class="room-axis">${escapeHtml(formatCompact(max))}</span>
            <div class="room-dates"><span>${escapeHtml(formatWeek(first.row.weekStart))}</span><span>${escapeHtml(formatWeek(last.row.weekStart))}</span></div>
        </figure>
    `;
}

function renderLayerTabs() {
    return `
        <div class="ecosystem-tabs chamber-tabs" role="tablist" aria-label="Ecosystem layer">
            ${LAYERS.map((layer) => `<button type="button" class="chamber-tab" role="tab" id="ecosystem-tab-${layer.id}" aria-controls="ecosystem-layer-panel" aria-selected="${currentLayer === layer.id}" tabindex="${currentLayer === layer.id ? '0' : '-1'}" data-ecosystem-layer="${layer.id}">${escapeHtml(layer.label)}</button>`).join('')}
        </div>
    `;
}

function renderRangeTabs() {
    return `
        <div class="room-range" role="group" aria-label="History range">
            ${RANGES.map((range) => `<button type="button" aria-pressed="${currentRange === range.id}" data-ecosystem-range="${range.id}">${escapeHtml(range.label)}</button>`).join('')}
        </div>
    `;
}

function renderCategoryFilters(snapshot) {
    const categories = ['all', ...(snapshot.universe?.categories || [])];
    return `
        <div class="room-range ecosystem-categories" role="group" aria-label="App category">
            ${categories.map((category) => `<button type="button" aria-pressed="${currentCategory === category}" data-ecosystem-category="${escapeHtml(category)}">${escapeHtml(category === 'all' ? 'All apps' : categoryLabel(category))}</button>`).join('')}
        </div>
    `;
}

function networkRows(snapshot) {
    return snapshot?.networkActivity?.weeks || [];
}

function networkSplit(row) {
    return `${formatNumber(metricFor(row, 'tezos')?.activeWallets)} L1 · ${formatNumber(metricFor(row, 'etherlink')?.activeWallets)} Etherlink`;
}

/** One list of every reviewed app; the first ten show, a chosen app opens under its own row. */
function renderApps(snapshot) {
    const ranking = rankedApps(snapshot);
    const chosen = ranking.findIndex(({ app }) => app.id === currentApp);
    const list = renderChamberRows(`ecosystem-apps-${currentLayer}-${currentCategory}`, ranking.map(({ rank, app, summary }) => `
            <tr data-quiet-key="ecosystem-row-${escapeHtml(app.id)}">
                <td class="is-rank">${rank}</td>
                <td><button type="button" class="ecosystem-app-link" aria-expanded="${currentApp === app.id}" data-ecosystem-app="${escapeHtml(app.id)}"><strong>${escapeHtml(app.name)}</strong><small>${escapeHtml(app.description)}</small></button></td>
                <td class="is-number"><strong>${escapeHtml(formatNumber(summary.activeWallets))}</strong></td>
                <td class="is-number is-extra">${escapeHtml(formatNumber(summary.interactions))}</td>
                <td class="is-number ${trendClass(summary.wowPct).trim()}">${escapeHtml(formatPct(summary.wowPct, { signed: true }))}</td>
            </tr>
            ${currentApp === app.id ? `<tr data-quiet-key="ecosystem-row-detail"><td class="ecosystem-app-detail" colspan="5">${renderHistoryPanel(snapshot)}</td></tr>` : ''}
        `), { limit: Math.max(10, chosen + 1), noun: 'apps', tag: 'tbody' });
    return `
        <section class="room-panel" data-quiet-key="ecosystem-apps">
            <h3>Apps people used</h3>
            ${renderCategoryFilters(snapshot)}
            <div class="room-table-wrap ecosystem-ranking">
                <table class="room-table chamber-table">
                    <caption class="sr-only">Distinct wallets in the last completed Monday-to-Monday UTC week</caption>
                    <thead><tr><th>#</th><th>App</th><th class="is-number">Wallets</th><th class="is-number is-extra">Interactions</th><th class="is-number">In a week</th></tr></thead>
                    <tbody>${list.rows || '<tr><td colspan="5">No apps match this layer and category.</td></tr>'}</tbody>
                </table>
            </div>
            ${list.more}
        </section>
    `;
}

function renderHistoryTable(rows) {
    const list = renderChamberRows(`ecosystem-weeks-${currentApp || 'all'}`, [...rows].reverse().map((row) => {
        const metric = metricFor(row);
        return `
            <tr>
                <td>${escapeHtml(formatWeek(row.weekStart))}</td>
                <td class="is-number">${escapeHtml(formatNumber(metric?.activeWallets))}</td>
                <td class="is-number">${escapeHtml(formatNumber(metric?.interactions))}</td>
                <td class="is-number is-extra">${escapeHtml(formatPct(metric?.returningWalletRate))}</td>
            </tr>
        `;
    }), { noun: 'weeks', tag: 'tbody' });
    return `
        <div class="room-table-wrap">
            <table class="room-table chamber-table">
                <caption class="sr-only">Weekly active wallet and interaction history</caption>
                <thead><tr><th>Week of</th><th class="is-number">Wallets</th><th class="is-number">Interactions</th><th class="is-number is-extra">Came back</th></tr></thead>
                <tbody>${list.rows}</tbody>
            </table>
        </div>
        ${list.more}
    `;
}

function renderContractProofbook(app) {
    return `
        <div class="ecosystem-proof-grid">
            ${app.layers.map((layer) => {
                const visibleContracts = layer.contracts.slice(0, 24);
                return `
                    <article class="ecosystem-proof-card">
                        <h4>${escapeHtml(formatNumber(layer.contractCount))} ${layer.id === 'tezos' ? 'Tezos' : 'Etherlink'} ${layer.contractCount === 1 ? 'contract' : 'contracts'}</h4>
                        <div class="ecosystem-contract-list">
                            ${visibleContracts.map((contract) => `<a href="${escapeHtml(safeExternalUrl(contract.sourceUrl))}" target="_blank" rel="noopener" title="${escapeHtml(contract.address)}"><span>${escapeHtml(contract.alias || truncate(contract.address))}</span><small>${escapeHtml(truncate(contract.address, 20))}</small></a>`).join('')}
                        </div>
                        ${layer.contractCount > visibleContracts.length ? `<p class="room-note">${escapeHtml(formatNumber(layer.contractCount - visibleContracts.length))} more are in the full data file.</p>` : ''}
                        <div class="ecosystem-proof-links">
                            ${(layer.proofUrls || []).map((url) => `<a href="${escapeHtml(safeExternalUrl(url))}" target="_blank" rel="noopener">How this app was identified ↗</a>`).join('')}
                        </div>
                    </article>
                `;
            }).join('')}
        </div>
    `;
}

function renderCharts(rows) {
    return `
        <div class="room-grid">
            ${lineChart(rows, 'activeWallets', 'Wallets a week', 'is-wallets')}
            ${lineChart(rows, 'interactions', 'Interactions a week', 'is-interactions')}
        </div>
    `;
}

/** The chosen app's own page, opened inside its row. */
function renderHistoryPanel(snapshot) {
    const selected = snapshot.apps.find((app) => app.id === currentApp);
    const rows = rangeRows(selected.weekly).filter((row) => numeric(metricFor(row)?.activeWallets) !== null);
    const summary = summarizeRows(selected.weekly);
    return `
        <section class="ecosystem-history-panel" id="ecosystem-history-detail" data-quiet-key="ecosystem-history-detail">
            <h3 id="ecosystem-detail-title" tabindex="-1">${escapeHtml(selected.name)}</h3>
            <p class="ecosystem-detail-actions"><a href="${escapeHtml(safeExternalUrl(selected.website))}" target="_blank" rel="noopener">${/^https:\/\/tzkt\.io\//.test(selected.website) ? 'See its contract ↗' : 'Open the app ↗'}</a><button type="button" data-ecosystem-clear-app>Close</button></p>
            ${renderCharts(rows)}
            <div class="chamber-stats">
                <div><span>Last full week</span><strong>${escapeHtml(formatNumber(summary.activeWallets))}</strong><small>wallets</small></div>
                <div><span>In a week</span><strong class="${trendClass(summary.wowPct).trim()}">${escapeHtml(formatPct(summary.wowPct, { signed: true }))}</strong></div>
                <div><span>In a year</span><strong class="${trendClass(summary.yoyPct).trim()}">${escapeHtml(formatPct(summary.yoyPct, { signed: true }))}</strong></div>
                <div><span>This week so far</span><strong>${escapeHtml(formatNumber(metricFor(selected.partial)?.activeWallets))}</strong><small>wallets</small></div>
            </div>
            ${renderChamberDisclosure(`ecosystem-weeks-${selected.id}`, 'Week by week', renderHistoryTable(rows))}
            ${renderChamberDisclosure(`ecosystem-contracts-${selected.id}`, 'Contracts counted', renderContractProofbook(selected))}
        </section>
    `;
}

function freshnessPresentation(snapshot) {
    const generated = Date.parse(snapshot.generatedAt);
    const stale = !Number.isFinite(generated) || Date.now() - generated > STALE_AFTER_MS;
    return {
        stale: stale || Boolean(lastRefreshError),
        label: lastRefreshError
            ? `Delayed, ${sourceAgeLabel(snapshot.generatedAt)}`
            : `Updated ${sourceAgeLabel(snapshot.generatedAt)}`
    };
}

function syncEcosystemFreshness(snapshot) {
    setChamberReadingState(document.getElementById('ecosystem-chamber-body'), lastRefreshError || freshnessPresentation(snapshot).stale ? 'watch' : 'snapshot');
    syncSnapshotStatus(document.getElementById('ecosystem-chamber-body'), savedSnapshot, lastRefreshError);
    const presentation = freshnessPresentation(snapshot);
    const freshness = document.getElementById('ecosystem-freshness');
    if (freshness) {
        quietlySyncHtml(freshness, renderAgeingLabel(presentation.label, snapshot.generatedAt, sourceAgeLabel(snapshot.generatedAt)));
        freshness.classList.toggle('is-stale', presentation.stale);
    }
    const card = document.getElementById('ecosystem-entry-card');
    if (card && card.dataset.updatedLabel !== presentation.label) {
        card.dataset.updatedLabel = presentation.label;
        window.syncChamberEntryFooters?.(card);
    }
}

function renderMethodology(snapshot) {
    const method = snapshot.methodology || {};
    const catalogReceipt = (snapshot.sourceReceipts?.tzkt?.catalog || [])
        .map((receipt) => `${formatNumber(receipt.aliasedContracts)} aliased ${String(receipt.kind || '').replace('_', ' ')} rows via ${receipt.pagination}, ${formatNumber(receipt.pageSize)} per page`)
        .join(' · ');
    return `
            <div class="ecosystem-methodology">
                <p><strong>Week:</strong> ${escapeHtml(method.weekBoundary || '')}</p>
                <p><strong>All active:</strong> ${escapeHtml(method.networkActivity || '')}</p>
                <p><strong>L1 all active:</strong> ${escapeHtml(method.networkTezosWallet || '')}</p>
                <p><strong>L2 all active:</strong> ${escapeHtml(method.networkEtherlinkWallet || '')}</p>
                <p><strong>Ranked dapps:</strong> ${escapeHtml(method.ranking || '')}</p>
                <p><strong>Tezos:</strong> ${escapeHtml(method.tezosWallet || '')}</p>
                <p><strong>Etherlink:</strong> ${escapeHtml(method.etherlinkWallet || '')}</p>
                <p><strong>Cross-layer:</strong> ${escapeHtml(method.allLayerIdentity || '')}</p>
                <p><strong>Interaction:</strong> ${escapeHtml(method.interaction || '')}</p>
                <p><strong>Returning:</strong> ${escapeHtml(method.retention || '')}</p>
                <p><strong>YoY:</strong> ${escapeHtml(method.yoy || '')}</p>
                <p><strong>Boundary:</strong> ${escapeHtml(method.caveat || '')}</p>
                <p><strong>Network coverage begins:</strong> ${escapeHtml(formatWeek(snapshot.networkActivity?.coverageStart))}</p>
                <p><strong>TzKT all-address scan:</strong> ${escapeHtml(snapshot.sourceReceipts?.tzkt?.networkActivity?.filter || 'Receipt unavailable')} · ${escapeHtml(snapshot.sourceReceipts?.tzkt?.networkActivity?.pagination || 'Pagination unavailable')}</p>
                <p><strong>Etherlink all-address chart:</strong> ${escapeHtml(snapshot.sourceReceipts?.etherlink?.networkActivity?.chart || 'Receipt unavailable')} · ${escapeHtml(snapshot.sourceReceipts?.etherlink?.networkActivity?.resolution || 'Resolution unavailable')}</p>
                <p><strong>TzKT catalog:</strong> ${escapeHtml(catalogReceipt || 'Catalog receipt unavailable')}</p>
                <p><strong>Content SHA-256:</strong> <code>${escapeHtml(snapshot.contentHash || 'Unavailable')}</code></p>
                <p><strong>Contract-universe SHA-256:</strong> <code>${escapeHtml(snapshot.contractUniverseHash || 'Unavailable')}</code></p>
                <p><strong>Manifest SHA-256:</strong> <code>${escapeHtml(snapshot.manifestHash || 'Unavailable')}</code></p>
                <p><a href="/data/ecosystem-stats.json" target="_blank" rel="noopener">Full data file ↗</a> · <a href="/data/ecosystem-apps.json" target="_blank" rel="noopener">Reviewed apps ↗</a> · <a href="https://github.com/Primate411/tezos.systems/blob/main/scripts/refresh-ecosystem-stats.mjs" target="_blank" rel="noopener">How it is built ↗</a></p>
            </div>
    `;
}

function completedWeekLabel(snapshot) {
    const { weekStart, weekEnd } = snapshot.completeWeek;
    const calendar = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    return calendar.formatRange(new Date(weekStart), new Date(weekEnd));
}

function ecosystemReading(snapshot, freshness) {
    const networkWeek = networkRows(snapshot).at(-1);
    const network = metricFor(networkWeek);
    const tracked = summarizeRows(snapshot.weeks);
    const partial = metricFor(snapshot.networkActivity?.partialWeek);
    const apps = currentLayer === 'all' ? snapshot.universe?.eligibleApps : snapshot.universe?.layers?.[currentLayer];
    const known = Number.isFinite(Number(network?.activeWallets));
    const where = currentLayer === 'all' ? '' : ` on ${layerLabel()}`;
    const split = currentLayer === 'all' ? `${formatNumber(metricFor(networkWeek, 'tezos')?.activeWallets)} on Tezos and ${formatNumber(metricFor(networkWeek, 'etherlink')?.activeWallets)} on Etherlink, ` : '';
    return {
        key: 'ecosystem',
        state: lastRefreshError || freshness.stale ? 'watch' : 'snapshot',
        sentence: known ? `${network.approximate ? 'About ' : ''}${formatNumber(network.activeWallets)} addresses were active${where} last week.` : `Last week’s count${where} is unavailable.`,
        note: `${split}${completedWeekLabel(snapshot)}.`,
        receipts: [
            ['Used a known app', formatNumber(tracked.activeWallets), `${formatNumber(apps)} apps reviewed`],
            ['App interactions', formatNumber(tracked.interactions)],
            ['Came back', formatPct(tracked.returningWalletRate), 'from the week before'],
            ['This week so far', `${partial?.approximate ? 'About ' : ''}${formatNumber(partial?.activeWallets)}`, 'active addresses']
        ]
    };
}

function renderChamber(snapshot) {
    if (!snapshot.universe.categories.includes(currentCategory)) currentCategory = 'all';
    if (currentApp && !rankedApps(snapshot).some(({ app }) => app.id === currentApp)) currentApp = '';
    const freshness = freshnessPresentation(snapshot);
    return `
        <div class="ecosystem-header" data-quiet-key="ecosystem-header">
            ${renderChamberHeader({
                room: 'ecosystem',
                glyph: 'eco',
                title: 'Ecosystem',
                titleId: 'ecosystem-title',
                meta: `<span class="ecosystem-freshness${freshness.stale ? ' is-stale' : ''}" id="ecosystem-freshness">${renderAgeingLabel(freshness.label, snapshot.generatedAt, sourceAgeLabel(snapshot.generatedAt))}</span>`
            })}
        </div>
        ${renderLayerTabs()}
        <div id="ecosystem-layer-panel" role="tabpanel" aria-labelledby="ecosystem-tab-${currentLayer}" data-quiet-key="ecosystem-layer-panel">
            ${renderChamberVerdict(ecosystemReading(snapshot, freshness))}
            ${renderApps(snapshot)}
            <section class="room-panel" data-quiet-key="ecosystem-trend">
                <h3>App activity over time</h3>
                ${renderRangeTabs()}
                ${renderCharts(rangeRows(snapshot.weeks))}
            </section>
            <div class="chamber-more-detail">
                ${renderChamberDisclosure('ecosystem-weeks', 'Week by week', renderHistoryTable(rangeRows(snapshot.weeks).filter((row) => numeric(metricFor(row)?.activeWallets) !== null)))}
                ${renderChamberDisclosure('ecosystem-method', 'How this is counted', renderMethodology(snapshot), { hint: 'An address is not a person' })}
                ${snapshotStatusMarkup(savedSnapshot, lastRefreshError, snapshot.sources || snapshot.sourceReceipts)}
            </div>
        </div>
    `;
}

function renderLoading(body) {
    paintChamberFrame(body, framePlan, { label: 'Opening Ecosystem Activity' });
}

function renderError(body) {
    body.innerHTML = `<div class="ecosystem-error"><div><strong>The app figures did not load</strong><span>Check your connection and try again.</span><button type="button" data-ecosystem-retry>Try again</button></div></div>`;
}

function renderBody(snapshot, { quiet = false } = {}) {
    const body = document.getElementById('ecosystem-chamber-body');
    if (!body || !snapshot) return;
    const markup = renderChamber(snapshot);
    syncChamberReading(body, markup, { quiet: quiet && body.dataset.ecosystemRendered === '1' });
    body.dataset.ecosystemRendered = '1';
}

function summaryRows(snapshot) {
    return (snapshot.weeks || []).slice(-26);
}

function networkSummaryRows(snapshot) {
    return networkRows(snapshot).slice(-26);
}

function summaryLeaders(snapshot) {
    const ranked = snapshot.leaders?.all || snapshot.rankings?.all || [];
    return Array.from({ length: 3 }, (_unused, index) => ranked[index] || null);
}

function entryLeaderMarkup(leader, index) {
    const rank = leader?.rank || index + 1;
    const layers = (leader?.layers || []).map((layer) => layerLabel(layer)).join(' + ') || 'Layer building';
    return `
        <div class="ecosystem-entry-tile ecosystem-entry-leader" role="listitem" data-ecosystem-leader-rank="${rank}">
            <small>#${rank} app · ${escapeHtml(leader ? categoryLabel(leader.category) : 'Building')} · ${escapeHtml(layers)}</small>
            <strong>${escapeHtml(leader?.name || 'Building')}</strong>
            <em>${escapeHtml(formatNumber(leader?.activeWallets))} active wallets</em>
        </div>
    `;
}

function entrySparkline(rows) {
    const values = (rows || []).map((row) => numeric(metricFor(row, 'all')?.activeWallets)).filter((value) => value !== null);
    if (values.length < 2) return '<div class="ecosystem-entry-empty">Network monitor starts here</div>';
    const width = 360;
    const height = 76;
    const max = Math.max(1, ...values);
    const min = Math.min(...values);
    const span = Math.max(1, max - min);
    const points = values.map((value, index) => {
        const x = (index / (values.length - 1)) * width;
        const y = 6 + ((height - 12) * (1 - ((value - min) / span)));
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return `<svg class="ecosystem-entry-sparkline" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Trailing network-wide weekly active address history"><polyline points="${points}"></polyline></svg>`;
}

function entryMarkup(snapshot) {
    const trackedRows = summaryRows(snapshot);
    const trackedLatest = metricFor(trackedRows.at(-1), 'all');
    const allAddressRows = networkSummaryRows(snapshot);
    const networkWeek = allAddressRows.at(-1);
    const networkLatest = metricFor(networkWeek, 'all');
    const networkPartial = metricFor(snapshot.networkActivity?.partialWeek, 'all');
    const leaders = summaryLeaders(snapshot);
    const completedWeek = snapshot.completeWeek?.weekStart || networkWeek?.weekStart;
    const layerUniverse = snapshot.universe?.layers || {};
    return `
        <div class="ecosystem-entry-heading">
            <div class="ecosystem-entry-title-line"><h2 class="stat-label" id="ecosystem-entry-title">Ecosystem Activity</h2><span>Weekly</span></div>
            <p>All active addresses plus the reviewed-dapp subset · completed Monday-to-Monday UTC week</p>
        </div>
        <div class="ecosystem-entry-kpis ecosystem-entry-grid" role="list" aria-label="Top apps, all active addresses, and reviewed-dapp activity">
            ${leaders.map(entryLeaderMarkup).join('')}
            <div class="ecosystem-entry-tile ecosystem-entry-summary ecosystem-entry-completed ecosystem-entry-network" role="listitem">
                <small>All active · ${escapeHtml(formatWeek(completedWeek))}</small>
                <strong class="ecosystem-entry-value">${escapeHtml(formatNumber(networkLatest?.activeWallets))}</strong>
                <em>${escapeHtml(networkSplit(networkWeek))}</em>
                <div class="ecosystem-entry-chart">${entrySparkline(allAddressRows)}<span>Network-wide weekly history</span></div>
            </div>
            <div class="ecosystem-entry-tile ecosystem-entry-summary" role="listitem">
                <small>Tracked-dapp activity</small>
                <strong>${escapeHtml(formatNumber(trackedLatest?.activeWallets))}</strong>
                <em>${escapeHtml(formatNumber(snapshot.universe?.eligibleApps))} apps · ${escapeHtml(formatNumber(layerUniverse.tezos))} L1 / ${escapeHtml(formatNumber(layerUniverse.etherlink))} L2</em>
            </div>
            <div class="ecosystem-entry-tile ecosystem-entry-summary is-partial" role="listitem">
                <small>All active · partial</small>
                <strong>${escapeHtml(formatNumber(networkPartial?.activeWallets))}</strong>
                <em>${escapeHtml(networkSplit(snapshot.networkActivity?.partialWeek))}</em>
            </div>
        </div>
    `;
}

function updateEntry(snapshot, { quiet = false } = {}) {
    const front = document.getElementById('ecosystem-entry-front');
    if (!front || !snapshot) return;
    const markup = entryMarkup(snapshot);
    if (quiet && front.dataset.ecosystemRendered === '1') quietlySyncHtml(front, markup);
    else front.innerHTML = markup;
    front.dataset.ecosystemRendered = '1';
    const card = document.getElementById('ecosystem-entry-card');
    if (card) card.dataset.updatedLabel = freshnessPresentation(snapshot).label;
    window.syncChamberEntryFooters?.(card);
    wireEntry(card);
}

function markRefreshFailure() {
    syncSnapshotStatus(document.getElementById('ecosystem-chamber-body'), savedSnapshot, lastRefreshError);
    const freshness = document.getElementById('ecosystem-freshness');
    if (freshness && lastSnapshot) {
        quietlySyncHtml(freshness, renderAgeingLabel(freshnessPresentation(lastSnapshot).label, lastSnapshot.generatedAt, sourceAgeLabel(lastSnapshot.generatedAt)));
        setChamberReadingState(document.getElementById('ecosystem-chamber-body'), 'watch');
        freshness.classList.add('is-stale');
    }
    const card = document.getElementById('ecosystem-entry-card');
    if (card && (lastSnapshot || lastEntrySummary)) {
        card.dataset.updatedLabel = `Last good ${sourceAgeLabel((lastSnapshot || lastEntrySummary).generatedAt)} · refresh failed · ${GENERATED_PROOFBOOK_SCHEDULE_LABEL}`;
        window.syncChamberEntryFooters?.(card);
    }
}

function isEcosystemRoute() {
    return window.location.pathname.replace(/\/+$/, '') === '/ecosystem';
}

function readRouteState() {
    if (!isEcosystemRoute()) return;
    const params = new URL(window.location.href).searchParams;
    const layer = params.get('layer');
    const range = params.get('range');
    if (LAYER_IDS.has(layer)) currentLayer = layer;
    if (RANGE_IDS.has(range)) currentRange = range;
    currentCategory = params.get('category') || 'all';
    currentApp = params.get('app') || '';
}

function updateRouteState() {
    if (!isEcosystemRoute()) return;
    const url = new URL(window.location.href);
    if (currentLayer === 'all') url.searchParams.delete('layer');
    else url.searchParams.set('layer', currentLayer);
    if (currentRange === '1y') url.searchParams.delete('range');
    else url.searchParams.set('range', currentRange);
    if (currentCategory === 'all') url.searchParams.delete('category');
    else url.searchParams.set('category', currentCategory);
    if (currentApp) url.searchParams.set('app', currentApp);
    else url.searchParams.delete('app');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function selectAndRender({ scrollDetail = false, focusDetail = false, focusApp = '' } = {}) {
    updateRouteState();
    renderBody(lastSnapshot);
    if (scrollDetail || focusDetail || focusApp) {
        requestAnimationFrame(() => {
            const body = document.getElementById('ecosystem-chamber-body');
            const target = document.getElementById('ecosystem-history-detail');
            if (focusDetail) {
                document.getElementById('ecosystem-detail-title')?.focus({ preventScroll: true });
            } else if (focusApp) {
                [...document.querySelectorAll('#ecosystem-activity-modal [data-ecosystem-app]')]
                    .find((candidate) => candidate.dataset.ecosystemApp === focusApp)
                    ?.focus({ preventScroll: true });
            }
            if (scrollDetail && body && target) {
                const scroll = getChamberScrollContainer(body);
                scroll.scrollTo({ top: scroll.scrollTop + target.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 62, behavior: 'smooth' });
            }
        });
    }
}

function bindBodyEvents(body) {
    if (!body || body.dataset.ecosystemEventsWired === '1') return;
    body.dataset.ecosystemEventsWired = '1';
    body.addEventListener('click', (event) => {
        const layer = event.target.closest('[data-ecosystem-layer]')?.dataset.ecosystemLayer;
        if (LAYER_IDS.has(layer)) {
            currentLayer = layer;
            if (currentApp && !lastSnapshot?.apps.find((app) => app.id === currentApp)?.layers.some((item) => item.id === layer) && layer !== 'all') currentApp = '';
            selectAndRender();
            document.getElementById(`ecosystem-tab-${currentLayer}`)?.focus({ preventScroll: true });
            return;
        }
        const range = event.target.closest('[data-ecosystem-range]')?.dataset.ecosystemRange;
        if (RANGE_IDS.has(range)) {
            currentRange = range;
            selectAndRender();
            body.querySelector(`[data-ecosystem-range="${currentRange}"]`)?.focus({ preventScroll: true });
            return;
        }
        const category = event.target.closest('[data-ecosystem-category]')?.dataset.ecosystemCategory;
        if (category) {
            currentCategory = category;
            if (currentApp && lastSnapshot?.apps.find((app) => app.id === currentApp)?.category !== category && category !== 'all') currentApp = '';
            selectAndRender();
            [...body.querySelectorAll('[data-ecosystem-category]')]
                .find((candidate) => candidate.dataset.ecosystemCategory === currentCategory)
                ?.focus({ preventScroll: true });
            return;
        }
        const appId = event.target.closest('[data-ecosystem-app]')?.dataset.ecosystemApp;
        if (appId && lastSnapshot?.apps.some((app) => app.id === appId)) {
            currentApp = appId;
            selectAndRender({ scrollDetail: true, focusDetail: true });
            return;
        }
        if (event.target.closest('[data-ecosystem-clear-app]')) {
            const previousApp = currentApp;
            currentApp = '';
            selectAndRender({ focusApp: previousApp });
            return;
        }
        if (event.target.closest('[data-ecosystem-retry]')) refreshEcosystemChamber({ quiet: false });
    });
    body.addEventListener('keydown', (event) => {
        const tab = event.target.closest('[role="tab"][data-ecosystem-layer]');
        if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const index = LAYERS.findIndex(({ id }) => id === tab.dataset.ecosystemLayer);
        let next = index;
        if (event.key === 'ArrowLeft') next = (index - 1 + LAYERS.length) % LAYERS.length;
        if (event.key === 'ArrowRight') next = (index + 1) % LAYERS.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = LAYERS.length - 1;
        currentLayer = LAYERS[next].id;
        selectAndRender();
        document.getElementById(`ecosystem-tab-${currentLayer}`)?.focus({ preventScroll: true });
    });
}

function ensureOverlay() {
    let overlay = document.getElementById('ecosystem-activity-modal');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'ecosystem-activity-modal';
    overlay.className = 'modal-overlay chamber-overlay ecosystem-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `
        <div class="modal-content modal-large chamber-content ecosystem-content" role="dialog" aria-modal="true" aria-labelledby="ecosystem-title">
            <button class="modal-close chamber-close" type="button" aria-label="Close Ecosystem Activity">&times;</button>
            <div class="ecosystem-body" id="ecosystem-chamber-body"></div>
        </div>
    `;
    overlay.querySelector('.chamber-close').addEventListener('click', closeEcosystemChamber);
    overlay.addEventListener('click', (event) => {
        if (event.target === overlay) closeEcosystemChamber();
    });
    bindBodyEvents(overlay.querySelector('.ecosystem-body'));
    document.body.appendChild(overlay);
    return overlay;
}

function refreshInterval() {
    const override = numeric(window.__ECOSYSTEM_CHAMBER_REFRESH_MS__);
    return override !== null && override >= 1000 ? override : DEFAULT_REFRESH_MS;
}

function stopRefreshTimer() {
    if (chamberTimer) window.clearInterval(chamberTimer);
    chamberTimer = null;
}

function startRefreshTimer() {
    stopRefreshTimer();
    chamberTimer = window.setInterval(() => {
        if (document.visibilityState !== 'visible') {
            refreshDeferred = true;
            return;
        }
        refreshEcosystemChamber({ quiet: true });
    }, refreshInterval());
}

function bindVisibilityRefresh() {
    if (visibilityReady) return;
    visibilityReady = true;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        if (entryRefreshDeferred) {
            entryRefreshDeferred = false;
            refreshEcosystemEntry({ quiet: true });
        }
        const overlayOpen = document.getElementById('ecosystem-activity-modal')?.classList.contains('active');
        if (!refreshDeferred && !overlayOpen) return;
        refreshDeferred = false;
        refreshEcosystemChamber({ quiet: true });
    });
}

async function refreshEcosystemEntry({ quiet = true } = {}) {
    if (document.visibilityState !== 'visible') {
        entryRefreshDeferred = true;
        return lastSnapshot || lastEntrySummary;
    }
    try {
        const summary = await fetchEntrySummary();
        if (document.visibilityState !== 'visible') {
            entryRefreshDeferred = true;
            return lastSnapshot || lastEntrySummary;
        }
        lastEntrySummary = summary;
        entryCheckedAt = Date.now();
        entryRefreshDeferred = false;
        if (!lastSnapshot) updateEntry(summary, { quiet });
        return lastSnapshot || summary;
    } catch (error) {
        if (document.visibilityState !== 'visible') {
            entryRefreshDeferred = true;
            return lastSnapshot || lastEntrySummary;
        }
        console.warn('Ecosystem Activity launcher projection refresh failed; retaining the last good launcher:', error);
        entryRefreshDeferred = true;
        const retained = lastEntrySummary || lastSnapshot;
        if (!retained) markEcosystemEntryUnavailable(error);
        return retained;
    }
}

function markEcosystemEntryUnavailable(error) {
    const card = document.getElementById('ecosystem-entry-card');
    if (!card) return;
    const value = card.querySelector('.ecosystem-entry-value');
    if (value) {
        value.textContent = 'Unavailable';
        value.setAttribute('role', 'status');
        value.setAttribute('aria-live', 'polite');
    }
    const kpis = card.querySelector('.ecosystem-entry-kpis');
    if (kpis) kpis.innerHTML = '<div class="ecosystem-entry-tile ecosystem-entry-summary"><small>Generated ledger</small><strong class="ecosystem-entry-value">Unavailable</strong><em>No verified launcher receipt</em></div>';
    const history = card.querySelector('.ecosystem-entry-empty');
    if (history) history.textContent = 'Open the Chamber to retry the weekly ledger.';
    card.classList.add('chamber-data-stale');
    card.dataset.updatedLabel = 'Unavailable · refresh failed · no last-good receipt';
    card.title = error?.message || 'Ecosystem launcher receipt unavailable';
    window.syncChamberEntryFooters?.(card);
}

async function refreshEcosystemChamber({ quiet = true, initial = false } = {}) {
    // Only a requested, not-yet-painted room may finish its initial load hidden.
    // All repeat rendering, network polling, and catch-up work remain gated.
    const mayRender = () => document.visibilityState === 'visible'
        || (initial && !lastSnapshot && document.getElementById('ecosystem-activity-modal')?.classList.contains('active'));
    if (!mayRender()) {
        refreshDeferred = true;
        return lastSnapshot;
    }
    if (chamberRefreshWork) return chamberRefreshWork;
    quiet = quiet || Boolean(lastSnapshot);
    chamberRefreshWork = (async () => {
        try {
            const hadRefreshError = Boolean(lastRefreshError);
            const result = await resolveEcosystemSnapshotRefresh();
            const { snapshot, changed } = result;
            if (!mayRender()) {
                pendingSnapshotRefresh = result;
                refreshDeferred = true;
                return lastSnapshot;
            }
            pendingSnapshotRefresh = null;
            lastSnapshot = snapshot;
            savedSnapshot = false;
            lastRefreshError = '';
            refreshDeferred = document.visibilityState !== 'visible';
            if (document.visibilityState === 'visible') {
                if (changed || hadRefreshError) updateEntry(snapshot, { quiet: true });
                else syncEcosystemFreshness(snapshot);
            }
            if ((changed || hadRefreshError) && document.getElementById('ecosystem-activity-modal')?.classList.contains('active')) {
                renderBody(snapshot, { quiet });
            }
            return snapshot;
        } catch (error) {
            if (!mayRender()) {
                refreshDeferred = true;
                return lastSnapshot;
            }
            console.warn('Ecosystem Activity snapshot refresh failed:', error);
            lastRefreshError = error?.message || String(error);
            markRefreshFailure();
            const body = document.getElementById('ecosystem-chamber-body');
            if (!lastSnapshot && body && document.getElementById('ecosystem-activity-modal')?.classList.contains('active')) renderError(body);
            return lastSnapshot;
        }
    })().finally(() => { chamberRefreshWork = null; });
    return chamberRefreshWork;
}

function ensureEntryCard() {
    const existing = document.getElementById('ecosystem-entry-card');
    if (existing) return existing;
    const grid = document.getElementById('chambers-grid');
    if (!grid) return null;
    const card = document.createElement('article');
    card.id = 'ecosystem-entry-card';
    card.className = 'stat-card chamber-entry-card chamber-entry-wide chamber-entry-live ecosystem-entry-card';
    card.dataset.chamberEntrySize = 'wide';
    card.innerHTML = `
        <button class="card-copy-link" type="button" data-copy-hash="#ecosystem" aria-label="Copy Ecosystem Activity direct link" title="Copy Ecosystem Activity link">&#128279;</button>
        <div class="card-inner">
            <div class="card-front chamber-entry-front ecosystem-entry-front" id="ecosystem-entry-front">
                <div class="ecosystem-entry-heading"><div class="ecosystem-entry-title-line"><h2 class="stat-label" id="ecosystem-entry-title">Ecosystem Activity</h2><span>Weekly</span></div><p>All active addresses plus the reviewed-dapp subset · completed Monday-to-Monday UTC week</p></div>
                <div class="ecosystem-entry-kpis ecosystem-entry-grid" aria-busy="true">
                    ${`<div class="ecosystem-entry-tile ecosystem-entry-leader"><small>${pendingText('#1 app · NFT · Tezos L1')}</small><strong>${pendingText('App name')}</strong><em>${pendingText('000 active wallets')}</em></div>`.repeat(3)}
                    <div class="ecosystem-entry-tile ecosystem-entry-summary ecosystem-entry-completed ecosystem-entry-network"><small>All active · ${pendingText('Dec 00, 0000')}</small><strong class="ecosystem-entry-value">${pendingText('0,000')}</strong><em>${pendingText('0,000 L1 · 0,000 Etherlink')}</em><div class="ecosystem-entry-chart"><div class="ecosystem-entry-empty">${pendingText('Weekly history')}</div><span>Network-wide weekly history</span></div></div>
                    <div class="ecosystem-entry-tile ecosystem-entry-summary"><small>Tracked-dapp activity</small><strong>${pendingText('0,000')}</strong><em>${pendingText('00 apps · 00 L1 / 0 L2')}</em></div>
                    <div class="ecosystem-entry-tile ecosystem-entry-summary is-partial"><small>All active · partial</small><strong>${pendingText('0,000')}</strong><em>${pendingText('0,000 L1 · 0,000 Etherlink')}</em></div>
                </div>
            </div>
        </div>
    `;
    grid.appendChild(card);
    return card;
}

function wireEntry(card) {
    if (!card) return;
    wireChamberLauncher(card, {
        open: openEcosystemChamber,
        label: 'Open Ecosystem Activity',
        titleSelector: '#ecosystem-entry-title, .stat-label'
    });
}

export async function openEcosystemChamber({ isCurrent = () => true } = {}) {
    const opening = ++openEpoch;
    const cached = !lastSnapshot ? snapshotCache.read() : null;
    await ensureEcosystemCss();
    if (opening !== openEpoch || !isCurrent()) return;
    bindVisibilityRefresh();
    readRouteState();
    const overlay = ensureOverlay();
    const body = overlay.querySelector('.ecosystem-body');
    overlay.classList.add('active');
    pageScroll.lock();
    if (lastSnapshot) renderBody(lastSnapshot);
    else renderLoading(body);
    getChamberScrollContainer(body).scrollTop = 0;
    activateChamberDialog(overlay, {
        close: closeEcosystemChamber,
        dialogSelector: '.ecosystem-content',
        titleId: 'ecosystem-title',
        label: 'Ecosystem Activity',
        initialFocusSelector: '.chamber-close'
    });
    const retained = await cached;
    if (opening !== openEpoch || !overlay.classList.contains('active')) return;
    if (!lastSnapshot && retained) {
        lastSnapshot = retained.snapshot;
        lastEntrySummary ||= retained.summary;
        savedSnapshot = true;
        renderBody(lastSnapshot, { quiet: true });
    }
    await refreshEcosystemChamber({ quiet: true, initial: true });
    if (opening === openEpoch && overlay.classList.contains('active')) startRefreshTimer();
}

export function closeEcosystemChamber() {
    const overlay = document.getElementById('ecosystem-activity-modal');
    if (!requestChamberClose(overlay)) return;
    openEpoch += 1;
    stopRefreshTimer();
    overlay?.classList.remove('active');
    deactivateChamberDialog(overlay);
    pageScroll.unlock();
}

export function initEcosystemChamber() {
    ensureEcosystemCss().catch((error) => console.warn('Ecosystem Activity styles unavailable', error));
    bindVisibilityRefresh();
    const card = ensureEntryCard();
    wireEntry(card);
    if (lastSnapshot) updateEntry(lastSnapshot);
    else if (lastEntrySummary) updateEntry(lastEntrySummary);
    else if (document.visibilityState === 'visible') refreshEcosystemEntry({ quiet: false });
    else entryRefreshDeferred = true;
}

export { refreshEcosystemEntry as refreshChamberPreview };

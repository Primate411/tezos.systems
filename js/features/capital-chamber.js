import { pendingText, settlePendingText } from '../ui/text-loading.js';
import { paintChamberFrame } from '../ui/chamber-frame.js';
import framePlan from '../ui/chamber-plans/capital.mjs';
import { setChamberReadingState, renderAgeingLabel, renderChamberDisclosure, renderChamberRows, renderChamberVerdict, renderChamberGuide, syncChamberReading } from '../ui/chamber-reading.js';
import { renderChamberHeader } from '../ui/chamber-header.js';
/**
 * Capital Chamber
 *
 * A public-source, generated intelligence surface for the Tezos system. The
 * browser deliberately reads one bounded first-party snapshot; source crawling
 * and heavy aggregation stay in scripts/refresh-capital-data.mjs.
 */

import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { createChamberSnapshotCache } from '../core/chamber-snapshot-cache.js';
import { snapshotStatusMarkup, syncSnapshotStatus } from '../ui/chamber-skeleton.js';
import { versionedAsset } from '../core/asset-version.js';
import { GENERATED_PROOFBOOK_SCHEDULE_LABEL } from '../core/freshness-contracts.mjs';
import { sha256Text, stableJsonValue } from '../core/sha256.js?serialization=1';
import { assertSnapshotMatchesProjection } from '../core/snapshot-receipt.js';
import { fetchGeneratedSnapshot } from '../core/generated-snapshot.js';
import { directionClass, escapeHtml, formatCompact, formatFreshnessStamp, formatSourceTimestamp, numeric, sourceAgeLabel } from '../core/utils.js';
import {
    getChamberScrollContainer,
    activateChamberDialog,
    deactivateChamberDialog,
    requestChamberClose,
    focusChamberTab,
    wireChamberLauncher,
    createPageScrollLock
} from '../ui/chamber-accessibility.js';
import { ensureChamberStylesheet } from '../ui/chamber-styles.js';

const snapshotCache = createChamberSnapshotCache({
    key: 'capital', validateSnapshot, validateSummary: validateEntrySummary,
    receiptFor: (summary) => summary.source
});

const CAPITAL_CSS_URL = versionedAsset('/css/capital.min.css');
const MARKET_ROOM_CSS_URL = versionedAsset('/css/market-room.min.css');
const CAPITAL_SNAPSHOT_URL = '/data/capital-snapshot.json';
const CAPITAL_ENTRY_SUMMARY_URL = '/data/capital-entry-summary.json';
const DEFAULT_REFRESH_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

const VIEWS = Object.freeze([
    { id: 'system', label: 'Overview' },
    { id: 'markets', label: 'XTZ' },
    { id: 'assets', label: 'Protocols' },
    { id: 'art', label: 'Art' }
]);
const VIEW_IDS = new Set(VIEWS.map(({ id }) => id));

const RANGES = Object.freeze([
    { id: '30D', label: '30D', days: 30 },
    { id: '3M', label: '3M', days: 90 },
    { id: '6M', label: '6M', days: 183 },
    { id: '1Y', label: '1Y', days: 365 },
    { id: '2Y', label: '2Y', days: 730 }
]);
const RANGE_BY_ID = new Map(RANGES.map((range) => [range.id, range]));
const AVAILABLE_RANGES = Object.freeze({
    system: new Set(RANGES.map(({ id }) => id)),
    markets: new Set(['30D', '3M', '6M', '1Y']),
    assets: new Set(),
    art: new Set(['30D'])
});

let currentView = 'system';
let currentRange = '30D';
let lastSnapshot = null;
let lastEntrySummary = null;
let entryCheckedAt = 0;
let lastRefreshError = '';
let savedSnapshot = false;
let openEpoch = 0;
let chamberRefreshWork = null;
let pendingSnapshotRefresh = null;
let activeFetch = null;
let activeEntryFetch = null;
let chamberTimer = null;
let visibilityReady = false;
let refreshDeferred = false;
let entryRefreshDeferred = false;
const pageScroll = createPageScrollLock();

function sum(values, { requireAll = false } = {}) {
    const normalized = values.map(numeric);
    const available = normalized.filter((value) => value !== null);
    if (!available.length || (requireAll && available.length !== normalized.length)) return null;
    return available.reduce((total, value) => total + value, 0);
}

function formatNumber(value, maximumFractionDigits = 0) {
    const number = numeric(value);
    if (number === null) return 'Unavailable';
    return number.toLocaleString('en-US', { maximumFractionDigits });
}

/** Fees and gas sit far below one, where the compact form would print 0. */
function formatSmall(value) {
    return Number(value).toLocaleString('en-US', { maximumSignificantDigits: 3 });
}

function formatUsd(value, compact = true) {
    const number = numeric(value);
    if (number === null) return 'Unavailable';
    if (compact && Math.abs(number) >= 1000) return `$${formatCompact(number, 2)}`;
    const digits = Math.abs(number) < 1 ? 4 : 2;
    return number.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: digits
    });
}

function formatXtz(value) {
    const number = numeric(value);
    return number === null ? 'Unavailable' : `${formatCompact(number, 2)} ꜩ`;
}

function formatXtzExact(value, maximumFractionDigits = 6) {
    const number = numeric(value);
    if (number === null) return 'Unavailable';
    return `${number.toLocaleString('en-US', {
        minimumFractionDigits: number !== 0 && Math.abs(number) < .01 ? Math.min(3, maximumFractionDigits) : 0,
        maximumFractionDigits
    })} ꜩ`;
}

function formatMutezAsXtz(value, maximumFractionDigits = 6) {
    const number = numeric(value);
    return number === null ? 'Unavailable' : formatXtzExact(number / 1_000_000, maximumFractionDigits);
}

function formatGwei(value) {
    const number = numeric(value);
    return number === null ? 'Unavailable' : `${number.toLocaleString('en-US', { maximumFractionDigits: 3 })} gwei`;
}

function formatPct(value, { signed = false } = {}) {
    const number = numeric(value);
    if (number === null) return 'Unavailable';
    const prefix = signed && number > 0 ? '+' : '';
    return `${prefix}${number.toFixed(2)}%`;
}

function formatDate(value) {
    const timestamp = Date.parse(value);
    if (!Number.isFinite(timestamp)) return 'Unavailable';
    return new Date(timestamp).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC'
    });
}

function priceFreshnessLabel(snapshot) {
    const coin = snapshot?.markets?.xtz?.coin || {};
    const source = snapshot?.sources?.coingecko || {};
    const observedAt = coin.lastUpdated || source.retrievedAt;
    const sourceStatus = source.status || coin.sourceStatus || 'unavailable';
    if (!Number.isFinite(Date.parse(observedAt || ''))) return 'CoinGecko · observation time unavailable';
    const label = sourceStatus === 'ok'
        ? 'CoinGecko'
        : sourceStatus === 'stale'
            ? 'last-good CoinGecko'
            : 'CoinGecko unavailable';
    return formatFreshnessStamp(observedAt, { source: label });
}

function truncate(value, length = 20) {
    const text = String(value ?? '');
    if (text.length <= length) return text;
    return `${text.slice(0, Math.max(6, length - 7))}…${text.slice(-6)}`;
}

function ensureCapitalCss() {
    return Promise.all([
        ensureChamberStylesheet('capital-css', CAPITAL_CSS_URL),
        ensureChamberStylesheet('market-room-css', MARKET_ROOM_CSS_URL)
    ]);
}

async function validateSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object' || snapshot.schemaVersion !== 1) {
        throw new Error('Capital snapshot schemaVersion 1 is required.');
    }
    if (!snapshot.generatedAt
        || !Number.isFinite(Date.parse(snapshot.generatedAt))
        || !/^[0-9a-f]{64}$/.test(snapshot.contentHash || '')
        || !snapshot.sources
        || !Array.isArray(snapshot.defi?.chains)
        || !snapshot.network?.tezos
        || !snapshot.network?.etherlink
        || !snapshot.markets?.xtz
        || !snapshot.rwa
        || !snapshot.art
        || !snapshot.development) {
        throw new Error('Capital snapshot is missing required generated sections.');
    }
    const { contentHash, ...unsigned } = snapshot;
    const actualHash = await sha256Text(JSON.stringify(stableJsonValue(unsigned)));
    if (actualHash.toLowerCase() !== contentHash.toLowerCase()) {
        throw new Error('Capital snapshot failed its SHA-256 integrity receipt.');
    }
    return snapshot;
}

async function validateEntrySummary(summary) {
    if (!summary || typeof summary !== 'object' || summary.schemaVersion !== 1) {
        throw new Error('Capital entry summary schemaVersion 1 is required.');
    }
    if (!summary.generatedAt
        || !Number.isFinite(Date.parse(summary.generatedAt))
        || !/^[0-9a-f]{64}$/.test(summary.contentHash || '')
        || summary.source?.path !== 'data/capital-snapshot.json'
        || !/^[0-9a-f]{64}$/.test(summary.source?.contentHash || '')
        || !/^[0-9a-f]{64}$/.test(summary.source?.fileSha256 || '')
        || !Array.isArray(summary.defi?.chains)
        || !summary.markets?.xtz?.coin
        || !Array.isArray(summary.markets?.xtz?.priceHistory?.usd)
        || summary.source?.schemaVersion !== 1
        || summary.source?.generatedAt !== summary.generatedAt) {
        throw new Error('Capital entry summary is missing its projection receipt or launcher fields.');
    }
    const chains = new Map(summary.defi.chains.map((row) => [row?.id, row]));
    for (const id of ['tezos', 'etherlink']) {
        const row = chains.get(id);
        if (numeric(row?.tvl?.currentUsd) === null || numeric(row?.stablecoins?.currentUsd) === null) {
            throw new Error(`Capital entry summary is missing ${id} launcher values.`);
        }
    }
    const history = summary.markets.xtz.priceHistory.usd;
    if (numeric(summary.markets.xtz.coin.currentPriceUsd) === null
        || numeric(summary.markets.xtz.coin.change24hPct) === null
        || !Number.isFinite(Date.parse(summary.markets.xtz.coin.lastUpdated || ''))
        || !['ok', 'stale', 'unavailable'].includes(summary.markets.xtz.coin.sourceStatus)
        || history.length < 2
        || history.some((row) => !Number.isFinite(Date.parse(row?.date)) || numeric(row?.value) === null)) {
        throw new Error('Capital entry summary has invalid XTZ launcher history.');
    }
    const { contentHash, ...unsigned } = summary;
    const actualHash = await sha256Text(JSON.stringify(stableJsonValue(unsigned)));
    if (actualHash.toLowerCase() !== contentHash.toLowerCase()) {
        throw new Error('Capital entry summary failed its SHA-256 integrity receipt.');
    }
    return summary;
}

function fetchCapitalSnapshot(summary = lastEntrySummary) {
    if (activeFetch) return activeFetch;
    const sourceReceipt = summary?.source || null;
    activeFetch = fetchGeneratedSnapshot(CAPITAL_SNAPSHOT_URL)
        .then(async ({ value: snapshot, text: sourceText, fileSha256 }) => {
            await validateSnapshot(snapshot);
            await assertSnapshotMatchesProjection(snapshot, sourceText, sourceReceipt, { label: 'Capital snapshot' });
            void snapshotCache.save(sourceText, summary, { snapshot, fileSha256: fileSha256 || sourceReceipt?.fileSha256 || null });
            return snapshot;
        })
        .finally(() => {
            activeFetch = null;
        });
    return activeFetch;
}

function fetchCapitalEntrySummary() {
    if (activeEntryFetch) return activeEntryFetch;
    activeEntryFetch = fetch(CAPITAL_ENTRY_SUMMARY_URL, {
        cache: 'no-cache',
        headers: { Accept: 'application/json' }
    })
        .then((response) => {
            if (!response.ok) throw new Error(`Capital entry summary HTTP ${response.status}`);
            return response.json();
        })
        .then(validateEntrySummary)
        .finally(() => {
            activeEntryFetch = null;
        });
    return activeEntryFetch;
}

function capitalSnapshotHash(summary) {
    return String(summary?.source?.contentHash || '').toLowerCase();
}

async function resolveCapitalSnapshotRefresh() {
    const checkedAt = Date.now();
    const queued = pendingSnapshotRefresh;
    if (queued && checkedAt - queued.checkedAt < refreshInterval()) return queued;
    let summary = lastEntrySummary;

    // Once a complete snapshot is resident, the compact projection is the
    // change detector. A first open may reuse the projection already verified
    // for the launcher rather than issuing the same small request twice.
    if (lastSnapshot || !summary || lastRefreshError || checkedAt - entryCheckedAt >= refreshInterval()) {
        try {
            summary = await fetchCapitalEntrySummary();
            lastEntrySummary = summary;
        } catch (error) {
            if (lastSnapshot || summary) throw error;
            console.warn('Capital Chamber summary poll failed during open; trying the complete snapshot:', error);
            summary = null;
        }
    }

    const projectedHash = capitalSnapshotHash(summary);
    const loadedHash = String(lastSnapshot?.contentHash || '').toLowerCase();
    if (lastSnapshot && projectedHash && projectedHash === loadedHash) {
        return { snapshot: lastSnapshot, changed: false, checkedAt };
    }
    if (lastSnapshot && projectedHash) {
        const projectedAt = Date.parse(summary?.source?.generatedAt || summary?.generatedAt || '');
        const loadedAt = Date.parse(lastSnapshot.generatedAt || '');
        if (!Number.isFinite(projectedAt) || !Number.isFinite(loadedAt) || projectedAt <= loadedAt) {
            throw new Error('Capital launcher projection is not newer than the loaded snapshot; retaining last-good data.');
        }
    }

    // After a long absence recheck the projection. Reuse the verified bytes
    // only if both receipts still identify the queued publication.
    const fileSha256 = summary?.source?.fileSha256;
    if (fileSha256 && fileSha256 === queued?.fileSha256 && projectedHash === queued.snapshot.contentHash) {
        return { ...queued, checkedAt };
    }
    return { snapshot: await fetchCapitalSnapshot(summary), changed: true, fileSha256, checkedAt };
}

function chain(snapshot, id) {
    return snapshot.defi?.chains?.find((row) => row.id === id) || {};
}

function normalizePoints(rows, valueKey = 'value') {
    return (Array.isArray(rows) ? rows : [])
        .map((row) => ({
            date: row?.date || row?.timestamp,
            timestamp: Date.parse(row?.date || row?.timestamp),
            value: numeric(row?.[valueKey])
        }))
        .filter((point) => Number.isFinite(point.timestamp) && point.value !== null)
        .sort((a, b) => a.timestamp - b.timestamp);
}

function pointsForRange(rows, valueKey, rangeId = currentRange) {
    const points = normalizePoints(rows, valueKey);
    const days = RANGE_BY_ID.get(rangeId)?.days;
    if (!points.length || !days) return points;
    const cutoff = points.at(-1).timestamp - (days * DAY_MS);
    return points.filter((point) => point.timestamp >= cutoff);
}

function downsample(points, maxPoints = 180) {
    if (points.length <= maxPoints) return points;
    const step = (points.length - 1) / (maxPoints - 1);
    return Array.from({ length: maxPoints }, (_, index) => points[Math.round(index * step)]);
}

function renderChart(series, label, format = formatCompact) {
    const usable = series
        .map((item) => ({ ...item, points: downsample(item.points || []) }))
        .filter((item) => item.points.length);
    if (!usable.length) {
        return `<div class="capital-chart-empty">No comparable points are available in this snapshot.</div>`;
    }

    const values = usable.flatMap((item) => item.points.map((point) => point.value));
    let min = Math.min(...values);
    let max = Math.max(...values);
    if (min === max) {
        min -= Math.abs(min || 1) * .05;
        max += Math.abs(max || 1) * .05;
    }
    const allTimes = usable.flatMap((item) => item.points.map((point) => point.timestamp));
    const firstTime = Math.min(...allTimes);
    const lastTime = Math.max(...allTimes);
    const timeSpan = Math.max(1, lastTime - firstTime);
    const x = (timestamp) => 34 + (((timestamp - firstTime) / timeSpan) * 704);
    const y = (value) => 156 - (((value - min) / (max - min)) * 136);
    const pathFor = (points) => points.map((point, index) => `${index ? 'L' : 'M'}${x(point.timestamp).toFixed(2)},${y(point.value).toFixed(2)}`).join(' ');
    const firstPath = pathFor(usable[0].points);
    const firstStartX = x(usable[0].points[0].timestamp).toFixed(2);
    const firstEndX = x(usable[0].points.at(-1).timestamp).toFixed(2);
    const grid = [20, 65, 110, 156].map((gridY) => `<line class="capital-chart-grid" x1="34" y1="${gridY}" x2="738" y2="${gridY}"></line>`).join('');
    const paths = usable.map((item) => `<path class="capital-chart-line" stroke="${escapeHtml(item.color)}" d="${pathFor(item.points)}"></path>`).join('');
    const legend = usable.map((item) => `<span style="--legend-color:${escapeHtml(item.color)}">${escapeHtml(item.label)}</span>`).join('');

    return `
        <div class="capital-chart" role="img" aria-label="${escapeHtml(label)}">
            <svg viewBox="34 14 704 146" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                ${grid}
                <path class="capital-chart-area" fill="${escapeHtml(usable[0].color)}" d="${firstPath} L${firstEndX},166 L${firstStartX},166 Z"></path>
                ${paths}
            </svg>
            <span class="room-axis" style="top:0">${escapeHtml(format(max))}</span>
            <span class="room-axis" style="top:136px">${escapeHtml(format(min))}</span>
            <div class="room-dates"><span>${escapeHtml(formatDate(new Date(firstTime).toISOString()))}</span><span>${escapeHtml(formatDate(new Date(lastTime).toISOString()))}</span></div>
            ${usable.length > 1 ? `<div class="room-legend">${legend}</div>` : ''}
        </div>
    `;
}

function priceHistoryModel(rows, rangeId) {
    // The history is already bounded to daily closes. Draw every close, including single-day extrema.
    const points = pointsForRange(rows, 'value', rangeId);
    if (points.length < 2) return null;
    const values = points.map((point) => point.value);
    const first = points[0];
    const latest = points.at(-1);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const spread = Math.max(high - low, Math.abs(high || 1) * .02);
    const floor = Math.max(0, low - (spread * .08));
    const ceiling = high + (spread * .08);
    const changePct = first.value === 0 ? null : ((latest.value / first.value) - 1) * 100;
    return { points, first, latest, low, high, floor, ceiling, changePct };
}

function priceHistoryLabel(model, rangeId) {
    return `XTZ USD ${rangeId} daily close history from ${formatDate(model.first.date)} to ${formatDate(model.latest.date)}. Open ${formatUsd(model.first.value, false)}, latest ${formatUsd(model.latest.value, false)}, high ${formatUsd(model.high, false)}, low ${formatUsd(model.low, false)}, range return ${formatPct(model.changePct, { signed: true })}.`;
}

function renderPriceHistory(rows, rangeId, market = {}) {
    const model = priceHistoryModel(rows, rangeId);
    if (!model) return '<div class="capital-chart-empty">No comparable XTZ price history is available in this snapshot.</div>';

    const left = 70;
    const right = 1012;
    const top = 24;
    const bottom = 238;
    const timeSpan = Math.max(1, model.latest.timestamp - model.first.timestamp);
    const valueSpan = Math.max(Number.EPSILON, model.ceiling - model.floor);
    const x = (timestamp) => left + (((timestamp - model.first.timestamp) / timeSpan) * (right - left));
    const y = (value) => bottom - (((value - model.floor) / valueSpan) * (bottom - top));
    const path = model.points.map((point, index) => `${index ? 'L' : 'M'}${x(point.timestamp).toFixed(2)},${y(point.value).toFixed(2)}`).join(' ');
    const firstX = x(model.first.timestamp).toFixed(2);
    const lastX = x(model.latest.timestamp).toFixed(2);
    const lastY = y(model.latest.value).toFixed(2);
    const gridRatios = [0, .333, .667, 1];
    const grid = gridRatios.map((ratio) => `<line class="capital-chart-grid" x1="${left}" y1="${(top + ((bottom - top) * ratio)).toFixed(2)}" x2="${right}" y2="${(top + ((bottom - top) * ratio)).toFixed(2)}"></line>`).join('');
    const axis = gridRatios.map((ratio) => `<span class="room-axis" style="top:${(ratio * 100).toFixed(1)}%">${escapeHtml(formatUsd(model.ceiling - ((model.ceiling - model.floor) * ratio), false))}</span>`).join('');

    return `
        <div class="capital-price-history">
            <div class="capital-chart capital-featured-price-chart" role="img" aria-label="${escapeHtml(priceHistoryLabel(model, rangeId))}">
                <svg viewBox="${left} ${top} ${right - left} ${bottom - top}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                    <defs>
                        <linearGradient id="capital-price-area-gradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stop-color="#69e7c3" stop-opacity=".28"></stop>
                            <stop offset="100%" stop-color="#69e7c3" stop-opacity="0"></stop>
                        </linearGradient>
                    </defs>
                    ${grid}
                    <path class="capital-price-area" d="${path} L${lastX},${bottom} L${firstX},${bottom} Z"></path>
                    <path class="capital-price-line" d="${path}"></path>
                </svg>
                ${axis}
            </div>
            <div class="room-dates"><span>${escapeHtml(formatDate(model.first.date))}</span><span>${escapeHtml(formatDate(model.latest.date))}</span></div>
            <div class="chamber-stats capital-price-summary">
                <div><span>Open</span><strong>${escapeHtml(formatUsd(model.first.value, false))}</strong></div>
                <div><span>High</span><strong>${escapeHtml(formatUsd(model.high, false))}</strong></div>
                <div><span>Low</span><strong>${escapeHtml(formatUsd(model.low, false))}</strong></div>
                <div><span>Latest</span><strong>${escapeHtml(formatUsd(model.latest.value, false))}</strong></div>
                <div class="${directionClass(model.changePct)}"><span>Change</span><strong>${escapeHtml(formatPct(model.changePct, { signed: true }))}</strong></div>
            </div>
        </div>
    `;
}

function renderEntryPriceHistory(rows) {
    const rangeId = '3M';
    const model = priceHistoryModel(rows, rangeId);
    if (!model) return '<div class="capital-entry-price-empty">90D XTZ history unavailable</div>';
    const width = 760;
    const height = 48;
    const top = 4;
    const bottom = 44;
    const timeSpan = Math.max(1, model.latest.timestamp - model.first.timestamp);
    const valueSpan = Math.max(Number.EPSILON, model.ceiling - model.floor);
    const x = (timestamp) => ((timestamp - model.first.timestamp) / timeSpan) * width;
    const y = (value) => bottom - (((value - model.floor) / valueSpan) * (bottom - top));
    const path = model.points.map((point, index) => `${index ? 'L' : 'M'}${x(point.timestamp).toFixed(2)},${y(point.value).toFixed(2)}`).join(' ');
    const lastX = x(model.latest.timestamp).toFixed(2);
    const lastY = y(model.latest.value).toFixed(2);
    return `
        <div class="capital-entry-price-chart" role="img" aria-label="${escapeHtml(priceHistoryLabel(model, '90D'))}">
            <div class="capital-entry-price-copy" aria-hidden="true">
                <span>XTZ / USD</span>
                <strong class="${directionClass(model.changePct)}">90D ${escapeHtml(formatPct(model.changePct, { signed: true }))}</strong>
            </div>
            <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <path class="capital-entry-price-area" d="${path} L${lastX},${height} L0,${height} Z"></path>
                <path class="capital-entry-price-line" d="${path}"></path>
                <circle class="capital-entry-price-end" cx="${lastX}" cy="${lastY}" r="3"></circle>
            </svg>
        </div>
    `;
}


function figures(rows) {
    return `<div class="chamber-stats">${rows.map(([label, value, detail = '']) => `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong>${detail ? `<small>${escapeHtml(detail)}</small>` : ''}</div>`).join('')}</div>`;
}

/** Columns are [label, className]; every table opens on its first rows. */
function table(key, caption, columns, rows, limit = 8) {
    const list = renderChamberRows(`capital-${key}`, rows, { limit, tag: 'tbody' });
    return `<div class="room-table-wrap"><table class="chamber-table room-table">
        <caption class="sr-only">${escapeHtml(caption)}</caption>
        <thead><tr>${columns.map(([label, className = '']) => `<th${className ? ` class="${className}"` : ''}>${escapeHtml(label)}</th>`).join('')}</tr></thead>
        <tbody>${list.rows || `<tr><td colspan="${columns.length}">Nothing to show in this snapshot.</td></tr>`}</tbody>
    </table></div>${list.more}`;
}

function panel(title, content, note = '', className = '') {
    return `
        <section class="room-panel${className ? ` ${escapeHtml(className)}` : ''}">
            <h3>${escapeHtml(title)}</h3>
            ${note ? `<p class="room-note">${escapeHtml(note)}</p>` : ''}
            ${content}
        </section>
    `;
}

function renderRangeControl(view) {
    const available = AVAILABLE_RANGES[view];
    if (!available?.size) return '';
    const ranges = RANGES.filter((range) => available.has(range.id));
    const selected = available.has(currentRange) ? currentRange : [...available].at(-1) || '30D';
    if (ranges.length === 1) return '';
    return `
        <div class="room-range" role="group" aria-label="Chart range">
            ${ranges.map((range) => `<button class="capital-range-btn" type="button" data-capital-range="${range.id}" aria-pressed="${selected === range.id}">${range.label}</button>`).join('')}
        </div>
    `;
}

function effectiveRange(view) {
    const available = AVAILABLE_RANGES[view];
    if (available?.has(currentRange)) return currentRange;
    return view === 'markets' ? '1Y' : '30D';
}

function returnFromHistory(rows, period) {
    const points = normalizePoints(rows, 'value');
    if (points.length < 2) return null;
    const end = points.at(-1);
    let targetTimestamp;
    const dayOffsets = { '24h': 1, '7d': 7, '30d': 30, '90d': 90, '180d': 180, '365d': 365 };
    if (dayOffsets[period]) targetTimestamp = end.timestamp - (dayOffsets[period] * DAY_MS);
    if (!Number.isFinite(targetTimestamp)) return null;
    const start = points.reduce((candidate, point) => (
        Math.abs(point.timestamp - targetTimestamp) < Math.abs(candidate.timestamp - targetTimestamp) ? point : candidate
    ), points[0]);
    if (!start?.value || start.timestamp === end.timestamp) return null;
    if (period === '365d' && end.timestamp - start.timestamp < 350 * DAY_MS) return null;
    return ((end.value / start.value) - 1) * 100;
}

function renderReturnMatrix(snapshot) {
    const history = snapshot.markets.xtz?.priceHistory || {};
    const rows = ['24h', '7d', '30d', '90d', '180d', '365d'].map((period) => `
        <tr>
            <td>${period}</td>
            ${['usd', 'btc', 'eth'].map((quote) => {
                const value = returnFromHistory(history[quote], period);
                return `<td class="is-number ${directionClass(value)}">${value === null ? '—' : escapeHtml(formatPct(value, { signed: true }))}</td>`;
            }).join('')}
        </tr>
    `);
    return table('returns', 'XTZ returns from daily closes', [['Over'], ['In USD', 'is-number'], ['In BTC', 'is-number'], ['In ETH', 'is-number']], rows);
}

function tickerQuality(ticker) {
    const spread = numeric(ticker.bidAskSpreadPct);
    const up = numeric(ticker.costToMoveUpUsd);
    const down = numeric(ticker.costToMoveDownUsd);
    if (ticker.isStale || ticker.isAnomaly || (spread !== null && spread > 5) || up === 0 || down === 0) {
        return { id: 'bad', label: 'Set aside' };
    }
    if (ticker.trustScore === 'red' || ticker.trustScore == null || (spread !== null && spread > 1.5) || (up !== null && up < 1000) || (down !== null && down < 1000)) {
        return { id: 'warn', label: 'Review' };
    }
    return { id: 'good', label: 'Usable' };
}

function renderTickerTable(key, tickers, caption) {
    const rows = tickers.map((ticker) => `
            <tr class="capital-market-row">
                <td>${escapeHtml(ticker.market || 'Unknown')}<small>${escapeHtml(`${ticker.base || 'XTZ'}/${ticker.target || '—'}`)}</small></td>
                <td class="is-number">${escapeHtml(formatUsd(ticker.convertedVolumeUsd))}</td>
                <td class="is-number is-extra">${escapeHtml(formatPct(ticker.bidAskSpreadPct))}</td>
                <td class="is-number is-extra">${escapeHtml(formatUsd(ticker.costToMoveUpUsd))}</td>
                <td class="is-number is-extra">${escapeHtml(formatUsd(ticker.costToMoveDownUsd))}</td>
                <td class="is-number"><span class="capital-quality is-${tickerQuality(ticker).id}">${tickerQuality(ticker).label}</span></td>
            </tr>
        `);
    return table(key, caption, [['Venue'], ['24h volume', 'is-number'], ['Spread', 'is-number is-extra'], ['To move +2%', 'is-number is-extra'], ['To move −2%', 'is-number is-extra'], ['Check', 'is-number']], rows);
}

function renderSystem(snapshot) {
    const range = effectiveRange('system');
    const tezos = chain(snapshot, 'tezos');
    const etherlink = chain(snapshot, 'etherlink');
    const tzAccounts = snapshot.network.tezos?.accounts || {};
    const tzTransactions = snapshot.network.tezos?.transactions || {};
    const tzFees = snapshot.network.tezos?.fees || {};
    const l2Counters = snapshot.network.etherlink?.counters || {};
    const l2Series = snapshot.network.etherlink?.series || {};
    const octez = snapshot.development?.octez || {};
    const latestL1FeeDay = tzFees.latestCompletedDay || {};
    const latestCompleteL2FeeDay = [...(l2Series.transactionFees || [])].reverse().find((row) => !row.approximate) || {};
    const latestCompleteL2AverageFee = [...(l2Series.averageTransactionFee || [])].reverse().find((row) => !row.approximate) || {};
    const completedL2TransactionFees = (l2Series.transactionFees || []).filter((row) => !row.approximate);
    const completedL2AverageFees = (l2Series.averageTransactionFee || []).filter((row) => !row.approximate);
    const completedL2GasPrices = (l2Series.averageGasPrice || []).filter((row) => !row.approximate);
    const l1FeeHistory = (tzFees.daily || []).map((row) => ({
        date: row.date,
        totalXtz: numeric(row.totalMutez) === null ? null : row.totalMutez / 1_000_000
    }));

    const tvlChart = renderChart([
        { label: 'Tezos', color: '#69e7c3', points: pointsForRange(tezos.tvl?.history, 'valueUsd', range) },
        { label: 'Etherlink', color: '#62b6ff', points: pointsForRange(etherlink.tvl?.history, 'valueUsd', range) }
    ], 'Tezos L1 and Etherlink L2 TVL history', formatUsd);
    const stableChart = renderChart([
        { label: 'Tezos', color: '#f3c969', points: pointsForRange(tezos.stablecoins?.history, 'valueUsd', range) },
        { label: 'Etherlink', color: '#f28ca8', points: pointsForRange(etherlink.stablecoins?.history, 'valueUsd', range) }
    ], 'Stablecoin value by layer', formatUsd);
    const activityChart = renderChart([
        { label: 'Tezos operations', color: '#69e7c3', points: pointsForRange(tzTransactions.daily, 'count', range) },
        { label: 'Etherlink transactions', color: '#62b6ff', points: pointsForRange(l2Series.newTransactions, 'value', range) }
    ], 'Layer-specific transaction activity');
    const accountsChart = renderChart([
        { label: 'Active', color: '#f3c969', points: pointsForRange(l2Series.activeAccounts, 'value', range) },
        { label: 'New', color: '#f28ca8', points: pointsForRange(l2Series.newAccounts, 'value', range) }
    ], 'Etherlink active and new account history');
    const devChart = renderChart([
        { label: 'Commits', color: '#62b6ff', points: pointsForRange(octez.daily, 'commits', range) },
        { label: 'Authors', color: '#f3c969', points: pointsForRange(octez.daily, 'authors', range) }
    ], 'Canonical Octez development activity');
    const feeTotalChart = renderChart([
        { label: 'Tezos', color: '#69e7c3', points: pointsForRange(l1FeeHistory, 'totalXtz', range) },
        { label: 'Etherlink', color: '#62b6ff', points: pointsForRange(completedL2TransactionFees, 'value', range) }
    ], 'Daily transaction fees by layer in XTZ');
    const l2AverageFeeChart = renderChart([
        { label: 'Etherlink average transaction fee', color: '#f3c969', points: pointsForRange(completedL2AverageFees, 'value', range) }
    ], 'Etherlink average transaction fee in XTZ', value => `${formatSmall(value)} ꜩ`);
    const l2GasChart = renderChart([
        { label: 'Etherlink average gas price', color: '#f28ca8', points: pointsForRange(completedL2GasPrices, 'value', range) }
    ], 'Etherlink average gas price in gwei', formatSmall);
    const gasPrices = l2Counters.gasPricesGwei || {};

    return `
        ${panel('Value in DeFi', tvlChart)}
        <div class="room-grid">
            ${panel('Stablecoins', stableChart)}
            ${panel('Activity a day', activityChart, 'Tezos history here covers 30 days')}
        </div>
        <div class="chamber-more-detail">
            ${renderChamberDisclosure('capital-fees', 'What it costs to use', `${figures([
                ['Tezos fees a day', formatMutezAsXtz(latestL1FeeDay.totalMutez, 3), latestL1FeeDay.date || ''],
                ['Tezos fees a block', formatMutezAsXtz(latestL1FeeDay.averagePerBlockMutez, 6), `${formatNumber(latestL1FeeDay.blockCount)} blocks`],
                ['Etherlink fees a day', formatXtzExact(latestCompleteL2FeeDay.value, 3), latestCompleteL2FeeDay.date || ''],
                ['Etherlink fee a transaction', formatXtzExact(latestCompleteL2AverageFee.value, 6), latestCompleteL2AverageFee.date || '']
            ])}
            ${panel('Fees a day', feeTotalChart)}
            <div class="room-grid">${panel('Etherlink fee a transaction', l2AverageFeeChart)}${panel('Etherlink gas price', l2GasChart, 'In gwei, the unit gas is priced in')}</div>
            <p>Gas now: ${escapeHtml(formatGwei(gasPrices.slow))} slow, ${escapeHtml(formatGwei(gasPrices.average))} average, ${escapeHtml(formatGwei(gasPrices.fast))} fast, read ${escapeHtml(formatSourceTimestamp(l2Counters.observedAt))}. The two layers charge for different things, so their fees are never added together.</p>`, { hint: 'Fees and gas on both layers', id: 'capital-network-costs' })}
            ${renderChamberDisclosure('capital-accounts', 'Accounts', `${figures([
                ['Tezos accounts', formatNumber(tzAccounts.total), `${formatNumber(tzAccounts.funded)} funded`],
                ['Etherlink addresses', formatNumber(l2Counters.totalAddresses), 'All time'],
                ['Etherlink transactions', formatNumber(l2Counters.totalTransactions), 'All time']
            ])}${panel('Etherlink accounts a day', accountsChart)}<p>Accounts are not people. One person can hold many, on both layers.</p>`)}
            ${renderChamberDisclosure('capital-builders', 'Octez development', `${panel('Commits and authors', devChart, 'Last 28 days of tezos/tezos, merges and bots included')}`)}
        </div>
    `;
}

function renderMarkets(snapshot) {
    const range = effectiveRange('markets');
    const xtz = snapshot.markets.xtz || {};
    const coin = xtz.coin || {};
    const tickers = Array.isArray(xtz.tickers) ? [...xtz.tickers] : [];
    tickers.sort((a, b) => (numeric(b.convertedVolumeUsd) || 0) - (numeric(a.convertedVolumeUsd) || 0));
    const usable = tickers.filter((ticker) => tickerQuality(ticker).id !== 'bad');
    const quarantined = tickers.filter((ticker) => tickerQuality(ticker).id === 'bad');
    const priceChart = renderPriceHistory(xtz.priceHistory?.usd, range, coin);
    return `
        ${panel('XTZ price', priceChart, 'Daily close in US dollars', 'capital-market-price-panel')}
        ${panel('How it has moved', renderReturnMatrix(snapshot))}
        ${panel('Where it trades', renderTickerTable('venues', usable, 'Exchanges trading XTZ'))}
        <div class="chamber-more-detail">
            ${renderChamberDisclosure('capital-quarantine', 'Venues set aside', renderTickerTable('quarantine', quarantined, 'Exchange rows set aside'), { hint: `${quarantined.length} with stale, odd or very thin prices` })}
            ${renderChamberDisclosure('capital-market-limits', 'What this leaves out', `<p><strong>Money moving in and out of exchanges is not calculated.</strong> No free source labels every exchange wallet, so any total would be a guess.</p><p>${escapeHtml(xtz.coverage?.tickerRows ?? tickers.length)} exchange rows from CoinGecko.${xtz.coverage?.tickerTruncated ? ' The list was cut short at the source limit.' : ''} A venue marked usable passed simple checks on spread and depth; it is not a recommendation.</p>`)}
        </div>
    `;
}

function protocolRows(snapshot) {
    return snapshot.defi.chains.flatMap((network) => (network.protocols || []).map((protocol) => ({ ...protocol, network: network.label || network.id })));
}

function renderAssets(snapshot) {
    const protocols = protocolRows(snapshot).sort((a, b) => (numeric(b.tvlUsd) || 0) - (numeric(a.tvlUsd) || 0));
    const rwaProtocols = Array.isArray(snapshot.rwa?.protocols) ? snapshot.rwa.protocols : [];
    const tokens = Array.isArray(snapshot.rwa?.tokens) ? snapshot.rwa.tokens : [];
    const asset = snapshot.rwa?.assets?.find((row) => row.id === 'xu3o8') || snapshot.rwa?.assets?.[0] || {};
    const protocolTable = table('protocols', 'Protocols by value held', [['Protocol'], ['Layer', 'is-extra'], ['Value', 'is-number'], ['Share', 'is-number is-extra']],
        protocols.map((row) => `<tr><td>${escapeHtml(row.name)}<small>${escapeHtml(row.category || 'Other')}</small></td><td class="is-extra">${escapeHtml(row.network)}</td><td class="is-number">${escapeHtml(formatUsd(row.tvlUsd))}</td><td class="is-number is-extra">${escapeHtml(formatPct(row.sharePct))}</td></tr>`));
    const rwaProtocolTable = table('rwa', 'Real-world asset protocols on Etherlink', [['Protocol'], ['On Etherlink', 'is-number'], ['Everywhere', 'is-number is-extra']],
        rwaProtocols.map((row) => `<tr><td>${escapeHtml(row.name)}<small>${escapeHtml(row.category)}</small></td><td class="is-number">${escapeHtml(formatUsd(row.chainTvlUsd?.etherlink))}</td><td class="is-number is-extra">${escapeHtml(formatUsd(row.tvlUsd))}</td></tr>`), 5);
    const tokenTable = table('rwa-tokens', 'Real-world asset tokens', [['Token'], ['Provider', 'is-extra'], ['Contract', 'is-number']],
        tokens.map((token) => {
            const platform = token.platforms?.[0] || {};
            return `<tr><td>${escapeHtml(token.symbol || token.name)}<small>${escapeHtml(token.name || '')}</small></td><td class="is-extra">${escapeHtml(token.provider || 'Unavailable')}</td><td class="is-number"><span title="${escapeHtml(platform.contract || '')}">${escapeHtml(truncate(platform.contract, 16))}</span><small>${escapeHtml(platform.network || 'Unavailable')}</small></td></tr>`;
        }));
    return `
        ${panel('Where the money sits', protocolTable)}
        ${rwaProtocols.length ? panel('Real-world assets on Etherlink', rwaProtocolTable) : ''}
        <div class="chamber-more-detail">
            ${renderChamberDisclosure('capital-rwa-tokens', 'Real-world asset tokens', tokenTable, { hint: `${formatNumber(tokens.length)} listed by CoinGecko` })}
            ${renderChamberDisclosure('capital-xu3o8', 'xU3O8 uranium token', `${figures([
                ['Supply', formatNumber(asset.token?.totalSupply, 4)],
                ['Token price', formatUsd(asset.token?.exchangeRateUsd, false)],
                ['Holders', formatNumber(asset.counters?.holders ?? asset.token?.holders)],
                ['Transfers', formatNumber(asset.counters?.transfers)]
            ])}<p>The issuer confirms this contract: ${escapeHtml(asset.contract || 'unavailable')}. See the <a href="/uranium/">Uranium room</a>.</p>`)}
            ${renderChamberDisclosure('capital-asset-limits', 'What this leaves out', `<p><strong>How xU3O8 compares with the uranium fund SRUUF is not calculated.</strong> The fund’s daily closing prices need a paid licence.</p><p>These are current readings from public registries. Being listed does not mean an issuer has been verified, and shares are of the listed value, not of all value on a layer.</p>`)}
        </div>
    `;
}

function renderLeaderTable(key, rows, caption, roleLabel) {
    return table(key, caption, [[roleLabel], ['Volume', 'is-number']],
        rows.slice(0, 12).map((row) => `<tr><td>${escapeHtml(row.name && row.name !== row.address ? row.name : truncate(row.address, 16))}${row.name && row.name !== row.address ? `<small title="${escapeHtml(row.address)}">${escapeHtml(truncate(row.address, 16))}</small>` : ''}</td><td class="is-number">${escapeHtml(formatXtz(row.volumeXtz))}</td></tr>`), 5);
}

function renderArt(snapshot) {
    const art = snapshot.art || {};
    const marketplaces = Array.isArray(art.marketplaces) ? [...art.marketplaces] : [];
    marketplaces.sort((a, b) => (numeric(b.volumeXtz) || 0) - (numeric(a.volumeXtz) || 0));
    const grossVolume = sum(marketplaces.map((row) => row.volumeXtz));
    const coveredDailySales = (art.dailySales || []).filter((row) => row.coverage !== 'uncovered');
    const coveredDailyMints = (art.dailyMints || []).filter((row) => row.coverage !== 'uncovered');
    const marketplaceTable = table('marketplaces', 'Marketplaces by sales volume', [['Marketplace'], ['Volume', 'is-number'], ['Share', 'is-number is-extra'], ['Sales', 'is-number']],
        marketplaces.map((row) => {
            const volume = numeric(row.volumeXtz);
            const share = volume !== null && numeric(grossVolume) !== null && grossVolume > 0 ? (volume / grossVolume) * 100 : null;
            return `<tr><td>${escapeHtml(row.name || row.id || 'Unknown')}</td><td class="is-number">${escapeHtml(formatXtz(row.volumeXtz))}</td><td class="is-number is-extra">${escapeHtml(formatPct(share))}</td><td class="is-number">${escapeHtml(formatNumber(row.salesCount))}</td></tr>`;
        }), 5);
    const salesChart = renderChart([
        { label: 'Gross sale volume · XTZ', color: '#69e7c3', points: pointsForRange(coveredDailySales, 'volumeXtz', '30D') }
    ], 'Daily gross art sale volume');
    const mintChart = renderChart([
        { label: 'Minted editions', color: '#f3c969', points: pointsForRange(coveredDailyMints, 'mints', '30D') },
        { label: 'Mint operations', color: '#62b6ff', points: pointsForRange(coveredDailyMints, 'mintOperations', '30D') }
    ], 'Daily Tezos art mint activity');
    const collectionTable = table('collections', 'Top collections, 30 days', [['Collection'], ['Volume', 'is-number'], ['Sales', 'is-number is-extra']],
        (art.topCollections30d || []).slice(0, 16).map((row) => `<tr><td title="${escapeHtml(row.contract)}">${escapeHtml(row.name || 'Unnamed')}</td><td class="is-number">${escapeHtml(formatXtz(row.volumeXtz))}</td><td class="is-number is-extra">${escapeHtml(formatNumber(row.salesCount))}</td></tr>`));
    return `
        ${panel('Sales a day', salesChart, 'XTZ')}
        ${panel('Marketplaces', marketplaceTable)}
        ${panel('Top collections', collectionTable)}
        <div class="room-grid">
            ${panel('Top artists', renderLeaderTable('artists', art.topArtists30d || [], 'Top artists by sales volume', 'Artist'))}
            ${panel('Top buyers', renderLeaderTable('buyers', art.topBuyers30d || [], 'Top art buyers', 'Buyer'))}
        </div>
        <div class="chamber-more-detail">
            ${renderChamberDisclosure('capital-mints', 'New work minted', panel('Mints a day', mintChart))}
            ${renderChamberDisclosure('capital-art-limits', 'What these numbers mean', `<p>Volume is the full price buyers paid. It is not what artists earned or what traders made.</p><p>OBJKT indexes these marketplaces, so an unlisted one is missing, and shares are of what it indexes. Very busy days can be cut short at the source. Days without data show as gaps, not zero.</p><p>Etherlink art is left out, because a transfer there does not prove a sale or a price.</p>`)}
        </div>
    `;
}

function renderView(snapshot) {
    if (currentView === 'markets') return renderMarkets(snapshot);
    if (currentView === 'assets') return renderAssets(snapshot);
    if (currentView === 'art') return renderArt(snapshot);
    return renderSystem(snapshot);
}

function freshnessPresentation(snapshot) {
    const generated = Date.parse(snapshot.generatedAt);
    const stale = !Number.isFinite(generated) || Date.now() - generated > STALE_AFTER_MS;
    const age = sourceAgeLabel(snapshot.generatedAt);
    return { label: lastRefreshError ? `Delayed, ${age}` : `Updated ${age}`, stale: stale || Boolean(lastRefreshError) };
}

function syncCapitalFreshness(snapshot) {
    setChamberReadingState(document.getElementById('capital-chamber-body'), capitalState(snapshot));
    syncSnapshotStatus(document.getElementById('capital-chamber-body'), savedSnapshot, lastRefreshError);
    const presentation = freshnessPresentation(snapshot);
    const freshness = document.getElementById('capital-freshness');
    if (freshness) {
        quietlySyncHtml(freshness, renderAgeingLabel(presentation.label, snapshot.generatedAt, sourceAgeLabel(snapshot.generatedAt)));
        freshness.classList.toggle('is-stale', presentation.stale);
    }
    const entrySource = document.querySelector('#capital-entry-front .capital-entry-source-label');
    const entryLabel = `snapshot ${sourceAgeLabel(snapshot.generatedAt)} · ${GENERATED_PROOFBOOK_SCHEDULE_LABEL}`;
    if (entrySource && entrySource.textContent !== entryLabel) entrySource.textContent = entryLabel;
}

function capitalState(snapshot) {
    const primary = { markets: 'coingecko', assets: 'defillama', art: 'objkt', system: 'defillama' }[currentView];
    return freshnessPresentation(snapshot).stale || snapshot.sources?.[primary]?.status !== 'ok' ? 'watch' : 'snapshot';
}

function capitalReading(snapshot) {
    const view = { key: 'capital', state: capitalState(snapshot) };
    const tezos = chain(snapshot, 'tezos');
    const etherlink = chain(snapshot, 'etherlink');
    const l1 = numeric(tezos.tvl?.currentUsd);
    const l2 = numeric(etherlink.tvl?.currentUsd);
    const both = Number.isFinite(l1) && Number.isFinite(l2);
    const coin = snapshot.markets?.xtz?.coin || {};
    if (currentView === 'markets') {
        return renderChamberVerdict({ ...view,
            sentence: numeric(coin.currentPriceUsd) === null ? 'The XTZ price is unavailable.' : `XTZ trades at ${formatUsd(coin.currentPriceUsd, false)}.`,
            note: priceFreshnessLabel(snapshot),
            receipts: [['Today', formatPct(coin.change24hPct, { signed: true })], ['Market cap', formatUsd(coin.marketCapUsd)], ['Traded in 24 hours', formatUsd(coin.volume24hUsd)]]
        });
    }
    if (currentView === 'assets') {
        const rows = protocolRows(snapshot);
        return renderChamberVerdict({ ...view,
            sentence: `${formatNumber(rows.length)} protocols hold value on Tezos.`,
            note: 'Exchanges are listed too, but their deposits are not DeFi. A protocol on both layers appears twice.',
            receipts: [['On Tezos', formatNumber(tezos.protocols?.length)], ['On Etherlink', formatNumber(etherlink.protocols?.length)], ['In DeFi', both ? formatUsd(l1 + l2) : 'Unavailable'], ['Real-world asset tokens', formatNumber(snapshot.rwa?.tokens?.length)]]
        });
    }
    if (currentView === 'art') {
        const markets = snapshot.art?.marketplaces || [];
        const total = key => sum(markets.map(row => row[key]), { requireAll: true });
        return renderChamberVerdict({ ...view,
            sentence: `${formatXtz(total('volumeXtz'))} of Tezos art sold in ${snapshot.art?.windowDays || 30} days.`,
            note: 'What buyers paid, before fees and royalties.',
            receipts: [['Sales', formatNumber(total('salesCount'))], ['Editions minted', formatNumber(sum((snapshot.art?.dailyMints || []).map(row => row.mints)))], ['Marketplaces', formatNumber(markets.length)]]
        });
    }
    const l1Day = snapshot.network.tezos?.transactions?.daily?.at(-1) || {};
    const l2Day = [...(snapshot.network.etherlink?.series?.newTransactions || [])].reverse().find((row) => !row.approximate) || {};
    return renderChamberVerdict({ ...view,
        sentence: both ? `${formatUsd(l1 + l2)} is at work in Tezos DeFi.` : 'Part of the DeFi total is unavailable.',
        note: `${formatUsd(tezos.tvl?.currentUsd)} on Tezos and ${formatUsd(etherlink.tvl?.currentUsd)} on Etherlink, its fast layer.`,
        receipts: [
            ['Stablecoins', formatUsd(sum([tezos.stablecoins?.currentUsd, etherlink.stablecoins?.currentUsd], { requireAll: true })), 'Both layers'],
            ['XTZ price', formatUsd(coin.currentPriceUsd, false), `${formatPct(coin.change24hPct, { signed: true })} today`],
            ['Tezos operations', formatCompact(l1Day.count), 'In a day'],
            ['Etherlink transactions', formatCompact(l2Day.value), 'In a day']
        ]
    });
}

function renderChamber(snapshot) {
    const freshness = freshnessPresentation(snapshot);
    return `
        <div class="market-room-header" data-quiet-key="capital-header">
            ${renderChamberHeader({
                room: 'capital-room',
                glyph: 'cap',
                title: 'Capital',
                titleId: 'capital-title',
                meta: `<span class="capital-freshness${freshness.stale ? ' is-stale' : ''}" id="capital-freshness">${renderAgeingLabel(freshness.label, snapshot.generatedAt, sourceAgeLabel(snapshot.generatedAt))}</span>`
            })}
        </div>
        <div class="capital-tabs market-room-tabs chamber-tabs" role="tablist" aria-label="Capital Chamber views">
            ${VIEWS.map((item) => `<button class="capital-tab market-room-tab chamber-tab" id="capital-tab-${item.id}" type="button" role="tab" aria-selected="${item.id === currentView}" aria-controls="capital-view-panel" tabindex="${item.id === currentView ? '0' : '-1'}" data-capital-view="${item.id}">${escapeHtml(item.label)}</button>`).join('')}
        </div>
        ${capitalReading(snapshot)}
        <section class="market-room-view-shell" id="capital-view-panel" role="tabpanel" aria-labelledby="capital-tab-${currentView}" data-quiet-key="capital-view-panel">
            ${renderRangeControl(currentView)}
            <div class="market-room-view-content" id="capital-view-content" data-quiet-key="capital-view-content">${renderView(snapshot)}</div>
        </section>
        <div class="chamber-more-detail" data-quiet-key="capital-sources">
            ${renderChamberGuide('capital')}
            ${snapshotStatusMarkup(savedSnapshot, lastRefreshError, snapshot.sources)}
        </div>
    `;
}

function renderLoading(body) {
    paintChamberFrame(body, framePlan, { view: currentView, label: 'Opening Capital Chamber' });
}

function renderError(body) {
    body.innerHTML = `<div class="capital-error chamber-state chamber-state-error"><div><strong>The figures did not load</strong><span>Check your connection and try again.</span><br><button class="chamber-action" type="button" data-capital-retry>Try again</button></div></div>`;
}

function renderBody(snapshot, { quiet = false } = {}) {
    const body = document.getElementById('capital-chamber-body');
    if (!body || !snapshot) return;
    const markup = renderChamber(snapshot);
    syncChamberReading(body, markup, { quiet: quiet && body.dataset.capitalRendered === '1' });
    body.dataset.capitalRendered = '1';
}

function entryMarkup(snapshot) {
    const tezos = chain(snapshot, 'tezos');
    const etherlink = chain(snapshot, 'etherlink');
    const totalTvl = sum([tezos.tvl?.currentUsd, etherlink.tvl?.currentUsd], { requireAll: true });
    const totalStable = sum([tezos.stablecoins?.currentUsd, etherlink.stablecoins?.currentUsd], { requireAll: true });
    const coin = snapshot.markets.xtz?.coin || {};
    return `
        <div>
            <div class="capital-entry-title-line"><h2 class="stat-label" id="capital-entry-title">Capital Chamber</h2><span class="capital-entry-chip">Public-source</span></div>
            <div class="stat-value capital-entry-value">${escapeHtml(formatUsd(totalTvl))}</div>
            <div class="capital-source-line"><span class="stat-description">One-system DeFi TVL</span><span class="capital-entry-source-label">snapshot ${escapeHtml(sourceAgeLabel(snapshot.generatedAt))} · ${escapeHtml(GENERATED_PROOFBOOK_SCHEDULE_LABEL)}</span></div>
        </div>
        <div class="capital-entry-kpis">
            <div class="capital-entry-kpi"><span>Tezos L1 TVL</span><strong>${escapeHtml(formatUsd(tezos.tvl?.currentUsd))}</strong><small>Exact-chain</small></div>
            <div class="capital-entry-kpi"><span>Etherlink L2 TVL</span><strong>${escapeHtml(formatUsd(etherlink.tvl?.currentUsd))}</strong><small>Exact-chain</small></div>
            <div class="capital-entry-kpi"><span>Stablecoins</span><strong>${escapeHtml(formatUsd(totalStable))}</strong><small>Both layers</small></div>
            <div class="capital-entry-kpi"><span>XTZ</span><strong>${escapeHtml(formatUsd(coin.currentPriceUsd, false))}</strong><small>${escapeHtml(formatPct(coin.change24hPct, { signed: true }))} · 24h · ${escapeHtml(priceFreshnessLabel(snapshot))}</small></div>
        </div>
        ${renderEntryPriceHistory(snapshot.markets.xtz?.priceHistory?.usd)}
    `;
}

function updateEntry(snapshot, { quiet = false } = {}) {
    const front = document.getElementById('capital-entry-front');
    if (!front || !snapshot) return;
    const markup = entryMarkup(snapshot);
    if (quiet && front.dataset.capitalRendered === '1') quietlySyncHtml(front, markup);
    else front.innerHTML = markup;
    front.dataset.capitalRendered = '1';
    const card = document.getElementById('capital-entry-card');
    delete card?.dataset.updatedLabel;
    window.syncChamberEntryFooters?.(card);
    wireEntry(card);
}

function markRefreshFailure() {
    syncSnapshotStatus(document.getElementById('capital-chamber-body'), savedSnapshot, lastRefreshError);
    const freshness = document.getElementById('capital-freshness');
    if (freshness && lastSnapshot) {
        quietlySyncHtml(freshness, renderAgeingLabel(freshnessPresentation(lastSnapshot).label, lastSnapshot.generatedAt, sourceAgeLabel(lastSnapshot.generatedAt)));
        setChamberReadingState(document.getElementById('capital-chamber-body'), 'watch');
        freshness.classList.add('is-stale');
    }
    const card = document.getElementById('capital-entry-card');
    if (card && lastSnapshot) {
        card.dataset.updatedLabel = `Last good ${sourceAgeLabel(lastSnapshot.generatedAt)} · refresh failed · ${GENERATED_PROOFBOOK_SCHEDULE_LABEL}`;
        window.syncChamberEntryFooters?.(card);
    }
}

function isCapitalRoute() {
    return window.location.pathname.replace(/\/+$/, '') === '/capital';
}

function routeView() {
    if (!isCapitalRoute()) return '';
    const value = new URL(window.location.href).searchParams.get('view') || '';
    return VIEW_IDS.has(value) ? value : '';
}

function routeFocus() {
    if (!isCapitalRoute()) return '';
    return new URL(window.location.href).searchParams.get('focus') === 'fees' ? 'fees' : '';
}

function updateRouteView() {
    if (!isCapitalRoute()) return;
    const url = new URL(window.location.href);
    url.searchParams.set('view', currentView);
    url.searchParams.delete('focus');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function bindBodyEvents(body) {
    if (!body || body.dataset.capitalEventsWired === '1') return;
    body.dataset.capitalEventsWired = '1';
    body.addEventListener('click', (event) => {
        const viewButton = event.target.closest('[data-capital-view]');
        if (viewButton && VIEW_IDS.has(viewButton.dataset.capitalView)) {
            currentView = viewButton.dataset.capitalView;
            updateRouteView();
            renderBody(lastSnapshot);
            focusChamberTab(document.getElementById(`capital-tab-${currentView}`));
            return;
        }
        const rangeButton = event.target.closest('[data-capital-range]');
        if (rangeButton && !rangeButton.disabled && RANGE_BY_ID.has(rangeButton.dataset.capitalRange)) {
            currentRange = rangeButton.dataset.capitalRange;
            renderBody(lastSnapshot);
            return;
        }
        if (event.target.closest('[data-capital-retry]')) refreshCapitalChamber({ quiet: false });
    });
    body.addEventListener('keydown', (event) => {
        const activeTab = event.target.closest('[role="tab"][data-capital-view]');
        if (!activeTab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const index = VIEWS.findIndex(({ id }) => id === activeTab.dataset.capitalView);
        let next = index;
        if (event.key === 'ArrowLeft') next = (index - 1 + VIEWS.length) % VIEWS.length;
        if (event.key === 'ArrowRight') next = (index + 1) % VIEWS.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = VIEWS.length - 1;
        currentView = VIEWS[next].id;
        updateRouteView();
        renderBody(lastSnapshot);
        focusChamberTab(document.getElementById(`capital-tab-${currentView}`));
    });
}

function ensureOverlay() {
    let overlay = document.getElementById('capital-modal');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'capital-modal';
    overlay.className = 'modal-overlay chamber-overlay capital-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `
        <div class="modal-content modal-large chamber-content capital-content market-room-shell" role="dialog" aria-modal="true" aria-labelledby="capital-title">
            <button class="modal-close chamber-close" type="button" aria-label="Close Capital Chamber">&times;</button>
            <div class="capital-body market-room-body" id="capital-chamber-body"></div>
        </div>
    `;
    overlay.querySelector('.chamber-close').addEventListener('click', closeCapitalChamber);
    overlay.addEventListener('click', (event) => {
        if (event.target === overlay) closeCapitalChamber();
    });
    bindBodyEvents(overlay.querySelector('.capital-body'));
    document.body.appendChild(overlay);
    return overlay;
}

function refreshInterval() {
    const override = numeric(window.__CAPITAL_CHAMBER_REFRESH_MS__);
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
        refreshCapitalChamber({ quiet: true });
    }, refreshInterval());
}

function bindVisibilityRefresh() {
    if (visibilityReady) return;
    visibilityReady = true;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        if (entryRefreshDeferred) {
            entryRefreshDeferred = false;
            refreshCapitalEntry({ quiet: true });
        }
        const overlayOpen = document.getElementById('capital-modal')?.classList.contains('active');
        if (!refreshDeferred && !overlayOpen) return;
        refreshDeferred = false;
        refreshCapitalChamber({ quiet: true });
    });
}

async function refreshCapitalEntry({ quiet = true } = {}) {
    if (document.visibilityState !== 'visible') {
        entryRefreshDeferred = true;
        return lastSnapshot || lastEntrySummary;
    }
    try {
        const summary = await fetchCapitalEntrySummary();
        if (document.visibilityState !== 'visible') {
            entryRefreshDeferred = true;
            return lastSnapshot || lastEntrySummary;
        }
        lastEntrySummary = summary;
        entryCheckedAt = Date.now();
        entryRefreshDeferred = false;
        if (lastSnapshot) return lastSnapshot;
        updateEntry(summary, { quiet });
        return summary;
    } catch (error) {
        if (document.visibilityState !== 'visible') {
            entryRefreshDeferred = true;
            return lastSnapshot || lastEntrySummary;
        }
        console.warn('Capital Chamber entry summary refresh failed; retaining the last good launcher:', error);
        entryRefreshDeferred = true;
        const retained = lastEntrySummary || lastSnapshot;
        if (!retained) markCapitalEntryUnavailable(error);
        return retained;
    }
}

function markCapitalEntryUnavailable(error) {
    const card = document.getElementById('capital-entry-card');
    if (!card) return;
    const value = card.querySelector('.capital-entry-value');
    if (value) {
        value.textContent = 'Unavailable';
        value.setAttribute('role', 'status');
        value.setAttribute('aria-live', 'polite');
    }
    const kpis = card.querySelector('.capital-entry-kpis');
    if (kpis) kpis.innerHTML = '<div class="capital-entry-kpi"><span>Generated snapshot</span><strong>Unavailable</strong><small>No verified launcher receipt</small></div>';
    const history = card.querySelector('.capital-entry-price-empty');
    if (history) history.textContent = 'Open the Chamber to retry the proofbook.';
    settlePendingText(card, '');
    card.classList.add('chamber-data-stale');
    card.dataset.updatedLabel = 'Unavailable · refresh failed · no last-good receipt';
    card.title = error?.message || 'Capital launcher receipt unavailable';
    window.syncChamberEntryFooters?.(card);
}

async function refreshCapitalChamber({ quiet = true, initial = false } = {}) {
    // Only a requested, not-yet-painted room may finish its initial load hidden.
    // All repeat rendering, network polling, and catch-up work remain gated.
    const mayRender = () => document.visibilityState === 'visible'
        || (initial && !lastSnapshot && document.getElementById('capital-modal')?.classList.contains('active'));
    if (!mayRender()) {
        refreshDeferred = true;
        return lastSnapshot;
    }
    if (chamberRefreshWork) return chamberRefreshWork;
    quiet = quiet || Boolean(lastSnapshot);
    chamberRefreshWork = (async () => {
        try {
            const hadRefreshError = Boolean(lastRefreshError);
            const result = await resolveCapitalSnapshotRefresh();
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
                else syncCapitalFreshness(snapshot);
            }
            if ((changed || hadRefreshError) && document.getElementById('capital-modal')?.classList.contains('active')) {
                renderBody(snapshot, { quiet });
            }
            return snapshot;
        } catch (error) {
            if (!mayRender()) {
                refreshDeferred = true;
                return lastSnapshot;
            }
            console.warn('Capital Chamber snapshot refresh failed:', error);
            lastRefreshError = error?.message || String(error);
            markRefreshFailure();
            const body = document.getElementById('capital-chamber-body');
            if (!lastSnapshot && body && document.getElementById('capital-modal')?.classList.contains('active')) {
                renderError(body);
            }
            return lastSnapshot;
        }
    })().finally(() => { chamberRefreshWork = null; });
    return chamberRefreshWork;
}

function ensureEntryCard() {
    const existing = document.getElementById('capital-entry-card');
    if (existing) return existing;
    const grid = document.getElementById('chambers-grid');
    if (!grid) return null;
    const card = document.createElement('article');
    card.id = 'capital-entry-card';
    card.className = 'stat-card chamber-entry-card chamber-entry-wide chamber-entry-live capital-entry-card';
    card.dataset.chamberEntrySize = 'wide';
    card.innerHTML = `
        <button class="card-copy-link" type="button" data-copy-hash="#capital" aria-label="Copy Capital Chamber direct link" title="Copy Capital Chamber link">&#128279;</button>
        <div class="card-inner">
            <div class="card-front chamber-entry-front capital-entry-front" id="capital-entry-front">
                <div><div class="capital-entry-title-line"><h2 class="stat-label" id="capital-entry-title">Capital Chamber</h2><span class="capital-entry-chip">Public-source</span></div><div class="stat-value capital-entry-value">${pendingText('$00.00M')}</div><div class="capital-source-line"><span class="stat-description">One-system DeFi TVL</span><span class="capital-entry-source-label">${pendingText('snapshot 0h ago · 6h schedule')}</span></div></div>
                <div class="capital-entry-kpis"><div class="capital-entry-kpi"><span>Tezos L1 TVL</span><strong>${pendingText('$0.00M')}</strong><small>Exact-chain</small></div><div class="capital-entry-kpi"><span>Etherlink L2 TVL</span><strong>${pendingText('$00.00M')}</strong><small>Exact-chain</small></div><div class="capital-entry-kpi"><span>Stablecoins</span><strong>${pendingText('$00.00M')}</strong><small>Both layers</small></div><div class="capital-entry-kpi"><span>XTZ</span><strong>${pendingText('$0.0000')}</strong><small>${pendingText('+0.00% · 24h · CoinGecko')}</small></div></div>
                <div class="capital-entry-price-empty"><span data-text-pending="true">Loading 90D XTZ history</span></div>
            </div>
        </div>
    `;
    grid.appendChild(card);
    return card;
}

function wireEntry(card) {
    if (!card) return;
    wireChamberLauncher(card, {
        open: openCapitalChamber,
        label: 'Open Capital Chamber',
        titleSelector: '#capital-entry-title, .stat-label'
    });
}

export async function openCapitalChamber({ isCurrent = () => true } = {}) {
    const opening = ++openEpoch;
    const cached = !lastSnapshot ? snapshotCache.read() : null;
    await ensureCapitalCss();
    if (opening !== openEpoch || !isCurrent()) return;
    bindVisibilityRefresh();
    const route = routeView();
    const focus = routeFocus();
    if (route) currentView = route;
    const overlay = ensureOverlay();
    const body = overlay.querySelector('.capital-body');
    overlay.classList.add('active');
    pageScroll.lock();
    if (lastSnapshot) renderBody(lastSnapshot);
    else renderLoading(body);
    getChamberScrollContainer(body).scrollTop = 0;
    activateChamberDialog(overlay, {
        close: closeCapitalChamber,
        dialogSelector: '.capital-content',
        titleId: 'capital-title',
        label: 'Capital Chamber',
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
    await refreshCapitalChamber({ quiet: true, initial: true });
    if (focus === 'fees' && opening === openEpoch && getChamberScrollContainer(body).scrollTop === 0 && overlay.classList.contains('active')) {
        const target = document.getElementById('capital-network-costs');
        const rail = body.querySelector('.capital-tabs');
        const scroll = getChamberScrollContainer(body);
        if (target) target.open = true;
        if (target) scroll.scrollTop += target.getBoundingClientRect().top - scroll.getBoundingClientRect().top - (rail?.offsetHeight || 0) - 12;
    }
    if (opening === openEpoch && overlay.classList.contains('active')) startRefreshTimer();
}

export function closeCapitalChamber() {
    const overlay = document.getElementById('capital-modal');
    if (!requestChamberClose(overlay)) return;
    openEpoch += 1;
    stopRefreshTimer();
    overlay?.classList.remove('active');
    deactivateChamberDialog(overlay);
    pageScroll.unlock();
}

export function initCapitalChamber() {
    ensureCapitalCss().catch((error) => console.warn('Capital Chamber styles unavailable', error));
    bindVisibilityRefresh();
    const card = ensureEntryCard();
    wireEntry(card);
    if (lastSnapshot) updateEntry(lastSnapshot);
    else if (lastEntrySummary) updateEntry(lastEntrySummary);
    else if (document.visibilityState === 'visible') refreshCapitalEntry({ quiet: false });
    else entryRefreshDeferred = true;
}

export { refreshCapitalEntry as refreshChamberPreview };

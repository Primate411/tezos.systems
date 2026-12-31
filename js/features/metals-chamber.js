import { pendingText } from '../ui/text-loading.js';
import { paintChamberFrame } from '../ui/chamber-frame.js';
import framePlan from '../ui/chamber-plans/metals.mjs';
import { setChamberReadingState, renderAgeingLabel, renderChamberDisclosure, renderChamberVerdict, renderChamberGuide, syncChamberReading } from '../ui/chamber-reading.js';
import { renderChamberHeader } from '../ui/chamber-header.js';
/**
 * Precious Metals Chamber
 *
 * Eight-metal taxonomy, source-separated market clocks, and bounded VNXAU
 * chain receipts. External collection stays generator-side; the browser reads
 * integrity-checked same-origin artifacts and reconciles background updates in
 * place without moving the reader.
 */

import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { createChamberSnapshotCache } from '../core/chamber-snapshot-cache.js';
import { snapshotStatusMarkup, syncSnapshotStatus } from '../ui/chamber-skeleton.js';
import { versionedAsset } from '../core/asset-version.js';
import { sha256Text, stableJsonValue } from '../core/sha256.js?serialization=1';
import { assertSnapshotMatchesProjection } from '../core/snapshot-receipt.js';
import {
    copyText,
    directionClass,
    escapeHtml,
    firstNumeric,
    firstText,
    formatFreshnessStamp,
    formatSourceTimestamp,
    numeric,
    safeExternalUrl,
    sourceAgeLabel
} from '../core/utils.js';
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
    key: 'metals', validateSnapshot, validateSummary: validateEntrySummary,
    receiptFor: (summary) => summary.source
});

const METALS_CSS_URL = versionedAsset('/css/metals-chamber.min.css');
const MARKET_ROOM_CSS_URL = versionedAsset('/css/market-room.min.css');
const METALS_SNAPSHOT_URL = '/data/metals-snapshot.json';
const METALS_ENTRY_SUMMARY_URL = '/data/metals-entry-summary.json';
const DEFAULT_REFRESH_MS = 5 * 60 * 1000;
const STALE_AFTER_MS = 8 * 60 * 60 * 1000;
const TROY_OUNCE_GRAMS = 31.1034768;

const METAL_ORDER = Object.freeze(['XAU', 'XAG', 'XPT', 'XPD', 'XRH', 'XRU', 'XIR', 'XOS']);
const METAL_META = Object.freeze({
    XAU: { name: 'Gold', symbol: 'Au', number: 79, family: 'Monetary metals', tone: '#f5ca61' },
    XAG: { name: 'Silver', symbol: 'Ag', number: 47, family: 'Monetary metals', tone: '#d7e0e7' },
    XPT: { name: 'Platinum', symbol: 'Pt', number: 78, family: 'Platinum group', tone: '#c9d6df' },
    XPD: { name: 'Palladium', symbol: 'Pd', number: 46, family: 'Platinum group', tone: '#8fb7c8' },
    XRH: { name: 'Rhodium', symbol: 'Rh', number: 45, family: 'Platinum group', tone: '#e8e3dc' },
    XRU: { name: 'Ruthenium', symbol: 'Ru', number: 44, family: 'Platinum group', tone: '#88919d' },
    XIR: { name: 'Iridium', symbol: 'Ir', number: 77, family: 'Platinum group', tone: '#aab5c9' },
    XOS: { name: 'Osmium', symbol: 'Os', number: 76, family: 'Platinum group', tone: '#6984a7' }
});

const VIEWS = Object.freeze([
    { id: 'assay', label: 'Prices' },
    { id: 'markets', label: 'History' },
    { id: 'vnxau', label: 'Gold token' },
    { id: 'proofbook', label: 'Limits' }
]);
const VIEW_IDS = new Set(VIEWS.map(({ id }) => id));

let currentView = 'assay';
let currentMetal = 'XAU';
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
let entryTimer = null;
let visibilityReady = false;
let refreshDeferred = false;
let entryRefreshDeferred = false;
const pageScroll = createPageScrollLock();

function readableList(value) {
    if (Array.isArray(value)) return value.filter((item) => typeof item === 'string' && item.trim()).join(' ');
    return firstText(value);
}

function hasCurrentStatus(status) {
    return ['ok', 'online', 'current'].includes(String(status || '').toLowerCase());
}

function hasCurrentClock(value) {
    const timestamp = Date.parse(value || '');
    if (!Number.isFinite(timestamp)) return false;
    const age = Date.now() - timestamp;
    return age >= -(5 * 60 * 1000) && age <= STALE_AFTER_MS;
}

function observationState({ status, observedAt, price }) {
    if (numeric(price) === null) return 'unavailable';
    return hasCurrentStatus(status) && hasCurrentClock(observedAt) ? 'current' : 'last-good';
}

function formatNumber(value, maximumFractionDigits = 0) {
    const number = numeric(value);
    if (number === null) return 'Unavailable';
    return number.toLocaleString('en-US', { maximumFractionDigits });
}

function formatUsd(value, digits = null) {
    const number = numeric(value);
    if (number === null) return 'Unavailable';
    return number.toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: digits ?? (Math.abs(number) < 10 ? 3 : 2)
    });
}

function formatPct(value, signed = true) {
    const number = numeric(value);
    if (number === null) return 'Unavailable';
    return `${signed && number > 0 ? '+' : ''}${number.toFixed(2)}%`;
}

function formatDate(value, monthOnly = false) {
    const timestamp = Date.parse(value || '');
    if (!Number.isFinite(timestamp)) return firstText(value, 'Unavailable');
    return new Date(timestamp).toLocaleDateString('en-US', {
        year: 'numeric',
        month: monthOnly ? 'long' : 'short',
        ...(monthOnly ? {} : { day: 'numeric' }),
        timeZone: 'UTC'
    });
}

function statusClass(status) {
    if (['ok', 'online', 'current'].includes(status)) return 'is-good';
    if (['stale', 'partial', 'review', 'dated', 'last-good'].includes(status)) return 'is-warn';
    if (status === 'retired') return 'is-retired';
    return 'is-bad';
}

function issuerReadLabel(receipt) {
    const read = formatDate(receipt?.reviewedAt);
    return receipt?.status === 'retired' ? `last read ${read}, no longer checked` : `reviewed ${read}`;
}

function ensureMetalsCss() {
    return Promise.all([
        ensureChamberStylesheet('metals-chamber-css', METALS_CSS_URL),
        ensureChamberStylesheet('market-room-css', MARKET_ROOM_CSS_URL)
    ]);
}

function metalKey(row) {
    const semanticIds = {
        gold: 'XAU', silver: 'XAG', platinum: 'XPT', palladium: 'XPD',
        rhodium: 'XRH', ruthenium: 'XRU', iridium: 'XIR', osmium: 'XOS'
    };
    const semantic = semanticIds[String(row?.id || '').toLowerCase()];
    if (semantic) return semantic;
    const raw = firstText(row?.marketSymbol, row?.code, row?.symbol, row?.id).toUpperCase();
    if (METAL_ORDER.includes(raw)) return raw;
    const elemental = Object.entries(METAL_META).find(([, meta]) => meta.symbol.toUpperCase() === raw);
    return elemental?.[0] || '';
}

function metalRows(snapshot) {
    const incoming = Array.isArray(snapshot?.metals) ? snapshot.metals : [];
    const byKey = new Map(incoming.map((row) => [metalKey(row), row]).filter(([key]) => key));
    return METAL_ORDER.map((id) => {
        const source = byKey.get(id) || {};
        return { ...METAL_META[id], ...source, elementId: source.id || null, id };
    });
}

function quoteModel(row) {
    const quote = row?.quote || row?.market || {};
    return {
        status: firstText(quote.status, 'unavailable'),
        kind: firstText(quote.kind, quote.type, 'unavailable'),
        price: firstNumeric(quote.priceUsdPerTroyOunce, quote.priceUsd, quote.value),
        change24h: firstNumeric(quote.change24hPct, quote.changePct24h),
        observedAt: firstText(quote.observedAt, quote.updatedAt),
        sourceKey: firstText(quote.sourceKey, quote.source),
        methodology: firstText(quote.methodology, quote.note),
        limitations: readableList(quote.limitations) || firstText(quote.caveat)
    };
}

function annualModel(row) {
    const context = row?.annualContext || row?.annual || {};
    return {
        status: firstText(context.status, 'unavailable'),
        value: firstNumeric(context.priceUsdPerTroyOunce, context.referencePriceUsdPerTroyOunce, context.value),
        period: firstText(context.period, context.referenceYear ? String(context.referenceYear) : '', context.year ? String(context.year) : '', context.asOf),
        sourceKey: firstText(context.sourceKey, context.source),
        note: firstText(context.note, context.methodology, context.limitations)
    };
}

function sourceReceipt(snapshot, id) {
    return snapshot?.sources?.[id] || snapshot?.sourceStatuses?.[id] || {};
}

function retainedSourceState(snapshot, id, { observedAt, value, naturalClock = false } = {}) {
    if (value === null || value === undefined) return 'unavailable';
    const receipt = sourceReceipt(snapshot, id);
    const status = firstText(receipt?.status, 'unavailable');
    if (!hasCurrentStatus(status)) return 'last-good';
    if (naturalClock) return 'current';
    const receiptClock = firstText(observedAt, receipt?.observedAt, receipt?.retrievedAt, receipt?.checkedAt);
    return hasCurrentClock(receiptClock) ? 'current' : 'last-good';
}

function sourceInventory(snapshot) {
    const inventory = snapshot?.sources || snapshot?.sourceStatuses || {};
    return Object.entries(inventory).map(([id, receipt]) => ({
        id,
        label: firstText(receipt?.label, receipt?.name, id),
        status: firstText(receipt?.status, 'unavailable'),
        url: safeExternalUrl(firstText(receipt?.url, receipt?.sourceUrl)),
        observedAt: firstText(receipt?.periodEnd, receipt?.statementAsOf, receipt?.observedAt, receipt?.reviewedAt, receipt?.retrievedAt, receipt?.checkedAt),
        checkedAt: firstText(receipt?.checkedAt, receipt?.retrievedAt),
        note: firstText(receipt?.note, receipt?.coverage, receipt?.credit, 'Public receipt')
    }));
}

async function validateSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object' || snapshot.schemaVersion !== 1) {
        throw new Error('Metals snapshot schemaVersion 1 is required.');
    }
    const inventory = Array.isArray(snapshot.metals) ? snapshot.metals : [];
    const inventoryKeys = inventory.map(metalKey);
    if (!Number.isFinite(Date.parse(snapshot.generatedAt || ''))
        || !/^[0-9a-f]{64}$/.test(snapshot.contentHash || '')
        || inventory.length !== 8
        || inventoryKeys.join(',') !== METAL_ORDER.join(',')
        || new Set(inventoryKeys).size !== 8
        || !snapshot.taxonomy
        || !snapshot.vnxau
        || !snapshot.sources) {
        throw new Error('Metals snapshot is missing its eight-metal taxonomy, VNXAU, or source receipts.');
    }
    const { contentHash, ...unsigned } = snapshot;
    const actualHash = await sha256Text(JSON.stringify(stableJsonValue(unsigned)));
    if (actualHash.toLowerCase() !== contentHash.toLowerCase()) {
        throw new Error('Metals snapshot failed its SHA-256 integrity receipt.');
    }
    return snapshot;
}

async function validateEntrySummary(summary) {
    if (!summary || typeof summary !== 'object' || summary.schemaVersion !== 1) {
        throw new Error('Metals entry summary schemaVersion 1 is required.');
    }
    const inventoryKeys = Array.isArray(summary.metals) ? summary.metals.map(metalKey) : [];
    if (!Number.isFinite(Date.parse(summary.generatedAt || ''))
        || !/^[0-9a-f]{64}$/.test(summary.contentHash || '')
        || summary.source?.path !== 'data/metals-snapshot.json'
        || summary.source?.schemaVersion !== 1
        || summary.source?.generatedAt !== summary.generatedAt
        || !/^[0-9a-f]{64}$/.test(summary.source?.contentHash || '')
        || !/^[0-9a-f]{64}$/.test(summary.source?.fileSha256 || '')
        || !Array.isArray(summary.metals)
        || summary.metals.length !== 8
        || inventoryKeys.join(',') !== METAL_ORDER.join(',')
        || new Set(inventoryKeys).size !== 8
        || !summary.vnxau) {
        throw new Error('Metals entry summary is missing its projection receipt or launcher fields.');
    }
    const { contentHash, ...unsigned } = summary;
    const actualHash = await sha256Text(JSON.stringify(stableJsonValue(unsigned)));
    if (actualHash.toLowerCase() !== contentHash.toLowerCase()) {
        throw new Error('Metals entry summary failed its SHA-256 integrity receipt.');
    }
    return summary;
}

function fetchMetalsSnapshot(summary = lastEntrySummary) {
    if (activeFetch) return activeFetch;
    const sourceReceipt = summary?.source || null;
    activeFetch = fetch(METALS_SNAPSHOT_URL, { cache: 'no-cache', headers: { Accept: 'application/json' } })
        .then(async (response) => {
            if (!response.ok) throw new Error(`Metals snapshot HTTP ${response.status}`);
            const sourceText = await response.text();
            let snapshot;
            try {
                snapshot = JSON.parse(sourceText);
            } catch {
                throw new Error('Metals snapshot is not valid JSON.');
            }
            await validateSnapshot(snapshot);
            await assertSnapshotMatchesProjection(snapshot, sourceText, sourceReceipt, { label: 'Metals snapshot' });
            void snapshotCache.save(sourceText, summary, { snapshot, fileSha256: sourceReceipt?.fileSha256 || null });
            return snapshot;
        })
        .finally(() => { activeFetch = null; });
    return activeFetch;
}

function fetchMetalsEntrySummary() {
    if (activeEntryFetch) return activeEntryFetch;
    activeEntryFetch = fetch(METALS_ENTRY_SUMMARY_URL, { cache: 'no-cache', headers: { Accept: 'application/json' } })
        .then((response) => {
            if (!response.ok) throw new Error(`Metals entry summary HTTP ${response.status}`);
            return response.json();
        })
        .then(validateEntrySummary)
        .finally(() => { activeEntryFetch = null; });
    return activeEntryFetch;
}

function metalsSnapshotHash(summary) {
    return String(summary?.source?.contentHash || '').toLowerCase();
}

async function resolveMetalsSnapshotRefresh() {
    const checkedAt = Date.now();
    const queued = pendingSnapshotRefresh;
    if (queued && checkedAt - queued.checkedAt < refreshInterval()) return queued;
    let summary = lastEntrySummary;

    if (lastSnapshot || !summary || lastRefreshError || checkedAt - entryCheckedAt >= refreshInterval()) {
        try {
            summary = await fetchMetalsEntrySummary();
            lastEntrySummary = summary;
        } catch (error) {
            if (lastSnapshot || summary) throw error;
            console.warn('Metals summary poll failed during open; trying the complete snapshot:', error);
            summary = null;
        }
    }

    const projectedHash = metalsSnapshotHash(summary);
    const loadedHash = String(lastSnapshot?.contentHash || '').toLowerCase();
    if (lastSnapshot && projectedHash && projectedHash === loadedHash) {
        return { snapshot: lastSnapshot, changed: false, checkedAt };
    }
    if (lastSnapshot && projectedHash) {
        const projectedAt = Date.parse(summary?.source?.generatedAt || summary?.generatedAt || '');
        const loadedAt = Date.parse(lastSnapshot.generatedAt || '');
        if (!Number.isFinite(projectedAt) || !Number.isFinite(loadedAt) || projectedAt <= loadedAt) {
            throw new Error('Metals launcher projection is not newer than the loaded snapshot; retaining last-good data.');
        }
    }

    // After a long absence recheck the projection. Reuse the verified bytes
    // only if both receipts still identify the queued publication.
    const fileSha256 = summary?.source?.fileSha256;
    if (fileSha256 && fileSha256 === queued?.fileSha256 && projectedHash === queued.snapshot.contentHash) {
        return { ...queued, checkedAt };
    }
    return { snapshot: await fetchMetalsSnapshot(summary), changed: true, fileSha256, checkedAt };
}

function corePicture() {
    return `<figure class="market-room-core-stage"><picture><source srcset="/assets/metals/metals-core-640.webp 640w, /assets/metals/metals-core.webp 1536w" sizes="(max-width: 700px) 100vw, 1100px" type="image/webp"><img src="/assets/metals/metals-core.webp" width="1536" height="1024" loading="lazy" decoding="async" alt="Eight polished precious metals: gold, silver, platinum, palladium, rhodium, ruthenium, iridium, and osmium."></picture></figure>`;
}

function launcherPicture() {
    return `<figure class="metals-launcher-art"><picture><source srcset="/assets/metals/metals-launcher-480.webp 480w, /assets/metals/metals-launcher.webp 960w" sizes="(max-width: 700px) 38vw, 260px" type="image/webp"><img src="/assets/metals/metals-launcher.webp" width="960" height="640" loading="lazy" decoding="async" alt="Eight polished precious-metal specimens in gold, silver, and platinum-group tones."></picture></figure>`;
}

const CHART_MONTHS = 120;

function normalizeHistoryRows(snapshot, id) {
    const history = snapshot?.marketHistory || {};
    const rawSeries = history.series?.[id] || history.series?.[METAL_META[id]?.symbol] || [];
    const rows = Array.isArray(rawSeries) ? rawSeries : (rawSeries?.rows || rawSeries?.months || rawSeries?.observations || []);
    const normalized = rows.map((row) => ({
        period: firstText(row?.period, row?.date, row?.month, row?.timestamp),
        value: firstNumeric(row?.priceUsdPerTroyOunce, row?.value, row?.priceUsd, row?.averageUsd),
        mom: firstNumeric(row?.monthOverMonthPct, row?.momPct, row?.changeMoMPct),
        yoy: firstNumeric(row?.yearOverYearPct, row?.yoyPct, row?.changeYoYPct)
    })).filter((row) => row.period && row.value !== null)
        .sort((a, b) => Date.parse(a.period) - Date.parse(b.period));
    return normalized.map((row, index) => ({
        ...row,
        mom: row.mom ?? (index > 0 ? ((row.value / normalized[index - 1].value) - 1) * 100 : null),
        yoy: row.yoy ?? (index >= 12 ? ((row.value / normalized[index - 12].value) - 1) * 100 : null)
    }));
}

function chartMarkup(rows, id, { compact = false } = {}) {
    if (rows.length < 2) return `<div class="metals-chart-empty">No monthly history to show.</div>`;
    const points = rows.slice(compact ? -24 : -CHART_MONTHS);
    const width = compact ? 600 : 1000;
    const height = compact ? 112 : 340;
    const pad = compact ? 5 : 12;
    const values = points.map(({ value }) => value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const coords = points.map((point, index) => ({
        x: pad + ((width - (pad * 2)) * index / Math.max(1, points.length - 1)),
        y: pad + ((height - (pad * 2)) * (1 - ((point.value - min) / span))),
        ...point
    }));
    const line = coords.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
    const area = `${coords[0].x.toFixed(2)},${height - pad} ${line} ${coords.at(-1).x.toFixed(2)},${height - pad}`;
    const meta = METAL_META[id];
    const chartId = `${id}-${compact ? 'entry' : 'room'}`;
    const first = points[0];
    const last = points.at(-1);
    const change = ((last.value / first.value) - 1) * 100;
    return `<div class="metals-chart${compact ? ' is-compact' : ''}" style="--metal-tone:${meta.tone}"><svg viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="metals-chart-title-${chartId} metals-chart-desc-${chartId}" preserveAspectRatio="none"><title id="metals-chart-title-${chartId}">${escapeHtml(meta.name)} completed-month price history</title><desc id="metals-chart-desc-${chartId}">${escapeHtml(formatDate(first.period, true))} ${escapeHtml(formatUsd(first.value))} to ${escapeHtml(formatDate(last.period, true))} ${escapeHtml(formatUsd(last.value))} per troy ounce, ${escapeHtml(formatPct(change))}.</desc><defs><linearGradient id="metals-fill-${chartId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${meta.tone}" stop-opacity=".36"/><stop offset="1" stop-color="${meta.tone}" stop-opacity="0"/></linearGradient></defs><polygon points="${area}" fill="url(#metals-fill-${chartId})"/><polyline points="${line}" fill="none" stroke="${meta.tone}" stroke-width="${compact ? 5 : 3}" vector-effect="non-scaling-stroke"/></svg>${compact ? '' : `<div class="metals-chart-scale"><span>${escapeHtml(formatUsd(max))}</span><span>${escapeHtml(formatUsd(min))}</span></div>`}</div>`;
}

/** The room's answer for the open view. A monthly average always names its month. */
function metalsReading(snapshot) {
    const state = lastRefreshError || freshnessPresentation(snapshot).stale ? 'watch' : 'snapshot';
    if (currentView === 'vnxau') return vnxReading(snapshot, state);
    if (currentView === 'proofbook') return { key: 'metals', state, sentence: 'Where these numbers stop.', note: 'Quotes, monthly averages, yearly estimates and token records answer different questions, so they are never mixed.' };
    const id = currentView === 'markets' ? currentMetal : 'XAU';
    const row = metalRows(snapshot).find((metal) => metal.id === id);
    const name = METAL_META[id].name;
    const month = latestHistory(snapshot, id);
    const quote = quoteModel(row);
    const quoted = observationState(quote);
    const average = month ? [`${formatDate(month.period, true)} average`, formatUsd(month.value)] : null;
    const changes = currentView === 'markets' && month
        ? [['In a month', month.mom === null ? 'Unknown' : formatPct(month.mom)], ['In a year', month.yoy === null ? 'Unknown' : formatPct(month.yoy)]] : [];
    if (quoted === 'unavailable') {
        return {
            key: 'metals', state,
            sentence: month ? `${name} averaged ${formatUsd(month.value)} an ounce.` : `No ${name.toLowerCase()} price right now.`,
            note: month ? `That is the average for ${formatDate(month.period, true)}. No current quote could be read.` : 'It is left out, not counted as zero.',
            receipts: changes
        };
    }
    return {
        key: 'metals', state,
        sentence: `${name} ${quoted === 'current' ? 'is' : 'was last'} ${formatUsd(quote.price)} an ounce.`,
        note: `A guide price read ${formatSourceTimestamp(quote.observedAt)}, not one you can trade at.`,
        receipts: currentView === 'markets' ? [average, ...changes].filter(Boolean) : []
    };
}

function latestHistory(snapshot, id) {
    return normalizeHistoryRows(snapshot, id).at(-1) || null;
}

/** One metal per row: a current quote, else the yearly estimate, else nothing. */
function renderMetalRow(snapshot, row) {
    const meta = METAL_META[row.id];
    const quote = quoteModel(row);
    const annual = annualModel(row);
    const state = observationState(quote);
    const month = latestHistory(snapshot, row.id);
    const quoted = state !== 'unavailable';
    const value = quoted ? formatUsd(quote.price) : annual.value !== null ? formatUsd(annual.value) : 'No public price';
    const when = quoted
        ? `${state === 'current' ? 'Read' : 'Last read'} ${sourceAgeLabel(quote.observedAt)}`
        : annual.value !== null ? `${annual.period || 'Yearly'} estimate` : '';
    const name = month ? `<button type="button" data-metals-open="${row.id}">${meta.name}</button>` : meta.name;
    return `<tr class="metals-assay-card" style="--metal-tone:${meta.tone}">
        <th scope="row"><span class="metals-element" aria-hidden="true">${meta.symbol}</span>${name}</th>
        <td class="is-number"><strong>${escapeHtml(value)}</strong>${when ? `<small>${escapeHtml(when)}</small>` : ''}</td>
        <td class="is-number is-extra">${month ? `${escapeHtml(formatUsd(month.value))}<small>${escapeHtml(formatDate(month.period, true))}</small>` : '—'}</td>
        <td class="is-number is-extra">${month && month.yoy !== null ? `<span class="${directionClass(month.yoy)}">${escapeHtml(formatPct(month.yoy))}</span>` : '—'}</td>
    </tr>`;
}

function renderAssay(snapshot) {
    return `${corePicture()}
    <section class="room-panel metals-assay-grid">
        <h3>The eight precious metals</h3>
        <p class="room-note">US dollars per troy ounce.</p>
        <div class="room-table-wrap"><table class="room-table"><thead><tr><th>Metal</th><th class="is-number">Price</th><th class="is-number is-extra">Monthly average</th><th class="is-number is-extra">In a year</th></tr></thead>
        <tbody>${metalRows(snapshot).map((row) => renderMetalRow(snapshot, row)).join('')}</tbody></table></div>
    </section>`;
}

function renderMarkets(snapshot) {
    const quartet = metalRows(snapshot).filter(({ id }) => ['XAU', 'XAG', 'XPT', 'XPD'].includes(id));
    const history = normalizeHistoryRows(snapshot, currentMetal);
    const shown = history.slice(-CHART_MONTHS);
    return `<div class="room-range metals-metal-switch" role="group" aria-label="Choose a metal">${quartet.map((row) => `<button type="button" data-metals-metal="${row.id}" aria-pressed="${row.id === currentMetal}">${METAL_META[row.id].name}</button>`).join('')}</div>
    <section class="room-panel metals-market-panel">
        <h3>${escapeHtml(METAL_META[currentMetal].name)}, month by month</h3>
        <p class="room-note">Average price per troy ounce in each finished month, from the IMF.</p>
        ${chartMarkup(history, currentMetal)}
        ${shown.length > 1 ? `<div class="room-dates"><span>${escapeHtml(formatDate(shown[0].period, true))}</span><span>${escapeHtml(formatDate(shown.at(-1).period, true))}</span></div>` : ''}
    </section>`;
}

function vnxModel(snapshot) {
    const vnx = snapshot?.vnxau || {};
    const market = vnx.market || {};
    const etherlink = vnx.etherlink || {};
    const tezos = vnx.tezosHistorical || vnx.tezos || {};
    const identity = vnx.identity || {};
    return {
        name: firstText(identity.name, vnx.name, 'VNX Gold'),
        unit: firstText(identity.assetDenomination, identity.unit, identity.tokenRepresentation, 'one token is described by the issuer as one gram'),
        marketStatus: firstText(market.status, 'unavailable'),
        price: firstNumeric(market.priceUsd, market.currentPriceUsd, market.coin?.priceUsd, market.coinGecko?.priceUsd),
        change24h: firstNumeric(market.change24hPct, market.coin?.change24hPct, market.coinGecko?.change24hPct),
        updatedAt: firstText(market.updatedAt, market.observedAt, market.coin?.observedAt, market.coinGecko?.updatedAt),
        history: Array.isArray(market.priceHistoryUsd) ? market.priceHistoryUsd : (Array.isArray(market.historyUsd) ? market.historyUsd : (market.coinGecko?.historyUsd || [])),
        etherlink: {
            contract: firstText(etherlink.contract, etherlink.address, etherlink.token?.address, identity.etherlinkContract),
            supply: firstNumeric(etherlink.totalSupplyTokens, etherlink.totalSupply, etherlink.supply, etherlink.token?.totalSupply),
            holders: firstNumeric(etherlink.holderAddresses, etherlink.holders, etherlink.holdersCount, etherlink.counters?.tokenHoldersCount, etherlink.token?.holdersCount),
            transfers: firstNumeric(etherlink.transferCount, etherlink.transfers, etherlink.counters?.transfersCount),
            observedAt: firstText(etherlink.observedAt, etherlink.checkedAt, etherlink.latestTransferAt, etherlink.token?.observedAt),
            status: firstText(etherlink.status, 'unavailable')
        },
        tezos: {
            contract: firstText(tezos.contract?.address, tezos.contract, tezos.address, identity.tezosHistoricalContract),
            status: firstText(tezos.status, 'unavailable'),
            state: firstText(tezos.state, 'unavailable'),
            supply: firstNumeric(
                tezos.totalSupply,
                tezos.supply,
                Array.isArray(tezos.indexedTokens) && tezos.indexedTokens.length
                    ? tezos.indexedTokens.reduce((sum, token) => sum + (numeric(token.totalSupplyExact) || 0), 0)
                    : tezos.state === 'deployed-no-current-indexed-token-rows-or-ledger-keys' ? 0 : null
            ),
            ledgerKeys: firstNumeric(
                tezos.ledgerKeys,
                tezos.holders,
                Array.isArray(tezos.bigMaps)
                    ? tezos.bigMaps.filter((map) => map.active && map.path === 'ledger').reduce((sum, map) => sum + (numeric(map.totalKeys) || 0), 0)
                    : tezos.contract?.tokenBalancesCount
            ),
            lastActivityAt: firstText(tezos.lastActivityAt, tezos.observedAt, tezos.contract?.lastActivityAt),
            note: firstText(tezos.note, tezos.conclusion, tezos.coverage?.state)
        },
        issuer: vnx.issuer || {},
        productStatus: vnx.productStatus || vnx.issuer?.productStatus || {},
        catalog: vnx.issuer?.catalog || {},
        operationalNotice: vnx.issuer?.operationalNotice || {},
        reserveAup: vnx.issuer?.reserveAup || {},
        boundaries: vnx.boundaries || []
    };
}

function truncate(value, head = 11, tail = 7) {
    const text = String(value || '');
    return text.length <= head + tail + 1 ? text : `${text.slice(0, head)}…${text.slice(-tail)}`;
}

function contractRow(label, address, observedAt) {
    if (!address) return '';
    return `<div class="market-room-contract"><span>${escapeHtml(label)}</span><code title="${escapeHtml(address)}">${escapeHtml(truncate(address))}</code><button type="button" data-metals-copy="${escapeHtml(address)}" aria-label="Copy the ${escapeHtml(label)} contract address">Copy</button>${observedAt ? `<small>Read ${escapeHtml(formatSourceTimestamp(observedAt))}</small>` : ''}</div>`;
}

function vnxReading(snapshot, state) {
    const vnx = vnxModel(snapshot);
    const goldQuote = quoteModel(metalRows(snapshot).find(({ id }) => id === 'XAU'));
    const tokenState = observationState({ status: vnx.marketStatus, observedAt: vnx.updatedAt, price: vnx.price });
    const perGram = observationState(goldQuote) === 'current' ? goldQuote.price / TROY_OUNCE_GRAMS : null;
    // Compare only two readings that are both current.
    const gap = tokenState === 'current' && perGram !== null ? ((vnx.price / perGram) - 1) * 100 : null;
    return {
        key: 'metals', state,
        sentence: tokenState === 'unavailable' ? 'No price for the VNX gold token.' : `One VNX gold token ${tokenState === 'current' ? 'is' : 'was last'} ${formatUsd(vnx.price)}.`,
        note: 'VNX says each token stands for one gram of gold. This room does not check that the gold is there.',
        receipts: [
            ['A gram of gold', perGram === null ? 'No current quote' : formatUsd(perGram)],
            ['Token against gold', gap === null ? 'Not comparable now' : formatPct(gap)],
            ['Tokens on Etherlink', formatNumber(vnx.etherlink.supply)],
            ['Addresses holding it', formatNumber(vnx.etherlink.holders)]
        ]
    };
}

function renderVnxau(snapshot) {
    const vnx = vnxModel(snapshot);
    const catalog = Array.isArray(vnx.catalog?.preciousMetals) ? vnx.catalog.preciousMetals : [];
    const aupUrl = safeExternalUrl(firstText(vnx.reserveAup?.file?.url, sourceReceipt(snapshot, 'vnxReserveAup')?.url));
    const notice = vnx.operationalNotice;
    const retired = sourceReceipt(snapshot, 'vnxIssuer')?.status === 'retired';
    const tezosKnown = hasCurrentStatus(vnx.tezos.status) && vnx.tezos.supply !== null && vnx.tezos.ledgerKeys !== null;
    const tezosState = !tezosKnown ? 'Its state on Tezos could not be read.'
        : vnx.tezos.supply === 0 && vnx.tezos.ledgerKeys === 0 ? 'The older Tezos contract exists but holds no tokens.'
            : `The Tezos contract shows ${formatNumber(vnx.tezos.supply)} tokens in ${formatNumber(vnx.tezos.ledgerKeys)} entries.`;
    const productState = { live: 'Live', 'coming-soon': 'Announced' };
    return `<section class="room-panel metals-vnx-panel">
        <h3>On chain</h3>
        <p class="room-note">${escapeHtml(tezosState)} ${vnx.etherlink.transfers === null ? '' : `The Etherlink contract has moved tokens ${escapeHtml(formatNumber(vnx.etherlink.transfers))} times.`}</p>
        ${contractRow('Etherlink', vnx.etherlink.contract, vnx.etherlink.observedAt)}${contractRow('Tezos', vnx.tezos.contract)}
    </section>
    <div class="chamber-more-detail">
        ${renderChamberDisclosure('metals-vnx-proof', 'What the gold report covers', `
            <p>The latest document is ${escapeHtml(firstText(vnx.reserveAup?.reportType, 'an agreed-upon procedures report'))} as of ${escapeHtml(formatDate(vnx.reserveAup?.statementAsAt))}. It is not an audit, and it does not check the tokens on ${escapeHtml((vnx.reserveAup?.networksNotSpecificallyReconciled || ['Etherlink', 'Tezos']).join(' or '))}.</p>
            <p>VNX stopped its older exchange and bridge ${escapeHtml(formatDate(notice?.exchangeOperationsSuspendedAt))}; withdrawals there closed ${escapeHtml(formatDate(notice?.withdrawalWindowEndedAt))}. Whether a token can be redeemed today is not known here.</p>
            ${retired ? `<p>VNX’s pages refuse automatic reading, so they were ${escapeHtml(issuerReadLabel(sourceReceipt(snapshot, 'vnxIssuer')))}.</p>` : ''}
            ${aupUrl ? `<p><a href="${escapeHtml(aupUrl)}" target="_blank" rel="noopener noreferrer">Open the report ↗</a></p>` : ''}`)}
        ${catalog.length ? renderChamberDisclosure('metals-vnx-catalog', 'Other metal tokens', `<p>From the Metals.io catalog, ${escapeHtml(issuerReadLabel(sourceReceipt(snapshot, 'metalsIo')))}.</p>${catalog.map((item) => `<div class="chamber-row"><span>${escapeHtml(METAL_META[METAL_ORDER.find((id) => METAL_META[id].name.toLowerCase() === item.metal)]?.name || item.metal)}</span><strong>${escapeHtml(item.symbol || 'None listed')}</strong><small></small><small>${escapeHtml(productState[item.productStatus] || 'Not offered')}</small></div>`).join('')}`) : ''}
    </div>`;
}

function renderProofbook(snapshot) {
    const taxonomy = snapshot?.taxonomy || {};
    const exclusions = taxonomy.exclusions || taxonomy.excluded || snapshot?.methodology?.exclusions || [];
    const rows = Array.isArray(exclusions) ? exclusions : Object.entries(exclusions).map(([label, note]) => ({ label, note }));
    const kinds = [
        ['Current prices', 'Gold, silver, platinum and palladium quotes come from Gold API, which does not say how it weighs its inputs. They are a guide, not an official fixing or a dealer’s offer.'],
        ['Monthly averages', 'The IMF publishes the average for a month after it ends. It is never shown as a live price.'],
        ['Yearly estimates', 'Rhodium, ruthenium and iridium use yearly figures from the US Geological Survey. Osmium has no public price, so none is shown.'],
        ['The gold token', 'Its market price, its contracts, what VNX says and the dated report are kept apart. No backing is worked out from them.']
    ];
    return `<section class="room-panel market-room-limits"><h3>What each number is</h3>${kinds.map(([title, copy]) => `<p><strong>${title}.</strong> ${copy}</p>`).join('')}</section>
    ${rows.length ? `<div class="chamber-more-detail">${renderChamberDisclosure('metals-exclusions', 'What this room leaves out', rows.map((item) => `<p><strong>${escapeHtml(firstText(item?.label, item?.id, item?.name, 'Left out').replace(/[-_]/g, ' '))}.</strong> ${escapeHtml(firstText(item?.note, item?.reason, item?.detail, String(item)))}</p>`).join(''))}</div>` : ''}`;
}

function renderView(snapshot) {
    if (currentView === 'markets') return renderMarkets(snapshot);
    if (currentView === 'vnxau') return renderVnxau(snapshot);
    if (currentView === 'proofbook') return renderProofbook(snapshot);
    return renderAssay(snapshot);
}

function freshnessPresentation(snapshot) {
    const generated = Date.parse(snapshot.generatedAt || '');
    const degraded = sourceInventory(snapshot).filter(({ status }) => !['ok', 'retired'].includes(status));
    const stale = !Number.isFinite(generated) || Date.now() - generated > STALE_AFTER_MS;
    const base = lastRefreshError ? `Delayed, ${sourceAgeLabel(snapshot.generatedAt)}` : `Updated ${sourceAgeLabel(snapshot.generatedAt)}`;
    return { label: degraded.length ? `${base} · ${degraded.length} ${degraded.length === 1 ? 'source' : 'sources'} behind` : base, stale: stale || Boolean(lastRefreshError) || degraded.length > 0 };
}

function syncMetalsFreshness(snapshot) {
    setChamberReadingState(document.getElementById('metals-chamber-body'), lastRefreshError || freshnessPresentation(snapshot).stale ? 'watch' : 'snapshot');
    syncSnapshotStatus(document.getElementById('metals-chamber-body'), savedSnapshot, lastRefreshError);
    const presentation = freshnessPresentation(snapshot);
    const freshness = document.getElementById('metals-freshness');
    if (freshness) {
        quietlySyncHtml(freshness, renderAgeingLabel(presentation.label, snapshot.generatedAt, sourceAgeLabel(snapshot.generatedAt)));
        freshness.classList.toggle('is-stale', presentation.stale);
    }
}

function renderChamber(snapshot) {
    const freshness = freshnessPresentation(snapshot);
    return `<div class="market-room-header" data-quiet-key="metals-header">${renderChamberHeader({
        room: 'metals-room',
        glyph: 'au',
        title: 'Precious Metals',
        titleId: 'metals-title',
        meta: `<span class="metals-freshness${freshness.stale ? ' is-stale' : ''}" id="metals-freshness" aria-live="polite">${renderAgeingLabel(freshness.label, snapshot.generatedAt, sourceAgeLabel(snapshot.generatedAt))}</span>`
    })}</div>
    <div class="metals-tabs market-room-tabs chamber-tabs" role="tablist" aria-label="Precious Metals views">${VIEWS.map((item) => `<button class="metals-tab market-room-tab chamber-tab" id="metals-tab-${item.id}" type="button" role="tab" aria-selected="${item.id === currentView}" aria-controls="metals-view-panel" tabindex="${item.id === currentView ? '0' : '-1'}" data-metals-view="${item.id}">${escapeHtml(item.label)}</button>`).join('')}</div>
    ${renderChamberVerdict(metalsReading(snapshot))}
    <section class="metals-view-shell market-room-view-shell" id="metals-view-panel" role="tabpanel" aria-labelledby="metals-tab-${currentView}" data-quiet-key="metals-view-panel"><div class="metals-view-content market-room-view-content" id="metals-view-content" data-quiet-key="metals-view-content">${renderView(snapshot)}</div></section>
    <div class="chamber-more-detail" data-quiet-key="metals-sources">${renderChamberGuide('metals')}${snapshotStatusMarkup(savedSnapshot, lastRefreshError, snapshot.sources)}</div>`;
}

function renderLoading(body) {
    paintChamberFrame(body, framePlan, { view: currentView, label: 'Opening Precious Metals Chamber' });
}

function renderError(body) {
    body.innerHTML = `<div class="metals-error chamber-state chamber-state-error" role="alert"><div><strong>The prices did not load</strong><span>Check your connection and try again.</span><button class="chamber-action" type="button" data-metals-retry>Try again</button></div></div>`;
}

function renderBody(snapshot, { quiet = false } = {}) {
    const body = document.getElementById('metals-chamber-body');
    if (!body || !snapshot) return;
    const markup = renderChamber(snapshot);
    syncChamberReading(body, markup, { quiet: quiet && body.dataset.metalsRendered === '1' });
    body.dataset.metalsRendered = '1';
}

function entryMarkup(snapshot) {
    const gold = metalRows(snapshot).find(({ id }) => id === 'XAU');
    const silver = metalRows(snapshot).find(({ id }) => id === 'XAG');
    const goldQuote = quoteModel(gold);
    const silverQuote = quoteModel(silver);
    const history = normalizeHistoryRows(snapshot, 'XAU');
    const vnx = vnxModel(snapshot);
    const goldState = observationState(goldQuote);
    const silverState = observationState(silverQuote);
    const current = metalRows(snapshot).filter((row) => observationState(quoteModel(row)) === 'current').length;
    const delta = goldState !== 'current'
        ? '<span>Last-good Au observation · not current</span>'
        : goldQuote.change24h === null
        ? '<span>Au indicative observation</span>'
        : `${escapeHtml(formatPct(goldQuote.change24h))} <span>Au indicative 24h</span>`;
    const goldSourceLabel = goldState === 'current' ? 'indicative gold quote' : 'last-good gold quote';
    const silverLabel = silverState === 'current' ? 'Silver current' : silverState === 'last-good' ? 'Silver last-good' : 'Silver unavailable';
    const historyLatest = history.at(-1);
    const historyState = retainedSourceState(snapshot, 'imfPcps', {
        value: historyLatest?.value,
        naturalClock: true
    });
    const etherlinkReceipt = sourceReceipt(snapshot, 'blockscoutVnxau');
    const etherlinkState = retainedSourceState(snapshot, 'blockscoutVnxau', {
        observedAt: vnx.etherlink.observedAt,
        value: vnx.etherlink.holders
    });
    const holderState = hasCurrentStatus(vnx.etherlink.status) && hasCurrentStatus(etherlinkReceipt?.status)
        ? etherlinkState
        : vnx.etherlink.holders === null ? 'unavailable' : 'last-good';
    const holderLabel = holderState === 'current'
        ? 'VNXAU current holder addresses'
        : holderState === 'last-good' ? 'VNXAU last-good holder addresses' : 'VNXAU holders unavailable';
    const historyLabel = historyState === 'current'
        ? `IMF completed month · ${formatDate(historyLatest?.period, true)}`
        : historyState === 'last-good'
            ? `IMF last-good history · through ${formatDate(historyLatest?.period, true)}`
            : 'IMF history unavailable';
    return `<div class="metals-entry-copy"><div class="metals-entry-title-line"><h2 class="stat-label" id="metals-entry-title">Precious Metals</h2><span class="metals-entry-chip">8-metal assay</span><span class="metals-entry-live ${statusClass(goldState === 'current' ? 'ok' : goldState)}">${escapeHtml(goldState)}</span></div><div class="stat-value metals-entry-value">${escapeHtml(formatUsd(goldQuote.price))}</div><div class="metals-entry-delta ${directionClass(goldState === 'current' ? goldQuote.change24h : null)}">${delta}</div><div class="stat-description">Gold, silver, six PGMs, and VNXAU receipts</div><div class="metals-entry-freshness">${escapeHtml(formatFreshnessStamp(goldQuote.observedAt || snapshot.generatedAt, { source: `Gold clock · ${goldSourceLabel}` }))}</div></div><div class="metals-entry-art">${launcherPicture()}</div><div class="metals-entry-kpis"><span><small>Current quotes</small><strong>${current} / 8</strong></span><span><small>${silverLabel}</small><strong>${escapeHtml(formatUsd(silverQuote.price))}</strong></span><span class="${statusClass(holderState === 'current' ? 'ok' : holderState)}"><small>${escapeHtml(holderLabel)}</small><strong>${escapeHtml(formatNumber(vnx.etherlink.holders))}</strong></span></div><div class="metals-entry-chart"><span class="metals-entry-chart-clock ${statusClass(historyState === 'current' ? 'ok' : historyState)}">${escapeHtml(historyLabel)}</span>${chartMarkup(history, 'XAU', { compact: true })}</div>`;
}

function wireEntry(card) {
    if (!card) return;
    wireChamberLauncher(card, { open: openMetalsChamber, label: 'Open Precious Metals Chamber', titleSelector: '#metals-entry-title, .stat-label' });
}

function updateEntry(snapshot, { quiet = false } = {}) {
    const front = document.getElementById('metals-entry-front');
    if (!front || !snapshot) return;
    const markup = entryMarkup(snapshot);
    const card = document.getElementById('metals-entry-card');
    if (quiet && front.dataset.metalsRendered === '1') {
        if (card) card.dataset.quietRefreshing = 'true';
        quietlySyncHtml(front, markup);
        if (card) {
            card.dataset.quietRefreshSettled = 'true';
            requestAnimationFrame(() => { if (card.isConnected) delete card.dataset.quietRefreshing; });
        }
    } else front.innerHTML = markup;
    front.dataset.metalsRendered = '1';
    const label = front.querySelector('.metals-entry-freshness')?.textContent?.trim() || '';
    if (card && label) card.dataset.updatedLabel = label;
    else delete card?.dataset.updatedLabel;
    window.syncChamberEntryFooters?.(card);
    wireEntry(card);
}

function renderEntryUnavailable(error) {
    const front = document.getElementById('metals-entry-front');
    const card = document.getElementById('metals-entry-card');
    if (!front || !card) return;
    front.innerHTML = `<div class="metals-entry-copy" role="alert"><div class="metals-entry-title-line"><h2 class="stat-label" id="metals-entry-title">Precious Metals</h2><span class="metals-entry-chip">8-metal assay</span><span class="metals-entry-live is-bad">unavailable</span></div><div class="stat-value metals-entry-value">Unavailable</div><div class="metals-entry-delta is-flat"><span>Snapshot could not be verified</span></div><div class="stat-description">Open the Chamber to retry its source-bounded proofbook.</div><div class="metals-entry-freshness">Refresh failed · no last-good receipt</div></div><div class="metals-entry-art">${launcherPicture()}</div><div class="metals-entry-kpis"><span><small>Proofbook</small><strong>Unavailable</strong></span><span><small>Failure</small><strong>${escapeHtml(firstText(error?.message, String(error || ''), 'Load failed'))}</strong></span></div>`;
    front.dataset.metalsRendered = 'error';
    card.dataset.updatedLabel = 'Unavailable · refresh failed · no last-good receipt';
    window.syncChamberEntryFooters?.(card);
    wireEntry(card);
}

function markEntryRefreshFailure(error, { quiet = true } = {}) {
    const retained = lastEntrySummary || lastSnapshot;
    if (!retained) {
        renderEntryUnavailable(error);
        return;
    }
    updateEntry(retained, { quiet });
    const front = document.getElementById('metals-entry-front');
    const card = document.getElementById('metals-entry-card');
    const label = `Compact receipt last-good ${sourceAgeLabel(retained.generatedAt)} · refresh failed`;
    const freshness = front?.querySelector('.metals-entry-freshness');
    if (freshness) freshness.textContent = label;
    if (card) {
        card.dataset.updatedLabel = label;
        window.syncChamberEntryFooters?.(card);
    }
}

function markRefreshFailure(error) {
    syncSnapshotStatus(document.getElementById('metals-chamber-body'), savedSnapshot, lastRefreshError);
    const freshness = document.getElementById('metals-freshness');
    if (freshness && lastSnapshot) {
        const failedLabel = `Delayed, ${sourceAgeLabel(lastSnapshot.generatedAt)}`;
        quietlySyncHtml(freshness, renderAgeingLabel(failedLabel, lastSnapshot.generatedAt, sourceAgeLabel(lastSnapshot.generatedAt)));
        setChamberReadingState(document.getElementById('metals-chamber-body'), 'watch');
        freshness.classList.add('is-stale');
    }
    const card = document.getElementById('metals-entry-card');
    if (card && (lastSnapshot || lastEntrySummary)) {
        card.dataset.updatedLabel = `Last good ${sourceAgeLabel((lastSnapshot || lastEntrySummary).generatedAt)} · refresh failed`;
        window.syncChamberEntryFooters?.(card);
    } else if (!lastSnapshot && !lastEntrySummary) {
        renderEntryUnavailable(error);
    }
}

function isMetalsRoute() {
    return window.location.pathname.replace(/\/+$/, '') === '/metals';
}

function applyRouteState() {
    if (!isMetalsRoute()) return;
    const url = new URL(window.location.href);
    const view = url.searchParams.get('view') || '';
    const metal = url.searchParams.get('metal')?.toUpperCase() || '';
    if (VIEW_IDS.has(view)) currentView = view;
    if (METAL_ORDER.slice(0, 4).includes(metal)) currentMetal = metal;
}

function updateRouteState() {
    if (!isMetalsRoute()) return;
    const url = new URL(window.location.href);
    url.searchParams.set('view', currentView);
    if (currentView === 'markets') url.searchParams.set('metal', currentMetal);
    else url.searchParams.delete('metal');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function bindBodyEvents(body) {
    if (!body || body.dataset.metalsEventsWired === '1') return;
    body.dataset.metalsEventsWired = '1';
    body.addEventListener('click', (event) => {
        const viewButton = event.target.closest('[data-metals-view]');
        if (viewButton && VIEW_IDS.has(viewButton.dataset.metalsView)) {
            currentView = viewButton.dataset.metalsView;
            updateRouteState();
            renderBody(lastSnapshot);
            focusChamberTab(document.getElementById(`metals-tab-${currentView}`));
            return;
        }
        const openButton = event.target.closest('[data-metals-open]');
        if (openButton) {
            currentMetal = openButton.dataset.metalsOpen;
            currentView = 'markets';
            updateRouteState();
            renderBody(lastSnapshot);
            focusChamberTab(document.getElementById('metals-tab-markets'));
            return;
        }
        const metalButton = event.target.closest('[data-metals-metal]');
        if (metalButton && METAL_ORDER.slice(0, 4).includes(metalButton.dataset.metalsMetal)) {
            currentMetal = metalButton.dataset.metalsMetal;
            updateRouteState();
            renderBody(lastSnapshot);
            document.querySelector(`[data-metals-metal="${currentMetal}"]`)?.focus({ preventScroll: true });
            return;
        }
        const copyButton = event.target.closest('[data-metals-copy]');
        if (copyButton) copyText(copyButton, copyButton.dataset.metalsCopy);
        if (event.target.closest('[data-metals-retry]')) refreshMetalsChamber({ quiet: false });
    });
    body.addEventListener('keydown', (event) => {
        const activeTab = event.target.closest('[role="tab"][data-metals-view]');
        if (!activeTab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const index = VIEWS.findIndex(({ id }) => id === activeTab.dataset.metalsView);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? VIEWS.length - 1 : event.key === 'ArrowLeft' ? (index - 1 + VIEWS.length) % VIEWS.length : (index + 1) % VIEWS.length;
        currentView = VIEWS[next].id;
        updateRouteState();
        renderBody(lastSnapshot);
        focusChamberTab(document.getElementById(`metals-tab-${currentView}`));
    });
}

function ensureOverlay() {
    let overlay = document.getElementById('metals-modal');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'metals-modal';
    overlay.className = 'modal-overlay chamber-overlay metals-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `<div class="modal-content modal-large chamber-content metals-content market-room-shell" role="dialog" aria-modal="true" aria-labelledby="metals-title"><button class="modal-close chamber-close" type="button" aria-label="Close Precious Metals Chamber">&times;</button><div class="metals-body market-room-body" id="metals-chamber-body"></div></div>`;
    overlay.querySelector('.chamber-close').addEventListener('click', closeMetalsChamber);
    overlay.addEventListener('click', (event) => { if (event.target === overlay) closeMetalsChamber(); });
    bindBodyEvents(overlay.querySelector('.metals-body'));
    document.body.appendChild(overlay);
    return overlay;
}

function refreshInterval() {
    const override = numeric(window.__METALS_CHAMBER_REFRESH_MS__);
    return override !== null && override >= 1000 ? override : DEFAULT_REFRESH_MS;
}

function entryRefreshInterval() {
    const override = numeric(window.__METALS_ENTRY_REFRESH_MS__);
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
        refreshMetalsChamber({ quiet: true });
    }, refreshInterval());
}

function startEntryRefreshTimer() {
    if (entryTimer) return;
    entryTimer = window.setInterval(() => {
        if (document.visibilityState !== 'visible') {
            entryRefreshDeferred = true;
            return;
        }
        if (document.getElementById('metals-modal')?.classList.contains('active')) return;
        refreshMetalsEntry({ quiet: true });
    }, entryRefreshInterval());
}

function bindVisibilityRefresh() {
    if (visibilityReady) return;
    visibilityReady = true;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        const overlayOpen = document.getElementById('metals-modal')?.classList.contains('active');
        if (entryRefreshDeferred && !overlayOpen) {
            entryRefreshDeferred = false;
            refreshMetalsEntry({ quiet: true });
        }
        if (overlayOpen) entryRefreshDeferred = false;
        if (!refreshDeferred && !overlayOpen) return;
        refreshDeferred = false;
        refreshMetalsChamber({ quiet: true });
    });
}

async function refreshMetalsEntry({ quiet = true } = {}) {
    if (document.visibilityState !== 'visible') {
        entryRefreshDeferred = true;
        return lastSnapshot || lastEntrySummary;
    }
    try {
        const summary = await fetchMetalsEntrySummary();
        if (document.visibilityState !== 'visible') {
            entryRefreshDeferred = true;
            return lastSnapshot || lastEntrySummary;
        }
        lastEntrySummary = summary;
        entryCheckedAt = Date.now();
        entryRefreshDeferred = false;
        const snapshotAt = Date.parse(lastSnapshot?.generatedAt || '');
        const summaryAt = Date.parse(summary.generatedAt || '');
        const latest = lastSnapshot && Number.isFinite(snapshotAt) && snapshotAt > summaryAt ? lastSnapshot : summary;
        updateEntry(latest, { quiet });
        return latest;
    } catch (error) {
        if (document.visibilityState !== 'visible') {
            entryRefreshDeferred = true;
            return lastSnapshot || lastEntrySummary;
        }
        console.warn('Metals entry summary refresh failed:', error);
        markEntryRefreshFailure(error, { quiet });
        return lastEntrySummary || lastSnapshot;
    }
}

async function refreshMetalsChamber({ quiet = true, initial = false } = {}) {
    // Only a requested, not-yet-painted room may finish its initial load hidden.
    // All repeat rendering, network polling, and catch-up work remain gated.
    const mayRender = () => document.visibilityState === 'visible'
        || (initial && !lastSnapshot && document.getElementById('metals-modal')?.classList.contains('active'));
    if (!mayRender()) {
        refreshDeferred = true;
        return lastSnapshot;
    }
    if (chamberRefreshWork) return chamberRefreshWork;
    quiet = quiet || Boolean(lastSnapshot);
    chamberRefreshWork = (async () => {
        try {
            const hadRefreshError = Boolean(lastRefreshError);
            const result = await resolveMetalsSnapshotRefresh();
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
                else syncMetalsFreshness(snapshot);
            }
            if ((changed || hadRefreshError) && document.getElementById('metals-modal')?.classList.contains('active')) {
                renderBody(snapshot, { quiet });
            }
            return snapshot;
        } catch (error) {
            if (!mayRender()) {
                refreshDeferred = true;
                return lastSnapshot;
            }
            console.warn('Metals snapshot refresh failed:', error);
            lastRefreshError = error?.message || String(error);
            markRefreshFailure(error);
            const body = document.getElementById('metals-chamber-body');
            if (!lastSnapshot && body && document.getElementById('metals-modal')?.classList.contains('active')) renderError(body);
            return lastSnapshot;
        }
    })().finally(() => { chamberRefreshWork = null; });
    return chamberRefreshWork;
}

function ensureEntryCard() {
    const existing = document.getElementById('metals-entry-card');
    if (existing) return existing;
    const grid = document.getElementById('chambers-grid');
    if (!grid) return null;
    const card = document.createElement('article');
    card.id = 'metals-entry-card';
    card.className = 'stat-card chamber-entry-card chamber-entry-wide chamber-entry-live metals-entry-card';
    card.dataset.chamberEntrySize = 'wide';
    card.innerHTML = `<button class="card-copy-link" type="button" data-copy-hash="#metals" aria-label="Copy Precious Metals Chamber direct link" title="Copy Precious Metals Chamber link">&#128279;</button><div class="card-inner"><div class="card-front chamber-entry-front metals-entry-front" id="metals-entry-front"><div class="metals-entry-copy" role="status" aria-live="polite"><div class="metals-entry-title-line"><h2 class="stat-label" id="metals-entry-title">Precious Metals</h2><span class="metals-entry-chip">8-metal assay</span></div><div class="stat-value metals-entry-value">${pendingText('$0,000.00')}</div><div class="metals-entry-delta">${pendingText('+0.00% Au indicative 24h')}</div><div class="stat-description">Gold, silver, six PGMs, and VNXAU receipts</div><div class="metals-entry-freshness">${pendingText('Gold clock · indicative gold quote · 00:00 UTC')}</div></div><div class="metals-entry-art">${launcherPicture()}</div><div class="metals-entry-kpis"><span><small>Current quotes</small><strong>${pendingText('0 / 8')}</strong></span><span><small>Silver</small><strong>${pendingText('$00.00')}</strong></span><span><small>VNXAU holder addresses</small><strong>${pendingText('000')}</strong></span></div><div class="metals-entry-chart"><span class="metals-entry-chart-clock">${pendingText('IMF completed month · Month 0000')}</span></div></div></div>`;
    grid.appendChild(card);
    return card;
}

export async function openMetalsChamber({ isCurrent = () => true } = {}) {
    const opening = ++openEpoch;
    const cached = !lastSnapshot ? snapshotCache.read() : null;
    await ensureMetalsCss();
    if (opening !== openEpoch || !isCurrent()) return;
    bindVisibilityRefresh();
    applyRouteState();
    const overlay = ensureOverlay();
    const body = overlay.querySelector('.metals-body');
    overlay.classList.add('active');
    pageScroll.lock();
    const painted = Boolean(lastSnapshot);
    if (painted) renderBody(lastSnapshot);
    else renderLoading(body);
    getChamberScrollContainer(body).scrollTop = 0;
    activateChamberDialog(overlay, {
        close: closeMetalsChamber,
        dialogSelector: '.metals-content',
        titleId: 'metals-title',
        label: 'Precious Metals Chamber',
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
    await refreshMetalsChamber({ quiet: true, initial: true });
    if (opening === openEpoch && overlay.classList.contains('active')) startRefreshTimer();
}

export function closeMetalsChamber() {
    const overlay = document.getElementById('metals-modal');
    if (!requestChamberClose(overlay)) return;
    openEpoch += 1;
    stopRefreshTimer();
    overlay?.classList.remove('active');
    deactivateChamberDialog(overlay);
    pageScroll.unlock();
}

export function initMetalsChamber() {
    ensureMetalsCss().catch((error) => console.warn('Precious Metals styles unavailable', error));
    bindVisibilityRefresh();
    startEntryRefreshTimer();
    const card = ensureEntryCard();
    wireEntry(card);
    if (lastSnapshot) updateEntry(lastSnapshot);
    else if (lastEntrySummary) updateEntry(lastEntrySummary);
    else if (document.visibilityState === 'visible') refreshMetalsEntry({ quiet: false });
    else entryRefreshDeferred = true;
}

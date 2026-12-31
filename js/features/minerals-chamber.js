import { pendingText } from '../ui/text-loading.js';
import { paintChamberFrame } from '../ui/chamber-frame.js';
import framePlan from '../ui/chamber-plans/minerals.mjs';
import { setChamberReadingState, renderAgeingLabel, renderChamberDisclosure, renderChamberRows, renderChamberVerdict, renderChamberGuide, syncChamberReading } from '../ui/chamber-reading.js';
import { renderChamberHeader } from '../ui/chamber-header.js';
/**
 * Critical Minerals Chamber
 *
 * A 60-mineral, receipt-backed atlas spanning annual USGS context, source-
 * native World Bank monthly series, and bounded Etherlink token observations.
 * Collection remains generator-side; the browser verifies same-origin
 * artifacts and quietly reconciles background updates without moving readers.
 */

import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { createChamberSnapshotCache } from '../core/chamber-snapshot-cache.js';
import { snapshotStatusMarkup, syncSnapshotStatus } from '../ui/chamber-skeleton.js';
import { versionedAsset } from '../core/asset-version.js';
import { sha256Text, stableJsonValue } from '../core/sha256.js?serialization=1';
import { assertSnapshotMatchesProjection } from '../core/snapshot-receipt.js';
import { fetchGeneratedSnapshot } from '../core/generated-snapshot.js';
import { copyText, directionClass, escapeHtml, firstNumeric, firstText, formatFreshnessStamp, formatSourceTimestamp, numeric, sourceAgeLabel } from '../core/utils.js';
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
    key: 'minerals', validateSnapshot, validateSummary: validateEntrySummary,
    receiptFor: (summary) => summary.fullSnapshot
});

const MINERALS_CSS_URL = versionedAsset('/css/minerals-chamber.min.css');
const MARKET_ROOM_CSS_URL = versionedAsset('/css/market-room.min.css');
const MINERALS_SNAPSHOT_URL = '/data/minerals-snapshot.json';
const MINERALS_ENTRY_SUMMARY_URL = '/data/minerals-entry-summary.json';
const DEFAULT_REFRESH_MS = 5 * 60 * 1000;
const STALE_AFTER_MS = 8 * 60 * 60 * 1000;

const VIEWS = Object.freeze([
    { id: 'atlas', label: 'List' },
    { id: 'supply', label: 'Supply' },
    { id: 'markets', label: 'Prices' },
    { id: 'etherlink', label: 'Tokens' },
    { id: 'proofbook', label: 'Limits' }
]);
const VIEW_IDS = new Set(VIEWS.map(({ id }) => id));

const ATLAS_FILTERS = Object.freeze([
    { id: 'all', label: 'All' },
    { id: 'rare-earths', label: 'Rare earths' },
    { id: 'import-reliant', label: 'All imported' },
    { id: 'monthly-market', label: 'Monthly price' },
    { id: 'token-receipt', label: 'Has a token' }
]);
const ATLAS_FILTER_IDS = new Set(ATLAS_FILTERS.map(({ id }) => id));

const MARKET_RANGES = Object.freeze([
    { id: '1Y', label: '1 year', observations: 13, performanceKey: 'oneYear' },
    { id: '5Y', label: '5 years', observations: 61, performanceKey: 'fiveYear' },
    { id: '10Y', label: '10 years', observations: 121, performanceKey: 'tenYear' },
    { id: 'ALL', label: 'All', observations: Infinity, performanceKey: '' }
]);
const MARKET_RANGE_IDS = new Set(MARKET_RANGES.map(({ id }) => id));
const TOKEN_ORDER = Object.freeze(['xCo', 'xNi', 'RARE']);

let currentView = 'atlas';
let currentSeries = '';
let currentRange = '5Y';
let atlasFilter = 'all';
let atlasQuery = '';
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
let routeReady = false;
let refreshDeferred = false;
let entryRefreshDeferred = false;
const pageScroll = createPageScrollLock();

function formatNumber(value, maximumFractionDigits = 2) {
    const number = numeric(value);
    if (number === null) return 'Unavailable';
    return number.toLocaleString('en-US', { maximumFractionDigits });
}

function formatPct(value, signed = false) {
    const number = numeric(value);
    if (number === null) return 'Unavailable';
    return `${signed && number > 0 ? '+' : ''}${number.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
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

function performanceValue(value) {
    return firstNumeric(value?.changePct, value?.value, value);
}

function friendlyId(value) {
    return String(value || '')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[-_]+/g, ' ')
        .replace(/^./, (character) => character.toUpperCase());
}

function truncate(value, head = 8, tail = 6) {
    const text = String(value || '');
    return text.length <= head + tail + 1 ? text : `${text.slice(0, head)}…${text.slice(-tail)}`;
}

function generatedAtOf(value) {
    return firstText(value?.generatedAt, value?.fullSnapshot?.generatedAt, value?.identity?.generatedAt);
}

function freshnessModel(value) {
    const generatedAt = generatedAtOf(value);
    const timestamp = Date.parse(generatedAt || '');
    const stale = !Number.isFinite(timestamp) || Date.now() - timestamp > STALE_AFTER_MS;
    const label = `Updated ${sourceAgeLabel(generatedAt)}`;
    return { generatedAt, stale, label };
}

function syncMineralsFreshness(snapshot) {
    setChamberReadingState(document.getElementById('minerals-chamber-body'), lastRefreshError || freshnessModel(snapshot).stale ? 'watch' : 'snapshot');
    syncSnapshotStatus(document.getElementById('minerals-chamber-body'), savedSnapshot, lastRefreshError);
    const freshness = freshnessModel(snapshot);
    const chamberFreshness = document.getElementById('minerals-freshness');
    if (chamberFreshness) {
        quietlySyncHtml(chamberFreshness, renderAgeingLabel(freshness.label, snapshot.generatedAt, sourceAgeLabel(snapshot.generatedAt)));
        chamberFreshness.classList.toggle('is-stale', freshness.stale);
    }
    const entryFreshness = document.querySelector('#minerals-entry-front .minerals-entry-freshness');
    const entryLabel = formatFreshnessStamp(generatedAtOf(snapshot), { source: 'Generated minerals receipt' });
    if (entryFreshness && entryFreshness.textContent !== entryLabel) entryFreshness.textContent = entryLabel;
    const receiptState = document.querySelector('#minerals-entry-front [data-minerals-receipt-state]');
    if (receiptState) {
        receiptState.classList.toggle('is-warn', freshness.stale);
        receiptState.classList.toggle('is-good', !freshness.stale);
        const value = receiptState.querySelector('strong');
        const label = freshness.stale ? 'Last-good' : 'Verified';
        if (value && value.textContent !== label) value.textContent = label;
    }
    const card = document.getElementById('minerals-entry-card');
    if (card && entryLabel && card.dataset.updatedLabel !== entryLabel) {
        card.dataset.updatedLabel = entryLabel;
        window.syncChamberEntryFooters?.(card);
    }
}

function ensureMineralsCss() {
    return Promise.all([
        ensureChamberStylesheet('minerals-chamber-css', MINERALS_CSS_URL),
        ensureChamberStylesheet('market-room-css', MARKET_ROOM_CSS_URL)
    ]);
}

function mineralRows(snapshot) {
    return Array.isArray(snapshot?.taxonomy?.minerals) ? snapshot.taxonomy.minerals : [];
}

function annualFor(snapshot, id) {
    return snapshot?.annual?.minerals?.[id] || {};
}

function marketEntries(snapshot) {
    return Object.entries(snapshot?.markets?.series || {})
        .filter(([, series]) => series && typeof series === 'object' && Array.isArray(series.rows))
        .sort(([, a], [, b]) => firstText(a.name, a.seriesId).localeCompare(firstText(b.name, b.seriesId)));
}

function tokenProductsMap(snapshot) {
    const products = snapshot?.tokenized?.products;
    return products && !Array.isArray(products) && typeof products === 'object' ? products : {};
}

function tokenProductSummaries(value) {
    const products = value?.tokenized?.products;
    if (Array.isArray(products)) return products;
    if (products && typeof products === 'object') {
        return TOKEN_ORDER.map((key) => {
            const product = products[key];
            if (!product) return null;
            return {
                symbol: firstText(product.symbol, product.chain?.token?.symbol, key),
                name: firstText(product.name, product.chain?.token?.name, key),
                catalogStatus: firstText(product.catalogStatus, 'unavailable'),
                address: firstText(product.chain?.token?.address),
                totalSupply: firstNumeric(product.chain?.token?.totalSupply),
                holderAddresses: firstNumeric(product.chain?.counters?.holderAddresses),
                transfers: firstNumeric(product.chain?.counters?.transfers),
                observedAt: firstText(product.chain?.observedAt),
                status: firstText(product.chain?.status, 'unavailable')
            };
        }).filter(Boolean);
    }
    return [];
}

async function validateSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object' || snapshot.schemaVersion !== 1) {
        throw new Error('Minerals snapshot schemaVersion 1 is required.');
    }
    const rows = mineralRows(snapshot);
    const ids = rows.map(({ id }) => firstText(id));
    if (!Number.isFinite(Date.parse(snapshot.generatedAt || ''))
        || !/^[0-9a-f]{64}$/i.test(snapshot.contentHash || '')
        || rows.length !== 60
        || ids.some((id) => !id)
        || new Set(ids).size !== 60
        || !snapshot.identity
        || !snapshot.annual?.minerals
        || !snapshot.markets?.series
        || !snapshot.tokenized?.products
        || !snapshot.sources
        || !Array.isArray(snapshot.unavailable)) {
        throw new Error('Minerals snapshot is missing its 60-mineral atlas, ledgers, token receipts, or proofbook.');
    }
    if (!TOKEN_ORDER.every((key) => snapshot.tokenized.products[key])) {
        throw new Error('Minerals snapshot requires bounded xCo, xNi, and RARE product receipts.');
    }
    const { contentHash, ...unsigned } = snapshot;
    const actualHash = await sha256Text(JSON.stringify(stableJsonValue(unsigned)));
    if (actualHash.toLowerCase() !== contentHash.toLowerCase()) {
        throw new Error('Minerals snapshot failed its SHA-256 integrity receipt.');
    }
    return snapshot;
}

async function validateEntrySummary(summary) {
    if (!summary || typeof summary !== 'object' || summary.schemaVersion !== 1) {
        throw new Error('Minerals entry summary schemaVersion 1 is required.');
    }
    const products = summary?.tokenized?.products;
    const receiptPath = String(summary?.fullSnapshot?.path || '').replace(/^\//, '');
    if (!Number.isFinite(Date.parse(summary.generatedAt || ''))
        || !/^[0-9a-f]{64}$/i.test(summary.contentHash || '')
        || receiptPath !== 'data/minerals-snapshot.json'
        || summary.fullSnapshot?.schemaVersion !== 1
        || summary.fullSnapshot?.generatedAt !== summary.generatedAt
        || !/^[0-9a-f]{64}$/i.test(summary.fullSnapshot?.contentHash || '')
        || !/^[0-9a-f]{64}$/i.test(summary.fullSnapshot?.fileSha256 || '')
        || numeric(summary?.headline?.criticalCount) !== 60
        || !summary.marketPulse
        || !Array.isArray(summary.marketPulse.rows)
        || !Array.isArray(products)
        || !TOKEN_ORDER.every((key) => products.some((product) => firstText(product?.symbol).toLowerCase() === key.toLowerCase()))) {
        throw new Error('Minerals entry summary is missing its launcher projection or full-snapshot receipt.');
    }
    const { contentHash, ...unsigned } = summary;
    const actualHash = await sha256Text(JSON.stringify(stableJsonValue(unsigned)));
    if (actualHash.toLowerCase() !== contentHash.toLowerCase()) {
        throw new Error('Minerals entry summary failed its SHA-256 integrity receipt.');
    }
    return summary;
}

function fetchMineralsSnapshot(summary = lastEntrySummary) {
    if (activeFetch) return activeFetch;
    const sourceReceipt = summary?.fullSnapshot || null;
    activeFetch = fetchGeneratedSnapshot(MINERALS_SNAPSHOT_URL)
        .then(async ({ value: snapshot, text, fileSha256 }) => {
            await validateSnapshot(snapshot);
            await assertSnapshotMatchesProjection(snapshot, text, sourceReceipt, { label: 'Minerals snapshot' });
            void snapshotCache.save(text, summary, { snapshot, fileSha256: fileSha256 || sourceReceipt?.fileSha256 || null });
            return snapshot;
        })
        .finally(() => { activeFetch = null; });
    return activeFetch;
}

function fetchMineralsEntrySummary() {
    if (activeEntryFetch) return activeEntryFetch;
    activeEntryFetch = fetch(MINERALS_ENTRY_SUMMARY_URL, { cache: 'no-cache', headers: { Accept: 'application/json' } })
        .then((response) => {
            if (!response.ok) throw new Error(`Minerals entry summary HTTP ${response.status}`);
            return response.json();
        })
        .then(validateEntrySummary)
        .finally(() => { activeEntryFetch = null; });
    return activeEntryFetch;
}

function mineralsSnapshotHash(summary) {
    return String(summary?.fullSnapshot?.contentHash || '').toLowerCase();
}

async function resolveMineralsSnapshotRefresh() {
    const checkedAt = Date.now();
    const queued = pendingSnapshotRefresh;
    if (queued && checkedAt - queued.checkedAt < refreshInterval()) return queued;
    let summary = lastEntrySummary;

    if (lastSnapshot || !summary || lastRefreshError || checkedAt - entryCheckedAt >= refreshInterval()) {
        try {
            summary = await fetchMineralsEntrySummary();
            lastEntrySummary = summary;
        } catch (error) {
            if (lastSnapshot || summary) throw error;
            console.warn('Minerals summary poll failed during open; trying the complete snapshot:', error);
            summary = null;
        }
    }

    const projectedHash = mineralsSnapshotHash(summary);
    const loadedHash = String(lastSnapshot?.contentHash || '').toLowerCase();
    if (lastSnapshot && projectedHash && projectedHash === loadedHash) {
        return { snapshot: lastSnapshot, changed: false, checkedAt };
    }
    if (lastSnapshot && projectedHash) {
        const projectedAt = Date.parse(summary?.fullSnapshot?.generatedAt || summary?.generatedAt || '');
        const loadedAt = Date.parse(lastSnapshot.generatedAt || '');
        if (!Number.isFinite(projectedAt) || !Number.isFinite(loadedAt) || projectedAt <= loadedAt) {
            throw new Error('Minerals launcher projection is not newer than the loaded snapshot; retaining last-good data.');
        }
    }

    // After a long absence recheck the projection. Reuse the verified bytes
    // only if both receipts still identify the queued publication.
    const fileSha256 = summary?.fullSnapshot?.fileSha256;
    if (fileSha256 && fileSha256 === queued?.fileSha256 && projectedHash === queued.snapshot.contentHash) {
        return { ...queued, checkedAt };
    }
    return { snapshot: await fetchMineralsSnapshot(summary), changed: true, fileSha256, checkedAt };
}

function corePicture() {
    return `<figure class="market-room-core-stage"><picture><source srcset="/assets/minerals/minerals-core-640.webp 640w, /assets/minerals/minerals-core.webp 1536w" sizes="(max-width: 700px) 100vw, 1100px" type="image/webp"><img src="/assets/minerals/minerals-core.webp" width="1536" height="1024" loading="lazy" decoding="async" alt="Polished and raw mineral samples on a dark circular display."></picture></figure>`;
}

function launcherPicture() {
    return `<figure class="minerals-launcher-art"><picture><source srcset="/assets/minerals/minerals-launcher-480.webp 480w, /assets/minerals/minerals-launcher.webp 960w" sizes="(max-width: 700px) 42vw, 260px" type="image/webp"><img src="/assets/minerals/minerals-launcher.webp" width="960" height="640" loading="lazy" decoding="async" alt="Six mineral specimens arranged in separate compartments in a dark display tray."></picture></figure>`;
}

function rawMetric(metric, { valueDigits = 2 } = {}) {
    if (!metric || typeof metric !== 'object') return 'Unavailable';
    const raw = firstText(metric.rawValue);
    const qualifier = firstText(metric.qualifier);
    const unit = firstText(metric.unit);
    if (raw) {
        if (['E', 'NA', 'W', 's', 'XX'].includes(raw)) {
            return `${firstText(qualifier, 'source code')} (${raw})`;
        }
        if (raw === '—') return `reported zero${unit ? ` ${unit}` : ''}`;
        const unitSuffix = unit && !raw.toLowerCase().includes(unit.toLowerCase()) ? ` ${unit}` : '';
        return `${raw}${unitSuffix}`.trim();
    }
    const value = numeric(metric.value);
    if (value === null) return 'Unavailable';
    return `${qualifier}${formatNumber(value, valueDigits)}${unit ? ` ${unit}` : ''}`.trim();
}

function isFullyImportReliant(snapshot, mineral) {
    const reliance = annualFor(snapshot, mineral.id)?.netImportReliance;
    return reliance?.comparable === true && numeric(reliance?.value) !== null && numeric(reliance.value) >= 100;
}

function atlasMatch(snapshot, mineral) {
    const query = atlasQuery.trim().toLowerCase();
    const annual = annualFor(snapshot, mineral.id);
    const haystack = [mineral.id, mineral.name, mineral.symbol, annual.mcsCommodity]
        .filter(Boolean).join(' ').toLowerCase();
    if (query && !haystack.includes(query)) return false;
    if (atlasFilter === 'rare-earths') return mineral.isRareEarth === true;
    if (atlasFilter === 'import-reliant') return isFullyImportReliant(snapshot, mineral);
    if (atlasFilter === 'monthly-market') return Boolean(mineral.worldBankSeries && snapshot?.markets?.series?.[mineral.worldBankSeries]);
    if (atlasFilter === 'token-receipt') return Array.isArray(mineral.tokenProducts) && mineral.tokenProducts.length > 0;
    return true;
}

/** The room's answer for the open view. */
function mineralsReading(snapshot) {
    const rows = mineralRows(snapshot);
    const base = { key: 'minerals', state: lastRefreshError || freshnessModel(snapshot).stale ? 'watch' : 'snapshot' };
    if (currentView === 'supply') {
        const reported = rows.filter((row) => annualFor(snapshot, row.id).netImportReliance).length;
        const imported = rows.filter((row) => isFullyImportReliant(snapshot, row)).length;
        return { ...base, sentence: `The US imports all of its supply of ${imported} minerals.`, note: `From the ${reported} that report it, in the US Geological Survey’s ${firstText(String(snapshot.identity?.reportingYear || ''), 'latest')} figures.` };
    }
    if (currentView === 'markets') {
        const [seriesId, series] = selectedMarket(snapshot);
        if (!series) return { ...base, sentence: 'No monthly prices right now.' };
        const history = rangedRows(series);
        const last = series.latest || history.at(-1);
        const range = MARKET_RANGES.find(({ id }) => id === currentRange) || MARKET_RANGES[1];
        const supplied = range.performanceKey ? performanceValue(series.performancePct?.[range.performanceKey]) : null;
        const change = supplied ?? (history[0]?.value ? ((history.at(-1).value / history[0].value) - 1) * 100 : null);
        const values = history.map(({ value }) => value);
        return {
            ...base,
            sentence: `${firstText(series.name, seriesId).replace(/ \(.*\)$/, '')} averaged ${priceText(last?.value, series.unit)}.`,
            note: `${friendlyId(plainUnit(series.unit).per)}, for ${formatDate(last?.month, true)}. A monthly average from the World Bank, not a live price.`,
            receipts: [
                [range.id === 'ALL' ? 'Since the start' : `Over ${range.label}`, change === null ? 'Unknown' : formatPct(change, true)],
                ['Lowest', priceText(Math.min(...values), series.unit)],
                ['Highest', priceText(Math.max(...values), series.unit)]
            ]
        };
    }
    if (currentView === 'etherlink') {
        const count = TOKEN_ORDER.filter((key) => tokenProductsMap(snapshot)[key]).length;
        return { ...base, sentence: `${count} mineral ${count === 1 ? 'token' : 'tokens'} on Etherlink.`, note: 'The chain shows how many exist and who holds them. It does not show that the metal is there.' };
    }
    if (currentView === 'proofbook') return { ...base, sentence: 'What this room cannot tell you.', note: 'A missing figure is shown as missing, never as zero.' };
    const imported = rows.filter((row) => isFullyImportReliant(snapshot, row)).length;
    return { ...base, sentence: `${rows.length} minerals the US calls critical.`, note: `${imported} of them come entirely from other countries. This is the official 2025 list.` };
}

/** "USD per metric ton" as a dollar amount and "per metric ton". */
function plainUnit(unit) {
    const match = /^(USD|dollars|cents) (per .+)$/i.exec(firstText(unit));
    return match ? { money: match[1].toLowerCase(), per: match[2] } : { money: '', per: firstText(unit) };
}

function priceText(value, unit) {
    if (numeric(value) === null) return 'Unavailable';
    const { money } = plainUnit(unit);
    const text = formatNumber(value, Math.abs(value) < 1 ? 4 : 2);
    return money === 'cents' ? `${text}¢` : money ? `$${text}` : text;
}

/** A yearly price keeps its own unit; codes and ranges stay as published. */
function yearlyPrice(price) {
    if (!price) return ['—', ''];
    const { money, per } = plainUnit(price.unit);
    const plain = money && /^[\d,.]+$/.test(firstText(price.rawValue));
    return plain ? [priceText(price.value, price.unit), `${per}, ${price.year}`] : [rawMetric(price, { valueDigits: 4 }), String(price.year || '')];
}

function renderAtlasCard(snapshot, mineral) {
    const annual = annualFor(snapshot, mineral.id);
    const symbol = firstText(mineral.symbol, '—');
    const [price, unit] = yearlyPrice(annual.price);
    const tokens = Array.isArray(mineral.tokenProducts) ? mineral.tokenProducts : [];
    const tags = [mineral.isRareEarth ? 'Rare earth' : '', ...tokens.map((token) => `${token} token`)].filter(Boolean).join(' · ');
    return `<tr class="minerals-atlas-card" data-minerals-id="${escapeHtml(mineral.id)}" data-quiet-key="mineral-${escapeHtml(mineral.id)}">
        <th scope="row"><span><i class="minerals-symbol${[...symbol].length > 2 ? ' is-compound' : ''}" aria-hidden="true">${escapeHtml(symbol)}</i><span>${escapeHtml(mineral.name)}${tags ? `<small>${escapeHtml(tags)}</small>` : ''}</span></span></th>
        <td class="is-number">${reliancePercent(annual.netImportReliance)}</td>
        <td class="is-number is-extra">${escapeHtml(price)}${unit ? `<small>${escapeHtml(unit)}</small>` : ''}</td>
    </tr>`;
}

function reliancePercent(reliance) {
    if (!reliance) return '—';
    const value = reliance.comparable === true ? numeric(reliance.value) : null;
    return `${escapeHtml(value === null ? friendlyId(rawMetric(reliance).replace(/ percent$/, '%').replace(/ \([A-Za-z]+\)$/, '')) : firstText(reliance.rawValue).replace(/ ?(percent|%)?$/, '%'))}${value === null ? '' : `<span class="minerals-reliance-meter" aria-hidden="true"><i style="--reliance:${Math.max(0, Math.min(100, value))}%"></i></span>`}`;
}

function renderAtlas(snapshot) {
    const matches = mineralRows(snapshot).filter((mineral) => atlasMatch(snapshot, mineral));
    const list = renderChamberRows('minerals-atlas', matches.map((mineral) => renderAtlasCard(snapshot, mineral)), { limit: 10, noun: 'minerals', tag: 'tbody' });
    return `${corePicture()}
    <div class="room-filters minerals-atlas-tools"><input id="minerals-atlas-search" type="search" value="${escapeHtml(atlasQuery)}" placeholder="Find a mineral" aria-label="Find a mineral by name or symbol" autocomplete="off" data-minerals-search-input></div>
    <div class="room-range minerals-filter-rail" role="group" aria-label="Which minerals to show">${ATLAS_FILTERS.map((filter) => `<button type="button" data-minerals-filter="${filter.id}" aria-pressed="${atlasFilter === filter.id}">${escapeHtml(filter.label)}</button>`).join('')}</div>
    <section class="room-panel minerals-atlas-directory">
        <h3 id="minerals-atlas-count" role="status" aria-live="polite">${matches.length} ${matches.length === 1 ? 'mineral' : 'minerals'}</h3>
        ${matches.length ? `<div class="room-table-wrap"><table class="room-table"><thead><tr><th>Mineral</th><th class="is-number">Share the US imports</th><th class="is-number is-extra">Yearly price</th></tr></thead>${list.rows}</table></div>${list.more}` : '<p class="room-note">Nothing matches that search.</p>'}
    </section>`;
}

function producerSummary(production) {
    const leaders = Array.isArray(production?.topProducers) ? production.topProducers : [];
    const leader = production?.leader || leaders[0];
    if (!leader) return '—';
    const share = numeric(leader.sharePct);
    return `${firstText(leader.country, 'Unknown')}${share === null ? '' : ` ${Math.round(share)}%`}`;
}

function importSourceList(sources) {
    if (!Array.isArray(sources) || !sources.length) return '—';
    return sources.slice(0, 3).map((row) => `${firstText(row.country, 'Unknown')} ${firstText(row.rawValue, numeric(row.valuePct) === null ? '' : formatPct(row.valuePct))}`.trim()).join(', ');
}

function annualCoverageNotes(snapshot) {
    return mineralRows(snapshot)
        .map((mineral) => ({ mineral, annual: annualFor(snapshot, mineral.id) }))
        .filter(({ annual }) => firstText(annual.coverageNote));
}

function renderAnnualCoverageNotes(snapshot) {
    const notes = annualCoverageNotes(snapshot);
    if (!notes.length) return '';
    return renderChamberDisclosure('minerals-coverage', 'Minerals with missing figures', notes.map(({ mineral, annual }) => `<p data-quiet-key="coverage-${escapeHtml(mineral.id)}"><strong>${escapeHtml(mineral.name)}.</strong> ${escapeHtml(annual.coverageNote)}</p>`).join(''), { hint: String(notes.length) });
}

/** Figures the USGS gives only for a whole family. They are never copied to one mineral. */
function renderGroupContexts(snapshot) {
    const groups = Object.entries(snapshot?.annual?.groupContexts || {})
        .filter(([, context]) => context?.scope === 'group-context' && firstText(context.mcsCommodity));
    if (!groups.length) return '';
    return renderChamberDisclosure('minerals-groups', 'Figures for whole families', `<p>The US Geological Survey reports some minerals only as a family. These figures cover the family, not any one member.</p>
        <div class="room-table-wrap"><table class="room-table"><thead><tr><th>Family</th><th class="is-number">Share the US imports</th><th>Biggest producer</th></tr></thead><tbody>${groups.map(([id, context]) => {
        const variants = Array.isArray(context.netImportRelianceVariants) ? context.netImportRelianceVariants : [];
        const reliance = context.netImportReliance ? reliancePercent(context.netImportReliance) : variants.length ? `${variants.length} separate figures` : '—';
        return `<tr data-quiet-key="group-context-${escapeHtml(id)}"><th scope="row">${escapeHtml(context.mcsCommodity)}</th><td class="is-number">${reliance}</td><td>${escapeHtml(producerSummary(context.production))}</td></tr>`;
    }).join('')}</tbody></table></div>`, { hint: String(groups.length) });
}

function renderSupply(snapshot) {
    // Rows with a named biggest producer come first; the rest are still all here.
    const rows = mineralRows(snapshot);
    const known = (mineral) => producerSummary(annualFor(snapshot, mineral.id).production) !== '—';
    const list = renderChamberRows('minerals-supply', [...rows.filter(known), ...rows.filter((row) => !known(row))].map((mineral) => {
        const annual = annualFor(snapshot, mineral.id);
        return `<tr data-quiet-key="supply-${escapeHtml(mineral.id)}">
            <th scope="row">${escapeHtml(mineral.name)}</th>
            <td>${escapeHtml(producerSummary(annual.production))}${annual.production?.year && Number(annual.production.year) !== 2025 ? `<small>${escapeHtml(String(annual.production.year))}</small>` : ''}</td>
            <td class="is-extra">${escapeHtml(importSourceList(annual.importSources))}</td>
            <td class="is-number">${reliancePercent(annual.netImportReliance)}</td>
        </tr>`;
    }), { limit: 10, noun: 'minerals', tag: 'tbody' });
    return `<section class="room-panel minerals-supply-panel">
        <h3>Where they come from</h3>
        <div class="room-table-wrap"><table class="room-table"><thead><tr><th>Mineral</th><th>Biggest producer, 2025</th><th class="is-extra">Where the US buys it</th><th class="is-number">Share the US imports</th></tr></thead>${list.rows}</table></div>${list.more}
    </section>
    <div class="chamber-more-detail">${renderAnnualCoverageNotes(snapshot)}${renderGroupContexts(snapshot)}</div>`;
}

function normalizedSeriesRows(series) {
    return (Array.isArray(series?.rows) ? series.rows : [])
        .map((row) => ({ month: firstText(row?.month), value: numeric(row?.value) }))
        .filter((row) => row.month && row.value !== null && Number.isFinite(Date.parse(row.month)))
        .sort((a, b) => Date.parse(a.month) - Date.parse(b.month));
}

function selectedMarket(snapshot) {
    const entries = marketEntries(snapshot);
    if (!entries.length) return ['', null];
    if (!entries.some(([id]) => id === currentSeries)) currentSeries = entries[0][0];
    return entries.find(([id]) => id === currentSeries) || entries[0];
}

function rangedRows(series) {
    const range = MARKET_RANGES.find(({ id }) => id === currentRange) || MARKET_RANGES[1];
    const rows = normalizedSeriesRows(series);
    return Number.isFinite(range.observations) ? rows.slice(-range.observations) : rows;
}

function seriesValue(value, unit) {
    const number = numeric(value);
    if (number === null) return 'Unavailable';
    return `${formatNumber(number, Math.abs(number) < 1 ? 4 : 2)}${unit ? ` ${unit}` : ''}`;
}

function marketChart(series, seriesId, { compact = false } = {}) {
    const allRows = normalizedSeriesRows(series);
    const rows = compact ? allRows.slice(-36) : rangedRows(series);
    if (rows.length < 2) return '<div class="minerals-chart-empty">No monthly history to show.</div>';
    const width = compact ? 600 : 1000;
    const height = compact ? 112 : 360;
    const pad = compact ? 5 : 12;
    const values = rows.map(({ value }) => value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const coordinates = rows.map((row, index) => ({
        ...row,
        x: pad + ((width - pad * 2) * index / Math.max(1, rows.length - 1)),
        y: pad + ((height - pad * 2) * (1 - ((row.value - min) / span)))
    }));
    const line = coordinates.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
    const area = `${coordinates[0].x.toFixed(2)},${height - pad} ${line} ${coordinates.at(-1).x.toFixed(2)},${height - pad}`;
    const first = rows[0];
    const last = rows.at(-1);
    const change = first.value === 0 ? null : ((last.value / first.value) - 1) * 100;
    const safeId = `${String(seriesId).replace(/[^a-zA-Z0-9_-]/g, '-')}-${compact ? 'entry' : currentRange.toLowerCase()}`;
    return `<div class="minerals-chart${compact ? ' is-compact' : ''}"><svg viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="minerals-chart-title-${safeId} minerals-chart-desc-${safeId}" preserveAspectRatio="none"><title id="minerals-chart-title-${safeId}">${escapeHtml(firstText(series?.name, seriesId))} monthly history</title><desc id="minerals-chart-desc-${safeId}">${escapeHtml(formatDate(first.month, true))} ${escapeHtml(seriesValue(first.value, series?.unit))} to ${escapeHtml(formatDate(last.month, true))} ${escapeHtml(seriesValue(last.value, series?.unit))}${change === null ? '' : `, ${escapeHtml(formatPct(change, true))}`}. Values retain the source unit.</desc><defs><linearGradient id="minerals-fill-${safeId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6ce5e8" stop-opacity=".34"/><stop offset=".58" stop-color="#bd7652" stop-opacity=".12"/><stop offset="1" stop-color="#a94436" stop-opacity="0"/></linearGradient></defs><polygon points="${area}" fill="url(#minerals-fill-${safeId})"/><polyline points="${line}" fill="none" stroke="#73e2e5" stroke-width="${compact ? 5 : 3}" vector-effect="non-scaling-stroke"/></svg>${compact ? '' : `<div class="minerals-chart-scale"><span>${escapeHtml(formatNumber(max, 4))}</span><span>${escapeHtml(formatNumber(min, 4))}</span></div>`}</div>`;
}

function renderMarkets(snapshot) {
    const entries = marketEntries(snapshot);
    if (!entries.length) return '<p class="room-note">The World Bank prices could not be read.</p>';
    const [seriesId, series] = selectedMarket(snapshot);
    const rows = rangedRows(series);
    const annualRows = mineralRows(snapshot).map((mineral) => ({ mineral, price: annualFor(snapshot, mineral.id).price })).filter(({ price }) => price);
    const list = renderChamberRows('minerals-annual', annualRows.map(({ mineral, price }) => {
        const [value, unit] = yearlyPrice(price);
        return `<tr data-quiet-key="price-${escapeHtml(mineral.id)}"><th scope="row">${escapeHtml(mineral.name)}<small>${escapeHtml(firstText(price.detail).replace(/^Price, (?:annual )?(?:average)?[^:]*: ?/, ''))}</small></th><td class="is-number">${escapeHtml(value)}<small>${escapeHtml(unit)}</small></td></tr>`;
    }), { limit: 10, noun: 'prices', tag: 'tbody' });
    return `<div class="room-filters minerals-market-controls"><select data-minerals-series aria-label="Choose a mineral">${entries.map(([id, option]) => `<option value="${escapeHtml(id)}"${id === seriesId ? ' selected' : ''}>${escapeHtml(firstText(option.name, option.seriesId, id))}</option>`).join('')}</select>
        <div class="room-range minerals-range-rail" role="group" aria-label="Choose how far back">${MARKET_RANGES.map((item) => `<button type="button" data-minerals-range="${item.id}" aria-pressed="${item.id === currentRange}">${escapeHtml(item.label)}</button>`).join('')}</div></div>
    <section class="room-panel minerals-market-panel">
        <h3>${escapeHtml(firstText(series.name, seriesId))}</h3>
        <p class="room-note">${escapeHtml(friendlyId(plainUnit(series.unit).per))}. ${escapeHtml(firstText(series.description))}</p>
        ${marketChart(series, seriesId)}
        ${rows.length > 1 ? `<div class="room-dates"><span>${escapeHtml(formatDate(rows[0].month, true))}</span><span>${escapeHtml(formatDate(rows.at(-1).month, true))}</span></div>` : ''}
    </section>
    <div class="chamber-more-detail">${renderChamberDisclosure('minerals-annual-prices', 'Yearly prices for more minerals', `<p>One figure a year from the US Geological Survey, each in its own unit and form. They cannot be ranked against each other.</p><div class="room-table-wrap"><table class="room-table"><thead><tr><th>Mineral</th><th class="is-number">Price</th></tr></thead>${list.rows}</table></div>${list.more}`, { hint: String(annualRows.length) })}</div>`;
}

function renderIssuerClaims(claims, snapshot) {
    if (!claims) return '<p>What the issuer says could not be read.</p>';
    const read = snapshot.sources?.metalsIoProducts;
    const fields = [['What it is', claims.summary], ['Storage', claims.storage], ['Redemption', claims.redemption], ['Price', claims.priceDiscovery]].filter(([, value]) => firstText(value));
    return `<p>These are Metals.io’s own statements, ${read?.reviewedAt ? `last read ${escapeHtml(formatDate(read.reviewedAt))}` : 'with no reading date'}${read?.status === 'retired' ? ' and no longer checked' : ''}. Nothing here confirms them.</p>${fields.map(([label, value]) => `<p><strong>${escapeHtml(label)}.</strong> ${escapeHtml(value)}</p>`).join('')}`;
}

function renderTokenProduct(key, product, snapshot) {
    const chain = product?.chain || {};
    const token = chain.token || {};
    const counters = chain.counters || {};
    const holders = Array.isArray(chain.topHolders) ? chain.topHolders.slice(0, 5) : [];
    const transfers = Array.isArray(chain.recentTransfers) ? chain.recentTransfers.slice(0, 5) : [];
    const controls = chain.controls || {};
    const basket = key === 'RARE' ? snapshot?.tokenized?.rareBasket : null;
    const parts = Array.isArray(basket?.composition) ? basket.composition : [];
    const symbol = firstText(product.symbol, token.symbol, key);
    const commodities = (product.commodityIds || []).map((id) => mineralRows(snapshot).find((mineral) => mineral.id === id)?.name || friendlyId(id));
    return `<article class="room-panel minerals-token-product" data-quiet-key="token-${escapeHtml(key)}">
        <h3>${escapeHtml(symbol)}</h3>
        <p class="room-note">${escapeHtml(commodities.join(', ') || firstText(product.name, token.name))}${chain.status === 'ok' ? '' : '. The chain reading is out of date'}</p>
        <div class="chamber-stats">
            <div><span>Tokens</span><strong>${escapeHtml(formatNumber(token.totalSupply, 2))}</strong></div>
            <div><span>Addresses</span><strong>${escapeHtml(formatNumber(counters.holderAddresses, 0))}</strong></div>
            <div><span>Transfers</span><strong>${escapeHtml(formatNumber(counters.transfers, 0))}</strong></div>
        </div>
        ${renderChamberDisclosure(`minerals-${key}-claims`, 'What the issuer says', `${renderIssuerClaims(product.issuerClaims, snapshot)}${parts.length ? `<h4>What is in one token</h4>${parts.map((row) => `<div class="chamber-row"><span>${escapeHtml(firstText(row.label, row.commodityId))}</span><strong>${escapeHtml(formatNumber(row.quantity, 6))} ${escapeHtml(firstText(row.unit))}</strong><small></small><small>${escapeHtml(firstText(row.purity, 'Purity not stated'))}</small></div>`).join('')}` : ''}${basket?.conflictNote ? `<p>${escapeHtml(basket.conflictNote)}</p>` : ''}`)}
        ${renderChamberDisclosure(`minerals-${key}-chain`, 'On chain', `
            ${token.address ? `<div class="market-room-contract"><span>Token contract</span><code title="${escapeHtml(token.address)}">${escapeHtml(truncate(token.address))}</code><button type="button" data-minerals-copy="${escapeHtml(token.address)}" aria-label="Copy the ${escapeHtml(symbol)} contract address">Copy</button></div>` : ''}
            <p>Read ${escapeHtml(formatSourceTimestamp(chain.observedAt))}. ${controls.verified === true ? 'Its code is public and verified.' : controls.verified === false ? 'Its code is not verified.' : ''} ${controls.proxyType ? 'Its owner can replace the code.' : ''}</p>
            ${holders.length ? `<h4>Biggest holders</h4>${holders.map((holder) => `<div class="chamber-row"><code title="${escapeHtml(holder.address)}">${escapeHtml(truncate(holder.address))}</code><strong>${escapeHtml(formatNumber(holder.value, 2))}</strong></div>`).join('')}` : ''}
            ${transfers.length ? `<h4>Latest transfers</h4>${transfers.map((transfer) => `<div class="chamber-row"><span title="${escapeHtml(transfer.transactionHash)}">${escapeHtml(truncate(transfer.from, 6, 4))} to ${escapeHtml(truncate(transfer.to, 6, 4))}</span><strong>${escapeHtml(formatNumber(transfer.value, 2))}</strong><small>${escapeHtml(formatSourceTimestamp(transfer.timestamp))}</small></div>`).join('')}` : ''}`)}
    </article>`;
}

function renderEtherlink(snapshot) {
    const products = tokenProductsMap(snapshot);
    return `<div class="minerals-token-grid">${TOKEN_ORDER.map((key) => products[key] ? renderTokenProduct(key, products[key], snapshot) : `<article class="room-panel minerals-token-product"><h3>${escapeHtml(key)}</h3><p class="room-note">Could not be read.</p></article>`).join('')}</div>`;
}

function renderProofbook(snapshot) {
    const gaps = Array.isArray(snapshot.unavailable) ? snapshot.unavailable : [];
    const boundaries = snapshot.taxonomy?.boundaries || {};
    return `<section class="room-panel market-room-limits">
        <p><strong>Being on the list is not advice to buy.</strong> It means the US government sees a risk to supply.</p>
        <p><strong>Prices are not comparable.</strong> Ore, metal and compounds are priced in different units, so nothing is ranked by price.</p>
        <p><strong>Every source keeps its own date.</strong> Supply figures are yearly, prices are monthly and token counts are from the last reading of the chain.</p>
        <p><strong>Tokens prove nothing about metal.</strong> Transfers and balances do not show storage, ownership, trading or redemption.</p>
    </section>
    <div class="chamber-more-detail">
        ${gaps.length ? renderChamberDisclosure('minerals-gaps', 'What is missing', gaps.map((item) => `<p><strong>${escapeHtml(firstText(item.label, 'Missing'))}.</strong> ${escapeHtml(firstText(item.reason, 'No public source was found.'))}</p>`).join(''), { hint: String(gaps.length) }) : ''}
        ${Object.keys(boundaries).length ? renderChamberDisclosure('minerals-list-rules', 'About the official list', Object.values(boundaries).map((text) => `<p>${escapeHtml(String(text))}</p>`).join('')) : ''}
        ${renderChamberDisclosure('minerals-file', 'Check the data file', `<p class="minerals-integrity">Its fingerprint is <code>${escapeHtml(snapshot.contentHash)}</code></p>`)}
    </div>`;
}

function renderView(snapshot) {
    if (currentView === 'supply') return renderSupply(snapshot);
    if (currentView === 'markets') return renderMarkets(snapshot);
    if (currentView === 'etherlink') return renderEtherlink(snapshot);
    if (currentView === 'proofbook') return renderProofbook(snapshot);
    return renderAtlas(snapshot);
}

function renderChamber(snapshot) {
    const freshness = freshnessModel(snapshot);
    return `<div class="market-room-header" data-quiet-key="minerals-header">${renderChamberHeader({
        room: 'minerals-room',
        glyph: 'min',
        title: 'Critical Minerals',
        titleId: 'minerals-title',
        meta: `<span class="minerals-freshness${freshness.stale ? ' is-stale' : ''}" id="minerals-freshness" aria-live="polite">${renderAgeingLabel(freshness.label, snapshot.generatedAt, sourceAgeLabel(snapshot.generatedAt))}</span>`
    })}</div>
    <div class="minerals-tabs market-room-tabs chamber-tabs" role="tablist" aria-label="Critical Minerals views">${VIEWS.map((item) => `<button class="minerals-tab market-room-tab chamber-tab" id="minerals-tab-${item.id}" type="button" role="tab" aria-selected="${item.id === currentView}" aria-controls="minerals-view-panel" tabindex="${item.id === currentView ? '0' : '-1'}" data-minerals-view="${item.id}">${escapeHtml(item.label)}</button>`).join('')}</div>
    ${renderChamberVerdict(mineralsReading(snapshot))}
    <section class="minerals-view-shell market-room-view-shell" id="minerals-view-panel" role="tabpanel" aria-labelledby="minerals-tab-${currentView}" data-quiet-key="minerals-view-panel"><div class="minerals-view-content market-room-view-content" id="minerals-view-content" data-quiet-key="minerals-view-content">${renderView(snapshot)}</div></section>
    <div class="chamber-more-detail" data-quiet-key="minerals-sources">${renderChamberGuide('minerals')}${snapshotStatusMarkup(savedSnapshot, lastRefreshError, snapshot.sources)}</div>`;
}

function renderLoading(body) {
    paintChamberFrame(body, framePlan, { view: currentView, label: 'Opening Critical Minerals Chamber' });
}

function renderError(body) {
    body.innerHTML = `<div class="minerals-error chamber-state chamber-state-error" role="alert"><div><strong>The minerals did not load</strong><span>Check your connection and try again.</span><button class="chamber-action" type="button" data-minerals-retry>Try again</button></div></div>`;
}

function renderBody(snapshot, { quiet = false } = {}) {
    const body = document.getElementById('minerals-chamber-body');
    if (!body || !snapshot) return;
    const markup = renderChamber(snapshot);
    syncChamberReading(body, markup, { quiet: quiet && body.dataset.mineralsRendered === '1' });
    body.dataset.mineralsRendered = '1';
}

function headlineOf(value) {
    const headline = value?.headline || {};
    const identity = value?.identity || {};
    return {
        criticalCount: firstNumeric(headline.criticalCount, identity.criticalCount, mineralRows(value).length),
        rareEarthCount: firstNumeric(headline.rareEarthCount, identity.rareEarthCount),
        monthlySeriesCount: firstNumeric(headline.monthlySeriesCount, marketEntries(value).length),
        fullyImportReliantCount: firstNumeric(headline.fullyImportReliantCount),
        tokenProductCount: firstNumeric(headline.tokenProductCount, tokenProductSummaries(value).length)
    };
}

function entryMarketPulse(value) {
    if (value?.marketPulse) return value.marketPulse;
    const [seriesId, series] = marketEntries(value)[0] || [];
    return series ? { ...series, seriesId, rows: series.rows } : {};
}

function entryMarkup(value) {
    const headline = headlineOf(value);
    const pulse = entryMarketPulse(value);
    const latest = pulse.latest || normalizedSeriesRows(pulse).at(-1) || {};
    const performance = performanceValue(pulse.performancePct?.oneYear ?? pulse.performancePct);
    const products = tokenProductSummaries(value);
    const availableProducts = products.filter((product) => !['unavailable', 'error', 'missing'].includes(String(product.status || product.catalogStatus).toLowerCase())).length;
    const freshness = freshnessModel(value);
    const seriesName = firstText(pulse.name, pulse.seriesId, 'Monthly reference');
    return `<div class="minerals-entry-copy"><div class="minerals-entry-title-line"><h2 class="stat-label" id="minerals-entry-title">Critical Minerals</h2><span class="minerals-entry-chip">60-material atlas</span></div><div class="stat-value minerals-entry-value">${escapeHtml(formatNumber(headline.criticalCount, 0))}</div><div class="minerals-entry-delta ${directionClass(performance)}">${escapeHtml(formatPct(performance, true))} <span>${escapeHtml(seriesName)} · 1Y</span></div><div class="stat-description">Supply exposure, monthly series, and Etherlink receipts</div><div class="minerals-entry-freshness">${escapeHtml(formatFreshnessStamp(generatedAtOf(value), { source: 'Generated minerals receipt' }))}</div></div><div class="minerals-entry-art">${launcherPicture()}</div><div class="minerals-entry-kpis"><span><small>Rare earths</small><strong>${escapeHtml(formatNumber(headline.rareEarthCount, 0))}</strong></span><span><small>Monthly series</small><strong>${escapeHtml(formatNumber(headline.monthlySeriesCount, 0))}</strong></span><span><small>Etherlink products</small><strong>${availableProducts} / ${escapeHtml(formatNumber(headline.tokenProductCount, 0))}</strong></span><span data-minerals-receipt-state class="${freshness.stale ? 'is-warn' : 'is-good'}"><small>Receipt state</small><strong>${freshness.stale ? 'Last-good' : 'Verified'}</strong></span></div><div class="minerals-entry-chart"><span class="minerals-entry-chart-clock">${escapeHtml(seriesName)} · ${escapeHtml(firstText(pulse.unit, 'source unit'))} · ${escapeHtml(formatDate(latest.month, true))}</span>${marketChart({ ...pulse, rows: pulse.rows || [] }, firstText(pulse.seriesId, 'pulse'), { compact: true })}</div>`;
}

function wireEntry(card) {
    if (!card) return;
    wireChamberLauncher(card, { open: openMineralsChamber, label: 'Open Critical Minerals Chamber', titleSelector: '#minerals-entry-title, .stat-label' });
}

function updateEntry(value, { quiet = false } = {}) {
    const front = document.getElementById('minerals-entry-front');
    if (!front || !value) return;
    const markup = entryMarkup(value);
    const card = document.getElementById('minerals-entry-card');
    if (quiet && front.dataset.mineralsRendered === '1') {
        if (card) card.dataset.quietRefreshing = 'true';
        quietlySyncHtml(front, markup);
        front.dataset.quietRefreshSettled = 'true';
        if (card) {
            card.dataset.quietRefreshSettled = 'true';
            requestAnimationFrame(() => { if (card.isConnected) delete card.dataset.quietRefreshing; });
        }
    } else front.innerHTML = markup;
    front.dataset.mineralsRendered = '1';
    const label = front.querySelector('.minerals-entry-freshness')?.textContent?.trim() || '';
    if (card && label) card.dataset.updatedLabel = label;
    else delete card?.dataset.updatedLabel;
    window.syncChamberEntryFooters?.(card);
    wireEntry(card);
}

function renderEntryUnavailable(error) {
    const front = document.getElementById('minerals-entry-front');
    const card = document.getElementById('minerals-entry-card');
    if (!front || !card) return;
    front.innerHTML = `<div class="minerals-entry-copy" role="alert"><div class="minerals-entry-title-line"><h2 class="stat-label" id="minerals-entry-title">Critical Minerals</h2><span class="minerals-entry-chip">60-material atlas</span></div><div class="stat-value minerals-entry-value">Unavailable</div><div class="minerals-entry-delta is-flat"><span>Snapshot could not be verified</span></div><div class="stat-description">Open the Chamber to retry its source-bounded proofbook.</div><div class="minerals-entry-freshness">Refresh failed · no last-good receipt</div></div><div class="minerals-entry-art">${launcherPicture()}</div><div class="minerals-entry-kpis"><span><small>Failure</small><strong>${escapeHtml(firstText(error?.message, String(error || ''), 'Load failed'))}</strong></span></div>`;
    front.dataset.mineralsRendered = 'error';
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
    const front = document.getElementById('minerals-entry-front');
    const card = document.getElementById('minerals-entry-card');
    const label = `Compact receipt last-good ${sourceAgeLabel(generatedAtOf(retained))} · refresh failed`;
    const freshness = front?.querySelector('.minerals-entry-freshness');
    if (freshness) freshness.textContent = label;
    if (card) {
        card.dataset.updatedLabel = label;
        window.syncChamberEntryFooters?.(card);
    }
}

function markRefreshFailure(error) {
    syncSnapshotStatus(document.getElementById('minerals-chamber-body'), savedSnapshot, lastRefreshError);
    const freshness = document.getElementById('minerals-freshness');
    if (freshness && lastSnapshot) {
        const failedLabel = `Delayed, ${sourceAgeLabel(lastSnapshot.generatedAt)}`;
        quietlySyncHtml(freshness, renderAgeingLabel(failedLabel, lastSnapshot.generatedAt, sourceAgeLabel(lastSnapshot.generatedAt)));
        setChamberReadingState(document.getElementById('minerals-chamber-body'), 'watch');
        freshness.classList.add('is-stale');
    }
    const card = document.getElementById('minerals-entry-card');
    if (card && (lastSnapshot || lastEntrySummary)) {
        card.dataset.updatedLabel = `Last good ${sourceAgeLabel(generatedAtOf(lastSnapshot || lastEntrySummary))} · refresh failed`;
        window.syncChamberEntryFooters?.(card);
    } else if (!lastSnapshot && !lastEntrySummary) renderEntryUnavailable(error);
}

function isMineralsRoute() {
    return window.location.pathname.replace(/\/+$/, '') === '/minerals';
}

function applyRouteState() {
    if (!isMineralsRoute()) return;
    const url = new URL(window.location.href);
    const view = url.searchParams.get('view') || '';
    const series = url.searchParams.get('series') || '';
    const range = (url.searchParams.get('range') || '').toUpperCase();
    if (VIEW_IDS.has(view)) currentView = view;
    if (series) currentSeries = series;
    if (MARKET_RANGE_IDS.has(range)) currentRange = range;
}

function updateRouteState() {
    if (!isMineralsRoute()) return;
    const url = new URL(window.location.href);
    url.searchParams.set('view', currentView);
    if (currentView === 'markets') {
        if (currentSeries) url.searchParams.set('series', currentSeries);
        url.searchParams.set('range', currentRange.toLowerCase());
    } else {
        url.searchParams.delete('series');
        url.searchParams.delete('range');
    }
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

function bindRouteState() {
    if (routeReady) return;
    routeReady = true;
    window.addEventListener('popstate', () => {
        if (!isMineralsRoute()) return;
        applyRouteState();
        if (lastSnapshot && document.getElementById('minerals-modal')?.classList.contains('active')) renderBody(lastSnapshot);
    });
}

/** Redraw the list in place, so the search box keeps its focus and caret. */
function applyAtlasFilters() {
    renderBody(lastSnapshot, { quiet: true });
}

function bindBodyEvents(body) {
    if (!body || body.dataset.mineralsEventsWired === '1') return;
    body.dataset.mineralsEventsWired = '1';
    body.addEventListener('click', (event) => {
        const viewButton = event.target.closest('[data-minerals-view]');
        if (viewButton && VIEW_IDS.has(viewButton.dataset.mineralsView)) {
            currentView = viewButton.dataset.mineralsView;
            updateRouteState();
            renderBody(lastSnapshot);
            focusChamberTab(document.getElementById(`minerals-tab-${currentView}`));
            return;
        }
        const filterButton = event.target.closest('[data-minerals-filter]');
        if (filterButton && ATLAS_FILTER_IDS.has(filterButton.dataset.mineralsFilter)) {
            atlasFilter = filterButton.dataset.mineralsFilter;
            applyAtlasFilters();
            return;
        }
        const rangeButton = event.target.closest('[data-minerals-range]');
        if (rangeButton && MARKET_RANGE_IDS.has(rangeButton.dataset.mineralsRange)) {
            currentRange = rangeButton.dataset.mineralsRange;
            updateRouteState();
            renderBody(lastSnapshot);
            document.querySelector(`[data-minerals-range="${currentRange}"]`)?.focus({ preventScroll: true });
            return;
        }
        const copyButton = event.target.closest('[data-minerals-copy]');
        if (copyButton) copyText(copyButton, copyButton.dataset.mineralsCopy);
        if (event.target.closest('[data-minerals-retry]')) refreshMineralsChamber({ quiet: false });
    });
    body.addEventListener('input', (event) => {
        if (!event.target.matches('[data-minerals-search-input]')) return;
        atlasQuery = event.target.value;
        applyAtlasFilters();
    });
    body.addEventListener('change', (event) => {
        if (!event.target.matches('[data-minerals-series]')) return;
        currentSeries = event.target.value;
        updateRouteState();
        renderBody(lastSnapshot);
        document.querySelector('[data-minerals-series]')?.focus({ preventScroll: true });
    });
    body.addEventListener('keydown', (event) => {
        const activeTab = event.target.closest('[role="tab"][data-minerals-view]');
        if (activeTab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            const index = VIEWS.findIndex(({ id }) => id === activeTab.dataset.mineralsView);
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? VIEWS.length - 1 : event.key === 'ArrowLeft' ? (index - 1 + VIEWS.length) % VIEWS.length : (index + 1) % VIEWS.length;
            currentView = VIEWS[next].id;
            updateRouteState();
            renderBody(lastSnapshot);
            focusChamberTab(document.getElementById(`minerals-tab-${currentView}`));
            return;
        }
        if (event.key === 'Escape' && event.target.matches('[data-minerals-search-input]') && event.target.value) {
            event.preventDefault();
            event.target.value = '';
            atlasQuery = '';
            applyAtlasFilters();
        }
    });
}

function ensureOverlay() {
    let overlay = document.getElementById('minerals-modal');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'minerals-modal';
    overlay.className = 'modal-overlay chamber-overlay minerals-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `<div class="modal-content modal-large chamber-content minerals-content market-room-shell" role="dialog" aria-modal="true" aria-labelledby="minerals-title"><button class="modal-close chamber-close" type="button" aria-label="Close Critical Minerals Chamber">&times;</button><div class="minerals-body market-room-body" id="minerals-chamber-body"></div></div>`;
    overlay.querySelector('.chamber-close').addEventListener('click', closeMineralsChamber);
    overlay.addEventListener('click', (event) => { if (event.target === overlay) closeMineralsChamber(); });
    bindBodyEvents(overlay.querySelector('.minerals-body'));
    document.body.appendChild(overlay);
    return overlay;
}

function refreshInterval() {
    const override = numeric(window.__MINERALS_CHAMBER_REFRESH_MS__);
    return override !== null && override >= 1000 ? override : DEFAULT_REFRESH_MS;
}

function entryRefreshInterval() {
    const override = numeric(window.__MINERALS_ENTRY_REFRESH_MS__);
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
        refreshMineralsChamber({ quiet: true });
    }, refreshInterval());
}

function startEntryRefreshTimer() {
    if (entryTimer) return;
    entryTimer = window.setInterval(() => {
        if (document.visibilityState !== 'visible') {
            entryRefreshDeferred = true;
            return;
        }
        if (document.getElementById('minerals-modal')?.classList.contains('active')) return;
        refreshMineralsEntry({ quiet: true });
    }, entryRefreshInterval());
}

function bindVisibilityRefresh() {
    if (visibilityReady) return;
    visibilityReady = true;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        const overlayOpen = document.getElementById('minerals-modal')?.classList.contains('active');
        if (entryRefreshDeferred && !overlayOpen) {
            entryRefreshDeferred = false;
            refreshMineralsEntry({ quiet: true });
        }
        if (overlayOpen) entryRefreshDeferred = false;
        if (!refreshDeferred && !overlayOpen) return;
        refreshDeferred = false;
        refreshMineralsChamber({ quiet: true });
    });
}

async function refreshMineralsEntry({ quiet = true } = {}) {
    if (document.visibilityState !== 'visible') {
        entryRefreshDeferred = true;
        return lastSnapshot || lastEntrySummary;
    }
    try {
        const summary = await fetchMineralsEntrySummary();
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
        console.warn('Minerals entry summary refresh failed:', error);
        markEntryRefreshFailure(error, { quiet });
        return lastEntrySummary || lastSnapshot;
    }
}

async function refreshMineralsChamber({ quiet = true, initial = false } = {}) {
    // Only a requested, not-yet-painted room may finish its initial load hidden.
    // All repeat rendering, network polling, and catch-up work remain gated.
    const mayRender = () => document.visibilityState === 'visible'
        || (initial && !lastSnapshot && document.getElementById('minerals-modal')?.classList.contains('active'));
    if (!mayRender()) {
        refreshDeferred = true;
        return lastSnapshot;
    }
    if (chamberRefreshWork) return chamberRefreshWork;
    quiet = quiet || Boolean(lastSnapshot);
    chamberRefreshWork = (async () => {
        try {
            const hadRefreshError = Boolean(lastRefreshError);
            const result = await resolveMineralsSnapshotRefresh();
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
                else syncMineralsFreshness(snapshot);
            }
            if ((changed || hadRefreshError) && document.getElementById('minerals-modal')?.classList.contains('active')) {
                renderBody(snapshot, { quiet });
            }
            return snapshot;
        } catch (error) {
            if (!mayRender()) {
                refreshDeferred = true;
                return lastSnapshot;
            }
            console.warn('Minerals snapshot refresh failed:', error);
            lastRefreshError = error?.message || String(error);
            markRefreshFailure(error);
            const body = document.getElementById('minerals-chamber-body');
            if (!lastSnapshot && body && document.getElementById('minerals-modal')?.classList.contains('active')) renderError(body);
            return lastSnapshot;
        }
    })().finally(() => { chamberRefreshWork = null; });
    return chamberRefreshWork;
}

function ensureEntryCard() {
    const existing = document.getElementById('minerals-entry-card');
    if (existing) return existing;
    const grid = document.getElementById('chambers-grid');
    if (!grid) return null;
    const card = document.createElement('article');
    card.id = 'minerals-entry-card';
    card.className = 'stat-card chamber-entry-card chamber-entry-wide chamber-entry-live minerals-entry-card';
    card.dataset.chamberEntrySize = 'wide';
    card.innerHTML = `<button class="card-copy-link" type="button" data-copy-hash="#minerals" aria-label="Copy Critical Minerals Chamber direct link" title="Copy Critical Minerals Chamber link">&#128279;</button><div class="card-inner"><div class="card-front chamber-entry-front minerals-entry-front" id="minerals-entry-front"><div class="minerals-entry-copy" role="status" aria-live="polite"><div class="minerals-entry-title-line"><h2 class="stat-label" id="minerals-entry-title">Critical Minerals</h2><span class="minerals-entry-chip">60-material atlas</span></div><div class="stat-value minerals-entry-value">${pendingText('00')}</div><div class="minerals-entry-delta">${pendingText('+00.00% Metal · 1Y')}</div><div class="stat-description">Supply exposure, monthly series, and Etherlink receipts</div><div class="minerals-entry-freshness">${pendingText('Generated minerals receipt · 00:00 UTC')}</div></div><div class="minerals-entry-art">${launcherPicture()}</div><div class="minerals-entry-kpis"><span><small>Rare earths</small><strong>${pendingText('00')}</strong></span><span><small>Monthly series</small><strong>${pendingText('00')}</strong></span><span><small>Etherlink products</small><strong>${pendingText('0 / 0')}</strong></span><span><small>Receipt state</small><strong>${pendingText('00000000')}</strong></span></div><div class="minerals-entry-chart"><span class="minerals-entry-chart-clock">${pendingText('Metal · USD per metric ton · Month 0000')}</span></div></div></div>`;
    grid.appendChild(card);
    return card;
}

export async function openMineralsChamber({ isCurrent = () => true } = {}) {
    const opening = ++openEpoch;
    const cached = !lastSnapshot ? snapshotCache.read() : null;
    await ensureMineralsCss();
    if (opening !== openEpoch || !isCurrent()) return;
    bindVisibilityRefresh();
    applyRouteState();
    const overlay = ensureOverlay();
    const body = overlay.querySelector('.minerals-body');
    overlay.classList.add('active');
    pageScroll.lock();
    const painted = Boolean(lastSnapshot);
    if (painted) renderBody(lastSnapshot);
    else renderLoading(body);
    getChamberScrollContainer(body).scrollTop = 0;
    activateChamberDialog(overlay, {
        close: closeMineralsChamber,
        dialogSelector: '.minerals-content',
        titleId: 'minerals-title',
        label: 'Critical Minerals Chamber',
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
    await refreshMineralsChamber({ quiet: true, initial: true });
    if (opening === openEpoch && overlay.classList.contains('active')) startRefreshTimer();
}

export function closeMineralsChamber() {
    const overlay = document.getElementById('minerals-modal');
    if (!requestChamberClose(overlay)) return;
    openEpoch += 1;
    stopRefreshTimer();
    overlay?.classList.remove('active');
    deactivateChamberDialog(overlay);
    pageScroll.unlock();
}

export function initMineralsChamber() {
    ensureMineralsCss().catch((error) => console.warn('Critical Minerals styles unavailable', error));
    bindVisibilityRefresh();
    bindRouteState();
    startEntryRefreshTimer();
    const card = ensureEntryCard();
    wireEntry(card);
    if (lastSnapshot) updateEntry(lastSnapshot);
    else if (lastEntrySummary) updateEntry(lastEntrySummary);
    else if (document.visibilityState === 'visible') refreshMineralsEntry({ quiet: false });
    else entryRefreshDeferred = true;
}

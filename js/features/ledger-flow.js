import { pendingText } from '../ui/text-loading.js';
import { chamberFrame } from '../ui/chamber-frame.js';
import resultsPlan from '../ui/chamber-plans/ledger-results.mjs';
import { renderChamberChip, renderChamberHeader } from '../ui/chamber-header.js';
import { markRoomDelayed, renderChamberDisclosure, renderChamberGuide, renderChamberStamp, renderChamberVerdict, settleChamberArrival } from '../ui/chamber-reading.js';
import { createPageScrollLock, requestChamberClose } from '../ui/chamber-accessibility.js';
/**
 * Ledger Flow Chamber
 * Account-level diagram for bounded tez transfers and all-time account context.
 */

import { API_URLS } from '../core/config.js';
import { versionedAsset } from '../core/asset-version.js';
import { startChamberPolling } from '../core/chamber-polling.js';
import { fetchWithRetry } from '../core/api.js';
import { quietlyMutate, quietlySyncHtml } from '../core/quiet-refresh.js';
import {
    isTezDomainName,
    isTezosAddress,
    normalizeTezDomainName,
    resolveTezDomainRecord
} from '../core/tezos-domains.js';
import { escapeHtml, formatFreshnessStamp, groupDigits } from '../core/utils.js';
import { activateChamberDialog, deactivateChamberDialog, wireChamberLauncher } from '../ui/chamber-accessibility.js';
import { ensureChamberStylesheet } from '../ui/chamber-styles.js';
import {
    getWhaleWatchArtifact,
    peekWhaleWatchArtifactState,
    subscribeWhaleWatchArtifact
} from './whale-chamber.js';
import {
    buildLedgerFlowEntryProjection,
    buildLedgerFlowModel,
    buildLedgerFlowTimeline,
    filterLedgerCounterparties,
    layoutLedgerFlowNodes
} from './ledger-flow-model.mjs';

const TZKT = API_URLS.tzkt;
const STORAGE_KEY = 'tezos-systems-my-baker-address';
const LAST_TARGET_KEY = 'tezos-systems-ledger-flow-target';
const WINDOW_KEY = 'tezos-systems-ledger-flow-window';
const THRESHOLD_KEY = 'tezos-systems-ledger-flow-threshold-index';
const LEDGER_FLOW_CSS_URL = versionedAsset('/css/ledger-flow.min.css');
const DEFAULT_WINDOW = '30d';
const TRANSFER_PAGE_LIMIT = 10000;
const EXACT_ROW_LIMIT = 20000;
const SAMPLE_ROW_LIMIT = 10000;
// A single exact window may include 20,000 transactions.
const LEDGER_REFRESH_MS = 5 * 60 * 1000;
const LOAD_TIMEOUT_MS = 20000;
const TRANSFER_FIELDS = 'id,hash,level,timestamp,amount,sender,target';
const NODE_MIN_WIDTH = 188;
const NODE_MAX_WIDTH = 252;
const NODE_HEIGHT = 62;
const NODE_TEXT_PAD = 30;
const NODE_MIN_GAP = 18;
const DESKTOP_DIRECTION_PREVIEW = 4;
const COUNTERPARTY_FIRST_PAGE = 8;
const COUNTERPARTY_PAGE_SIZE = 25;

const WINDOW_OPTIONS = [
    { key: '24h', label: 'Day', words: 'the last day', ms: 24 * 60 * 60 * 1000 },
    { key: '7d', label: 'Week', words: 'the last 7 days', ms: 7 * 24 * 60 * 60 * 1000 },
    { key: '30d', label: 'Month', words: 'the last 30 days', ms: 30 * 24 * 60 * 60 * 1000 },
    { key: '1y', label: 'Year', words: 'the last year', ms: 365 * 24 * 60 * 60 * 1000 },
    { key: 'all', label: 'All', words: 'its whole history', ms: null }
];

const THRESHOLDS = [
    { label: 'Any amount', mutez: 0 },
    { label: '1 XTZ or more', mutez: 1e6 },
    { label: '10 XTZ or more', mutez: 10e6 },
    { label: '100 XTZ or more', mutez: 100e6 },
    { label: '1,000 XTZ or more', mutez: 1000e6 },
    { label: '10,000 XTZ or more', mutez: 10000e6 },
    { label: '100,000 XTZ or more', mutez: 100000e6 }
];

const pageScroll = createPageScrollLock();
let activeWindow = loadStoredWindow();
let thresholdIndex = loadStoredThresholdIndex();
let activeTarget = '';
let activeLabel = '';
const EXAMPLE_REASON = 'An example: it sent the largest transfer of the last day.';
let activeData = null;
let renderSeq = 0;
let activeLoad = null;
let stopLedgerPolling;
let retryTarget = '';
let thresholdReloadTimer = null;
let whaleSeed = null;
let initialSelection = null;
let chamberOpenGeneration = 0;
let whaleArtifactState = null;
let whaleArtifactUnsubscribe = null;
let ledgerEntryProjection = null;
let entryResumeListenersReady = false;
let counterpartyQuery = '';
let counterpartySort = 'total';
let counterpartyVisibleCount = COUNTERPARTY_FIRST_PAGE;

function ensureLedgerFlowStyles() {
    return ensureChamberStylesheet('ledger-flow-css', LEDGER_FLOW_CSS_URL);
}

function readStorage(key) {
    try {
        return localStorage.getItem(key) || '';
    } catch {
        return '';
    }
}

function writeStorage(key, value) {
    try {
        localStorage.setItem(key, String(value));
        return true;
    } catch {
        return false;
    }
}

function loadStoredWindow() {
    const stored = readStorage(WINDOW_KEY);
    return WINDOW_OPTIONS.some((item) => item.key === stored) ? stored : DEFAULT_WINDOW;
}

function loadStoredThresholdIndex() {
    const stored = Number(readStorage(THRESHOLD_KEY));
    return Number.isFinite(stored) && stored >= 0 && stored < THRESHOLDS.length ? stored : 0;
}

function isTezosAccount(value) {
    return isTezosAddress(String(value || '').trim());
}

function shortAddress(address) {
    const value = String(address || '');
    if (value.length <= 14) return value || 'unknown';
    return `${value.slice(0, 7)}...${value.slice(-5)}`;
}

function accountHref(address) {
    return `#my-baker=${encodeURIComponent(address)}`;
}

function tzktAccountHref(address) {
    return `https://tzkt.io/${encodeURIComponent(address)}`;
}

function formatCompactXTZ(mutez, options = {}) {
    const xtz = Number(mutez || 0) / 1e6;
    if (!Number.isFinite(xtz)) return '0 XTZ';
    if (xtz === 0) return '0 XTZ';
    const suffix = options.withUnit === false ? '' : ' XTZ';
    if (Math.abs(xtz) >= 1000000) return `${(xtz / 1000000).toFixed(2)}M${suffix}`;
    if (Math.abs(xtz) >= 1000) return `${(xtz / 1000).toFixed(1)}K${suffix}`;
    if (Math.abs(xtz) >= 10) return `${xtz.toFixed(1)}${suffix}`;
    if (Math.abs(xtz) >= 1) return `${xtz.toFixed(2)}${suffix}`;
    return `<0.01${suffix}`;
}

function formatDate(value) {
    if (!value) return 'unknown';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return 'unknown';
    return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
    });
}

function formatAge(value) {
    if (!value) return 'time unknown';
    const diff = Date.now() - new Date(value).getTime();
    if (!Number.isFinite(diff)) return 'time unknown';
    if (diff < 0) return 'just now';
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 365) return `${days}d ago`;
    return `${Math.floor(days / 365)}y ago`;
}

function transactionUrl(params) {
    const url = new URL(`${TZKT}/operations/transactions`);
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    });
    return url.toString();
}

function transactionCountUrl(params) {
    const url = new URL(`${TZKT}/operations/transactions/count`);
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    });
    return url.toString();
}

function originationUrl(params) {
    const url = new URL(`${TZKT}/operations/originations`);
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
    });
    return url.toString();
}

async function fetchJson(url, signal) {
    return fetchWithRetry(url, {
        signal,
        memoryCache: false,
        cache: 'no-store',
        timeoutMs: 12000
    }, 2);
}

async function resolveLedgerTarget(rawTarget, signal) {
    const target = String(rawTarget || '').trim();
    if (!target) return { address: '', label: '', resolution: null };
    if (isTezosAccount(target)) {
        return {
            address: target,
            label: target,
            resolution: { name: '', address: target, source: 'address' }
        };
    }
    if (isTezDomainName(target)) {
        const domain = normalizeTezDomainName(target);
        const record = await resolveTezDomainRecord(domain, { signal });
        return {
            address: record?.resolvedAddress || record?.address || '',
            label: domain,
            resolution: record
        };
    }
    return { address: '', label: target, resolution: null };
}

function windowTimestamp(windowKey, until = new Date().toISOString()) {
    const option = WINDOW_OPTIONS.find((item) => item.key === windowKey) || WINDOW_OPTIONS[2];
    if (!option.ms) return null;
    return new Date(new Date(until).getTime() - option.ms).toISOString();
}

function transferScope(address, boundary, thresholdMutez) {
    const params = {
        status: 'applied',
        'anyof.sender.target': address,
        'timestamp.lt': boundary.until
    };
    if (Number(thresholdMutez || 0) > 0) params['amount.ge'] = Number(thresholdMutez);
    else params['amount.gt'] = 0;
    if (boundary.since) params['timestamp.gt'] = boundary.since;
    return params;
}

async function fetchTransferCount(address, boundary, thresholdMutez, signal) {
    const value = await fetchJson(
        transactionCountUrl(transferScope(address, boundary, thresholdMutez)),
        signal
    );
    const count = Number(value);
    if (!Number.isSafeInteger(count) || count < 0) {
        throw new Error('TzKT transfer count returned an invalid value');
    }
    return count;
}

async function fetchTransfers(address, boundary, thresholdMutez, coverage, signal) {
    const rows = [];
    let cursor = '';
    const rowLimit = coverage.mode === 'sample' ? SAMPLE_ROW_LIMIT : coverage.totalRows;
    const maxRequests = coverage.mode === 'sample' ? 1 : Math.ceil(EXACT_ROW_LIMIT / TRANSFER_PAGE_LIMIT);
    let requestCount = 0;

    while (rows.length < rowLimit && requestCount < maxRequests) {
        const remaining = rowLimit - rows.length;
        const params = {
            ...transferScope(address, boundary, thresholdMutez),
            select: TRANSFER_FIELDS,
            limit: Math.min(TRANSFER_PAGE_LIMIT, remaining)
        };
        if (coverage.mode === 'sample') {
            params['sort.desc'] = 'amount';
        } else {
            params['sort.desc'] = 'id';
            if (cursor) params['id.lt'] = cursor;
        }

        requestCount += 1;
        const page = await fetchJson(transactionUrl(params), signal);
        if (!Array.isArray(page)) throw new Error('TzKT transfer history returned a non-array response');
        rows.push(...page);
        if (coverage.mode === 'sample' || page.length < Number(params.limit)) break;

        const nextCursor = String(page.at(-1)?.id || '');
        if (!/^\d+$/.test(nextCursor) || nextCursor === cursor) {
            throw new Error('TzKT transfer history pagination did not advance');
        }
        cursor = nextCursor;
    }

    if (rows.length < Math.min(rowLimit, coverage.totalRows)) {
        throw new Error('TzKT transfer history ended before its observed count');
    }
    return rows;
}

async function fetchFirstInbound(address, signal) {
    const rows = await fetchJson(transactionUrl({
        target: address,
        'sender.ne': address,
        status: 'applied',
        'amount.gt': 0,
        'sort.asc': 'id',
        select: TRANSFER_FIELDS,
        limit: 1
    }), signal);
    return Array.isArray(rows) ? rows[0] || null : null;
}

async function fetchOrigination(address, signal) {
    const rows = await fetchJson(originationUrl({
        originatedContract: address,
        status: 'applied',
        'sort.asc': 'id',
        select: 'id,level,timestamp,sender,originatedContract,contractBalance',
        limit: 1
    }), signal);
    return Array.isArray(rows) ? rows[0] || null : null;
}

async function fetchAccount(address, signal) {
    try {
        return await fetchJson(`${TZKT}/accounts/${encodeURIComponent(address)}`, signal);
    } catch (error) {
        if (error?.name === 'AbortError') throw error;
        if (/^HTTP 404\b/.test(String(error?.message || ''))) {
            throw new Error('TzKT does not recognize this account.');
        }
        return null;
    }
}

function edgeWidth(amount, maxAmount) {
    const max = Math.max(Number(maxAmount || 0), 1);
    const value = Math.max(Number(amount || 0), 1);
    const ratio = Math.log10(value + 1) / Math.log10(max + 1);
    return 1.1 + Math.max(0, Math.min(1, ratio)) * 6.4;
}

function edgeOpacity(amount, maxAmount) {
    const max = Math.max(Number(maxAmount || 0), 1);
    const value = Math.max(Number(amount || 0), 1);
    const ratio = Math.log10(value + 1) / Math.log10(max + 1);
    return 0.22 + Math.max(0, Math.min(1, ratio)) * 0.68;
}

function nodeLabel(item) {
    return item.label || item.alias || shortAddress(item.address);
}

function nodeSubLabel(item) {
    const sample = item.sample ? ' sample' : '';
    if (item.isCohort) {
        return `${groupDigits(item.memberCount)} counterparties · ${formatCompactXTZ(item.total)}${sample}`;
    }
    if (item.isContext) return 'first ever sender';
    if (item.isFirstValue) return `first value · ${formatCompactXTZ(item.total)}${sample}`;
    return `${formatCompactXTZ(item.total)}${sample}`;
}

function truncate(value, max = 22) {
    const text = String(value || '');
    if (text.length <= max) return text;
    return `${text.slice(0, Math.max(0, max - 1))}...`;
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function fittedText(value, width, charWidth) {
    const maxChars = Math.max(4, Math.floor((width - NODE_TEXT_PAD) / charWidth));
    return truncate(value, maxChars);
}

function nodeGeometry(item) {
    const title = nodeLabel(item);
    const sub = nodeSubLabel(item);
    const desired = Math.max(title.length * 8.5, sub.length * 6.2) + 42;
    return {
        width: clamp(Math.ceil(desired), NODE_MIN_WIDTH, NODE_MAX_WIDTH),
        height: NODE_HEIGHT
    };
}

function accountLinksMarkup(account, options = {}) {
    const address = account?.address || '';
    if (!address) return '';
    const label = options.label || nodeLabel(account);
    const nameClass = options.nameClass ? ` ${options.nameClass}` : '';
    const wrapClass = options.wrapClass ? ` ${options.wrapClass}` : '';
    return `
        <span class="ledger-flow-account-actions${wrapClass}" title="${escapeHtml(address)}">
            <a class="ledger-flow-account-link ledger-flow-my-tezos-link${nameClass}" href="${accountHref(address)}" title="Open in My Tezos">${escapeHtml(label)}</a>
            <a class="lb-baker-source-link ledger-flow-tzkt-pill" href="${tzktAccountHref(address)}" target="_blank" rel="noopener" title="View on TzKT" aria-label="View on TzKT">↗</a>
        </span>
    `;
}

function renderEdge(edge, layout, maxAmount, index) {
    const center = layout.center;
    const pos = layout.positions.get(edge.counterparty.key);
    if (!pos) return '';
    const from = edge.direction === 'sent' ? center : pos;
    const to = edge.direction === 'sent' ? pos : center;
    const leftToRight = to.x > from.x;
    const curve = edge.direction === 'first' ? 58 : (edge.direction === 'sent' ? 92 : -92);
    const c1x = from.x + (leftToRight ? 150 : -150);
    const c2x = to.x + (leftToRight ? -150 : 150);
    const c1y = from.y + curve;
    const c2y = to.y + curve;
    const width = edge.direction === 'first'
        ? '2.40'
        : edgeWidth(edge.amount, maxAmount).toFixed(2);
    const opacity = edge.direction === 'first'
        ? '0.82'
        : edgeOpacity(edge.amount, maxAmount).toFixed(2);
    const marker = edge.direction === 'sent'
        ? 'sent'
        : edge.direction === 'first' || edge.isFirstValue ? 'first' : 'received';
    const firstLabel = edge.event?.kind === 'origination' ? 'Funded at origination by' : 'First inbound from';
    const amountLabel = edge.amount > 0 ? ` ${formatCompactXTZ(edge.amount)}` : '';
    const label = edge.direction === 'first'
        ? `${firstLabel}${amountLabel} ${nodeLabel(edge.counterparty)}`
        : `${edge.direction === 'sent' ? 'Sent' : 'Received'} ${formatCompactXTZ(edge.amount)} ${edge.direction === 'sent' ? 'to' : 'from'} ${nodeLabel(edge.counterparty)}`;
    const classes = [
        'ledger-flow-edge',
        `ledger-flow-edge-${edge.direction}`,
        edge.isFirstValue ? 'ledger-flow-edge-first ledger-flow-edge-first-value is-first-value' : ''
    ].filter(Boolean).join(' ');
    const path = `M ${from.x} ${from.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${to.x} ${to.y}`;
    return `
        <path class="${classes}" d="${path}" stroke-width="${width}" opacity="${opacity}" marker-end="url(#ledger-arrow-${marker})">
            <title>${escapeHtml(label)}</title>
        </path>
        ${edge.isFirstValue ? `<circle class="ledger-flow-first-pulse" cx="${from.x}" cy="${from.y}" r="${14 + (index % 2) * 3}"></circle>` : ''}
    `;
}

function renderNode(item, layout) {
    const pos = layout.positions.get(item.key);
    if (!pos) return '';
    const classes = ['ledger-flow-node'];
    if (item.isFirstValue || item.isContext) classes.push('is-first');
    if (item.isCohort) classes.push('is-cohort');
    const geometry = nodeGeometry(item);
    const x = pos.x - geometry.width / 2;
    const y = pos.y - geometry.height / 2;
    const label = fittedText(nodeLabel(item), geometry.width, 8.5);
    const sub = fittedText(nodeSubLabel(item), geometry.width, 6.2);
    return `
        <g class="${classes.join(' ')}" transform="translate(${x} ${y})">
            <rect width="${geometry.width}" height="${geometry.height}" rx="9"></rect>
            <text class="ledger-flow-node-title" x="${geometry.width / 2}" y="25" text-anchor="middle">${escapeHtml(label)}</text>
            <text class="ledger-flow-node-sub" x="${geometry.width / 2}" y="43" text-anchor="middle">${escapeHtml(sub)}</text>
        </g>
    `;
}

function renderDirectionRatio(model) {
    const received = Number(model.totals.received || 0);
    const sent = Number(model.totals.sent || 0);
    const gross = received + sent;
    const receivedPercent = gross > 0 ? (received / gross) * 100 : 0;
    const sentPercent = gross > 0 ? 100 - receivedPercent : 0;
    const ratioLabel = gross > 0
        ? `Received ${receivedPercent.toFixed(1)} percent and sent ${sentPercent.toFixed(1)} percent of mapped tez`
        : 'No matching window tez to compare by direction';
    return `
        <div class="ledger-flow-direction-ratio" role="img" aria-label="${escapeHtml(ratioLabel)}">
            <div class="ledger-flow-direction-ratio-labels">
                <span data-kind="received">In ${escapeHtml(formatCompactXTZ(received))}</span>
                <span data-kind="sent">Out ${escapeHtml(formatCompactXTZ(sent))}</span>
            </div>
            <div class="ledger-flow-direction-ratio-track" aria-hidden="true">
                <i data-kind="received" style="width:${receivedPercent.toFixed(2)}%"></i>
                <i data-kind="sent" style="width:${sentPercent.toFixed(2)}%"></i>
            </div>
        </div>
    `;
}

function renderDiagram(model) {
    if (!model.visibleCounterparties.length || !model.edges.length) {
        return `
            <div class="ledger-flow-empty-graph">
                <strong>No transfers to draw</strong>
                <span>Try a longer time or a smaller amount.</span>
            </div>
        `;
    }
    const layout = layoutLedgerFlowNodes(model.visibleCounterparties, {
        nodeHeight: NODE_HEIGHT,
        minimumGap: NODE_MIN_GAP
    });
    const maxAmount = Math.max(...model.edges.map((edge) => edge.amount), 1);
    const centerY = layout.center.y;
    return `
        <svg class="ledger-flow-svg" viewBox="0 0 1000 ${layout.viewHeight}" aria-hidden="true" focusable="false">
            <defs>
                <marker id="ledger-arrow-sent" viewBox="0 0 10 10" refX="8.2" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" class="ledger-flow-arrow-sent"></path>
                </marker>
                <marker id="ledger-arrow-received" viewBox="0 0 10 10" refX="8.2" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" class="ledger-flow-arrow-received"></path>
                </marker>
                <marker id="ledger-arrow-first" viewBox="0 0 10 10" refX="8.2" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" class="ledger-flow-arrow-first"></path>
                </marker>
            </defs>
            <g class="ledger-flow-edges">
                ${model.edges.map((edge, index) => renderEdge(edge, layout, maxAmount, index)).join('')}
            </g>
            <g class="ledger-flow-center-node" transform="translate(${layout.center.x - 110} ${centerY - 60})">
                <rect width="220" height="120" rx="16"></rect>
                <text class="ledger-flow-center-title" x="110" y="56" text-anchor="middle">${escapeHtml(truncate(model.account?.alias || activeLabel || shortAddress(model.address), 20))}</text>
                <text class="ledger-flow-center-address" x="110" y="80" text-anchor="middle">${escapeHtml(shortAddress(model.address))}</text>
            </g>
            <g class="ledger-flow-nodes">
                ${model.visibleCounterparties.map((item) => renderNode(item, layout)).join('')}
            </g>
        </svg>
    `;
}

function renderOriginContext(model) {
    const row = (event, label) => event ? `
        <div class="chamber-row">
            <span>${escapeHtml(label)}</span>
            <strong>${event.counterparty?.address ? accountLinksMarkup(event.counterparty) : 'Unknown'}</strong>
            <small>${escapeHtml(formatDate(event.timestamp))}</small>
            <small>${event.amountMutez > 0 ? escapeHtml(formatCompactXTZ(event.amountMutez)) : 'No tez sent'}</small>
        </div>` : '';
    return row(model.accountOrigin, 'Contract created by') + row(model.firstInbound, 'First tez came from')
        || '<p>No first transfer was found.</p>';
}

function renderCounterpartyRow(item) {
    const latest = [item.sentLatest, item.receivedLatest]
        .filter(Boolean)
        .sort((left, right) => Date.parse(right) - Date.parse(left))[0] || '';
    const amount = (value) => Number(value) > 0 ? escapeHtml(formatCompactXTZ(value).replace(' XTZ', ' ꜩ')) : '—';
    return `
        <tr class="ledger-flow-counterparty-row" data-quiet-key="counterparty:${escapeHtml(item.address)}">
            <td>${accountLinksMarkup(item)}</td>
            <td class="is-number">${amount(item.received)}</td>
            <td class="is-number">${amount(item.sent)}</td>
            <td class="is-number is-extra">${escapeHtml(groupDigits(item.count))}</td>
            <td class="is-number is-extra">${escapeHtml(latest ? formatAge(latest) : 'Unknown')}</td>
        </tr>
    `;
}

function counterpartyResults(model) {
    return filterLedgerCounterparties(model.counterparties, {
        query: counterpartyQuery,
        sort: counterpartySort
    });
}

function renderCounterpartyResults(model) {
    const rows = counterpartyResults(model);
    const visible = rows.slice(0, counterpartyVisibleCount);
    const remaining = Math.max(0, rows.length - visible.length);
    return `
        <div class="room-table-wrap">
            <table class="room-table ledger-flow-counterparty-list">
                <thead><tr><th scope="col">Account</th><th scope="col" class="is-number">In</th><th scope="col" class="is-number">Out</th><th scope="col" class="is-number is-extra">Transfers</th><th scope="col" class="is-number is-extra">Latest</th></tr></thead>
                <tbody>${visible.map(renderCounterpartyRow).join('')}</tbody>
            </table>
        </div>
        <p class="room-note" role="status">${rows.length ? `${escapeHtml(groupDigits(visible.length))} of ${escapeHtml(groupDigits(rows.length))} shown` : 'No account matches that name or address.'}</p>
        ${remaining ? `<button type="button" class="chamber-more" data-ledger-counterparty-more>Show ${escapeHtml(groupDigits(Math.min(COUNTERPARTY_PAGE_SIZE, remaining)))} more</button>` : ''}
    `;
}

function renderCounterpartyExplorer(model) {
    const sortOptions = [
        ['total', 'Most tez'],
        ['received', 'Most received'],
        ['sent', 'Most sent'],
        ['count', 'Most transfers'],
        ['latest', 'Most recent']
    ];
    return `
        <div class="room-filters">
            <input id="ledger-flow-counterparty-query" type="search" aria-label="Find an account by name or address" value="${escapeHtml(counterpartyQuery)}" placeholder="Find an account" autocomplete="off" spellcheck="false">
            <select id="ledger-flow-counterparty-sort" aria-label="Sort accounts">
                ${sortOptions.map(([value, label]) => `<option value="${escapeHtml(value)}"${counterpartySort === value ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}
            </select>
        </div>
        <div id="ledger-flow-counterparty-results">
            ${renderCounterpartyResults(model)}
        </div>
    `;
}

function directionShape(model, direction) {
    const total = Number(model.totals?.[direction] || 0);
    if (!(total > 0)) return null;
    const category = [...model.composition]
        .sort((left, right) => Number(right?.[direction] || 0) - Number(left?.[direction] || 0))[0];
    const topCounterparty = [...model.counterparties]
        .filter((item) => Number(item?.[direction] || 0) > 0)
        .sort((left, right) => (
            Number(right?.[direction] || 0) - Number(left?.[direction] || 0)
            || left.address.localeCompare(right.address)
        ))[0];
    return {
        category,
        categoryPercent: category ? (Number(category[direction] || 0) / total) * 100 : 0,
        topCounterparty,
        topPercent: topCounterparty ? (Number(topCounterparty[direction] || 0) / total) * 100 : 0
    };
}

function renderShapeSummary(model) {
    const directions = [
        ['received', 'Money in'],
        ['sent', 'Money out']
    ];
    return directions.map(([direction, label]) => {
        const shape = directionShape(model, direction);
        if (!shape) return '';
        return `<p class="ledger-flow-shape"><strong>${label}.</strong> ${escapeHtml(shape.categoryPercent.toFixed(1))}% of the tez ${direction === 'received' ? 'came from' : 'went to'} ${escapeHtml(shape.category.label.toLowerCase())}. The largest single account was ${escapeHtml(nodeLabel(shape.topCounterparty))}, with ${escapeHtml(shape.topPercent.toFixed(1))}%.</p>`;
    }).join('');
}

function timelineBoundaryLabel(value, { time = true } = {}) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    return date.toLocaleString('en-US', {
        timeZone: 'UTC',
        month: 'short',
        day: 'numeric',
        ...(time ? { hour: '2-digit', minute: '2-digit', hour12: false } : {})
    });
}

function renderTimeline(model) {
    const timeline = buildLedgerFlowTimeline(model);
    if (!timeline.available) {
        const copy = timeline.reason === 'sample'
            ? 'No chart: only the largest transfers were read, so it would mislead.'
            : timeline.reason === 'all-window'
                ? 'Pick a day, week, month or year to see it over time.'
                : 'No chart for this time.';
        return `<p class="room-note ledger-flow-timeline-unavailable">${escapeHtml(copy)}</p>`;
    }
    const maximum = Math.max(
        ...timeline.buckets.map((bucket) => Math.max(bucket.received, bucket.sent)),
        1
    );
    const bars = timeline.buckets.map((bucket) => {
        const receivedHeight = bucket.received > 0
            ? Math.max(4, (bucket.received / maximum) * 100)
            : 0;
        const sentHeight = bucket.sent > 0
            ? Math.max(4, (bucket.sent / maximum) * 100)
            : 0;
        const title = `${timelineBoundaryLabel(bucket.start)}–${timelineBoundaryLabel(bucket.end)} UTC · received ${formatCompactXTZ(bucket.received)} · sent ${formatCompactXTZ(bucket.sent)} · ${groupDigits(bucket.count)} ${bucket.count === 1 ? 'transfer' : 'transfers'}`;
        return `
            <li title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">
                <i data-kind="received" style="height:${receivedHeight.toFixed(2)}%"></i>
                <i data-kind="sent" style="height:${sentHeight.toFixed(2)}%"></i>
            </li>
        `;
    }).join('');
    return `
        <section class="ledger-flow-timeline" aria-label="Tez in and out over time">
            <ol class="ledger-flow-timeline-bars">${bars}</ol>
            <div class="room-dates">
                <span>${escapeHtml(timelineBoundaryLabel(timeline.since, { time: timeline.unit === 'hour' }))}</span>
                <span>${escapeHtml(timelineBoundaryLabel(timeline.until, { time: timeline.unit === 'hour' }))}</span>
            </div>
        </section>
    `;
}

function renderWindowContext(model) {
    const windowKey = model.coverage?.windowKey || activeWindow;
    if (model.totals.count > 0 || windowKey === 'all') return '';
    const label = windowWords(windowKey);
    return `
        <div class="ledger-flow-window-empty" role="status">
            <p class="room-note">No transfers in ${escapeHtml(label)}.</p>
            <button type="button" class="chamber-more" data-ledger-window="all">Show all time</button>
        </div>
    `;
}

function windowWords(key) {
    return WINDOW_OPTIONS.find((item) => item.key === key)?.words || 'this window';
}

function renderControls(valueOverride = '') {
    const value = valueOverride || activeLabel || activeTarget || '';
    return `
        <form class="room-filters ledger-flow-search" id="ledger-flow-search-form" autocomplete="off">
            <input id="ledger-flow-input" name="ledger-flow-input" type="search" aria-label="Account to map" spellcheck="false" placeholder="A wallet, contract or .tez name" value="${escapeHtml(value)}">
            <select id="ledger-flow-threshold" aria-label="Smallest transfer">
                ${THRESHOLDS.map((item, index) => `<option value="${index}"${index === thresholdIndex ? ' selected' : ''}>${escapeHtml(item.label)}</option>`).join('')}
            </select>
            <button type="submit">Map it</button>
        </form>
        <p class="ledger-flow-load-status" id="ledger-flow-load-status" role="status" aria-live="polite"></p>
    `;
}

function renderWindowPicker() {
    return `
        <div class="room-range" role="group" aria-label="Time">
            ${WINDOW_OPTIONS.map((item) => `<button type="button" data-ledger-window="${escapeHtml(item.key)}" class="${activeWindow === item.key ? 'active' : ''}" aria-pressed="${activeWindow === item.key ? 'true' : 'false'}">${escapeHtml(item.label)}</button>`).join('')}
        </div>
    `;
}

function renderHeader({ meta = '', sample = false } = {}) {
    return renderChamberHeader({
        room: 'ledger-flow',
        glyph: 'flow',
        title: 'Ledger Flow',
        titleId: 'ledger-flow-title',
        chips: sample ? renderChamberChip('Sample', { tone: 'historical' }) : '',
        meta
    });
}

function renderExampleChips() {
    if (!whaleSeed?.target) return '';
    const label = whaleSeed.alias || shortAddress(whaleSeed.target);
    return `<button type="button" class="chamber-more" data-ledger-example="${escapeHtml(whaleSeed.target)}">Try ${escapeHtml(label)}, sender of today’s largest transfer</button>`;
}

function renderScopeDisclosure() {
    return `<p class="ledger-flow-scope">Only tez transfers that went through are counted. Transfers to itself, tokens, delegations and staking are left out. <a href="/my/?view=portfolio">See tokens in My Tezos</a>.</p>
        <p>Trading with someone does not mean they share an owner.</p>`;
}

/** What the figures cover, in one sentence. */
function renderCoverage(model) {
    const coverage = model.coverage || {};
    const minimum = model.threshold > 0 ? ` of ${THRESHOLDS.find((item) => item.mutez === model.threshold)?.label || formatCompactXTZ(model.threshold)}` : '';
    const span = windowWords(coverage.windowKey);
    if (Number(coverage.thresholdMutez || 0) !== Number(model.threshold || 0)) {
        return '<p class="ledger-flow-coverage is-pending">Counting again with the new amount.</p>';
    }
    if (coverage.mode === 'sample') {
        return `<p class="ledger-flow-coverage is-sample">Only the ${escapeHtml(groupDigits(coverage.fetchedRows))} largest of ${escapeHtml(groupDigits(coverage.totalRows))} transfers${escapeHtml(minimum)} from ${escapeHtml(span)} were read. Every figure here describes those, not the whole account.</p>`;
    }
    const selfRows = Number(model.selfTransferRows || 0);
    return `<p class="ledger-flow-coverage is-exact">All ${escapeHtml(groupDigits(coverage.totalRows))} transfers${escapeHtml(minimum)} from ${escapeHtml(span)} are counted${selfRows ? `, except ${escapeHtml(groupDigits(selfRows))} the account made to itself` : ''}.</p>`;
}

function renderMethod(model = null) {
    return `<div class="chamber-more-detail">
        ${model ? renderChamberDisclosure('ledger-origin', 'Where this account started', renderOriginContext(model)) : ''}
        ${renderChamberDisclosure('ledger-method', 'What is counted', `
            ${model ? renderCoverage(model) + renderShapeSummary(model) : ''}
            ${renderScopeDisclosure()}
            <p>Source: TzKT.${model ? ` ${renderChamberStamp(model.latest, 'Last matching transfer')} · <a href="https://tzkt.io/${encodeURIComponent(model.address)}/operations/" target="_blank" rel="noopener">All operations on TzKT ↗</a>` : ''}</p>`)}
        ${renderChamberGuide('ledger-flow')}
    </div>`;
}

function renderEmptyState(container, valueOverride = '') {
    container.innerHTML = `
        ${renderHeader()}
        ${renderControls(valueOverride)}
        ${renderChamberVerdict({ key: 'ledger-flow', state: 'guide', sentence: 'See where an account’s tez came from.', note: 'Enter a wallet, a contract or a .tez name above.' })}
        ${renderExampleChips()}
        <div class="ledger-flow-empty-panel"></div>
        ${renderMethod()}
    `;
    wireLedgerFlowControls(container);
}

function renderPendingAccount(container, target = '') {
    const framed = Boolean(container.querySelector('[data-chamber-frame]'));
    const markup = `
        ${renderHeader()}
        ${renderControls(target)}
        ${renderChamberVerdict({ key: 'ledger-flow', state: 'partial', pending: true, sentence: '00.00M XTZ in, 00.00M XTZ out.', note: 'tz1000…0000 over the last 30 days. An example: it sent the largest transfer of the last day.', receipts: [['Other accounts', '0,000'], ['Transfers', '0,000'], ['First funded by', 'Some account', '00 months ago']] })}
        ${renderWindowPicker()}
        <div id="ledger-flow-results">${chamberFrame(resultsPlan, { label: 'Mapping transfers' })}</div>
    `;
    container.dataset.chamberFramed = '';
    // Naming the account keeps the frame and whatever is being typed above it.
    if (framed) { quietlySyncHtml(container, markup); return; }
    container.innerHTML = markup;
    wireLedgerFlowControls(container);
}

function applyLedgerBodyMarkup(container, markup, options = {}) {
    const content = container.closest('.ledger-flow-content');
    if (options.quiet && content) {
        quietlyMutate(content, () => quietlySyncHtml(container, markup));
    } else {
        container.innerHTML = markup;
    }
    settleChamberArrival(container, { quiet: Boolean(options.quiet) });
}

function renderLedgerFlow(data, options = {}) {
    const container = document.querySelector('#ledger-flow-modal .ledger-flow-body');
    if (!container) return;
    if (!data?.address) {
        renderEmptyState(container);
        return;
    }
    const model = buildLedgerFlowModel(data, {
        thresholdMutez: THRESHOLDS[thresholdIndex]?.mutez || 0,
        directionNodeBudget: DESKTOP_DIRECTION_PREVIEW
    });
    if (model.coverage?.mode === 'sample') {
        [...model.visibleCounterparties, ...model.listCounterparties].forEach((item) => {
            item.sample = true;
        });
    }
    const sample = model.coverage?.mode === 'sample';
    const ownerFallback = model.resolution?.source === 'owner';
    const short = shortAddress(model.address);
    const alias = ownerFallback ? `${model.resolution.name} (its owner’s wallet)` : model.account?.alias || model.label || short;
    const who = alias === short || alias === model.address ? short : `${alias} · ${short}`;
    const first = model.firstValueEvent;
    const markup = `
        ${renderHeader({ sample, meta: renderChamberStamp(model.updatedAt, 'Updated') })}
        ${renderControls()}
        ${renderChamberVerdict({
            key: 'ledger-flow',
            state: sample ? 'partial' : 'observed',
            sentence: `${formatCompactXTZ(model.totals.received)} in, ${formatCompactXTZ(model.totals.sent)} out.`,
            note: `${who} over ${windowWords(model.coverage?.windowKey)}.${sample ? ` This counts only the ${groupDigits(model.coverage.fetchedRows)} largest transfers.` : ''}${initialSelection?.target === model.address ? ` ${initialSelection.reason}` : ''}`,
            receipts: [
                ['Other accounts', groupDigits(model.counterparties.length)],
                ['Transfers', groupDigits(model.totals.count)],
                ['First funded by', first?.counterparty ? nodeLabel(first.counterparty) : 'Not found', first?.timestamp ? formatAge(first.timestamp) : '']
            ]
        })}
        ${renderWindowPicker()}
        <div id="ledger-flow-results">
            <section class="room-panel ledger-flow-map-panel">
                <h3>Where the tez moved</h3>
                ${renderWindowContext(model)}
                ${renderDirectionRatio(model)}
                ${renderDiagram(model)}
                ${renderTimeline(model)}
            </section>
            <section class="room-panel ledger-flow-counterparties">
                <h3>Who it traded with</h3>
                ${renderCounterpartyExplorer(model)}
            </section>
        </div>
        ${renderMethod(model)}
    `;
    applyLedgerBodyMarkup(container, markup, { quiet: options.quiet });
    container.dataset.ledgerFlowModel = 'ready';
    container.dataset.ledgerFlowWindow = model.coverage?.windowKey || '';
    container.dataset.ledgerFlowMode = model.coverage?.mode || '';
    container._ledgerFlowModel = model;
    wireLedgerFlowControls(container);
    const mountedThreshold = container.querySelector('#ledger-flow-threshold');
    if (mountedThreshold) mountedThreshold.value = String(thresholdIndex);
}

function updateCounterpartyResults(container) {
    const model = container?._ledgerFlowModel;
    const results = container?.querySelector('#ledger-flow-counterparty-results');
    if (!model || !results) return;
    const content = container.closest('.ledger-flow-content') || container;
    quietlyMutate(content, () => {
        quietlySyncHtml(results, renderCounterpartyResults(model));
    });
}

function wireLedgerFlowControls(container) {
    const form = container.querySelector('#ledger-flow-search-form');
    if (form && !form.dataset.ledgerFlowWired) {
        form.dataset.ledgerFlowWired = '1';
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            const value = form.querySelector('#ledger-flow-input')?.value || '';
            loadLedgerFlow(value);
        });
    }

    container.querySelectorAll('[data-ledger-window]').forEach((button) => {
        if (button.dataset.ledgerFlowWired) return;
        button.dataset.ledgerFlowWired = '1';
        button.addEventListener('click', () => {
            const next = button.dataset.ledgerWindow;
            if (!WINDOW_OPTIONS.some((item) => item.key === next)) return;
            activeWindow = next;
            writeStorage(WINDOW_KEY, activeWindow);
            if (activeTarget) loadLedgerFlow(activeTarget);
            else renderLedgerFlow(null);
        });
    });

    const threshold = container.querySelector('#ledger-flow-threshold');
    if (threshold && !threshold.dataset.ledgerFlowWired) {
        threshold.dataset.ledgerFlowWired = '1';
        threshold.addEventListener('change', () => {
            const next = Number(threshold.value);
            thresholdIndex = Number.isFinite(next) ? Math.max(0, Math.min(THRESHOLDS.length - 1, next)) : 0;
            writeStorage(THRESHOLD_KEY, String(thresholdIndex));
            if (activeData) renderLedgerFlow(activeData, { quiet: true });
            window.clearTimeout(thresholdReloadTimer);
            thresholdReloadTimer = window.setTimeout(() => {
                thresholdReloadTimer = null;
                const overlay = document.getElementById('ledger-flow-modal');
                if (overlay?.classList.contains('active') && activeTarget) loadLedgerFlow(activeTarget);
            }, 120);
        });
    }

    const counterpartyInput = container.querySelector('#ledger-flow-counterparty-query');
    if (counterpartyInput && !counterpartyInput.dataset.ledgerFlowWired) {
        counterpartyInput.dataset.ledgerFlowWired = '1';
        counterpartyInput.addEventListener('input', () => {
            counterpartyQuery = counterpartyInput.value.slice(0, 96);
            counterpartyVisibleCount = COUNTERPARTY_FIRST_PAGE;
            updateCounterpartyResults(container);
        });
    }

    const counterpartySelect = container.querySelector('#ledger-flow-counterparty-sort');
    if (counterpartySelect && !counterpartySelect.dataset.ledgerFlowWired) {
        counterpartySelect.dataset.ledgerFlowWired = '1';
        counterpartySelect.addEventListener('change', () => {
            if (!['total', 'received', 'sent', 'count', 'latest'].includes(counterpartySelect.value)) return;
            counterpartySort = counterpartySelect.value;
            counterpartyVisibleCount = COUNTERPARTY_FIRST_PAGE;
            updateCounterpartyResults(container);
        });
    }

    if (!container.dataset.ledgerFlowEdgeWired) {
        container.dataset.ledgerFlowEdgeWired = '1';
        container.addEventListener('click', (event) => {
            const example = event.target.closest('[data-ledger-example]');
            if (example) {
                event.preventDefault();
                loadLedgerFlow(example.dataset.ledgerExample);
                return;
            }
            const showMore = event.target.closest('[data-ledger-counterparty-more]');
            if (showMore) {
                event.preventDefault();
                counterpartyVisibleCount += COUNTERPARTY_PAGE_SIZE;
                updateCounterpartyResults(container);
                return;
            }
            const accountLink = event.target.closest('.ledger-flow-my-tezos-link');
            if (accountLink) {
                if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) closeLedgerFlowChamber();
                return;
            }
        });
    }
}

function setLoadStatus(message = '', tone = '') {
    const body = document.querySelector('#ledger-flow-modal .ledger-flow-body');
    if (!body) return;
    const content = body.closest('.ledger-flow-content') || body;
    quietlyMutate(content, () => {
        const busy = Boolean(message) && tone === 'loading';
        body.setAttribute('aria-busy', busy ? 'true' : 'false');
        body.dataset.ledgerFlowLoading = busy ? 'true' : 'false';
        const status = body.querySelector('#ledger-flow-load-status');
        if (status) {
            status.textContent = message;
            status.dataset.tone = tone;
        }
    });
}

function renderLoading(label = 'Opening Ledger Flow...', requestedTarget = '') {
    const body = document.querySelector('#ledger-flow-modal .ledger-flow-body');
    if (!body) return;
    // The controls stay usable while the account's finished layout is framed below them.
    if (!activeData && requestedTarget) renderPendingAccount(body, requestedTarget);
    else if (!body.querySelector('#ledger-flow-search-form')) renderEmptyState(body, requestedTarget);
    quietlyMutate(body.closest('.ledger-flow-content') || body, () => {
        const input = body.querySelector('#ledger-flow-input');
        if (input && requestedTarget && input.value !== requestedTarget) input.value = requestedTarget;
        body.querySelectorAll('[data-ledger-window]').forEach((button) => {
            const active = button.dataset.ledgerWindow === activeWindow;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    });
    setLoadStatus(label, 'loading');
}

function renderError(message, detail = '') {
    const body = document.querySelector('#ledger-flow-modal .ledger-flow-body');
    if (!body) return;
    if (!body.querySelector('#ledger-flow-search-form') || body.querySelector('[data-chamber-frame]')) {
        renderEmptyState(body, body.querySelector('#ledger-flow-input')?.value || '');
    }
    setLoadStatus(`${message}${detail ? ` — ${detail}` : ''}`, 'error');
    const empty = body.querySelector('.ledger-flow-empty-panel');
    if (empty) quietlySyncHtml(empty, `<strong>${escapeHtml(message)}</strong><span>${escapeHtml(detail || 'Try another account or retry this read.')}</span>`);
}

function abortActiveLoad(reason = 'superseded') {
    if (!activeLoad) return;
    window.clearTimeout(activeLoad.timeoutId);
    activeLoad.abortReason = reason;
    activeLoad.controller.abort();
    activeLoad = null;
}

function accountAlias(value) {
    return {
        address: value?.address || '',
        alias: value?.alias || ''
    };
}

function buildOriginEvent(origination) {
    const counterparty = accountAlias(origination?.sender);
    if (!counterparty.address) return null;
    return {
        kind: 'origination',
        id: origination?.id || null,
        timestamp: origination?.timestamp || '',
        amountMutez: Math.max(0, Number(origination?.contractBalance || 0)),
        counterparty
    };
}

function buildFirstInboundEvent(transaction) {
    const counterparty = accountAlias(transaction?.sender);
    if (!counterparty.address) return null;
    return {
        kind: 'first-inbound',
        id: transaction?.id || null,
        transactionId: transaction?.id || null,
        timestamp: transaction?.timestamp || '',
        amountMutez: Math.max(0, Number(transaction?.amount || 0)),
        counterparty
    };
}

async function loadLedgerFlow(rawTarget, { isCurrent } = {}) {
    const background = Boolean(isCurrent);
    if (background && (!isCurrent() || activeLoad || thresholdReloadTimer || !rawTarget)) return;
    if (background && activeData && (activeData.coverage.windowKey !== activeWindow
        || activeData.coverage.thresholdMutez !== THRESHOLDS[thresholdIndex].mutez)) return;
    const body = document.querySelector('#ledger-flow-modal .ledger-flow-body');
    if (!body) return;
    const target = String(rawTarget || '').trim();
    if (!background) retryTarget = '';
    abortActiveLoad('superseded');
    if (!target) {
        activeTarget = '';
        activeLabel = '';
        activeData = null;
        renderLedgerFlow(null);
        return;
    }

    const seq = ++renderSeq;
    const previous = {
        target: activeTarget,
        label: activeLabel,
        data: activeData,
        window: activeData?.coverage?.windowKey || activeWindow,
        thresholdIndex: (() => {
            const value = Number(activeData?.coverage?.thresholdMutez);
            const index = THRESHOLDS.findIndex((item) => item.mutez === value);
            return index >= 0 ? index : thresholdIndex;
        })()
    };
    const requestedWindow = activeWindow;
    const thresholdMutez = THRESHOLDS[thresholdIndex]?.mutez || 0;
    const controller = new AbortController();
    const load = {
        seq,
        controller,
        timeoutId: 0,
        timedOut: false,
        abortReason: ''
    };
    load.timeoutId = window.setTimeout(() => {
        load.timedOut = true;
        load.abortReason = 'timeout';
        controller.abort();
    }, LOAD_TIMEOUT_MS);
    activeLoad = load;
    if (!background) renderLoading('Mapping account transfers...', target);
    const current = () => seq === renderSeq && (!background || (isCurrent()
        && requestedWindow === activeWindow && thresholdMutez === THRESHOLDS[thresholdIndex].mutez));

    try {
        const resolved = await resolveLedgerTarget(target, controller.signal);
        if (!current()) return;
        controller.signal.throwIfAborted();
        // Do not silently remap the reader to a new wallet after a name changes.
        if (background && previous.target && resolved.address !== previous.target) throw new Error('Domain resolution changed');
        if (!resolved.address) {
            throw new Error('Account not found. Use a valid tz1/tz2/tz3/tz4 wallet, KT1 contract, or resolvable .tez name.');
        }

        const until = new Date().toISOString();
        const boundary = {
            since: windowTimestamp(requestedWindow, until),
            until
        };
        const [account, totalRows, firstInboundRaw, originationRaw] = await Promise.all([
            fetchAccount(resolved.address, controller.signal),
            fetchTransferCount(resolved.address, boundary, thresholdMutez, controller.signal),
            background && previous.data?.firstInboundEvent ? null : fetchFirstInbound(resolved.address, controller.signal),
            resolved.address.startsWith('KT1') && !(background && previous.data?.accountOrigin)
                ? fetchOrigination(resolved.address, controller.signal)
                : Promise.resolve(null)
        ]);
        if (!current()) return;
        controller.signal.throwIfAborted();
        if (background && !account && previous.data?.account) throw new Error('Account refresh delayed');
        const coverage = {
            mode: totalRows > EXACT_ROW_LIMIT ? 'sample' : 'exact',
            totalRows,
            fetchedRows: 0,
            windowKey: requestedWindow,
            since: boundary.since,
            until: boundary.until,
            thresholdMutez
        };
        const transactions = await fetchTransfers(
            resolved.address,
            boundary,
            thresholdMutez,
            coverage,
            controller.signal
        );
        if (!current()) return;
        controller.signal.throwIfAborted();
        coverage.fetchedRows = transactions.length;
        const accountOrigin = (background && previous.data?.accountOrigin) || buildOriginEvent(originationRaw);
        const firstInboundEvent = (background && previous.data?.firstInboundEvent) || buildFirstInboundEvent(firstInboundRaw);
        const firstValueEvent = accountOrigin?.amountMutez > 0 ? accountOrigin : firstInboundEvent;
        if (resolved.address !== previous.target) {
            counterpartyQuery = '';
            counterpartySort = 'total';
            counterpartyVisibleCount = COUNTERPARTY_FIRST_PAGE;
        }
        retryTarget = '';
        activeTarget = resolved.address;
        activeLabel = resolved.label || resolved.address;
        activeData = {
            address: resolved.address,
            label: resolved.label,
            resolution: resolved.resolution,
            account,
            transactions,
            accountOrigin,
            firstInboundEvent,
            firstValueEvent,
            coverage,
            updatedAt: new Date().toISOString()
        };
        if (!background) {
            writeStorage(LAST_TARGET_KEY, resolved.address);
            updateLedgerFlowEntry(whaleArtifactState || peekWhaleWatchArtifactState());
        }
        renderLedgerFlow(activeData, { quiet: true });
        if (!background) setLoadStatus('');
    } catch (error) {
        const abortedByNewLoad = error?.name === 'AbortError' && load.abortReason === 'superseded';
        const abortedByClose = error?.name === 'AbortError' && load.abortReason === 'closed';
        if (!current() || abortedByNewLoad || abortedByClose) return;
        if (background) {
            markRoomDelayed(body);
            return;
        }
        console.warn('Ledger Flow failed', error);
        activeTarget = previous.target;
        activeLabel = previous.label;
        activeData = previous.data;
        activeWindow = previous.window;
        thresholdIndex = previous.thresholdIndex;
        writeStorage(WINDOW_KEY, activeWindow);
        writeStorage(THRESHOLD_KEY, String(thresholdIndex));
        const reason = load.timedOut
            ? 'TzKT took too long.'
            : /^HTTP \d/.test(error?.message || '') ? 'TzKT did not answer.' : error?.message || 'TzKT did not answer.';
        if (activeData) {
            renderLedgerFlow(activeData, { quiet: true });
            setLoadStatus(`Could not load ${target}; still showing the last good reading. ${reason}`, 'error');
        } else {
            if (isTezosAccount(target) || isTezDomainName(target)) retryTarget = target;
            renderError('Ledger Flow data is delayed', `${reason} Try again in a moment.`);
        }
    } finally {
        window.clearTimeout(load.timeoutId);
        if (activeLoad === load) activeLoad = null;
    }
}

function defaultTarget() {
    return readStorage(LAST_TARGET_KEY)
        || readStorage(STORAGE_KEY)
        || '';
}

async function loadWhaleSeed() {
    if (whaleSeed?.target) return whaleSeed;
    try {
        const artifact = await getWhaleWatchArtifact();
        const operation = artifact?.transfers24h?.largestOperation;
        const sender = String(operation?.sender || '');
        const target = String(operation?.target || '');
        if (String(operation?.status || '').toLowerCase() !== 'applied'
            || !isTezosAccount(sender)
            || !isTezosAccount(target)
            || sender === target
            || !(Number(operation?.amountMutez || 0) > 0)) {
            return null;
        }
        whaleSeed = {
            target: sender,
            alias: String(operation?.senderAlias || ''),
            timestamp: operation?.timestamp || artifact?.generatedAt || '',
            amountMutez: Number(operation.amountMutez)
        };
        return whaleSeed;
    } catch {
        return null;
    }
}

export async function openLedgerFlowChamber(target = '', { isCurrent = () => true } = {}) {
    if (!isCurrent()) return;
    const openGeneration = ++chamberOpenGeneration;
    await ensureLedgerFlowStyles();
    if (!isCurrent()) return;
    let overlay = document.getElementById('ledger-flow-modal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'ledger-flow-modal';
        overlay.className = 'modal-overlay chamber-overlay lb-overlay ledger-flow-overlay';
        overlay.setAttribute('aria-hidden', 'true');
        overlay.innerHTML = `
            <div class="modal-content modal-large chamber-content lb-content ledger-flow-content" role="dialog" aria-modal="true" aria-labelledby="ledger-flow-title" tabindex="-1">
                <button class="modal-close chamber-close" type="button" aria-label="Close Ledger Flow Chamber" style="z-index:3">&times;</button>
                <div class="chamber-body lb-body ledger-flow-body"></div>
            </div>
        `;
        document.body.appendChild(overlay);
        overlay.querySelector('.chamber-close')?.addEventListener('click', closeLedgerFlowChamber);
        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) closeLedgerFlowChamber();
        });
    }

    overlay.classList.add('active');
    activateChamberDialog(overlay, {
        close: closeLedgerFlowChamber,
        dialogSelector: '.ledger-flow-content',
        titleId: 'ledger-flow-title',
        label: 'Ledger Flow Chamber'
    });
    pageScroll.lock();
    const content = overlay.querySelector('.ledger-flow-content');
    if (content) content.scrollTop = 0;

    stopLedgerPolling?.();
    stopLedgerPolling = startChamberPolling({
        intervalMs: LEDGER_REFRESH_MS,
        isOpen: () => overlay.classList.contains('active'),
        refresh: ({ isCurrent }) => loadLedgerFlow(activeLabel || activeTarget || retryTarget, { isCurrent })
    });
    const explicitTarget = String(target || '').trim();
    let nextTarget = explicitTarget || defaultTarget();
    initialSelection = explicitTarget ? null : {
        target: nextTarget,
        reason: readStorage(LAST_TARGET_KEY) ? 'The last account you looked at.' : 'Your saved account.'
    };
    if (!nextTarget) {
        const body = overlay.querySelector('.ledger-flow-body');
        if (!body.querySelector('#ledger-flow-search-form')) renderPendingAccount(body);
        const seed = await loadWhaleSeed();
        if (openGeneration !== chamberOpenGeneration || !overlay.classList.contains('active')) return;
        nextTarget = seed?.target || '';
        initialSelection = { target: nextTarget, reason: EXAMPLE_REASON };
    }
    if (nextTarget) {
        await loadLedgerFlow(nextTarget);
    } else {
        renderLedgerFlow(null);
    }
}

export function closeLedgerFlowChamber() {
    const overlay = document.getElementById('ledger-flow-modal');
    if (!requestChamberClose(overlay)) return;
    chamberOpenGeneration += 1;
    stopLedgerPolling?.();
    stopLedgerPolling = null;
    retryTarget = '';
    window.clearTimeout(thresholdReloadTimer);
    thresholdReloadTimer = null;
    abortActiveLoad('closed');
    renderSeq += 1;
    if (overlay) {
        overlay.classList.remove('active');
        deactivateChamberDialog(overlay);
    }
    pageScroll.unlock();
}

function miniMapSvg() {
    return `
        <svg class="ledger-flow-entry-svg" viewBox="0 0 360 118" aria-hidden="true">
            <path class="ledger-flow-entry-line received" d="M26 30 C105 14, 116 55, 178 56"></path>
            <path class="ledger-flow-entry-line sent" d="M180 62 C238 54, 260 92, 332 82"></path>
            <path class="ledger-flow-entry-line first" d="M52 92 C112 82, 128 66, 178 64"></path>
            <circle class="ledger-flow-entry-node" cx="180" cy="60" r="18"></circle>
            <circle class="ledger-flow-entry-dot received" cx="26" cy="30" r="7"></circle>
            <circle class="ledger-flow-entry-dot sent" cx="332" cy="82" r="7"></circle>
            <circle class="ledger-flow-entry-dot first" cx="52" cy="92" r="7"></circle>
        </svg>
    `;
}

function storedEntryResume() {
    const lastTarget = readStorage(LAST_TARGET_KEY);
    if (isTezosAccount(lastTarget)) {
        return { address: lastTarget, source: 'ledger-flow-last-target' };
    }
    const myTezos = readStorage(STORAGE_KEY);
    if (isTezosAccount(myTezos)) {
        return { address: myTezos, source: 'my-tezos' };
    }
    return { address: '', source: '' };
}

function entryFreshnessLabel(state, projection) {
    const schedule = state?.scheduleLabel || '6h schedule';
    if (projection?.source?.generatedAt) {
        const source = state?.phase === 'last-good' || state?.refreshFailed
            ? 'Last good'
            : 'Archive generated';
        const failure = state?.refreshFailed ? ' · refresh failed' : '';
        return `${formatFreshnessStamp(projection.source.generatedAt, { source })}${failure} · ${schedule}`;
    }
    if (state?.phase === 'unavailable') return `Archive unavailable · refresh failed · ${schedule}`;
    return `Awaiting shared archive · ${schedule}`;
}

function entryEntityMarkup(entity) {
    const alias = String(entity?.alias || '').trim();
    const label = alias || shortAddress(entity?.address);
    const detail = alias ? shortAddress(entity?.address) : 'Unaliased address';
    return `
        <span class="ledger-flow-entry-path-node" title="${escapeHtml(entity?.address || '')}">
            <strong>${escapeHtml(label)}</strong>
            <small>${escapeHtml(detail)}</small>
        </span>
    `;
}

// The shared archive is one request; until it answers every slot is on its way.
const entryWaiting = (projection, state) => !projection?.metrics && state?.phase !== 'unavailable';

function entryHeroMarkup(projection, waiting) {
    const hero = projection?.hero;
    if (!hero && waiting) {
        const node = `<span class="ledger-flow-entry-path-node"><strong>${pendingText('tz1abc…defg')}</strong><small>${pendingText('Unaliased address')}</small></span>`;
        return `
            <div class="ledger-flow-entry-hero" aria-busy="true">
                <span class="ledger-flow-entry-kicker">Largest loaded 24h move</span>
                <span class="ledger-flow-entry-path">${node}<span class="ledger-flow-entry-path-edge"><i aria-hidden="true"></i><strong>${pendingText('000.0K XTZ')}</strong><small>${pendingText('0h ago')}</small></span>${node}</span>
                <small class="ledger-flow-entry-path-caption">${pendingText('tz1abc…defg → tz1abc…defg · open the sender map')}</small>
            </div>
        `;
    }
    if (!hero) {
        return `
            <div class="ledger-flow-entry-hero is-fallback" aria-label="Ledger Flow archive preview awaiting shared data">
                <span class="ledger-flow-entry-kicker">Latest loaded 24h archive</span>
                ${miniMapSvg()}
                <strong>Waiting for Whale Watch receipts</strong>
            </div>
        `;
    }
    const senderLabel = hero.sender.alias || shortAddress(hero.sender.address);
    const targetLabel = hero.target.alias || shortAddress(hero.target.address);
    return `
        <a class="ledger-flow-entry-hero" href="#ledger-flow=${encodeURIComponent(hero.sender.address)}" aria-label="Map ${escapeHtml(senderLabel)}, sender of the largest move in the latest loaded 24-hour Whale Watch archive">
            <span class="ledger-flow-entry-kicker">Largest loaded 24h move</span>
            <span class="ledger-flow-entry-path">
                ${entryEntityMarkup(hero.sender)}
                <span class="ledger-flow-entry-path-edge">
                    <i aria-hidden="true"></i>
                    <strong>${escapeHtml(formatCompactXTZ(hero.amountMutez))}</strong>
                    <small>${escapeHtml(formatAge(hero.timestamp))}</small>
                </span>
                ${entryEntityMarkup(hero.target)}
            </span>
            <small class="ledger-flow-entry-path-caption">${escapeHtml(senderLabel)} → ${escapeHtml(targetLabel)} · open the sender map</small>
        </a>
    `;
}

function entryResumeMarkup(projection) {
    const resume = projection?.resume;
    if (!resume) return '';
    const label = resume.alias || shortAddress(resume.address);
    const kicker = resume.source === 'my-tezos' ? 'Map your account' : 'Resume last map';
    return `
        <a class="ledger-flow-entry-resume" data-share-exclude href="#ledger-flow=${encodeURIComponent(resume.address)}">
            <span>${escapeHtml(kicker)}</span>
            <strong>${escapeHtml(label)}</strong>
            <small>${escapeHtml(shortAddress(resume.address))}</small>
        </a>
    `;
}

function entryStoryMarkup(projection, waiting) {
    const stories = projection?.stories?.slice(0, 2) || [];
    if (!stories.length && waiting) {
        return `<div class="ledger-flow-entry-stories" aria-busy="true">${`<div><span>Explore loaded path</span><strong>${pendingText('tz1abc…defg')}</strong><small>${pendingText('000.0K XTZ · 0h ago')}</small></div>`.repeat(2)}</div>`;
    }
    if (!stories.length) return '';
    return `
        <div class="ledger-flow-entry-stories" aria-label="Loaded Whale Watch paths to explore">
            ${stories.map((story) => {
                const label = story.alias || shortAddress(story.address);
                return `
                    <a href="#ledger-flow=${encodeURIComponent(story.address)}">
                        <span>Explore loaded path</span>
                        <strong>${escapeHtml(label)}</strong>
                        <small>${escapeHtml(formatCompactXTZ(story.amountMutez))} · ${escapeHtml(formatAge(story.timestamp))}</small>
                    </a>
                `;
            }).join('')}
        </div>
    `;
}

function entryMetricsMarkup(projection, waiting) {
    const metrics = projection?.metrics;
    const values = metrics ? [
        ['24h moves', groupDigits(metrics.operationCount), `≥${groupDigits(metrics.minimumXtz)} XTZ`],
        ['Senders', groupDigits(metrics.uniqueSenders), 'distinct addresses'],
        ['Recipients', groupDigits(metrics.uniqueTargets), 'distinct addresses'],
        ['Gross observed', formatCompactXTZ(metrics.grossObservedMutez), 'not economic volume']
    ] : [
        ['24h moves', '—', 'awaiting archive'],
        ['Senders', '—', 'awaiting archive'],
        ['Recipients', '—', 'awaiting archive'],
        ['Gross observed', '—', 'awaiting archive']
    ];
    return `
        <div class="chamber-entry-metrics ledger-flow-entry-metrics"${metrics ? ` title="${escapeHtml(metrics.semantics)}"` : ''}>
            ${values.map(([label, value, detail], index) => `
                <div class="chamber-entry-metric" data-ledger-flow-metric="${index}">
                    <span>${escapeHtml(label)}</span>
                    <strong>${waiting ? pendingText('00,000') : escapeHtml(value)}</strong>
                    <small>${waiting ? pendingText('distinct addresses') : escapeHtml(detail)}</small>
                </div>
            `).join('')}
        </div>
    `;
}

function ledgerFlowEntryLiveMarkup(projection, state) {
    const waiting = entryWaiting(projection, state);
    const archiveState = projection?.metrics
        ? state?.refreshFailed ? 'Last-good archive retained' : 'Complete generated archive'
        : state?.phase === 'unavailable' ? 'Shared archive unavailable' : 'Awaiting shared archive';
    return `
        <div class="ledger-flow-entry-deck">
            <div class="ledger-flow-entry-copy">
                <div class="chamber-entry-icon">Follow the tez</div>
                <p class="stat-description">Bounded account paths, complete counterparty discovery, and receipt-backed first-value context.</p>
                <span class="ledger-flow-entry-state">${waiting ? pendingText('Reading the shared archive') : escapeHtml(archiveState)}</span>
            </div>
            ${entryHeroMarkup(projection, waiting)}
            <div class="ledger-flow-entry-actions${projection?.resume ? '' : ' is-resume-empty'}">
                ${entryResumeMarkup(projection)}
                ${entryStoryMarkup(projection, waiting)}
            </div>
        </div>
        ${entryMetricsMarkup(projection, waiting)}
    `;
}

function openLedgerFlowEntryHero() {
    return openLedgerFlowChamber(ledgerEntryProjection?.hero?.sender?.address || '');
}

function updateLedgerFlowEntry(state = peekWhaleWatchArtifactState()) {
    whaleArtifactState = state;
    if (document.visibilityState !== 'visible') return;
    const resume = storedEntryResume();
    const projection = buildLedgerFlowEntryProjection(state?.artifact, {
        resumeAddress: resume.address,
        resumeSource: resume.source,
        isValidAddress: isTezosAccount
    });
    ledgerEntryProjection = projection;
    whaleSeed = projection.hero
        ? {
            target: projection.hero.sender.address,
            alias: projection.hero.sender.alias,
            timestamp: projection.hero.timestamp,
            amountMutez: projection.hero.amountMutez
        }
        : null;
    const card = document.getElementById('ledger-flow-entry-card');
    const live = card?.querySelector('#ledger-flow-entry-live');
    if (!card || !live) return;
    quietlyMutate(card, () => {
        quietlySyncHtml(live, ledgerFlowEntryLiveMarkup(projection, state));
    });
    card.dataset.updatedLabel = entryFreshnessLabel(state, projection);
    card.dataset.shareValue = projection.metrics
        ? `${groupDigits(projection.metrics.operationCount)} moves ≥${groupDigits(projection.metrics.minimumXtz)} XTZ · loaded 24h`
        : 'Account transfer map';
    card.classList.toggle('chamber-data-stale', Boolean(state?.refreshFailed) || !projection.metrics);
    window.syncChamberEntryFooters?.(card);
}

function ensureLedgerFlowEntryCard() {
    const grid = document.getElementById('chambers-grid');
    if (!grid) return null;
    let card = document.getElementById('ledger-flow-entry-card');
    if (!card) {
        card = document.createElement('div');
        card.id = 'ledger-flow-entry-card';
        card.className = 'stat-card chamber-entry-card chamber-entry-wide ledger-flow-entry-card chamber-entry-adoption';
        card.dataset.updatedLabel = 'Awaiting shared archive · 6h schedule';
        card.dataset.shareValue = 'Account transfer map';
        card.innerHTML = `
            <button class="card-copy-link" type="button" data-copy-hash="#ledger-flow" aria-label="Copy Ledger Flow direct link" title="Copy Ledger Flow link">🔗</button>
            <div class="card-inner">
                <div class="card-front ledger-flow-entry-front">
                    <h2 class="stat-label" id="ledger-flow-entry-title">Ledger Flow</h2>
                    <div class="ledger-flow-entry-live" id="ledger-flow-entry-live">
                        ${ledgerFlowEntryLiveMarkup(null, { phase: 'idle' })}
                    </div>
                </div>
                <div class="card-back" aria-hidden="true">
                    <h2 class="stat-label">Ledger Flow</h2>
                    <div class="stat-value">Graph</div>
                    <p class="stat-description">Received paths are blue, sent paths are pink, and all-time first-value context is gold. Line weight follows observed tez.</p>
                </div>
            </div>
        `;
        grid.appendChild(card);
    }

    wireChamberLauncher(card, {
        open: openLedgerFlowEntryHero,
        label: 'Open Ledger Flow Chamber',
        titleSelector: '#ledger-flow-entry-title, .stat-label'
    });
    card.dataset.ledgerFlowWired = '1';

    return card;
}

function bindLedgerFlowEntryResumeUpdates() {
    if (entryResumeListenersReady) return;
    entryResumeListenersReady = true;
    const refresh = () => updateLedgerFlowEntry(
        whaleArtifactState || peekWhaleWatchArtifactState()
    );
    window.addEventListener('my-baker-updated', refresh);
    window.addEventListener('storage', (event) => {
        if (event.key !== null && ![STORAGE_KEY, LAST_TARGET_KEY].includes(event.key)) return;
        refresh();
    });
}

export function initLedgerFlowChamber() {
    ensureLedgerFlowStyles().catch((error) => console.warn('Ledger Flow styles unavailable', error));
    window.openLedgerFlowChamber = openLedgerFlowChamber;
    ensureLedgerFlowEntryCard();
    bindLedgerFlowEntryResumeUpdates();
    if (!whaleArtifactUnsubscribe) {
        whaleArtifactUnsubscribe = subscribeWhaleWatchArtifact((state) => {
            updateLedgerFlowEntry(state);
        });
    } else {
        updateLedgerFlowEntry(peekWhaleWatchArtifactState());
    }
    if (document.visibilityState === 'visible') {
        getWhaleWatchArtifact().catch(() => {
            // The shared store publishes its unavailable/last-good state to the
            // subscriber, which keeps the launcher honest without a fallback fetch.
        });
    }
}

export { getWhaleWatchArtifact as refreshChamberPreview };

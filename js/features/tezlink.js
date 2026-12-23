import { settlePendingText } from '../ui/text-loading.js';
import { paintChamberFrame } from '../ui/chamber-frame.js';
import framePlan from '../ui/chamber-plans/tezosx.mjs';
import { renderChamberVerdict } from '../ui/chamber-reading.js';
import { startChamberPolling } from '../core/chamber-polling.js';
import { requestChamberClose } from '../ui/chamber-accessibility.js';
/**
 * Tezos X Chamber
 * Atomic L2 rollup surface backed by current mainnet L2 data sources.
 */

import { ETHERLINK_ROLLUP_ADDRESS } from '../core/block-story.mjs';
import { API_URLS } from '../core/config.js';
import { escapeHtml, formatFreshnessStamp, setDataFreshnessState } from '../core/utils.js';
import { fetchWithRetry } from '../core/api.js';
import { quietlySyncHtml } from '../core/quiet-refresh.js';
import { activateChamberDialog, deactivateChamberDialog, wireChamberLauncher } from '../ui/chamber-accessibility.js';

const DEFILLAMA = API_URLS.defillama;
const EXPLORER = API_URLS.tezlinkExplorer;
const RPC = API_URLS.tezlinkRpc;
const TZKT = API_URLS.tzkt;
const ENTRY_REFRESH_MS = 60 * 1000;
const CHAMBER_REFRESH_MS = 15_000;
const CONTEXT_REFRESH_MS = 15 * 60_000;
const CHAIN_NAME = 'Etherlink';

let cachedData = null;
let dataInFlight = null;
let entryTimer = null;
let chamberTimer = null;
let chamberRead = 0;

function getChamberRefreshMs() {
    const override = Number(window.__TEZLINK_CHAMBER_REFRESH_MS__);
    return Number.isFinite(override) && override >= 1000 ? override : CHAMBER_REFRESH_MS;
}
let savedBodyOverflow = null;
let savedHtmlOverflow = null;

async function fetchJson(url, options = {}) {
    return fetchWithRetry(url, { cache: 'no-store', memoryCache: false, ...options }, 2);
}

async function rpcCall(method, params = []) {
    const response = await fetch(RPC, {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    });
    if (!response.ok) throw new Error(`RPC HTTP ${response.status}`);
    const payload = await response.json();
    if (payload.error) throw new Error(payload.error.message || 'RPC error');
    return payload.result;
}

function toNumber(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

function hexToNumber(value) {
    if (typeof value !== 'string' || !/^0x[0-9a-f]+$/i.test(value)) return null;
    const parsed = Number.parseInt(value, 16);
    return Number.isFinite(parsed) ? parsed : null;
}

function compactNumber(value, options = {}) {
    const number = toNumber(value);
    if (number === null) return '--';
    return Intl.NumberFormat('en-US', {
        notation: 'compact',
        maximumFractionDigits: options.maximumFractionDigits ?? (Math.abs(number) >= 1000 ? 1 : 2)
    }).format(number);
}

function dispatchHotSignal(detail) {
    if (typeof window === 'undefined' || typeof window.CustomEvent !== 'function') return;
    window.dispatchEvent(new CustomEvent('hot-signal', { detail }));
}

function dispatchTezlinkHotSignals(data) {
    if (!data) return;
    const transactionsToday = toNumber(data.transactionsToday);
    if (transactionsToday !== null && transactionsToday > 0) {
        dispatchHotSignal({
            id: 'etherlink-throughput',
            category: 'etherlink',
            kind: 'state',
            visual: 'etherlink',
            spectacle: transactionsToday >= 100_000 ? 'headliner' : 'curious',
            score: 84,
            title: 'Tezos X throughput',
            detail: 'L2 transactions today',
            text: `Tezos X processed ${compactNumber(transactionsToday)} L2 transactions today.`,
            route: '/tezosx/',
            ttlMs: ENTRY_REFRESH_MS * 2
        });
    }

    const tvlShare = toNumber(data.tvlShare);
    if (tvlShare !== null && tvlShare > 0) {
        dispatchHotSignal({
            id: 'etherlink-tvl-share',
            category: 'etherlink',
            kind: 'state',
            visual: 'etherlink',
            spectacle: 'curious',
            score: 72,
            title: 'Tezos X TVL share',
            detail: 'L1 + L2 TVL',
            text: `Tezos X holds ${tvlShare.toFixed(1)}% of combined L1+L2 TVL.`,
            route: '/tezosx/',
            ttlMs: ENTRY_REFRESH_MS * 2
        });
    }
}

function formatUsd(value) {
    const number = toNumber(value);
    if (number === null) return '--';
    if (number >= 1_000_000_000) return `$${(number / 1_000_000_000).toFixed(2)}B`;
    if (number >= 1_000_000) return `$${(number / 1_000_000).toFixed(1)}M`;
    if (number >= 1_000) return `$${(number / 1_000).toFixed(1)}K`;
    return `$${number.toFixed(0)}`;
}

function formatGas(value) {
    const number = toNumber(value);
    if (number === null) return '--';
    return `${number.toFixed(number < 10 ? 2 : 1)} gwei`;
}

function formatMs(value) {
    const number = toNumber(value);
    if (number === null) return '--';
    if (number < 1000) return `${Math.round(number)}ms`;
    return `${(number / 1000).toFixed(2)}s`;
}

function shortHash(hash) {
    if (!hash || typeof hash !== 'string') return '0x...';
    return `${hash.slice(0, 7)}...${hash.slice(-5)}`;
}

function formatAge(timestamp) {
    if (!timestamp) return '--';
    const ms = new Date(timestamp).getTime();
    if (!Number.isFinite(ms)) return '--';
    const diff = Date.now() - ms;
    if (diff < 0) return 'now';
    const seconds = Math.floor(diff / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.floor(hours / 24)}d`;
}

function displayAddress(address) {
    if (!address?.hash) return 'Contract';
    return address.name || address.ens_domain_name || shortHash(address.hash);
}

function friendlyMethod(method) {
    const raw = String(method || '').trim();
    const lower = raw.toLowerCase();
    const known = {
        '0xae7e8d81': 'oracle update',
        updatepricefeedsifnecessary: 'oracle update',
        updatepricefeeds: 'oracle update',
        transfer: 'transfer',
        approve: 'approve',
        swap: 'swap'
    };
    if (known[lower]) return known[lower];
    if (/^0x[a-f0-9]{8}$/i.test(raw)) return 'contract call';
    return raw.replace(/_/g, ' ') || 'transaction';
}

function collapseTxRows(txs, limit = 8) {
    const rows = [];
    for (const tx of txs || []) {
        const method = friendlyMethod(tx.method);
        const previous = rows[rows.length - 1];
        if (previous && previous.method === method && previous.to === tx.to) {
            previous.count += 1;
            previous.hashes.push(tx.hash);
            continue;
        }
        rows.push({ ...tx, method, count: 1, hashes: [tx.hash] });
        if (rows.length >= limit) break;
    }
    return rows;
}

function txMethodLabel(tx) {
    return tx.count > 1 ? `${tx.method} x${tx.count}` : tx.method;
}

function normalizeTx(tx) {
    const feeValue = toNumber(tx?.fee?.value) ?? toNumber(tx?.transaction_burnt_fee);
    const feeMutezLike = feeValue === null ? null : feeValue / 1e18;
    return {
        hash: tx?.hash || '',
        method: tx?.method || tx?.decoded_input?.method_call?.split('(')?.[0] || tx?.transaction_types?.[0] || 'tx',
        timestamp: tx?.timestamp || null,
        blockNumber: toNumber(tx?.block_number),
        fee: feeMutezLike,
        status: tx?.status || tx?.result || 'ok',
        to: displayAddress(tx?.to),
        from: displayAddress(tx?.from)
    };
}

function normalizeProtocols(protocols) {
    if (!Array.isArray(protocols)) return [];
    return protocols
        .map((protocol) => ({
            name: protocol.name || 'Protocol',
            category: protocol.category || 'DeFi',
            tvl: toNumber(protocol.chainTvls?.[CHAIN_NAME]) ?? 0,
            url: protocol.url || (protocol.slug ? `https://defillama.com/protocol/${protocol.slug}` : 'https://defillama.com/chain/Etherlink')
        }))
        .filter((protocol) => protocol.tvl > 0)
        .sort((a, b) => b.tvl - a.tvl)
        .slice(0, 8);
}

function normalizeChainTvls(chains) {
    const rows = Array.isArray(chains) ? chains : [];
    const l2 = rows.find((chain) => chain.name === CHAIN_NAME);
    const l1 = rows.find((chain) => chain.name === 'Tezos');
    return {
        l2Tvl: toNumber(l2?.tvl),
        l1Tvl: toNumber(l1?.tvl)
    };
}

function normalizeStats(stats, txPayload, rpcResults, chainTvls, protocols) {
    const txs = Array.isArray(txPayload?.items) ? txPayload.items.map(normalizeTx).slice(0, 8) : [];
    const rpcHead = hexToNumber(rpcResults?.head);
    const rpcGasWei = hexToNumber(rpcResults?.gasPrice);
    const explorerGas = toNumber(stats?.gas_prices?.average);
    const rpcGasGwei = rpcGasWei === null ? null : rpcGasWei / 1e9;
    const averageBlockTime = toNumber(stats?.average_block_time);

    return {
        updatedAt: Date.now(),
        tvl: chainTvls.l2Tvl ?? toNumber(stats?.tvl),
        tezosTvl: chainTvls.l1Tvl,
        tvlShare: Number.isFinite(chainTvls.l2Tvl) && Number.isFinite(chainTvls.l1Tvl) && chainTvls.l2Tvl + chainTvls.l1Tvl > 0 ? (chainTvls.l2Tvl / (chainTvls.l2Tvl + chainTvls.l1Tvl)) * 100 : null,
        transactionsToday: toNumber(stats?.transactions_today),
        totalTransactions: toNumber(stats?.total_transactions),
        totalAddresses: toNumber(stats?.total_addresses),
        averageBlockTime,
        gasGwei: explorerGas ?? rpcGasGwei,
        gasUpdatedAt: stats?.gas_price_updated_at || null,
        rpcHead,
        explorerHead: toNumber(stats?.total_blocks),
        protocols,
        txs
    };
}

function normalizeTvlHistory(rows) {
    if (!Array.isArray(rows)) return [];
    return rows
        .map((row) => ({
            date: row.date || row.timestamp || row.time,
            tvl: toNumber(row.tvl ?? row.totalLiquidityUSD ?? row.value)
        }))
        .filter((row) => row.date && row.tvl !== null)
        .slice(-30);
}

function normalizeChartRows(payload, valueKeys = ['value', 'transactions', 'count']) {
    const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.chart_data) ? payload.chart_data : Array.isArray(payload?.items) ? payload.items : [];
    return rows
        .map((row) => {
            const valueKey = valueKeys.find((key) => row[key] !== undefined);
            return {
                date: row.date || row.timestamp || row.day,
                approximate: row.is_approximate === true,
                value: valueKey ? toNumber(row[valueKey]) : null
            };
        })
        .filter((row) => row.date && row.value !== null)
        .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
        .slice(-30);
}

function normalizeTokens(payload) {
    const rows = Array.isArray(payload?.items) ? payload.items : Array.isArray(payload) ? payload : [];
    return rows
        .map((token) => ({
            name: token.name || token.token?.name || 'Token',
            symbol: token.symbol || token.token?.symbol || '',
            holders: toNumber(token.holders_count ?? token.holders ?? token.token?.holders_count),
            address: token.address || token.token?.address || token.token?.address_hash || ''
        }))
        .filter((token) => token.holders !== null)
        .sort((a, b) => b.holders - a.holders)
        .slice(0, 6);
}

function normalizeAnchor(payload) {
    const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.items) ? payload.items : [];
    const anchor = rows.find((row) => row?.address === ETHERLINK_ROLLUP_ADDRESS);
    if (!anchor) return null;
    return {
        address: anchor.address,
        commitment: typeof anchor.lastCommitment === 'string' ? anchor.lastCommitment : null,
        level: toNumber(anchor.lastCommitmentLevel ?? anchor.last_commitment_level),
        inboxLevel: toNumber(anchor.inboxLevel ?? anchor.inbox_level),
        updatedAt: anchor.lastActivityTime || anchor.timestamp || anchor.updatedAt || null
    };
}

function trendDelta(rows, key = 'value') {
    if (!rows || rows.length < 2) return null;
    const first = rows[0]?.[key];
    const last = rows[rows.length - 1]?.[key];
    if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
    return {
        first,
        last,
        observations: rows.length,
        approximate: Boolean(rows[0].approximate || rows.at(-1).approximate),
        absolute: last - first,
        pct: first ? ((last - first) / first) * 100 : null
    };
}

function formatDirectionDelta(delta, fallback = 'tracking') {
    if (!Number.isFinite(delta?.pct)) return fallback;
    return `${delta.approximate ? '≈' : ''}${delta.pct >= 0 ? '+' : ''}${delta.pct.toFixed(1)}%`;
}

function renderTrendMetric(label, delta, fallback) {
    const hasDelta = Number.isFinite(delta?.pct);
    return `
        <div>
            <span>${escapeHtml(label)}</span>
            <strong${hasDelta ? '' : ' class="muted"'}>${escapeHtml(formatDirectionDelta(delta, fallback))}</strong>
        </div>
    `;
}

function activeAccountsUrl(now = Date.now()) {
    const day = (daysAgo) => new Date(now - daysAgo * 86400000).toISOString().slice(0, 10);
    return new URL(`/stats-service/api/v1/lines/activeAccounts?resolution=DAY&from=${day(30)}&to=${day(1)}`, EXPLORER).href;
}

// Keep the visible tape current without re-downloading the global DeFi
// protocol catalog or completed-day charts with every new block.
async function fetchTezlinkData({ force = false } = {}) {
    if (dataInFlight) return dataInFlight;
    if (!force && cachedData && Date.now() - cachedData.statsReadAt < ENTRY_REFRESH_MS) return cachedData;
    dataInFlight = readTezlinkData().finally(() => { dataInFlight = null; });
    return dataInFlight;
}

async function readTezlinkData() {
    const now = Date.now();
    const transactions = fetchJson(`${EXPLORER}/transactions?filter=validated`);
    const head = rpcCall('eth_blockNumber');
    if (cachedData && now - cachedData.statsReadAt < ENTRY_REFRESH_MS) {
        const [latest, payload] = await Promise.all([head, transactions]);
        const rpcHead = hexToNumber(latest);
        if (!Number.isSafeInteger(rpcHead) || !Array.isArray(payload?.items)) throw new Error('Incomplete Tezos X tape');
        cachedData = { ...cachedData, rpcHead, tapeAt: Date.now(), txs: payload.items.slice(0, 8).map(normalizeTx) };
        return cachedData;
    }
    const contextDue = !cachedData || now - cachedData.contextAt >= CONTEXT_REFRESH_MS;
    const [chainsResult, protocolsResult, statsResult, txsResult, headResult, gasResult, tvlHistoryResult, txChartResult, activeAccountsResult, tokensResult, anchorResult] = await Promise.allSettled([
        contextDue && fetchJson(`${DEFILLAMA}/v2/chains`),
        contextDue && fetchJson(`${DEFILLAMA}/protocols`),
        fetchJson(`${EXPLORER}/stats`),
        transactions,
        head,
        rpcCall('eth_gasPrice'),
        contextDue && fetchJson(`${DEFILLAMA}/v2/historicalChainTvl/${CHAIN_NAME}`),
        contextDue && fetchJson(`${EXPLORER}/stats/charts/transactions`),
        contextDue && fetchJson(activeAccountsUrl()),
        contextDue && fetchJson(`${EXPLORER}/tokens?type=ERC-20&sort=holders_count&order=desc`),
        fetchJson(`${TZKT}/smart_rollups?address=${ETHERLINK_ROLLUP_ADDRESS}&limit=1`)
    ]);

    const chains = chainsResult.status === 'fulfilled' ? chainsResult.value : [];
    const protocolsRaw = protocolsResult.status === 'fulfilled' ? protocolsResult.value : [];
    const stats = statsResult.status === 'fulfilled' ? statsResult.value : {};
    const txPayload = txsResult.status === 'fulfilled' ? txsResult.value : {};
    const protocols = contextDue ? normalizeProtocols(protocolsRaw) : cachedData.protocols;
    const chainTvls = contextDue ? normalizeChainTvls(chains) : cachedData.chainTvls;

    const data = normalizeStats(stats, txPayload, {
        head: headResult.status === 'fulfilled' ? headResult.value : null,
        gasPrice: gasResult.status === 'fulfilled' ? gasResult.value : null
    }, chainTvls, protocols);
    data.statsReadAt = now;
    data.tapeAt = data.updatedAt;
    data.chainTvls = chainTvls;
    data.contextAt = contextDue ? now : cachedData.contextAt;
    if (contextDue) {
        data.tvlHistory = tvlHistoryResult.status === 'fulfilled' ? normalizeTvlHistory(tvlHistoryResult.value) : [];
        data.txHistory = txChartResult.status === 'fulfilled' ? normalizeChartRows(txChartResult.value, ['transactions_count', 'transactions', 'value', 'count']) : [];
        data.activeAccountsHistory = activeAccountsResult.status === 'fulfilled' && activeAccountsResult.value?.info?.id === 'activeAccounts'
            ? normalizeChartRows(activeAccountsResult.value.chart, ['value'])
            : [];
        data.tokens = tokensResult.status === 'fulfilled' ? normalizeTokens(tokensResult.value) : [];
    } else {
        for (const key of ['tvlHistory', 'txHistory', 'activeAccountsHistory', 'tokens']) data[key] = cachedData[key];
    }
    data.anchor = anchorResult.status === 'fulfilled' ? normalizeAnchor(anchorResult.value) : null;
    data.gasPrices = stats?.gas_prices || {};

    if (![data.tvl, data.transactionsToday, data.totalTransactions, data.totalAddresses, data.rpcHead].some(Number.isFinite) && !data.txs.length) {
        throw new Error('Tezos X data unavailable');
    }

    if (cachedData) {
        if (!Array.isArray(txPayload?.items) || !Number.isSafeInteger(data.rpcHead)) throw new Error('Incomplete Tezos X tape');
        // A single delayed secondary endpoint cannot empty the rest of the room.
        const missing = value => value == null || (Array.isArray(value) && !value.length);
        const contextual = ['tvl', 'tezosTvl', 'tvlShare', 'protocols', 'tvlHistory', 'txHistory', 'activeAccountsHistory', 'tokens'];
        for (const key of [...contextual, 'transactionsToday', 'totalTransactions', 'totalAddresses', 'averageBlockTime', 'gasGwei', 'anchor']) {
            if (missing(data[key]) && !missing(cachedData[key])) {
                data[key] = cachedData[key];
                data.delayed = true;
                if (contextual.includes(key)) data.contextAt = cachedData.contextAt;
            }
        }
        if (!stats?.gas_prices && Object.keys(cachedData.gasPrices).length) {
            data.gasPrices = cachedData.gasPrices;
            data.gasUpdatedAt = cachedData.gasUpdatedAt;
            data.delayed = true;
        }
    }
    cachedData = data;
    return data;
}

function renderEntryTape(txs) {
    if (!txs?.length) return '<div class="tezlink-tape-empty">Waiting for L2 transactions</div>';
    return collapseTxRows(txs, 3).map((tx) => `
        <div class="tezlink-tape-row">
            <span class="tezlink-tape-method">${escapeHtml(txMethodLabel(tx))}</span>
            <span class="tezlink-tape-target">${escapeHtml(tx.to)}</span>
            <span class="tezlink-tape-age">${escapeHtml(formatAge(tx.timestamp))}</span>
        </div>
    `).join('');
}

function renderEntryMetrics(data) {
    return `
        <div class="tezlink-entry-metric">
            <span>Tx today</span>
            <strong>${compactNumber(data.transactionsToday)}</strong>
        </div>
        <div class="tezlink-entry-metric">
            <span>Gas</span>
            <strong>${formatGas(data.gasGwei)}</strong>
        </div>
        <div class="tezlink-entry-metric">
            <span>Addresses</span>
            <strong>${compactNumber(data.totalAddresses)}</strong>
        </div>
        <div class="tezlink-entry-metric">
            <span>Cadence</span>
            <strong>${formatMs(data.averageBlockTime)}</strong>
        </div>
    `;
}

function renderEntryCard(data) {
    const card = document.getElementById('tezlink-entry-card');
    const value = document.getElementById('tezlink-entry-tvl');
    const description = document.getElementById('tezlink-entry-description');
    const metrics = document.getElementById('tezlink-entry-metrics');
    const tape = document.getElementById('tezlink-entry-tape');
    const mini = document.getElementById('tezlink-entry-mini');

    if (value) value.textContent = formatUsd(data.tvl);
    if (description) {
        const tvlDelta = trendDelta(data.tvlHistory, 'tvl');
        const tvlDirection = Number.isFinite(tvlDelta?.pct) ? `TVL ${formatDirectionDelta(tvlDelta)} / ${tvlDelta.observations}d` : 'TVL tracking';
        description.textContent = `Atomic L2 · ${tvlDirection}`;
    }
    if (metrics) quietlySyncHtml(metrics, renderEntryMetrics(data));
    if (tape) quietlySyncHtml(tape, renderEntryTape(data.txs));
    if (mini) {
        const head = data.rpcHead;
        mini.textContent = head ? `Head ${head.toLocaleString('en-US')} · live L2 feed` : 'RPC head unavailable';
    }
    if (card) {
        const updatedAt = data.updatedAt || Date.now();
        card.dataset.updatedLabel = formatFreshnessStamp(updatedAt, { source: 'Tezos X sources' });
        setDataFreshnessState(card, updatedAt, ENTRY_REFRESH_MS * 2);
    }
}

function renderEntryError() {
    settlePendingText(document.getElementById('tezlink-entry-card'));
    const value = document.getElementById('tezlink-entry-tvl');
    const description = document.getElementById('tezlink-entry-description');
    const mini = document.getElementById('tezlink-entry-mini');
    if (cachedData) {
        if (mini) mini.textContent = `Refresh delayed · last read ${new Date(cachedData.updatedAt).toISOString().slice(11, 19)} UTC`;
        return;
    }
    if (value) value.textContent = '--';
    if (description) description.textContent = 'L2 data unavailable';
    if (mini) mini.textContent = 'Retrying Tezos X sources';
}

function renderProtocolRows(protocols) {
    if (!protocols?.length) return '<div class="lb-empty-inline">No Tezos X protocol TVL rows returned.</div>';
    return protocols.slice(0, 8).map((protocol, index) => `
        <div class="lb-table-row tezlink-protocol-row">
            <span>${index + 1}</span>
            <div class="tezlink-protocol-name">
                <strong>${escapeHtml(protocol.name)}</strong>
                <small>${escapeHtml(protocol.category)}</small>
            </div>
            <span>${formatUsd(protocol.tvl)}</span>
        </div>
    `).join('');
}

function renderTransactionRows(txs) {
    if (!txs?.length) return '<div class="lb-empty-inline">No validated L2 transactions returned.</div>';
    return collapseTxRows(txs, 8).map((tx) => `
        <a class="lb-table-row tezlink-tx-row" href="https://explorer.etherlink.com/tx/${escapeHtml(tx.hash)}" target="_blank" rel="noopener">
            <span>${escapeHtml(txMethodLabel(tx))}</span>
            <span>${escapeHtml(tx.to)}</span>
            <span>${tx.fee === null ? '--' : `${tx.fee.toFixed(6)} XTZ`}</span>
            <span>${escapeHtml(formatAge(tx.timestamp))}</span>
        </a>
    `).join('');
}

function renderPulsePanel(data) {
    return `
        <section class="lb-panel tezlink-panel chamber-anim-fade">
            <div class="lb-panel-title">Atomic Rollup Pulse <span class="lb-live-pill">live</span></div>
            <div class="tezlink-hero-number">${formatUsd(data.tvl)}</div>
            <div class="health-hero-copy">DefiLlama chain TVL for the Tezos X L2 surface, sourced from current mainnet rollup data.</div>
            <div class="lb-metric-grid health-metric-grid">
                <div><span>Tx today</span><strong>${compactNumber(data.transactionsToday)}</strong></div>
                <div><span>Addresses</span><strong>${compactNumber(data.totalAddresses)}</strong></div>
                <div><span>Tezos share</span><strong>${data.tvlShare === null ? '--' : `${data.tvlShare.toFixed(1)}%`}</strong></div>
            </div>
        </section>
    `;
}

function renderThroughputPanel(data) {
    return `
        <section class="lb-panel tezlink-panel chamber-anim-fade" style="animation-delay:60ms">
            <div class="lb-panel-title">Cost + Throughput</div>
            <div class="lb-metric-grid health-metric-grid">
                <div><span>Gas</span><strong>${formatGas(data.gasGwei)}</strong></div>
                <div><span>Block time</span><strong>${formatMs(data.averageBlockTime)}</strong></div>
                <div><span>Total tx</span><strong>${compactNumber(data.totalTransactions)}</strong></div>
                <div><span>RPC head</span><strong>${data.rpcHead?.toLocaleString('en-US') ?? '--'}</strong></div>
            </div>
            <div class="health-timing-note">Head and transfers every 15s · stats, gas and L1 anchor every minute · market and daily charts every 15 min.</div>
        </section>
    `;
}

function renderProtocolPanel(data) {
    return `
        <section class="lb-panel tezlink-panel chamber-anim-fade" style="animation-delay:120ms">
            <div class="lb-panel-title">Protocol TVL</div>
            <div class="lb-table tezlink-protocol-table">
                <div class="lb-table-head"><span>#</span><span>Protocol</span><span>TVL</span></div>
                <div>${renderProtocolRows(data.protocols)}</div>
            </div>
        </section>
    `;
}

function renderTransactionPanel(data) {
    return `
        <section class="lb-panel tezlink-panel tezlink-transaction-panel chamber-anim-fade" style="animation-delay:180ms">
            <div class="lb-panel-title">Live Transaction Tape <span class="lb-live-pill">validated</span></div>
            <div class="lb-table tezlink-tx-table">
                <div class="lb-table-head"><span>Method</span><span>Target</span><span>Fee</span><span>Age</span></div>
                <div id="tezlink-tx-list">${renderTransactionRows(data.txs)}</div>
            </div>
        </section>
    `;
}

function renderMiniSparkline(rows, key = 'value') {
    const values = (rows || []).map((row) => row[key]).filter(Number.isFinite);
    if (values.length < 2) return '<div class="lb-empty-inline">Trend history unavailable.</div>';
    const width = 240;
    const height = 54;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(1, max - min);
    const points = values.map((value, index) => {
        const x = (index / Math.max(1, values.length - 1)) * width;
        const y = height - ((value - min) / span) * height;
        return `${x.toFixed(1)},${Math.max(0, Math.min(height, y)).toFixed(1)}`;
    }).join(' ');
    return `<svg class="tezlink-mini-sparkline" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><polyline points="${points}"/></svg>`;
}

function renderTrendPanel(data) {
    const tvlDelta = trendDelta(data.tvlHistory, 'tvl');
    const txDelta = trendDelta(data.txHistory, 'value');
    const activeDelta = trendDelta(data.activeAccountsHistory, 'value');
    return `
        <section class="lb-panel tezlink-panel tezlink-trend-panel chamber-anim-fade" id="tezlink-trend-panel" style="animation-delay:90ms">
            <div class="lb-panel-title">30d Direction</div>
            <div class="lb-metric-grid health-metric-grid">
                ${renderTrendMetric('TVL', tvlDelta, 'tracking')}
                ${renderTrendMetric('Daily tx', txDelta, 'warming')}
                ${renderTrendMetric('Active accounts', activeDelta, 'unavailable')}
            </div>
            ${renderMiniSparkline(data.tvlHistory, 'tvl')}
            <div class="health-timing-note">Daily readings in each trend · TVL ${data.tvlHistory.length} · transactions ${data.txHistory.length} · active accounts ${data.activeAccountsHistory.length}. Active accounts use completed UTC days from Blockscout.${activeDelta?.approximate ? ' The latest estimate may change.' : ''}</div>
        </section>
    `;
}

function renderAnchorPanel(data) {
    const anchor = data.anchor;
    return `
        <section class="lb-panel tezlink-panel tezlink-anchor-panel chamber-anim-fade" id="tezlink-anchor-panel" style="animation-delay:100ms">
            <div class="lb-panel-title">L1 Anchor</div>
            <div class="lb-metric-grid health-metric-grid">
                <div><span>Rollup</span><strong>${anchor?.address ? escapeHtml(shortHash(anchor.address)) : '--'}</strong></div>
                <div><span>${anchor?.commitment ? 'Last commitment' : 'Commit level'}</span><strong>${anchor?.commitment ? escapeHtml(shortHash(anchor.commitment)) : compactNumber(anchor?.level)}</strong></div>
                <div><span>Inbox level</span><strong>${compactNumber(anchor?.inboxLevel)}</strong></div>
            </div>
            <div class="health-timing-note">${anchor?.updatedAt ? `TzKT rollup activity ${escapeHtml(formatAge(anchor.updatedAt))} ago.` : 'Etherlink rollup activity time unavailable.'}</div>
        </section>
    `;
}

function renderGasOraclePanel(data) {
    const slow = toNumber(data.gasPrices?.slow);
    const avg = toNumber(data.gasPrices?.average) ?? data.gasGwei;
    const fast = toNumber(data.gasPrices?.fast);
    const transferGas = 21000;
    const transferXtz = Number.isFinite(avg) ? (avg * 1e9 * transferGas) / 1e18 : null;
    return `
        <section class="lb-panel tezlink-panel tezlink-gas-panel chamber-anim-fade" id="tezlink-gas-oracle" style="animation-delay:130ms">
            <div class="lb-panel-title">Gas Oracle</div>
            <div class="lb-metric-grid health-metric-grid">
                <div><span>Slow</span><strong>${formatGas(slow)}</strong></div>
                <div><span>Average</span><strong>${formatGas(avg)}</strong></div>
                <div><span>Fast</span><strong>${formatGas(fast)}</strong></div>
            </div>
            <div class="health-timing-note">Estimated fee for a 21,000-gas transfer at the average price: ${transferXtz === null ? '--' : `~${transferXtz.toFixed(8)} XTZ`}.</div>
        </section>
    `;
}

function renderTokensPanel(data) {
    const rows = data.tokens?.length ? data.tokens.map((token) => `
        <div class="lb-table-row">
            <span>${escapeHtml(token.symbol || token.name)}</span>
            <span>${escapeHtml(token.name)}</span>
            <span>${compactNumber(token.holders)}</span>
        </div>
    `).join('') : '<div class="lb-empty-inline">Token holder rows unavailable.</div>';
    return `
        <section class="lb-panel tezlink-panel tezlink-token-panel chamber-anim-fade" id="tezlink-token-panel" style="animation-delay:150ms">
            <div class="lb-panel-title">Top Tokens by Holders</div>
            <div class="lb-table">
                <div class="lb-table-head"><span>Symbol</span><span>Name</span><span>Holders</span></div>
                ${rows}
            </div>
        </section>
    `;
}

function renderTezlinkChamber(data, container, { quiet = false } = {}) {
    const head = data.rpcHead;
    const partial = data.delayed || [head, data.transactionsToday, data.tvl, data.gasGwei].some((value) => !Number.isFinite(value));
    const html = `
        <div class="chamber-header lb-header tezlink-header chamber-anim-fade">
            <div class="lb-system-strip">
                <span class="lb-system-brand">Tezos.Systems</span>
                <span>Tezos X</span>
                <span>Atomic L2 rollup</span>
            </div>
            <div class="chamber-title-row">
                <h2 class="chamber-title" id="tezlink-title">Tezos X Chamber</h2>
                <span class="chamber-badge ${partial ? 'current' : 'live'}">${partial ? 'Partial L2' : 'Live L2'}</span>
                <span class="lb-live-pill lb-refresh-pill" id="tezlink-refresh-state">auto-refresh ${Math.round(getChamberRefreshMs() / 1000)}s${data.delayed ? ' · some readings delayed' : ''}</span>
            </div>
            <div class="chamber-proposal-info">
                <div class="proposal-name">${window.location.pathname === '/tezlink/' ? 'Tezlink now opens Tezos X' : 'Etherlink mainnet'}</div>
                <div class="proposal-hash">${head ? `Head ${head.toLocaleString('en-US')} · ${formatUsd(data.tvl)} TVL · ${compactNumber(data.transactionsToday)} tx today` : 'DefiLlama + Blockscout + JSON-RPC'}</div>
            </div>
        </div>
        ${renderChamberVerdict({ key: 'tezosx', state: partial ? 'partial' : 'observed', sentence: head ? `Latest reported L2 head ${head.toLocaleString('en-US')}${data.tvl === null ? ' · TVL unavailable' : ` · ${formatUsd(data.tvl)} in tracked TVL`}.` : 'An L2 head has not been returned yet.', note: head ? 'Head and transactions refresh first. Gas and L1 update each minute, markets and charts every 15 minutes.' : 'Missing telemetry is not evidence of a stopped chain.', receipts: [['Head', head ? head.toLocaleString('en-US') : 'Unavailable'], ['TVL', formatUsd(data.tvl)]] })}
        <details class="chamber-disclosure" data-chamber-disclosure data-quiet-key="tezosx-guide"><summary>About the L2 execution surface</summary><div class="chamber-disclosure-content"><section class="lb-explainer tezlink-explainer chamber-anim-fade">
            <div class="lb-explainer-main">
                <div class="lb-explainer-kicker">Right now</div>
                <p><strong>Tezos X</strong> tracks the atomic L2 execution surface Tezos users care about: TVL, cost, active transaction flow, and protocol mix.</p>
            </div>
            <div class="lb-explainer-facts" aria-label="Tezos X quick facts">
                <span><strong>TVL</strong> ${formatUsd(data.tvl)}</span>
                <span><strong>Tx today</strong> ${compactNumber(data.transactionsToday)}</span>
                <span><strong>Gas</strong> ${formatGas(data.gasGwei)}</span>
            </div>
        </section></div></details>
        <div class="lb-dashboard-grid tezlink-dashboard-grid">
            ${renderPulsePanel(data)}
            ${renderTrendPanel(data)}
            ${renderAnchorPanel(data)}
            ${renderThroughputPanel(data)}
            ${renderGasOraclePanel(data)}
            ${renderProtocolPanel(data)}
            ${renderTokensPanel(data)}
            ${renderTransactionPanel(data)}
        </div>
        <div class="chamber-footer chamber-anim-fade" style="animation-delay:240ms">
            <a href="https://defillama.com/chain/Etherlink" target="_blank" rel="noopener">DefiLlama TVL →</a>
            <span class="chamber-footer-sep">·</span>
            <a href="https://explorer.etherlink.com/" target="_blank" rel="noopener">Blockscout →</a>
            <span class="chamber-footer-sep">·</span>
            <a class="panel-direct-link" href="/tezosx/" aria-label="Direct link to Tezos X Chamber">Direct: /tezosx/</a>
        </div>
    `;
    if (quiet) quietlySyncHtml(container, html);
    else container.innerHTML = html;
}

function lockPageScroll() {
    if (savedBodyOverflow !== null) return;
    savedBodyOverflow = document.body.style.overflow;
    savedHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
}

function unlockPageScroll() {
    if (savedBodyOverflow === null) return;
    document.body.style.overflow = savedBodyOverflow;
    document.documentElement.style.overflow = savedHtmlOverflow || '';
    savedBodyOverflow = null;
    savedHtmlOverflow = null;
}

function stopChamberRefresh() {
    if (!chamberTimer) return;
    chamberTimer();
    chamberTimer = null;
}

async function refreshTezlinkChamber({ isCurrent = () => Boolean(document.querySelector('#tezlink-modal.active')) } = {}) {
    const body = document.getElementById('tezlink-chamber-body');
    const state = document.getElementById('tezlink-refresh-state');
    if (!body) return;

    // A quick close and reopen may share the same pending network read.
    // Only its newest reader still owns the dialog.
    const read = ++chamberRead;
    const current = () => read === chamberRead && isCurrent() && document.visibilityState === 'visible';
    try {
        const data = await fetchTezlinkData({ force: true });
        if (!current()) return;
        renderEntryCard(data);
        renderTezlinkChamber(data, body, { quiet: body.dataset.rendered === 'true' });
        body.dataset.rendered = 'true';
        body.dataset.lastRead = new Date(data.tapeAt).toISOString().slice(11, 19);
        dispatchTezlinkHotSignals(data);
    } catch (error) {
        if (!current()) return;
        console.warn('Tezlink chamber refresh failed:', error);
        if (state && body.dataset.rendered) state.textContent = `Refresh delayed · last read ${body.dataset.lastRead} UTC`;
        if (!body.dataset.rendered) {
            body.innerHTML = `
                <div class="lb-error">
                    <strong>Tezos X data unavailable.</strong>
                    <button type="button" class="primary-btn" id="tezlink-retry-open">Retry</button>
                </div>
            `;
            body.querySelector('#tezlink-retry-open')?.addEventListener('click', () => refreshTezlinkChamber());
        }
    }
}

export async function openTezlinkChamber({ isCurrent = () => true } = {}) {
    if (!isCurrent()) return;
    stopChamberRefresh();
    let overlay = document.getElementById('tezlink-modal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'tezlink-modal';
        overlay.className = 'modal-overlay chamber-overlay lb-overlay tezlink-overlay';
        overlay.setAttribute('aria-hidden', 'true');
        overlay.innerHTML = `
            <div class="modal-content modal-large chamber-content lb-content tezlink-content" role="dialog" aria-modal="true" aria-labelledby="tezlink-title">
                <button class="modal-close chamber-close" type="button" aria-label="Close Tezos X Chamber">&times;</button>
                <div class="chamber-body lb-body tezlink-body" id="tezlink-chamber-body">
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        paintChamberFrame(overlay.querySelector('.tezlink-body'), framePlan, { label: 'Opening Tezos X Chamber' });
        overlay.querySelector('.modal-close')?.addEventListener('click', closeTezlinkChamber);
        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) closeTezlinkChamber();
        });
    }

    lockPageScroll();
    overlay.classList.add('active');
    activateChamberDialog(overlay, {
        close: closeTezlinkChamber,
        dialogSelector: '.tezlink-content',
        titleId: 'tezlink-title',
        label: 'Tezos X Chamber'
    });
    if (document.visibilityState === 'visible') {
        await refreshTezlinkChamber({ isCurrent: () => isCurrent() && overlay.classList.contains('active') });
    }
    if (!isCurrent() || !overlay.classList.contains('active')) return;

    stopChamberRefresh();
    chamberTimer = startChamberPolling({
        intervalMs: getChamberRefreshMs(),
        isOpen: () => overlay.classList.contains('active'),
        refresh: refreshTezlinkChamber
    });
}

export function closeTezlinkChamber() {
    const overlay = document.getElementById('tezlink-modal');
    if (!requestChamberClose(overlay)) return;
    stopChamberRefresh();
    if (overlay) {
        overlay.classList.remove('active');
        deactivateChamberDialog(overlay);
    }
    unlockPageScroll();
}

async function refreshEntryCard({ force = false } = {}) {
    if (document.visibilityState !== 'visible' || document.querySelector('#tezlink-modal.active')) return;
    try {
        const data = await fetchTezlinkData({ force });
        if (document.visibilityState !== 'visible') return;
        renderEntryCard(data);
        dispatchTezlinkHotSignals(data);
    } catch (error) {
        if (document.visibilityState !== 'visible') return;
        console.warn('Tezlink entry refresh failed:', error);
        renderEntryError();
    }
}

function startEntryRefresh() {
    if (entryTimer) return;
    entryTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') refreshEntryCard();
    }, ENTRY_REFRESH_MS);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) refreshEntryCard({ force: true });
    });
}

export function initTezlinkChamber() {
    if (document.getElementById('tezlink-entry-card')) {
        wireChamberLauncher(document.getElementById('tezlink-entry-card'), {
            open: openTezlinkChamber,
            label: 'Open Tezos X Chamber',
            titleSelector: '#tezlink-entry-title, .stat-label'
        });
        startEntryRefresh();
        refreshEntryCard();
        return;
    }

    const grid = document.getElementById('chambers-grid') || document.getElementById('governance-section')?.querySelector('.stats-grid');
    if (!grid) return;

    const card = document.createElement('div');
    card.id = 'tezlink-entry-card';
    card.className = 'stat-card chamber-entry-card chamber-entry-wide tezlink-entry-card';
    card.innerHTML = `
        <button class="card-copy-link" type="button" data-copy-hash="#tezosx" aria-label="Copy Tezos X direct link" title="Copy Tezos X link">🔗</button>
        <div class="card-inner">
            <div class="card-front chamber-entry-front tezlink-entry-front">
                <div class="tezlink-entry-main">
                    <h2 class="stat-label" id="tezlink-entry-title">Tezos X</h2>
                    <div class="stat-value tezlink-entry-value" id="tezlink-entry-tvl"><span data-text-pending="true">$00.0M</span></div>
                    <span class="tezlink-entry-value-label">TVL</span>
                    <p class="stat-description" id="tezlink-entry-description">Atomic L2 · <span data-text-pending="true">TVL +00.0% / 30d</span></p>
                    <div class="chamber-entry-status live" id="tezlink-entry-mini"><span data-text-pending="true">Head 00,000,000 · live L2 feed</span></div>
                </div>
                <div class="tezlink-entry-metrics" id="tezlink-entry-metrics" aria-label="Tezos X live metrics">${[['Tx today', '000.0K'], ['Gas', '0.00 gwei'], ['Addresses', '0M'], ['Cadence', '000ms']].map(([label, value]) => `<div class="tezlink-entry-metric"><span>${label}</span><strong><span data-text-pending="true">${value}</span></strong></div>`).join('')}</div>
                <div class="tezlink-entry-tape" id="tezlink-entry-tape" aria-label="Tezos X live transaction tape">
                    ${Array.from({ length: 3 }, () => '<div class="tezlink-tape-row" aria-hidden="true"><span class="tezlink-tape-method"><span data-text-pending="true">contract call</span></span><span class="tezlink-tape-target"><span data-text-pending="true">0x0000…0000</span></span><span class="tezlink-tape-age"><span data-text-pending="true">0s</span></span></div>').join('')}
                </div>
            </div>
        </div>
    `;

    const chamberCard = document.getElementById('chamber-entry-card');
    if (chamberCard?.parentElement === grid) {
        chamberCard.after(card);
    } else {
        grid.prepend(card);
    }

    wireChamberLauncher(card, {
        open: openTezlinkChamber,
        label: 'Open Tezos X Chamber',
        titleSelector: '#tezlink-entry-title'
    });

    refreshEntryCard({ force: true });
    startEntryRefresh();
}

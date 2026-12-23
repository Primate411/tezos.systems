import { setPendingFields } from '../ui/text-loading.js';
/**
 * Tezos Systems - XTZ Price Bar Module
 * Displays live XTZ price in USD, EUR, and BTC with 24h/7d/30d changes and market cap
 * Caches data per user session, refreshes every 30 minutes
 */

import { withRequestDeadline } from '../core/request-policy.mjs';
import { validatePriceData, validatePriceSpot, validatePriceHorizons } from '../core/source-payloads.mjs';
import { quietlyMutate } from '../core/quiet-refresh.js';

const COINGECKO_URL = 'https://api.coingecko.com/api/v3/simple/price?ids=tezos&vs_currencies=usd,eur,btc&include_24hr_change=true&include_market_cap=true&include_24hr_vol=true';
const COINGECKO_HORIZONS_URL = 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=tezos&order=market_cap_desc&per_page=1&page=1&sparkline=false&price_change_percentage=24h,7d,30d';
const CACHE_KEY = 'tezos_price_cache';
const CACHE_SCHEMA = 2;
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes
const FETCH_TIMEOUT_MS = 15_000;

let priceTimer = null;
let priceVisibilityBound = false;

/**
 * Get cached price data if still fresh
 */
function getCachedPrice() {
    try {
        const raw = sessionStorage.getItem(CACHE_KEY);
        if (!raw) return null;
        const cached = JSON.parse(raw);
        if (cached.schema === CACHE_SCHEMA && Number.isFinite(cached.timestamp) && cached.timestamp > 0
            && cached.timestamp <= Date.now() && Date.now() - cached.timestamp < CACHE_TTL) {
            return { ...validatePriceData(cached.data), observedAt: cached.timestamp };
        }
        sessionStorage.removeItem(CACHE_KEY);
    } catch (e) {
        try { sessionStorage.removeItem(CACHE_KEY); } catch { /* Storage may be disabled. */ }
    }
    return null;
}

/**
 * Cache price data
 */
function setCachedPrice(data) {
    try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({
            schema: CACHE_SCHEMA,
            timestamp: data.observedAt,
            data
        }));
    } catch (e) {
        // Ignore storage errors
    }
}

/**
 * Fetch XTZ price data from CoinGecko (or cache)
 */
async function fetchPrice() {
    // Check cache first
    const cached = getCachedPrice();
    if (cached) return cached;

    try {
        const fetchJson = (url, validate) => withRequestDeadline(async signal => {
            const res = await fetch(url, { signal });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return validate(await res.json());
        }, { timeoutMs: FETCH_TIMEOUT_MS });
        const [spotResult, horizonsResult] = await Promise.allSettled([
            fetchJson(COINGECKO_URL, validatePriceSpot),
            fetchJson(COINGECKO_HORIZONS_URL, validatePriceHorizons)
        ]);
        const spot = spotResult.status === 'fulfilled' ? spotResult.value?.tezos : null;
        const horizons = horizonsResult.status === 'fulfilled' && Array.isArray(horizonsResult.value)
            ? horizonsResult.value[0]
            : null;
        if (!spot && !horizons) {
            const reason = spotResult.reason?.message || horizonsResult.reason?.message || 'unavailable';
            throw new Error(reason);
        }
        const priceData = {
            ...(spot || {}),
            observedAt: Date.now(),
            usd: spot?.usd ?? horizons?.current_price ?? null,
            usd_24h_change: spot?.usd_24h_change
                ?? horizons?.price_change_percentage_24h_in_currency
                ?? horizons?.price_change_percentage_24h
                ?? null,
            usd_7d_change: horizons?.price_change_percentage_7d_in_currency ?? null,
            usd_30d_change: horizons?.price_change_percentage_30d_in_currency ?? null,
            usd_market_cap: spot?.usd_market_cap ?? horizons?.market_cap ?? null,
            usd_24h_vol: spot?.usd_24h_vol ?? horizons?.total_volume ?? null
        };
        validatePriceData(priceData);
        if (priceData) {
            setCachedPrice(priceData);
        }
        return priceData;
    } catch (e) {
        console.warn('Price fetch failed:', e.message);
        return null;
    }
}

/**
 * Share pending CoinGecko requests and the 30-minute session cache.
 * Exported for use by calculator.js, hen-mode.js, my-tezos.js, price-intelligence.js.
 */
let _xtzPricePromise = null;
export async function fetchXTZPrice() {
    // Return session-cached data if fresh enough
    const cached = getCachedPrice();
    if (cached) return cached;
    // Dedup concurrent callers
    if (_xtzPricePromise) return _xtzPricePromise;
    _xtzPricePromise = fetchPrice().finally(() => { _xtzPricePromise = null; });
    return _xtzPricePromise;
}

/**
 * Format currency price with consistent decimals
 */
function formatCurrency(value, symbol) {
    if (value >= 1) return `${symbol}${value.toFixed(2)}`;
    if (value >= 0.01) return `${symbol}${value.toFixed(3)}`;
    return `${symbol}${value.toFixed(4)}`;
}

function formatPrice(usd) { return formatCurrency(usd, '$'); }
function formatEur(eur) { return formatCurrency(eur, '€'); }

/**
 * Format BTC price as sats with ₿ symbol
 */
function formatBtc(btc) {
    const sats = Math.round(btc * 1e8);
    return `${sats.toLocaleString()} sats`;
}

/**
 * Format 24h change as "+4.5%" or "-2.1%"
 */
function formatChange(pct) {
    const sign = pct >= 0 ? '+' : '';
    return `${sign}${pct.toFixed(1)}%`;
}

/**
 * Format market cap
 */
function formatMarketCap(mc) {
    if (mc >= 1e9) return `$${(mc / 1e9).toFixed(2)}B`;
    if (mc >= 1e6) return `$${(mc / 1e6).toFixed(0)}M`;
    return `$${mc.toLocaleString()}`;
}

/**
 * Update the price bar DOM
 */
function updatePriceBar(data) {
    const bar = document.getElementById('price-bar');
    if (!bar) return;

    const priceEl = bar.querySelector('.price-value');
    const eurEl = document.getElementById('price-eur');
    const btcEl = document.getElementById('price-btc');
    const mcapEl = bar.querySelector('.price-mcap');

    setPendingFields(bar, '[data-text-pending]', false);
    bar.dataset.priceState = 'ready';
    const price = data.usd;
    const mcap = data.usd_market_cap;

    // Update USD price
    priceEl.textContent = formatPrice(price);

    // Update compact rolling USD changes without rebuilding the price strip.
    const changes = [
        ['24h', '24 hour', data.usd_24h_change],
        ['7d', '7 day', data.usd_7d_change],
        ['30d', '30 day', data.usd_30d_change]
    ];
    changes.forEach(([period, spokenPeriod, rawChange]) => {
        const changeEl = bar.querySelector(`[data-price-change="${period}"]`);
        const valueEl = changeEl?.querySelector('.price-change-value');
        if (!changeEl || !valueEl) return;
        if (rawChange == null) {
            valueEl.textContent = '—';
            changeEl.classList.remove('positive', 'negative');
            changeEl.setAttribute('aria-label', `XTZ ${spokenPeriod} price change unavailable`);
            return;
        }
        const change = rawChange;
        const formatted = formatChange(change);
        valueEl.textContent = formatted;
        changeEl.classList.toggle('positive', change >= 0);
        changeEl.classList.toggle('negative', change < 0);
        changeEl.setAttribute('aria-label', `XTZ ${spokenPeriod} price change ${formatted}`);
    });

    // Update EUR (removed from bar)
    if (eurEl) eurEl.textContent = data.eur == null ? '—' : formatEur(data.eur);

    // Update BTC
    if (btcEl) btcEl.textContent = data.btc == null ? '—' : formatBtc(data.btc);

    // Update market cap
    if (mcapEl) mcapEl.textContent = mcap == null ? 'MCap —' : `MCap ${formatMarketCap(mcap)}`;

    bar.classList.add('visible');
}

/**
 * Fetch and update price
 */
async function refreshPrice() {
    if (document.visibilityState !== 'visible') return;
    const data = await fetchXTZPrice();
    if (document.visibilityState !== 'visible') return;

    // A fixed interval can fire just before the quote expires and skip a whole cycle.
    const delay = data ? Math.max(0, data.observedAt + CACHE_TTL - Date.now()) : CACHE_TTL;
    if (priceTimer !== null) clearTimeout(priceTimer);
    priceTimer = setTimeout(refreshPrice, delay);

    if (data) {
        const bar = document.getElementById('price-bar');
        if (bar?.classList.contains('visible')) quietlyMutate(bar, () => updatePriceBar(data));
        else updatePriceBar(data);
        document.dispatchEvent(new CustomEvent('tezos-price-reading', { detail: data }));
    } else {
        document.dispatchEvent(new CustomEvent('tezos-price-reading', { detail: null }));
        const bar = document.getElementById('price-bar');
        setPendingFields(bar, '[data-text-pending]', false);
        if (bar?.dataset.priceState === 'loading') bar.dataset.priceState = 'unavailable';
    }
}

/**
 * Initialize the price bar
 */
export function initPriceBar() {
    const bar = document.getElementById('price-bar');
    if (!bar) return;

    // Initial fetch (may hit cache)
    refreshPrice();

    if (!priceVisibilityBound) {
        priceVisibilityBound = true;
        document.addEventListener('visibilitychange', refreshPrice);
    }
}

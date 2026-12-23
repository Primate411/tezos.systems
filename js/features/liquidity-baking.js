import { pendingText } from '../ui/text-loading.js';
import { paintChamberFrame } from '../ui/chamber-frame.js';
import framePlan from '../ui/chamber-plans/lb.mjs';
import { renderChamberVerdict, syncChamberVerdict } from '../ui/chamber-reading.js';
import { requestChamberClose } from '../ui/chamber-accessibility.js';
/**
 * Liquidity Baking Monitor
 * Chamber-style monitor for per-block LB toggle votes and EMA status.
 */

import { API_URLS } from '../core/config.js';
import { loadDataAsset } from '../core/data-assets.js';
import { escapeHtml, formatFreshnessStamp, matchesTextQuery, setDataFreshnessState } from '../core/utils.js';
import { activateChamberDialog, deactivateChamberDialog, wireChamberLauncher } from '../ui/chamber-accessibility.js';
import { quietlyMutate, quietlySyncElement, quietlySyncHtml } from '../core/quiet-refresh.js';
export { fetchBakerLiquidityBakingVote } from '../core/liquidity-baking-vote.js';

const TZKT = API_URLS.tzkt;
const LB_THRESHOLD = 1000000000;
const LB_EMA_DENOMINATOR = 2000000000;
const LB_MODAL_BLOCK_LIMIT = 2500;
const LB_INCREMENTAL_BLOCK_LIMIT = 32;
const LB_INCREMENTAL_OVERLAP_LEVELS = 4;
const LB_ENTRY_VOTE_LIMIT = 5;
const LB_ENTRY_SWITCHER_LIMIT = 3;
const LB_LIVE_REFRESH_MS = 6000;
const LB_ENTRY_REFRESH_MS = 60000;
const CACHE_TTL = 60000;
const STORAGE_KEY = 'tezos-systems-my-baker-address';
const LB_HOT_STATE_KEY = 'tezos-systems-lb-hot-state-v1';
const LB_OPEN_TEZOS_URL = 'https://opentezos.com/defi/dexs/#liquidity-baking';
const LB_OCTEZ_DOCS_URL = 'https://octez.tezos.com/docs/alpha/liquidity_baking.html';
const LB_PURPLEMATTER_URL = 'https://purplematter.com/lb/';
const LB_LORE_PROTOCOLS = ['Granada', 'Ithaca', 'Jakarta'];

let _lbCache = null;
let _lbCacheTime = 0;
let _lbWindowFetchPromise = null;
let _savedBodyOverflow = null;
let _savedHtmlOverflow = null;
let _lbLiveTimer = null;
let _lbRefreshInFlight = false;
let _lbActiveFilter = 'all';
let _lbSearchQuery = '';
let _lbEntryTimer = null;
let _lbEntryRefreshInFlight = false;
let _lbEntryVisibilityWired = false;
let _lbLoreCache = null;

function dispatchHotSignal(detail) {
    if (typeof window === 'undefined' || typeof window.CustomEvent !== 'function') return;
    window.dispatchEvent(new CustomEvent('hot-signal', { detail }));
}

function readLiquidityBakingHotState() {
    try {
        const state = JSON.parse(localStorage.getItem(LB_HOT_STATE_KEY) || 'null');
        return state && typeof state === 'object' ? state : null;
    } catch {
        return null;
    }
}

function dispatchLiquidityBakingHotSignal(data) {
    if (!data || !Number.isFinite(data.emaPct)) return;
    const previous = readLiquidityBakingHotState();
    const disabled = Boolean(data.disabled);
    const emaPct = Number(data.emaPct);
    const thresholdGap = Math.abs(50 - emaPct);
    try {
        localStorage.setItem(LB_HOT_STATE_KEY, JSON.stringify({ disabled, emaPct, recordedAt: Date.now() }));
    } catch { /* storage unavailable */ }

    if (previous && Boolean(previous.disabled) !== disabled) {
        dispatchHotSignal({
            id: `lb-subsidy-flip-${disabled ? 'off' : 'on'}-${Number(data.latest?.level || Date.now())}`,
            category: 'lb',
            kind: 'event',
            visual: 'lb',
            spectacle: 'peacock',
            score: 128,
            title: disabled ? 'LB subsidy switched off' : 'LB subsidy switched on',
            icon: disabled ? '⊘' : '≈',
            text: `Liquidity Baking crossed the toggle threshold at ${emaPct.toFixed(1)}%.`,
            detail: 'Protocol subsidy state changed',
            route: '/lb/',
            createdAt: data.latest?.timestamp ? new Date(data.latest.timestamp).getTime() : Date.now(),
            ttlMs: 24 * 60 * 60 * 1000
        });
        return;
    }

    if (disabled || thresholdGap <= 5) {
        dispatchHotSignal({
            id: disabled ? 'lb-subsidy-disabled' : 'lb-threshold-watch',
            category: 'lb',
            kind: 'state',
            visual: 'lb',
            spectacle: disabled || thresholdGap <= 2 ? 'headliner' : 'curious',
            score: disabled ? 106 : thresholdGap <= 2 ? 96 : 88,
            title: disabled ? 'LB subsidy is off' : 'LB threshold watch',
            icon: disabled ? '⊘' : '≈',
            text: disabled
                ? `Liquidity Baking remains disabled with the EMA at ${emaPct.toFixed(1)}%.`
                : `The Liquidity Baking EMA is ${thresholdGap.toFixed(1)} points from the toggle threshold.`,
            detail: 'Per-block baker votes',
            route: '/lb/',
            ttlMs: LB_ENTRY_REFRESH_MS * 2
        });
    }
}

function formatCount(value) {
    return Number(value || 0).toLocaleString('en-US');
}

function formatCompactCount(value) {
    const count = Number(value || 0);
    if (Math.abs(count) >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
    if (Math.abs(count) >= 1000) return `${(count / 1000).toFixed(1)}K`;
    return formatCount(count);
}

function formatCompactLevel(value) {
    const level = Number(value || 0);
    if (Math.abs(level) >= 1000000) return `${(level / 1000000).toFixed(3)}M`;
    if (Math.abs(level) >= 1000) return `${(level / 1000).toFixed(1)}K`;
    return formatCount(level);
}

function formatCompactLevelRange(oldest, latest) {
    const start = Number(oldest || 0);
    const end = Number(latest || 0);
    if (Math.abs(start) >= 1000000 && Math.abs(end) >= 1000000) {
        return `${(start / 1000000).toFixed(3)}-${(end / 1000000).toFixed(3)}M`;
    }
    return `${formatCompactLevel(start)}-${formatCompactLevel(end)}`;
}

function formatLevel(value) {
    return formatCount(value || 0);
}

function compactText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
}

function truncateText(value, maxLength = 220) {
    const text = compactText(value);
    if (text.length <= maxLength) return text;
    const boundary = text.lastIndexOf(' ', maxLength - 1);
    return `${text.slice(0, boundary > 80 ? boundary : maxLength - 1).trim()}...`;
}

function renderHelpTooltip({ label, title, body, href = LB_OPEN_TEZOS_URL, linkText = 'Read more' }) {
    const isExternal = !String(href || '').startsWith('#');
    const linkAttrs = isExternal ? ' target="_blank" rel="noopener"' : '';
    return `
        <details class="lb-help">
            <summary class="lb-help-trigger" aria-label="${escapeHtml(label)}">?</summary>
            <div class="lb-help-popover" role="group" aria-label="${escapeHtml(title)} details">
                <strong>${escapeHtml(title)}</strong>
                <span>${escapeHtml(body)}</span>
                <a href="${escapeHtml(href)}"${linkAttrs}>${escapeHtml(linkText)} →</a>
            </div>
        </details>
    `;
}

function firstMatchingSection(sections, pattern) {
    return sections.find((section) => pattern.test(`${section.heading || ''} ${section.content || ''}`) && section.content);
}

function formatAge(timestamp) {
    const diff = Date.now() - new Date(timestamp).getTime();
    if (!Number.isFinite(diff) || diff < 0) return 'just now';
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ${minutes % 60}m ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h ago`;
}

function formatSpan(startTime, endTime) {
    const diff = new Date(endTime).getTime() - new Date(startTime).getTime();
    if (!Number.isFinite(diff) || diff <= 0) return 'n/a';
    const hours = Math.floor(diff / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    if (hours >= 24) {
        const days = Math.floor(hours / 24);
        return `~${days}d ${hours % 24}h`;
    }
    return `~${hours}h ${minutes}m`;
}

function bakerName(producer) {
    return producer?.alias || `${producer?.address?.slice(0, 6) || 'tz'}...${producer?.address?.slice(-5) || ''}`;
}

function bakerLinks(address, name) {
    const label = name || (address ? `${address.slice(0, 6)}...${address.slice(-5)}` : 'Unknown baker');
    if (!address) {
        return `<span class="lb-baker-name">${escapeHtml(label)}</span>`;
    }
    const encoded = encodeURIComponent(address);
    return `
        <span class="lb-baker-link-wrap" title="${escapeHtml(address)}">
            <a class="lb-baker-name-link" href="#baker=${encoded}" title="Open Tezos.Systems baker profile">${escapeHtml(label)}</a>
            <a class="lb-baker-source-link" href="https://tzkt.io/${encoded}" target="_blank" rel="noopener" title="Open baker on TzKT">TzKT</a>
        </span>
    `;
}

function voteFromToggle(toggle) {
    if (toggle === true) return { key: 'on', label: 'ON', className: 'on', icon: '🟢' };
    if (toggle === false) return { key: 'off', label: 'OFF', className: 'off', icon: '🔴' };
    return { key: 'pass', label: 'PASS', className: 'pass', icon: '⚪' };
}

function emaPct(ema) {
    if (typeof ema !== 'number' || !Number.isFinite(ema)) return null;
    return Math.max(0, Math.min(100, (ema / LB_EMA_DENOMINATOR) * 100));
}

function emaDisplay(data) {
    if (data.emaPct === null) {
        return { label: 'Unavailable', status: 'SUBSIDY UNKNOWN', tone: 'unknown', width: '0%', context: 'No EMA reported for the latest block' };
    }
    return {
        label: `${data.emaPct.toFixed(1)}%`,
        status: data.disabled ? 'SUBSIDY DISABLED' : 'SUBSIDY ACTIVE',
        tone: data.disabled ? 'disabled' : 'active',
        width: `${data.emaPct.toFixed(2)}%`,
        context: data.disabled
            ? 'OFF-vote EMA has reached the 50% disable threshold'
            : 'OFF-vote EMA is below the 50% disable threshold'
    };
}

function countVotes(blocks) {
    const counts = { off: 0, on: 0, pass: 0 };
    for (const block of blocks) counts[voteFromToggle(block.lbToggle).key] += 1;
    return counts;
}

function summarizeBakers(blocks) {
    const latestByBaker = new Map();
    for (const block of blocks) {
        const address = block.producer?.address;
        if (!address || latestByBaker.has(address)) continue;
        const vote = voteFromToggle(block.lbToggle);
        latestByBaker.set(address, {
            address,
            name: bakerName(block.producer),
            vote,
            level: block.level,
            timestamp: block.timestamp,
            ema: block.lbToggleEma
        });
    }

    const bakers = [...latestByBaker.values()].sort((a, b) => b.level - a.level);
    const counts = { off: 0, on: 0, pass: 0 };
    for (const baker of bakers) counts[baker.vote.key] += 1;
    return { bakers, counts };
}

function summarizeBlocks(blocks) {
    const latest = blocks[0] || null;
    const oldest = blocks[blocks.length - 1] || null;
    const pct = emaPct(latest?.lbToggleEma);
    return {
        blocks,
        latest,
        oldest,
        blockCounts: countVotes(blocks),
        bakerSummary: summarizeBakers(blocks),
        timeSpan: latest && oldest ? formatSpan(oldest.timestamp, latest.timestamp) : 'n/a',
        blockRange: latest && oldest ? `${formatLevel(oldest.level)} → ${formatLevel(latest.level)}` : 'n/a',
        blockRangeShort: latest && oldest ? formatCompactLevelRange(oldest.level, latest.level) : 'n/a',
        emaPct: pct,
        disabled: pct === null ? null : latest.lbToggleEma >= LB_THRESHOLD
    };
}

function calculateEmaDrift(blocks) {
    const points = (blocks || [])
        .filter((block) => Number.isFinite(block.lbToggleEma) && block.timestamp)
        .map((block) => ({ pct: emaPct(block.lbToggleEma), time: new Date(block.timestamp).getTime(), level: Number(block.level) || 0 }))
        .sort((a, b) => a.time - b.time);
    if (points.length < 2) return null;
    const first = points[0];
    const last = points[points.length - 1];
    const days = Math.max((last.time - first.time) / 86400000, 1 / 24);
    const delta = last.pct - first.pct;
    const perDay = delta / days;
    const threshold = 50;
    let forecast = 'No threshold flip projected from this sample';
    if (Math.abs(perDay) >= 0.01) {
        const daysToThreshold = (threshold - last.pct) / perDay;
        if (daysToThreshold > 0 && daysToThreshold < 365) {
            const date = new Date(Date.now() + daysToThreshold * 86400000);
            const action = last.pct >= threshold ? 're-enable risk' : 'disable risk';
            forecast = `${action} around ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })} at current drift`;
        }
    }
    return {
        first,
        last,
        delta,
        perDay,
        forecast,
        sampleBlocks: points.length,
        sampleDays: days
    };
}

function renderEmaHistorySparkline(blocks = []) {
    const points = (blocks || [])
        .filter((block) => Number.isFinite(block.lbToggleEma))
        .slice()
        .reverse()
        .map((block) => emaPct(block.lbToggleEma));
    if (points.length < 2) return '<div class="lb-empty-inline">EMA history needs more blocks.</div>';
    const width = 320;
    const height = 80;
    const min = Math.max(0, Math.min(...points) - 0.5);
    const max = Math.min(100, Math.max(...points) + 0.5);
    const span = Math.max(0.1, max - min);
    const thresholdY = height - ((50 - min) / span) * height;
    const coords = points.map((point, index) => {
        const x = (index / Math.max(1, points.length - 1)) * width;
        const y = height - ((point - min) / span) * height;
        return `${x.toFixed(1)},${Math.max(0, Math.min(height, y)).toFixed(1)}`;
    }).join(' ');
    return `
        <svg class="lb-history-sparkline" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-label="Sampled LB EMA history">
            ${thresholdY >= 0 && thresholdY <= height ? `<line class="lb-ema-spark-threshold" x1="0" y1="${thresholdY.toFixed(1)}" x2="${width}" y2="${thresholdY.toFixed(1)}"/>` : ''}
            <polyline class="lb-ema-spark-line" points="${coords}"/>
        </svg>
    `;
}

function renderEmaForecastPanel(data) {
    const drift = calculateEmaDrift(data.blocks);
    if (!drift || data.emaPct === null) return `
        <section class="lb-panel lb-forecast-panel" id="lb-ema-forecast">
            <div class="lb-panel-title">EMA Forecast</div>
            <div class="lb-panel-subtitle">Insufficient EMA readings for a forecast.</div>
        </section>
    `;
    const direction = drift.perDay < -0.01 ? 'falling' : drift.perDay > 0.01 ? 'rising' : 'flat';
    const deltaSign = drift.delta > 0 ? '+' : '';
    const perDaySign = drift.perDay > 0 ? '+' : '';
    const perDayValue = `${perDaySign}${drift.perDay.toFixed(1)}pp/d`;
    const windowValue = `${formatCompactCount(drift.sampleBlocks)} blocks`;
    return `
        <section class="lb-panel lb-forecast-panel lb-panel-has-help chamber-anim-fade" id="lb-ema-forecast" style="animation-delay:130ms">
            <div class="lb-panel-title">
                EMA Forecast
                ${renderHelpTooltip({
                    label: 'Explain Liquidity Baking drift forecast',
                    title: 'How is this forecast calculated?',
                    body: 'It uses the sampled block window in this chamber: latest OFF-vote EMA minus oldest EMA, normalized per day, then projected to the 50% threshold.',
                    href: 'https://tzkt.io/blocks',
                    linkText: 'View blocks'
                })}
            </div>
            <div class="lb-metric-grid">
                <div><span>Direction</span><strong>${escapeHtml(direction)}</strong></div>
                <div><span>Drift</span><strong title="${perDaySign}${drift.perDay.toFixed(2)} percentage points per day">${escapeHtml(perDayValue)}</strong></div>
                <div><span>Window</span><strong title="${formatCount(drift.sampleBlocks)} blocks">${escapeHtml(windowValue)}</strong></div>
            </div>
            <div class="lb-panel-subtitle">${escapeHtml(drift.forecast)} · sample moved ${deltaSign}${drift.delta.toFixed(1)}pp.</div>
        </section>
    `;
}

function renderEmaHistoryPanel(data) {
    const drift = calculateEmaDrift(data.blocks);
    return `
        <section class="lb-panel lb-history-panel chamber-anim-fade" id="lb-ema-history" style="animation-delay:150ms">
            <div class="lb-panel-title">EMA History Strip · ${formatCount(data.blocks.length)} blocks</div>
            ${renderEmaHistorySparkline(data.blocks)}
            <div class="lb-panel-subtitle">${drift ? `Sample ${formatLevel(drift.first.level)} → ${formatLevel(drift.last.level)} · ${drift.first.pct.toFixed(2)}% → ${drift.last.pct.toFixed(2)}%` : 'Waiting for sampled history.'}</div>
        </section>
    `;
}

function findVoteChanges(blocks) {
    const history = new Map();
    const changes = [];
    [...(blocks || [])].reverse().forEach((block) => {
        const address = block.producer?.address;
        if (!address) return;
        const vote = voteFromToggle(block.lbToggle);
        const previous = history.get(address);
        if (previous && previous.vote.key !== vote.key) {
            changes.push({
                address,
                name: bakerName(block.producer),
                from: previous.vote,
                to: vote,
                level: block.level,
                timestamp: block.timestamp
            });
        }
        history.set(address, { vote, level: block.level, timestamp: block.timestamp });
    });
    return changes.sort((a, b) => Number(b.level || 0) - Number(a.level || 0));
}

function recentUniqueVoteChanges(blocks) {
    const seen = new Set();
    const switchers = [];
    for (const change of findVoteChanges(blocks)) {
        if (!change.address || seen.has(change.address)) continue;
        seen.add(change.address);
        switchers.push(change);
    }
    return switchers;
}

function renderEntrySwitcher(change) {
    const title = `${change.name} switched ${change.from.label} to ${change.to.label} at block ${formatLevel(change.level)} · ${formatAge(change.timestamp)}`;
    return `
        <div class="lb-entry-switcher-item" data-quiet-key="lb-entry-switch:${escapeHtml(change.address)}" data-lb-entry-switch="${escapeHtml(change.address)}" data-lb-level="${Number(change.level) || 0}" title="${escapeHtml(title)}">
            <span class="lb-entry-switcher-name">${escapeHtml(change.name)}</span>
            <span class="lb-entry-switcher-transition" aria-label="${escapeHtml(`${change.from.label} to ${change.to.label}`)}">
                <span class="lb-vote-badge ${change.from.className}">${change.from.label}</span>
                <span class="lb-entry-switcher-arrow" aria-hidden="true">→</span>
                <span class="lb-vote-badge ${change.to.className}">${change.to.label}</span>
            </span>
            <span class="lb-entry-switcher-age">${escapeHtml(formatAge(change.timestamp))}</span>
        </div>
    `;
}

function renderEntrySwitcherStrip(data) {
    const switchers = recentUniqueVoteChanges(data.blocks);
    const visible = switchers.slice(0, LB_ENTRY_SWITCHER_LIMIT);
    const coverage = `${formatCount(data.blocks.length)} blocks · ${data.timeSpan}`;
    const body = visible.length
        ? `
            <div class="lb-entry-switcher-rows">
                ${visible.map(renderEntrySwitcher).join('')}
                ${switchers.length > 1 ? `<span class="lb-entry-switcher-more" aria-label="${formatCount(switchers.length - 1)} more recent switchers">+${formatCount(switchers.length - 1)} more</span>` : ''}
            </div>
        `
        : `<div class="lb-entry-switcher-empty" data-quiet-key="lb-entry-switch-empty">No vote changes in this ${formatCount(data.blocks.length)}-block · ${escapeHtml(data.timeSpan)} sample</div>`;
    return `
        <div class="lb-entry-switcher-strip" id="lb-entry-switcher-strip" data-lb-sample-blocks="${data.blocks.length}" data-lb-switcher-count="${switchers.length}" aria-label="Recent Liquidity Baking vote switchers">
            <div class="lb-entry-switcher-head">
                <span>Recent switchers${switchers.length ? ` <strong>${formatCount(switchers.length)}</strong>` : ''}</span>
                <small>${escapeHtml(coverage)}</small>
            </div>
            ${body}
        </div>
    `;
}

function renderVoteChangeFeed(data) {
    const changes = findVoteChanges(data.blocks).slice(0, 6);
    const body = changes.length ? changes.map((change) => `
        <div class="lb-table-row lb-change-row">
            <div class="lb-baker-cell">${bakerLinks(change.address, change.name)}</div>
            <span><span class="lb-vote-badge ${change.from.className}">${change.from.label}</span> → <span class="lb-vote-badge ${change.to.className}">${change.to.label}</span></span>
            <span>${formatLevel(change.level)} · ${escapeHtml(formatAge(change.timestamp))}</span>
        </div>
    `).join('') : '<div class="lb-empty-inline">No baker vote changes inside this sample.</div>';
    return `
        <section class="lb-panel lb-change-panel chamber-anim-fade" id="lb-vote-change-feed" style="animation-delay:260ms">
            <div class="lb-panel-title">Vote Change Feed</div>
            <div class="lb-panel-subtitle">Bakers whose sampled latest vote differs from their earlier sampled vote.</div>
            <div class="lb-table lb-change-table">
                <div class="lb-table-head"><span>Baker</span><span>Flip</span><span>Seen</span></div>
                ${body}
            </div>
        </section>
    `;
}

function renderTopBakerSignalRows(data) {
    const drivers = [...data.bakerSummary.bakers]
        .sort((a, b) => b.level - a.level)
        .slice(0, 10);
    if (!drivers.length) return '<div class="lb-empty-inline">Top baker signals unavailable in this sample.</div>';
    return drivers.map((baker) => `
        <div class="lb-table-row">
            <div class="lb-baker-cell">${bakerLinks(baker.address, baker.name)}</div>
            <span><span class="lb-vote-badge ${baker.vote.className}">${baker.vote.label}</span></span>
            <span>${formatLevel(baker.level)} · ${escapeHtml(formatAge(baker.timestamp))}</span>
        </div>
    `).join('');
}

function renderEntryVoteRow(block) {
    const vote = voteFromToggle(block.lbToggle);
    const name = bakerName(block.producer);
    const title = `${name} ${vote.label} at block ${formatLevel(block.level)} · ${formatAge(block.timestamp)}`;
    return `
        <div class="health-live-row lb-entry-vote-row lb-vote-${vote.className}" data-quiet-key="lb-entry-vote:${Number(block.level) || 0}" data-lb-entry-vote="${vote.key}" data-lb-level="${Number(block.level) || 0}" title="${escapeHtml(title)}">
            <span class="health-live-method lb-entry-vote-baker">${escapeHtml(name)}</span>
            <span class="lb-vote-badge lb-entry-vote-badge ${vote.className}">${vote.label}</span>
        </div>
    `;
}

function renderEntryVoteTape(blocks = []) {
    const rows = (blocks || []).slice(0, LB_ENTRY_VOTE_LIMIT);
    if (!rows.length) return '<div class="health-live-empty lb-entry-vote-empty">Latest votes unavailable</div>';
    return rows.map(renderEntryVoteRow).join('');
}

function retryDelayMs(response, retryAttempt) {
    const retryAfter = response?.headers?.get?.('retry-after');
    if (retryAfter) {
        const seconds = Number(retryAfter);
        if (Number.isFinite(seconds)) return Math.min(30_000, Math.max(0, seconds * 1000));
        const retryAt = Date.parse(retryAfter);
        if (Number.isFinite(retryAt)) return Math.min(30_000, Math.max(0, retryAt - Date.now()));
    }
    return 900 * (retryAttempt + 1);
}

async function fetchBlocks(limit, { minLevel = null, retryAttempt = 0 } = {}) {
    const params = new URLSearchParams({
        'sort.desc': 'level',
        limit: String(limit),
        select: 'level,hash,timestamp,producer,lbToggle,lbToggleEma'
    });
    if (minLevel !== null && minLevel !== '' && Number.isFinite(Number(minLevel))) {
        params.set('level.ge', String(Math.max(0, Math.trunc(Number(minLevel)))));
    }
    const url = `${TZKT}/blocks?${params}`;
    const response = await fetch(url, { cache: 'no-store', __tezosSystemsSurface: '#liquidity-baking-modal.active, #lb-entry-card' });
    if (!response.ok) {
        if ((response.status === 429 || response.status === 503 || response.status === 504) && retryAttempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, retryDelayMs(response, retryAttempt)));
            // Keep the requested window exact. Reducing the limit here can turn
            // a successful retry into a partial canonical sample.
            return fetchBlocks(limit, { minLevel, retryAttempt: retryAttempt + 1 });
        }
        throw new Error(`TzKT blocks HTTP ${response.status}`);
    }
    const blocks = await response.json();
    if (!Array.isArray(blocks) || !blocks.length) {
        throw new Error('TzKT blocks returned an empty or malformed page');
    }
    return blocks;
}

async function fetchCanonicalBlockWindow() {
    const blocks = await fetchBlocks(LB_MODAL_BLOCK_LIMIT);
    if (blocks.length < LB_MODAL_BLOCK_LIMIT) {
        throw new Error(`TzKT returned only ${blocks.length} of ${LB_MODAL_BLOCK_LIMIT} required Liquidity Baking blocks`);
    }
    return blocks;
}

function mergeBlockWindow(previousBlocks = [], incomingBlocks = [], limit = LB_MODAL_BLOCK_LIMIT, replaceFromLevel = null) {
    const byLevel = new Map();
    const withoutLevel = new Map();
    const retained = replaceFromLevel !== null && replaceFromLevel !== '' && Number.isFinite(Number(replaceFromLevel))
        ? previousBlocks.filter((block) => {
            const level = Number(block?.level);
            return !Number.isFinite(level) || level < Number(replaceFromLevel);
        })
        : previousBlocks;
    for (const block of [...retained, ...incomingBlocks]) {
        const level = Number(block?.level);
        if (Number.isFinite(level)) {
            // The incoming overlap is authoritative at a repeated level, including
            // the rare case where TzKT exposes a different hash after a reorg.
            byLevel.set(level, block);
            continue;
        }
        const fallbackKey = String(block?.hash || `${block?.timestamp || ''}:${block?.producer?.address || ''}`);
        withoutLevel.set(fallbackKey, block);
    }
    const seenHashes = new Set();
    return [...byLevel.values(), ...withoutLevel.values()]
        .sort((a, b) => Number(b?.level || 0) - Number(a?.level || 0))
        .filter((block) => {
            const hash = String(block?.hash || '');
            if (!hash) return true;
            if (seenHashes.has(hash)) return false;
            seenHashes.add(hash);
            return true;
        })
        .slice(0, limit);
}

async function refreshLiquidityBakingBlockWindow() {
    const previousBlocks = _lbCache?.blocks || [];
    const previousHead = Number(previousBlocks[0]?.level);
    if (!previousBlocks.length || !Number.isFinite(previousHead)) {
        return fetchCanonicalBlockWindow();
    }

    const overlapStart = Math.max(0, previousHead - LB_INCREMENTAL_OVERLAP_LEVELS + 1);
    const incoming = await fetchBlocks(LB_INCREMENTAL_BLOCK_LIMIT, { minLevel: overlapStart });
    if (!incoming.length) return previousBlocks;

    const oldestIncoming = Number(incoming[incoming.length - 1]?.level);
    const overlapsPreviousWindow = Number.isFinite(oldestIncoming) && oldestIncoming <= overlapStart;
    if (!overlapsPreviousWindow) {
        // More than the bounded incremental page arrived while this tab was away.
        // Rebuild the canonical contiguous 2,500-block sample instead of silently
        // presenting a ring buffer with a hole in it.
        return fetchCanonicalBlockWindow();
    }
    const merged = mergeBlockWindow(previousBlocks, incoming, LB_MODAL_BLOCK_LIMIT, overlapStart);
    if (merged.length < LB_MODAL_BLOCK_LIMIT) {
        return fetchCanonicalBlockWindow();
    }
    return merged;
}

async function fetchLiquidityBakingData(limit = LB_MODAL_BLOCK_LIMIT, { force = false } = {}) {
    if (!force && limit === LB_MODAL_BLOCK_LIMIT && _lbCache && Date.now() - _lbCacheTime < CACHE_TTL) {
        return _lbCache;
    }

    if (limit !== LB_MODAL_BLOCK_LIMIT) {
        return summarizeBlocks(await fetchBlocks(limit));
    }

    if (_lbWindowFetchPromise) return _lbWindowFetchPromise;
    const request = (async () => {
        const blocks = force
            ? await refreshLiquidityBakingBlockWindow()
            : await fetchCanonicalBlockWindow();
        const summary = summarizeBlocks(blocks);
        _lbCache = summary;
        _lbCacheTime = Date.now();
        return summary;
    })();
    _lbWindowFetchPromise = request;
    try {
        return await request;
    } finally {
        if (_lbWindowFetchPromise === request) _lbWindowFetchPromise = null;
    }
}

function extractLiquidityBakingLore(protocol) {
    const sections = Array.isArray(protocol?.history?.sections) ? protocol.history.sections : [];
    const lbSection = firstMatchingSection(sections, /Liquidity Baking|LB|escape hatch|toggle vote/i) || sections.find((section) => section.content);
    const whySection = firstMatchingSection(sections, /Why It Matters/i);
    const changes = Array.isArray(protocol?.changes)
        ? protocol.changes.filter((change) => /Liquidity Baking|LB|escape|toggle/i.test(change))
        : [];

    return {
        name: protocol.name,
        date: protocol.date,
        title: protocol.history?.title || protocol.headline || protocol.name,
        subtitle: protocol.history?.subtitle || protocol.debate || '',
        summary: truncateText(lbSection?.content || protocol.debate || protocol.headline, 260),
        why: truncateText(whySection?.content || protocol.debate || '', 240),
        changes
    };
}

async function fetchLiquidityBakingLore() {
    if (_lbLoreCache) return _lbLoreCache;
    const data = await loadDataAsset('protocolData');
    const protocols = Array.isArray(data?.protocols) ? data.protocols : [];
    _lbLoreCache = LB_LORE_PROTOCOLS
        .map((name) => protocols.find((protocol) => protocol.name === name))
        .filter(Boolean)
        .map(extractLiquidityBakingLore);
    return _lbLoreCache;
}

function lockPageScroll() {
    if (_savedBodyOverflow !== null) return;
    _savedBodyOverflow = document.body.style.overflow;
    _savedHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
}

function unlockPageScroll() {
    if (_savedBodyOverflow === null) return;
    document.body.style.overflow = _savedBodyOverflow || '';
    document.documentElement.style.overflow = _savedHtmlOverflow || '';
    _savedBodyOverflow = null;
    _savedHtmlOverflow = null;
}

function renderVoteBar(label, key, count, total) {
    const pct = total ? (count / total) * 100 : 0;
    return `
        <div class="lb-vote-bar-row lb-${key}" data-lb-vote-bar="${key}">
            <span class="lb-vote-bar-label">${escapeHtml(label)}</span>
            <div class="lb-vote-bar-track"><div class="lb-vote-bar-fill" style="width:${pct.toFixed(2)}%"></div></div>
            <span class="lb-vote-bar-value">${formatCount(count)} <span>${pct.toFixed(1)}%</span></span>
        </div>
    `;
}

function renderLiquidityBakingIntro() {
    return `
        <section class="lb-explainer chamber-anim-fade">
            <div class="lb-explainer-main">
                <div class="lb-explainer-kicker">What is LB?</div>
                <p><strong>Liquidity Baking</strong> is Tezos' protocol-level XTZ/tzBTC liquidity program. Bakers can include a small toggle vote in each block: ON, OFF, or PASS.</p>
                <p>The subsidy turns off when the OFF-vote EMA reaches 50%.</p>
            </div>
            <div class="lb-explainer-facts" aria-label="Liquidity Baking quick facts">
                <span><strong>Votes</strong> ON / OFF / PASS</span>
                <span><strong>Meter</strong> OFF-vote EMA</span>
                <span><strong>Threshold</strong> 50% disables</span>
            </div>
            <div class="lb-explainer-actions">
                <a href="${LB_OPEN_TEZOS_URL}" target="_blank" rel="noopener">Read OpenTezos →</a>
                <a href="${LB_OCTEZ_DOCS_URL}" target="_blank" rel="noopener">Read Octez docs →</a>
            </div>
        </section>
    `;
}

function renderLoreItem(item) {
    const year = item.date ? new Date(item.date).getUTCFullYear() : '';
    const tags = item.changes.length
        ? `<div class="lb-lore-tags">${item.changes.map((change) => `<span>${escapeHtml(change)}</span>`).join('')}</div>`
        : '';
    const why = item.why
        ? `
            <details class="lb-lore-details">
                <summary>Read protocol-history lore</summary>
                <p>${escapeHtml(item.why)}</p>
            </details>
        `
        : '';
    return `
        <article class="lb-lore-item">
            <div class="lb-lore-marker">
                <span>${escapeHtml(item.name)}</span>
                <small>${escapeHtml(year || item.date || '')}</small>
            </div>
            <div class="lb-lore-content">
                <h3>${escapeHtml(item.title)}</h3>
                <p class="lb-lore-subtitle">${escapeHtml(item.subtitle)}</p>
                <p>${escapeHtml(item.summary)}</p>
                ${tags}
                ${why}
            </div>
        </article>
    `;
}

function renderLiquidityBakingLoreShell() {
    return `
        <section class="lb-panel lb-lore-panel lb-panel-has-help chamber-anim-fade" data-lb-lore-collapsed="true" style="animation-delay:60ms">
            <div class="lb-lore-header">
                <button class="lb-lore-toggle" id="lb-lore-toggle" type="button" aria-expanded="false" aria-controls="lb-lore-body-wrap" aria-label="Expand Protocol History Lore">
                    <span class="lb-lore-arrow" aria-hidden="true"></span>
                    <span class="lb-lore-copy">
                        <span class="lb-lore-heading">Protocol History Lore</span>
                        <span class="lb-lore-compact">Granada → Ithaca → Jakarta</span>
                    </span>
                </button>
                ${renderHelpTooltip({
                    label: 'Explain Liquidity Baking protocol history lore',
                    title: 'Where does this lore come from?',
                    body: 'This section reuses the protocol history data for Granada, Ithaca, and Jakarta: the three upgrades that created, extended, and redesigned Liquidity Baking.',
                    href: '#history',
                    linkText: 'Open history'
                })}
            </div>
            <div class="lb-lore-collapsible" id="lb-lore-body-wrap" role="region" aria-labelledby="lb-lore-toggle" hidden>
                <div class="lb-lore-source">Sourced from the curated protocol timeline: Granada → Ithaca → Jakarta.</div>
                <div class="lb-lore-timeline" id="lb-lore-body">
                    <div class="lb-lore-loading"><span data-text-pending="true">Loading protocol-history lore...</span></div>
                </div>
            </div>
        </section>
    `;
}

function initLiquidityBakingLoreToggle(container) {
    const panel = container.querySelector('.lb-lore-panel');
    const toggle = panel?.querySelector('#lb-lore-toggle');
    const body = panel?.querySelector('#lb-lore-body-wrap');
    if (!panel || !toggle || !body) return;

    const setExpanded = (expanded) => {
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.setAttribute('aria-label', `${expanded ? 'Collapse' : 'Expand'} Protocol History Lore`);
        body.hidden = !expanded;
        panel.classList.toggle('is-open', expanded);
        panel.dataset.lbLoreCollapsed = expanded ? 'false' : 'true';
    };

    setExpanded(false);
    toggle.addEventListener('click', () => {
        setExpanded(toggle.getAttribute('aria-expanded') !== 'true');
    });
}

async function hydrateLiquidityBakingLore(container) {
    const target = container.querySelector('#lb-lore-body');
    if (!target || target.dataset.lbLoreLoaded) return;
    target.dataset.lbLoreLoaded = 'loading';
    try {
        const lore = await fetchLiquidityBakingLore();
        target.dataset.lbLoreLoaded = 'true';
        target.innerHTML = lore.length
            ? lore.map(renderLoreItem).join('')
            : '<div class="lb-lore-loading">No Liquidity Baking protocol-history entries found.</div>';
    } catch (err) {
        console.warn('Liquidity Baking lore load failed', err);
        target.dataset.lbLoreLoaded = 'error';
        target.innerHTML = '<div class="lb-lore-loading">Protocol-history lore is temporarily unavailable.</div>';
    }
}

function renderGlobalMetrics(data) {
    const total = data.blocks.length;
    const counts = data.blockCounts;
    return `
        <section class="lb-panel lb-global-panel lb-panel-has-help chamber-anim-fade">
            <div class="lb-panel-title">
                Global Metrics
                ${renderHelpTooltip({
                    label: 'Explain Liquidity Baking vote sample',
                    title: 'What is being counted?',
                    body: 'This sample counts recent block-level LB toggle votes. It is a live window, not a full historical vote registry.',
                    href: 'https://tzkt.io/blocks',
                    linkText: 'View blocks'
                })}
            </div>
            <div class="lb-metric-grid">
                <div><span>Blocks analyzed</span><strong id="lb-global-blocks">${formatCount(total)}</strong></div>
                <div><span>Time span</span><strong id="lb-global-timespan">${escapeHtml(data.timeSpan)}</strong></div>
                <div><span>Block range</span><strong id="lb-global-range" title="${escapeHtml(data.blockRange)}">${escapeHtml(data.blockRangeShort || data.blockRange)}</strong></div>
            </div>
            <div class="lb-vote-bars">
                ${renderVoteBar('OFF', 'off', counts.off, total)}
                ${renderVoteBar('ON', 'on', counts.on, total)}
                ${renderVoteBar('PASS', 'pass', counts.pass, total)}
            </div>
        </section>
    `;
}

function renderEmaStatus(data) {
    const { label, status, tone, width, context } = emaDisplay(data);
    return `
        <section class="lb-panel lb-ema-panel lb-panel-has-help chamber-anim-fade" style="animation-delay:100ms">
            <div class="lb-panel-title">
                EMA Status
                ${renderHelpTooltip({
                    label: 'Explain Liquidity Baking EMA',
                    title: 'What is the EMA?',
                    body: 'OFF votes are smoothed over time into an exponential moving average. At 50% or higher, the protocol disables the subsidy.',
                    href: LB_OCTEZ_DOCS_URL,
                    linkText: 'Read Octez docs'
                })}
            </div>
            <div class="lb-ema-value" id="lb-ema-value">${label}</div>
            <div class="lb-ema-meta" id="lb-ema-meta">${escapeHtml(context)}</div>
            <div class="lb-ema-meter">
                <span class="lb-ema-threshold" style="left:50%"><span>50% disables</span></span>
                <div class="lb-ema-fill ${tone}" id="lb-ema-fill" style="width:${width}"></div>
            </div>
            <div class="lb-ema-sparkline" id="lb-ema-sparkline">${renderEmaSparkline(data.blocks)}</div>
            <div class="lb-status-banner ${tone}" id="lb-status-banner">${status}</div>
        </section>
    `;
}

function renderEmaSparkline(blocks = []) {
    const points = blocks
        .slice(0, 72)
        .reverse()
        .map((block) => emaPct(block.lbToggleEma))
        .filter((value) => Number.isFinite(value));
    if (points.length < 2) return '';
    const width = 180;
    const height = 42;
    const padding = 4;
    const threshold = 50;
    const rawMin = Math.min(...points);
    const rawMax = Math.max(...points);
    const rawSpan = Math.max(0.1, rawMax - rawMin);
    const thresholdWindow = Math.max(0.45, rawSpan * 1.75);
    const includeThreshold = threshold >= rawMin - thresholdWindow && threshold <= rawMax + thresholdWindow;
    const domainPadding = Math.max(0.06, rawSpan * 0.35);
    let min = rawMin - domainPadding;
    let max = rawMax + domainPadding;
    if (includeThreshold) {
        min = Math.min(min, threshold - 0.2);
        max = Math.max(max, threshold + 0.2);
    }
    if (max - min < 0.25) {
        const midpoint = (max + min) / 2;
        min = midpoint - 0.125;
        max = midpoint + 0.125;
    }
    min = Math.max(0, min);
    max = Math.min(100, max);
    const span = Math.max(0.1, max - min);
    const scaleY = (value) => {
        const normalized = (Math.max(min, Math.min(max, value)) - min) / span;
        return padding + (1 - normalized) * (height - padding * 2);
    };
    const coords = points.map((value, index) => {
        const x = (index / Math.max(1, points.length - 1)) * width;
        const y = scaleY(value);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    const thresholdY = includeThreshold ? scaleY(threshold) : null;
    const first = points[0];
    const last = points[points.length - 1];
    return `
        <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-label="Recent OFF-vote EMA trend from ${first.toFixed(2)}% to ${last.toFixed(2)}%">
            ${thresholdY === null ? '' : `<line x1="0" y1="${thresholdY.toFixed(1)}" x2="${width}" y2="${thresholdY.toFixed(1)}" class="lb-ema-spark-threshold"/>`}
            <polyline points="${coords}" class="lb-ema-spark-line"/>
        </svg>
    `;
}

function savedBakerSignature(data) {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return 'none';
    const match = data.bakerSummary.bakers.find((baker) => baker.address === saved);
    if (!match) return `missing-${saved}-${data.latest?.level || 0}`;
    return `${match.address}-${match.vote.key}-${match.level}`;
}

function renderSavedBaker(data) {
    const saved = localStorage.getItem(STORAGE_KEY);
    const signature = savedBakerSignature(data);
    if (!saved) {
        return `
            <section class="lb-panel lb-saved-baker lb-saved-baker-compact lb-panel-has-help chamber-anim-fade" data-lb-saved-signature="${escapeHtml(signature)}" style="animation-delay:160ms">
                <div class="lb-panel-title">
                    Fresh Signal Tape
                    ${renderHelpTooltip({
                        label: 'Explain baker Liquidity Baking vote tracking',
                        title: 'Why these bakers?',
                        body: 'Until you save a baker, this slot shows the freshest sampled baker signals so the panel does not waste space.',
                        linkText: 'Read more'
                    })}
                </div>
                <div class="lb-table lb-baker-table lb-top-signal-table">
                    <div class="lb-table-head"><span>Baker</span><span>Vote</span><span>Latest block</span></div>
                    ${renderTopBakerSignalRows(data)}
                </div>
                <div class="lb-panel-subtitle"><a href="/#my-baker">Set your baker</a> to pin their LB signal here.</div>
            </section>
        `;
    }

    const match = data.bakerSummary.bakers.find((baker) => baker.address === saved);
    if (!match) {
        return `
            <section class="lb-panel lb-saved-baker lb-panel-has-help chamber-anim-fade" data-lb-saved-signature="${escapeHtml(signature)}" style="animation-delay:160ms">
                <div class="lb-panel-title">
                    Your Baker
                    ${renderHelpTooltip({
                        label: 'Explain baker Liquidity Baking vote tracking',
                        title: 'Why is it missing?',
                        body: 'The monitor only samples recent blocks. A saved baker may not appear if they did not bake inside this live window.',
                        linkText: 'Read more'
                    })}
                </div>
                <div class="lb-empty-inline">Saved address not found in the current ${formatCount(data.blocks.length)}-block sample.</div>
            </section>
        `;
    }

    return `
        <section class="lb-panel lb-saved-baker lb-panel-has-help chamber-anim-fade lb-vote-${match.vote.className}" data-lb-saved-signature="${escapeHtml(signature)}" style="animation-delay:160ms">
            <div class="lb-panel-title">
                Your Baker
                ${renderHelpTooltip({
                    label: 'Explain your baker Liquidity Baking vote',
                    title: 'What does this show?',
                    body: 'This is your saved baker latest LB toggle vote inside the current sample, pulled from the baker most recent block in that window.',
                    linkText: 'Read more'
                })}
            </div>
            <div class="lb-saved-baker-row">
                <div class="lb-baker-cell">${bakerLinks(match.address, match.name)}</div>
                <span class="lb-vote-badge ${match.vote.className}">${match.vote.label}</span>
                <span class="lb-baker-meta">block ${formatLevel(match.level)} · ${escapeHtml(formatAge(match.timestamp))}</span>
            </div>
        </section>
    `;
}

function renderRecentBlockRow(block, { isNew = false } = {}) {
    const vote = voteFromToggle(block.lbToggle);
    return `
        <div class="lb-table-row ${isNew ? 'lb-row-new' : ''}" data-lb-level="${Number(block.level) || 0}">
            <span>${formatLevel(block.level)}</span>
            <span><span class="lb-vote-badge ${vote.className}">${vote.label}</span></span>
            <div class="lb-baker-cell">${bakerLinks(block.producer?.address, bakerName(block.producer))}</div>
        </div>
    `;
}

function renderRecentBlocks(blocks) {
    const rows = blocks.slice(0, 12).map((block) => renderRecentBlockRow(block)).join('');

    return `
        <section class="lb-panel lb-recent-panel lb-panel-has-help chamber-anim-fade" style="animation-delay:220ms">
            <div class="lb-panel-title">
                Recent Blocks <span class="lb-live-pill">live</span>
                ${renderHelpTooltip({
                    label: 'Explain recent Liquidity Baking blocks',
                    title: 'Why block rows?',
                    body: 'Each Tezos block may carry the baker LB toggle vote. The monitor streams recent blocks so you can see the live vote flow.',
                    href: 'https://tzkt.io/blocks',
                    linkText: 'View blocks'
                })}
            </div>
            <div class="lb-table lb-recent-table">
                <div class="lb-table-head"><span>Level</span><span>Vote</span><span>Baker</span></div>
                <div id="lb-recent-block-list">${rows}</div>
            </div>
        </section>
    `;
}

function filterBakers(bakers, filter, query = _lbSearchQuery) {
    return bakers.filter((baker) => {
        if (filter !== 'all' && baker.vote.key !== filter) return false;
        return matchesTextQuery(query, baker.name, baker.address);
    });
}

function renderBakerRows(bakers) {
    if (!bakers.length) return '<div class="lb-empty-inline">No bakers in this block sample.</div>';
    const cap = bakers.length > 60
        ? `<div class="lb-panel-subtitle">Showing the latest 60 of ${formatCount(bakers.length)} matches. Search covers all sampled bakers.</div>`
        : '';
    return cap + bakers.slice(0, 60).map((baker) => `
        <div class="lb-table-row" data-lb-baker="${escapeHtml(baker.address)}" data-lb-level="${Number(baker.level) || 0}">
            <div class="lb-baker-cell">${bakerLinks(baker.address, baker.name)}</div>
            <span><span class="lb-vote-badge ${baker.vote.className}">${baker.vote.label}</span></span>
            <span>${formatLevel(baker.level)} · ${escapeHtml(formatAge(baker.timestamp))}</span>
        </div>
    `).join('');
}

function renderBakerVotes(data, activeFilter = _lbActiveFilter) {
    const { bakers, counts } = data.bakerSummary;
    window._lbBakers = bakers;
    const filter = ['all', 'off', 'on', 'pass'].includes(activeFilter) ? activeFilter : 'all';
    return `
        <section class="lb-panel lb-bakers-panel lb-panel-has-help chamber-anim-fade" style="animation-delay:300ms">
            <div class="lb-panel-title">
                Baker Latest Votes
                ${renderHelpTooltip({
                    label: 'Explain baker latest Liquidity Baking votes',
                    title: 'Why one row per baker?',
                    body: 'This deduplicates the sample by baker and keeps only each baker latest block, so you can scan their current LB stance quickly.',
                    href: LB_PURPLEMATTER_URL,
                    linkText: 'Open tracker'
                })}
            </div>
            <div class="lb-panel-subtitle">One row per baker, using each baker's latest block inside this sample.</div>
            <label class="chamber-table-search">Find baker<input type="search" data-lb-search value="${escapeHtml(_lbSearchQuery)}" placeholder="Alias or tz address" autocomplete="off"></label>
            <div class="lb-filter-row">
                <button class="lb-filter-btn ${filter === 'all' ? 'active' : ''}" data-lb-filter="all">All ${formatCount(bakers.length)}</button>
                <button class="lb-filter-btn ${filter === 'off' ? 'active' : ''}" data-lb-filter="off">OFF ${formatCount(counts.off)}</button>
                <button class="lb-filter-btn ${filter === 'on' ? 'active' : ''}" data-lb-filter="on">ON ${formatCount(counts.on)}</button>
                <button class="lb-filter-btn ${filter === 'pass' ? 'active' : ''}" data-lb-filter="pass">PASS ${formatCount(counts.pass)}</button>
            </div>
            <div class="lb-table lb-baker-table">
                <div class="lb-table-head"><span>Baker</span><span>Vote</span><span>Latest block</span></div>
                <div id="lb-baker-vote-list">${renderBakerRows(filterBakers(bakers, filter))}</div>
            </div>
        </section>
    `;
}

function initBakerFilters(activeFilter = _lbActiveFilter) {
    const container = document.querySelector('.lb-bakers-panel');
    const list = document.getElementById('lb-baker-vote-list');
    if (!container || !list || !window._lbBakers) return;
    _lbActiveFilter = ['all', 'off', 'on', 'pass'].includes(activeFilter) ? activeFilter : 'all';

    const rerender = () => {
        list.innerHTML = renderBakerRows(filterBakers(window._lbBakers, _lbActiveFilter));
        initBakerProfileLinks(list);
    };
    container.querySelectorAll('.lb-filter-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            container.querySelectorAll('.lb-filter-btn').forEach((other) => other.classList.remove('active'));
            btn.classList.add('active');
            _lbActiveFilter = btn.dataset.lbFilter || 'all';
            rerender();
        });
    });
    container.querySelector('[data-lb-search]')?.addEventListener('input', (event) => {
        _lbSearchQuery = event.target.value || '';
        rerender();
    });
}

function initBakerProfileLinks(root = document) {
    root.querySelectorAll('.lb-baker-name-link').forEach((link) => {
        if (link.dataset.lbProfileWired) return;
        link.dataset.lbProfileWired = '1';
        link.addEventListener('click', () => closeLiquidityBakingMonitor());
    });
}

function setTextIfChanged(selector, value) {
    const el = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (!el || el.textContent === value) return;
    el.textContent = value;
}

function updateVoteBar(key, count, total) {
    const pct = total ? (count / total) * 100 : 0;
    const row = document.querySelector(`[data-lb-vote-bar="${key}"]`);
    if (!row) return;
    const fill = row.querySelector('.lb-vote-bar-fill');
    const value = row.querySelector('.lb-vote-bar-value');
    if (fill) fill.style.width = `${pct.toFixed(2)}%`;
    if (value && value.textContent !== `${formatCount(count)} ${pct.toFixed(1)}%`) {
        quietlySyncHtml(value, `${formatCount(count)} <span>${pct.toFixed(1)}%</span>`);
    }
}

function updateGlobalMetrics(data) {
    const total = data.blocks.length;
    setTextIfChanged('#lb-global-blocks', formatCount(total));
    setTextIfChanged('#lb-global-timespan', data.timeSpan);
    setTextIfChanged('#lb-global-range', data.blockRangeShort || data.blockRange);
    const range = document.querySelector('#lb-global-range');
    if (range) range.title = data.blockRange;
    updateVoteBar('off', data.blockCounts.off, total);
    updateVoteBar('on', data.blockCounts.on, total);
    updateVoteBar('pass', data.blockCounts.pass, total);
}

function updateEmaStatus(data) {
    const { label, status, width, context } = emaDisplay(data);
    const badge = document.getElementById('lb-header-badge');
    if (badge) {
        badge.textContent = `EMA ${label}`;
        badge.classList.toggle('current', data.disabled);
        badge.classList.toggle('live', data.disabled === false);
    }
    setTextIfChanged('#lb-ema-value', label);
    setTextIfChanged('#lb-ema-meta', context);
    const fill = document.getElementById('lb-ema-fill');
    if (fill) {
        fill.style.width = width;
        fill.classList.toggle('disabled', data.disabled);
        fill.classList.toggle('active', data.disabled === false);
    }
    const banner = document.getElementById('lb-status-banner');
    if (banner) {
        setTextIfChanged(banner, status);
        banner.classList.toggle('disabled', data.disabled);
        banner.classList.toggle('active', data.disabled === false);
    }
    const sparkline = document.getElementById('lb-ema-sparkline');
    if (sparkline) quietlySyncHtml(sparkline, renderEmaSparkline(data.blocks));
}

function updateSavedBakerPanel(data) {
    const panel = document.querySelector('.lb-saved-baker');
    const signature = savedBakerSignature(data);
    if (!panel || panel.dataset.lbSavedSignature === signature) return;
    quietlySyncElement(panel, renderSavedBaker(data));
    initBakerProfileLinks(document.querySelector('.lb-saved-baker') || document);
}

function updateRecentBlocks(blocks) {
    const list = document.getElementById('lb-recent-block-list');
    if (!list) return;
    const nextBlocks = blocks.slice(0, 12);
    if (!list.children.length) {
        quietlySyncHtml(list, nextBlocks.map((block) => renderRecentBlockRow(block)).join(''));
        initBakerProfileLinks(list);
        return;
    }

    const existingLevels = new Set([...list.querySelectorAll('.lb-table-row')].map((row) => row.dataset.lbLevel));
    const freshBlocks = nextBlocks.filter((block) => !existingLevels.has(String(Number(block.level) || 0)));
    quietlyMutate(list, () => {
        for (const block of [...freshBlocks].reverse()) {
            list.insertAdjacentHTML('afterbegin', renderRecentBlockRow(block, { isNew: true }));
        }
        while (list.querySelectorAll('.lb-table-row').length > 12) {
            list.querySelector('.lb-table-row:last-child')?.remove();
        }
    });
    initBakerProfileLinks(list);
}

function updateStoryPanels(data) {
    const forecast = document.getElementById('lb-ema-forecast');
    if (forecast) quietlySyncElement(forecast, renderEmaForecastPanel(data));
    const history = document.getElementById('lb-ema-history');
    if (history) quietlySyncElement(history, renderEmaHistoryPanel(data));
    const changes = document.getElementById('lb-vote-change-feed');
    if (changes) quietlySyncElement(changes, renderVoteChangeFeed(data));
}

function updateBakerVoteList(data, activeFilter = _lbActiveFilter) {
    const { bakers, counts } = data.bakerSummary;
    window._lbBakers = bakers;
    const filter = ['all', 'off', 'on', 'pass'].includes(activeFilter) ? activeFilter : 'all';
    const labels = {
        all: `All ${formatCount(bakers.length)}`,
        off: `OFF ${formatCount(counts.off)}`,
        on: `ON ${formatCount(counts.on)}`,
        pass: `PASS ${formatCount(counts.pass)}`
    };
    document.querySelectorAll('.lb-filter-btn').forEach((btn) => {
        const key = btn.dataset.lbFilter || 'all';
        setTextIfChanged(btn, labels[key] || labels.all);
        btn.classList.toggle('active', key === filter);
    });

    const list = document.getElementById('lb-baker-vote-list');
    if (!list) return;
    const filtered = filterBakers(bakers, filter, _lbSearchQuery);
    quietlySyncHtml(list, renderBakerRows(filtered));
    initBakerProfileLinks(list);
}

function updateLiquidityBakingInPlace(data, container, activeFilter = _lbActiveFilter) {
    if (!container.dataset.lbRendered || !document.getElementById('lb-ema-value')) {
        renderLiquidityBaking(data, container, activeFilter);
        return;
    }
    const latest = data.latest;
    syncChamberVerdict(container, liquidityReading(data));
    setTextIfChanged('#lb-head-meta', latest ? `Head block ${formatLevel(latest.level)} · ${formatAge(latest.timestamp)}` : 'Live TzKT block feed');
    updateGlobalMetrics(data);
    updateEmaStatus(data);
    updateStoryPanels(data);
    updateSavedBakerPanel(data);
    updateRecentBlocks(data.blocks);
    updateBakerVoteList(data, activeFilter);
}

function liquidityReading(data) {
    const { label } = emaDisplay(data);
    return {
        key: 'liquidity-baking',
        state: data.disabled === null ? 'unavailable' : data.disabled ? 'watch' : 'observed',
        sentence: data.disabled === null
            ? 'The latest block has no toggle EMA. The subsidy state is unknown.'
            : `The liquidity baking subsidy is ${data.disabled ? 'off' : 'on'}: the toggle EMA sits at ${label}.`,
        note: 'Individual block votes are not the same as the accumulated EMA signal.',
        receipts: [['Toggle EMA', label], ['Head', data.latest ? formatLevel(data.latest.level) : 'Unavailable']],
        timestamp: data.latest?.timestamp,
        clockLabel: 'Head'
    };
}

function renderLiquidityBaking(data, container, activeFilter = _lbActiveFilter) {
    const latest = data.latest;
    container.innerHTML = `
        <div class="chamber-header lb-header chamber-anim-fade">
            <div class="lb-system-strip">
                <span class="lb-system-brand">Tezos.Systems</span>
                <span>Liquidity Baking</span>
                <span>Live block feed</span>
            </div>
            <div class="chamber-title-row">
                <h2 class="chamber-title">⚡ Liquidity Baking Monitor</h2>
                <span class="chamber-badge ${data.disabled === null ? '' : data.disabled ? 'current' : 'live'}" id="lb-header-badge">EMA ${emaDisplay(data).label}</span>
                <span class="lb-live-pill lb-refresh-pill" id="lb-refresh-state">auto-refresh ${Math.round(LB_LIVE_REFRESH_MS / 1000)}s</span>
            </div>
            <div class="chamber-proposal-info">
                <div class="proposal-name">Per-block baker toggle votes</div>
                <div class="proposal-hash" id="lb-head-meta">${latest ? `Head block ${formatLevel(latest.level)} · ${escapeHtml(formatAge(latest.timestamp))}` : 'Live TzKT block feed'}</div>
            </div>
        </div>
        ${renderChamberVerdict(liquidityReading(data))}
        <details class="chamber-disclosure" data-chamber-disclosure data-quiet-key="lb-guide"><summary>How the subsidy and toggle work</summary><div class="chamber-disclosure-content">${renderLiquidityBakingIntro()}</div></details>
        ${renderLiquidityBakingLoreShell()}
        <div class="lb-dashboard-grid">
            ${renderGlobalMetrics(data)}
            ${renderEmaStatus(data)}
            ${renderEmaForecastPanel(data)}
            ${renderEmaHistoryPanel(data)}
            ${renderSavedBaker(data)}
            ${renderRecentBlocks(data.blocks)}
        </div>
        ${renderVoteChangeFeed(data)}
        ${renderBakerVotes(data, activeFilter)}
        <div class="chamber-footer chamber-anim-fade" style="animation-delay:380ms">
            <a href="https://tzkt.io/blocks" target="_blank" rel="noopener">TzKT Blocks →</a>
            <span class="chamber-footer-sep">·</span>
            <a href="${LB_OCTEZ_DOCS_URL}" target="_blank" rel="noopener">Octez LB Docs →</a>
            <span class="chamber-footer-sep">·</span>
            <a href="${LB_PURPLEMATTER_URL}" target="_blank" rel="noopener">Purplematter Tracker →</a>
            <span class="chamber-footer-sep">·</span>
            <a class="panel-direct-link" href="/lb/" aria-label="Direct link to Liquidity Baking monitor">Direct: /lb/</a>
        </div>
    `;
    container.dataset.lbRendered = 'true';
    initBakerFilters(activeFilter);
    initBakerProfileLinks(container);
    initLiquidityBakingLoreToggle(container);
    hydrateLiquidityBakingLore(container);
}

async function refreshLiquidityBakingMonitor({ resetScroll = false, initial = false } = {}) {
    const overlay = document.getElementById('liquidity-baking-modal');
    const body = overlay?.querySelector('.lb-body');
    if (!overlay?.classList.contains('active') || !body || _lbRefreshInFlight) return;

    _lbRefreshInFlight = true;
    overlay.classList.add('lb-refreshing');

    try {
        const data = await fetchLiquidityBakingData(LB_MODAL_BLOCK_LIMIT, { force: !initial });
        if (!overlay.classList.contains('active') || (!initial && document.hidden)) return;
        const activeFilter = body.querySelector('.lb-filter-btn.active')?.dataset.lbFilter || _lbActiveFilter;
        if (initial || resetScroll) {
            renderLiquidityBaking(data, body, activeFilter);
        } else {
            quietlyMutate(body, () => updateLiquidityBakingInPlace(data, body, activeFilter));
        }
    } catch (err) {
        if (initial) throw err;
        if (document.hidden || !overlay.classList.contains('active')) return;
        console.warn('Liquidity Baking live refresh failed', err);
        const state = document.getElementById('lb-refresh-state');
        if (state) state.textContent = 'refresh delayed';
    } finally {
        overlay.classList.remove('lb-refreshing');
        _lbRefreshInFlight = false;
    }
}

function startLiquidityBakingLiveRefresh() {
    stopLiquidityBakingLiveRefresh();
    const overlay = document.getElementById('liquidity-baking-modal');
    if (overlay) overlay.dataset.lbLive = 'true';
    _lbLiveTimer = window.setInterval(() => {
        if (document.hidden) return;
        refreshLiquidityBakingMonitor();
    }, LB_LIVE_REFRESH_MS);
    document.addEventListener('visibilitychange', handleLiquidityBakingVisibilityChange);
}

function handleLiquidityBakingVisibilityChange() {
    if (document.hidden) return;
    const overlay = document.getElementById('liquidity-baking-modal');
    if (overlay?.classList.contains('active')) refreshLiquidityBakingMonitor();
}

function stopLiquidityBakingLiveRefresh() {
    if (_lbLiveTimer) {
        window.clearInterval(_lbLiveTimer);
        _lbLiveTimer = null;
    }
    document.removeEventListener('visibilitychange', handleLiquidityBakingVisibilityChange);
    const overlay = document.getElementById('liquidity-baking-modal');
    if (overlay) overlay.dataset.lbLive = 'false';
}

export async function openLiquidityBakingMonitor({ isCurrent = () => true } = {}) {
    if (!isCurrent()) return;
    // Dismiss the entry card's info tooltip so it doesn't linger behind the modal
    document.getElementById('tooltip-liquidity-baking')?.classList.remove('is-open');
    let overlay = document.getElementById('liquidity-baking-modal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'liquidity-baking-modal';
        overlay.className = 'modal-overlay chamber-overlay lb-overlay';
        overlay.innerHTML = `
            <div class="modal-content modal-large chamber-content lb-content">
                <button class="modal-close chamber-close" aria-label="Close" style="z-index:3">&times;</button>
                <div class="chamber-body lb-body">
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        paintChamberFrame(overlay.querySelector('.lb-body'), framePlan, { label: 'Opening Liquidity Baking Monitor' });
        overlay.querySelector('.chamber-close').addEventListener('click', closeLiquidityBakingMonitor);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeLiquidityBakingMonitor(); });
    }

    overlay.classList.add('active');
    activateChamberDialog(overlay, {
        close: closeLiquidityBakingMonitor,
        dialogSelector: '.lb-content',
        label: 'Liquidity Baking Monitor',
        restoreFocusSelector: '#lb-entry-card'
    });
    lockPageScroll();
    const content = overlay.querySelector('.lb-content');
    if (content) content.scrollTop = 0;

    try {
        await refreshLiquidityBakingMonitor({ resetScroll: true, initial: true });
    if (!isCurrent() || !overlay.classList.contains('active')) return;
        startLiquidityBakingLiveRefresh();
    } catch (err) {
        if (!isCurrent()) return;
        console.error('Liquidity Baking monitor fetch error:', err);
        overlay.querySelector('.lb-body').innerHTML = `
            <div class="chamber-error">
                <div class="error-icon">⚠️</div>
                <div class="error-title">Couldn't reach Liquidity Baking data</div>
                <div class="error-detail">TzKT block data may be temporarily unavailable. Try again in a moment.</div>
                <button class="chamber-retry-btn" id="lb-retry-open">Retry</button>
            </div>
        `;
        overlay.querySelector('#lb-retry-open')?.addEventListener('click', openLiquidityBakingMonitor);
    }
}

export function closeLiquidityBakingMonitor() {
    const overlay = document.getElementById('liquidity-baking-modal');
    if (!requestChamberClose(overlay)) return;
    stopLiquidityBakingLiveRefresh();
    if (overlay) {
        overlay.classList.remove('active');
        deactivateChamberDialog(overlay);
    }
    // Clear the entry card's info tooltip too, so it isn't left stuck on screen
    document.getElementById('tooltip-liquidity-baking')?.classList.remove('is-open');
    unlockPageScroll();
}

export function initLiquidityBaking() {
    const govSection = document.getElementById('governance-section');
    const launcherBtn = document.getElementById('liquidity-baking-toggle');
    if (launcherBtn && !launcherBtn.dataset.lbWired) {
        launcherBtn.dataset.lbWired = '1';
        launcherBtn.addEventListener('click', openLiquidityBakingMonitor);
    }

    const existingCard = document.getElementById('lb-entry-card');
    if (existingCard) {
        wireChamberLauncher(existingCard, {
            open: openLiquidityBakingMonitor,
            label: 'Open Liquidity Baking Monitor',
            titleSelector: '.stat-label'
        });
        startEntryCardRefresh();
        return;
    }

    const grid = document.getElementById('chambers-grid') || govSection?.querySelector('.stats-grid');
    if (!grid) return;

    const card = document.createElement('div');
    card.id = 'lb-entry-card';
    card.className = 'stat-card chamber-entry-card lb-entry-card';
    card.innerHTML = `
        <button class="card-copy-link lb-card-copy-link" type="button" data-copy-hash="#lb" aria-label="Copy Liquidity Baking chamber link" title="Copy LB chamber link">🔗</button>
        <div class="card-info-btn" data-tooltip="liquidity-baking" aria-label="Explain Liquidity Baking monitor" title="What is this?">
            <svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd"/>
            </svg>
        </div>
        <div class="card-tooltip" id="tooltip-liquidity-baking">
            <div class="tooltip-content">
                <h4>Liquidity Baking Monitor</h4>
                <p>Liquidity Baking is Tezos' protocol-level XTZ/tzBTC liquidity subsidy. Bakers can vote ON, OFF, or PASS in each block.</p>
                <p>The EMA tracks OFF votes. At 50% or higher, the subsidy is disabled; below 50%, it can resume.</p>
                <a href="https://opentezos.com/defi/dexs/#liquidity-baking" target="_blank" rel="noopener">Learn more →</a>
            </div>
        </div>
        <div class="card-inner">
            <div class="card-front chamber-entry-front lb-entry-open-target">
                <h2 class="stat-label">LB Monitor</h2>
                <div class="stat-value lb-entry-ema" id="lb-entry-ema">${pendingText('00.0%')}</div>
                <p class="stat-description" id="lb-entry-description">${pendingText('Subsidy 00000000')}</p>
                <div class="lb-entry-meter" aria-label="OFF-vote EMA threshold">
                    <span class="lb-entry-meter-threshold" style="left:50%"></span>
                    <span class="lb-entry-meter-fill" id="lb-entry-meter-fill"></span>
                </div>
                <div class="health-live-tape lb-entry-vote-tape" id="lb-entry-vote-tape" aria-label="Latest Liquidity Baking baker votes">
                    <div class="health-live-tape-title chamber-entry-status" id="lb-entry-mini">Latest votes</div>
                    <div class="health-live-tape-rows lb-entry-vote-rows" id="lb-entry-vote-rows">
                        ${`<div class="health-live-row lb-entry-vote-row" aria-hidden="true"><span class="health-live-method lb-entry-vote-baker">${pendingText('tz1abc...defg')}</span><span class="lb-vote-badge lb-entry-vote-badge pass">${pendingText('0000')}</span></div>`.repeat(LB_ENTRY_VOTE_LIMIT)}
                    </div>
                </div>
                <div class="lb-entry-switcher-strip" id="lb-entry-switcher-strip" data-lb-sample-blocks="0" data-lb-switcher-count="0" aria-label="Recent Liquidity Baking vote switchers">
                    <div class="lb-entry-switcher-head"><span>Recent switchers</span><small data-text-pending="true">Loading sample</small></div>
                    <div class="lb-entry-switcher-empty" data-quiet-key="lb-entry-switch-loading" data-text-pending="true">Checking vote changes</div>
                </div>
            </div>
        </div>
    `;
    const priorityCard = document.getElementById('tezlink-entry-card') || document.getElementById('chamber-entry-card');
    if (priorityCard?.parentElement === grid) {
        priorityCard.after(card);
    } else {
        grid.prepend(card);
    }
    wireChamberLauncher(card, {
        open: openLiquidityBakingMonitor,
        label: 'Open Liquidity Baking Monitor',
        titleSelector: '.stat-label'
    });
    loadEntryCardStatus({ force: true });
    startEntryCardRefresh();
}

function startEntryCardRefresh() {
    const card = document.getElementById('lb-entry-card');
    if (!card || _lbEntryTimer) return;

    card.dataset.lbLive = 'true';
    card.dataset.lbRefreshInterval = String(LB_ENTRY_REFRESH_MS);
    _lbEntryTimer = window.setInterval(function refreshLiquidityBakingEntryCard() {
        if (document.hidden) return;
        loadEntryCardStatus({ force: true });
    }, LB_ENTRY_REFRESH_MS);

    if (!_lbEntryVisibilityWired) {
        _lbEntryVisibilityWired = true;
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) loadEntryCardStatus({ force: true });
        });
    }
}

async function loadEntryCardStatus({ force = false } = {}) {
    const mini = document.getElementById('lb-entry-mini');
    const ema = document.getElementById('lb-entry-ema');
    const description = document.getElementById('lb-entry-description');
    const meterFill = document.getElementById('lb-entry-meter-fill');
    const voteRows = document.getElementById('lb-entry-vote-rows');
    const switcherStrip = document.getElementById('lb-entry-switcher-strip');
    const card = mini?.closest('.lb-entry-card');
    if (!mini || _lbEntryRefreshInFlight) return;

    _lbEntryRefreshInFlight = true;
    const isBackgroundRefresh = card?.dataset.lbHasData === 'true';
    if (isBackgroundRefresh) card.classList.add('lb-entry-refreshing');
    try {
        const data = await fetchLiquidityBakingData(LB_MODAL_BLOCK_LIMIT, { force });
        const applyData = () => {
            dispatchLiquidityBakingHotSignal(data);
            const { tone, label, width } = emaDisplay(data);
            if (ema) ema.textContent = label;
            if (description) description.textContent = `Subsidy ${tone}`;
            if (voteRows) quietlySyncHtml(voteRows, renderEntryVoteTape(data.blocks));
            if (switcherStrip) quietlySyncElement(switcherStrip, renderEntrySwitcherStrip(data));
            if (meterFill) {
                meterFill.style.width = width;
                meterFill.classList.toggle('disabled', data.disabled);
                meterFill.classList.toggle('active', data.disabled === false);
            }
            mini.textContent = 'Latest votes';
            mini.classList.toggle('live', data.disabled === false);
            card?.classList.toggle('lb-subsidy-disabled', data.disabled);
            card?.classList.toggle('lb-subsidy-active', data.disabled === false);
            if (card) {
                const updatedAt = data.latest?.timestamp || Date.now();
                card.dataset.lbRefreshedAt = String(Date.now());
                card.dataset.lbLastGoodAt = String(new Date(updatedAt).getTime());
                card.dataset.lbHasData = 'true';
                card.dataset.lbLive = 'true';
                card.dataset.lbRefreshInterval = String(LB_ENTRY_REFRESH_MS);
                card.dataset.lbRefreshState = 'current';
                card.dataset.updatedLabel = formatFreshnessStamp(updatedAt, { source: 'TzKT blocks' });
                card.classList.remove('lb-entry-refresh-delayed');
                setDataFreshnessState(card, updatedAt, LB_ENTRY_REFRESH_MS * 2);
            }
        };
        if (isBackgroundRefresh && card) quietlyMutate(card, applyData);
        else applyData();
    } catch {
        const lastGoodAt = Number(card?.dataset.lbLastGoodAt);
        if (card?.dataset.lbHasData === 'true' && Number.isFinite(lastGoodAt)) {
            card.dataset.lbRefreshState = 'delayed';
            card.dataset.updatedLabel = `${formatFreshnessStamp(lastGoodAt, { source: 'TzKT blocks' })} · refresh delayed`;
            card.classList.add('lb-entry-refresh-delayed');
            setDataFreshnessState(card, lastGoodAt, LB_ENTRY_REFRESH_MS * 2);
        } else {
            if (ema) ema.textContent = '--';
            if (description) description.textContent = 'EMA unavailable';
            if (voteRows) quietlySyncHtml(voteRows, '<div class="health-live-empty lb-entry-vote-empty">Latest votes unavailable</div>');
            if (switcherStrip) {
                quietlySyncElement(switcherStrip, `
                    <div class="lb-entry-switcher-strip" id="lb-entry-switcher-strip" data-lb-sample-blocks="0" data-lb-switcher-count="0" aria-label="Recent Liquidity Baking vote switchers">
                        <div class="lb-entry-switcher-head"><span>Recent switchers</span><small>Sample unavailable</small></div>
                        <div class="lb-entry-switcher-empty" data-quiet-key="lb-entry-switch-unavailable">Vote changes unavailable</div>
                    </div>
                `);
            }
            mini.textContent = 'LB status unavailable';
            if (card) {
                card.dataset.lbRefreshState = 'unavailable';
                card.dataset.updatedLabel = 'TzKT blocks · unavailable';
            }
        }
    } finally {
        _lbEntryRefreshInFlight = false;
        if (isBackgroundRefresh && card) {
            requestAnimationFrame(() => card.classList.remove('lb-entry-refreshing'));
        }
    }
}

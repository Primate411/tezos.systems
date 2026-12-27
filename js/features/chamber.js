import { paintChamberFrame } from '../ui/chamber-frame.js';
import ballotPlan from '../ui/chamber-plans/chamber.mjs';
import betweenPlan from '../ui/chamber-plans/chamber-between.mjs';
import proposalsPlan from '../ui/chamber-plans/chamber-proposals.mjs';
import oneProposalPlan from '../ui/chamber-plans/chamber-proposals-one.mjs';
import noProposalsPlan from '../ui/chamber-plans/chamber-proposals-none.mjs';
import { governanceShape, governanceStage } from '../core/governance-stage.mjs';
import publishedStage from '../../data/governance-stage.mjs';
import { renderChamberVerdict, settleChamberArrival } from '../ui/chamber-reading.js';
import { requestChamberClose } from '../ui/chamber-accessibility.js';
/**
 * Tezos L1 Governance — Tezos Governance War Room
 * Full-screen governance modal with live voting data, baker heatmap,
 * vote momentum sparklines, and 5-stage pipeline visualization.
 * 
 * v2: Staggered animations, epoch navigation, treemap heatmap,
 *     vote projection, ambient war room effects, historical comparison,
 *     upgraded entry card with live mini-status.
 * 
 * Uses TzKT API for all governance data.
 * Keeps the live proposal window visible even before the first proposal lands.
 */

import { escapeHtml, formatFreshnessStamp, formatLiveCountdown, groupDigits, matchesTextQuery, setDataFreshnessState, startLiveTimeTicker } from '../core/utils.js';
import { ballotProposal, proposalInfo, proposalRace, supportPercent } from '../core/proposal-race.mjs';
import { closeGovernanceShare, renderExplainers, showProposalRace } from './governance-proposals.js';
import { quietlyMutate, quietlySyncElement, quietlySyncHtml } from '../core/quiet-refresh.js';
import { startChamberPolling } from '../core/chamber-polling.js';
import { versionedAsset } from '../core/asset-version.js';
import { ensureChamberStylesheet } from '../ui/chamber-styles.js';
import { API_URLS } from '../core/config.js';
import { loadDataAsset } from '../core/data-assets.js';
import { fetchCurrentVotingPeriod, fetchWithDeadline } from '../core/api.js';
import { activateChamberDialog, deactivateChamberDialog, wireChamberLauncher } from '../ui/chamber-accessibility.js';

const TZKT = API_URLS.tzkt;
const HISTORY_CONTEXT_ROWS = 20;
const CHAMBER_ENTRY_REFRESH_MS = 60000;
const CHAMBER_LIVE_REFRESH_MS = 15000;
const BALLOT_PREVIEW_SIZE = 6;
const CHAMBER_PERIOD_REFRESH_MS = 60_000;
let stopPeriodPolling;
const CHAMBER_MARK_SVG = '<svg class="chamber-entry-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M12 25h40M18 25v25M30 25v25M42 25v25M14 50h36M10 56h44M32 8l22 12H10L32 8Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const LIVE_PROPOSAL_CONTEXT = [
    {
        match: ['psushuai9qapm5tgj1jpuvgkdxz5gykdnevs6rh8suvrarvzlcy', 'ushuaia'],
        href: 'https://forum.tezosagora.org/t/ushuaia-psushuai9/7045',
        bullets: [
            'DAL bandwidth jumps to 10 MB/s, with dynamic attestation lag targeting faster L1 confirmation for DAL-backed apps.',
            'Rollup PVM features can move with Etherlink governance, and WASM PVM V6 lays groundwork for a faster storage backend.',
            'Testnet-only flags let builders trial protocol-native liquid staking and tz5 post-quantum user keys before mainnet activation.'
        ]
    }
];

let _chamberEntryTimer = null;
let _chamberEntryVisibilityWired = false;
let _chamberEntryRefreshInFlight = false;

const STAGES = [
    {
        key: 'proposal',
        label: 'Proposal',
        icon: '📜',
        detail: 'Only a sole leader that meets the proposal quorum advances.'
    },
    {
        key: 'exploration',
        label: 'Exploration',
        icon: '🔍',
        detail: 'First on-chain ballot. The proposal needs quorum and 80% Yay supermajority.'
    },
    {
        key: 'testing',
        label: 'Cooldown',
        icon: '⏳',
        detail: 'No baker ballots. The proposal is tested and reviewed before the final vote.'
    },
    {
        key: 'promotion',
        label: 'Promotion',
        icon: '🗳️',
        detail: 'Final on-chain ballot. Passing again clears the protocol for activation.'
    },
    {
        key: 'adoption',
        label: 'Adoption',
        icon: '🚀',
        detail: 'The approved protocol activates after the final vote clears.'
    }
];

function isBallotPeriod(periodOrKind) {
    const kind = typeof periodOrKind === 'string' ? periodOrKind : periodOrKind?.kind;
    return kind === 'exploration' || kind === 'promotion';
}

function periodTitle(kind) {
    const labels = {
        proposal: 'Proposal',
        exploration: 'Exploration',
        testing: 'Cooldown',
        cooldown: 'Cooldown',
        promotion: 'Promotion',
        adoption: 'Adoption'
    };
    return labels[kind] || kind || 'Unknown';
}

function votePeriodTitle(period) {
    return period?.kind === 'promotion' ? 'Promotion' : 'Exploration';
}

function isSamePeriod(a, b) {
    return a?.index !== undefined && b?.index !== undefined && a.index === b.index;
}

function chooseVotePeriod(epoch, currentPeriod = null) {
    const periods = epoch?.periods || [];
    if (currentPeriod?.status === 'active' && isBallotPeriod(currentPeriod)) {
        return periods.find(p => p.index === currentPeriod.index) || currentPeriod;
    }

    return [...periods]
        .filter(isBallotPeriod)
        .sort((a, b) => (b.index || 0) - (a.index || 0))[0] || null;
}

let _chamberCache = {};
let _chamberCacheTime = {};
const CACHE_TTL = 60000;
let _currentEpochIndex = null;
let _latestEpochIndex = null;
let _earliestEpochIndex = 1;
let _savedBodyOverflow = null;
let _savedHtmlOverflow = null;
let _savedBodyPosition = null;
let _savedBodyTop = null;
let _savedBodyWidth = null;
let _savedScrollY = 0;
let _protocolHistoryPromise = null;
let _governanceVotesPromise = null;
let _governanceReportPromise = null;
let governanceShareBusy = false;
const _ballotTimelinePromises = new Map();

function lockPageScrollForChamber() {
    if (_savedBodyOverflow !== null) return;
    _savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    _savedBodyOverflow = document.body.style.overflow;
    _savedHtmlOverflow = document.documentElement.style.overflow;
    _savedBodyPosition = document.body.style.position;
    _savedBodyTop = document.body.style.top;
    _savedBodyWidth = document.body.style.width;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.top = `-${_savedScrollY}px`;
    document.body.style.width = '100%';
}

function unlockPageScrollForChamber() {
    if (_savedBodyOverflow === null) return;
    document.body.style.overflow = _savedBodyOverflow;
    document.documentElement.style.overflow = _savedHtmlOverflow || '';
    document.body.style.position = _savedBodyPosition || '';
    document.body.style.top = _savedBodyTop || '';
    document.body.style.width = _savedBodyWidth || '';
    const previousScrollBehavior = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, _savedScrollY);
    document.documentElement.style.scrollBehavior = previousScrollBehavior;
    _savedBodyOverflow = null;
    _savedHtmlOverflow = null;
    _savedBodyPosition = null;
    _savedBodyTop = null;
    _savedBodyWidth = null;
    _savedScrollY = 0;
}

async function fetchJson(url) {
    // TzKT may queue a background read while the user opens another chamber.
    // Start the network deadline at dispatch and cover the JSON body too.
    return fetchWithDeadline(url, {
        cache: 'no-store',
        __tezosSystemsSurface: '#chamber-modal.active, #chamber-entry-card'
    }, 12000, response => {
        if (!response.ok) throw new Error(`Governance request failed (${response.status}) for ${url}`);
        return response.json();
    });
}

// A roster is usable for individual decisions only when it reconciles to
// the same period snapshot. A ballot arriving between pages can invalidate it.
async function fetchBallotRoster(period, visible = null) {
    if (!period) return [];
    const expected = period.totalBakers;
    if (!Number.isSafeInteger(expected) || expected <= 0 || expected > 10000) return null;
    const voters = [];
    const addresses = new Set();
    const limit = 250;
    while (voters.length < expected) {
        if (visible && !visible()) return null;
        const page = await fetchJson(`${TZKT}/voting/periods/${period.index}/voters?sort.desc=votingPower&limit=${limit}&offset=${voters.length}`);
        if (!Array.isArray(page) || page.length !== Math.min(limit, expected - voters.length)) return null;
        for (const voter of page) {
            const address = voter?.delegate?.address;
            if (!address || addresses.has(address) || !Number.isSafeInteger(voter.votingPower) || voter.votingPower < 0
                || !['none', 'voted_yay', 'voted_nay', 'voted_pass'].includes(voter.status)) return null;
            addresses.add(address);
            voters.push(voter);
        }
    }
    const power = (rows) => rows.reduce((sum, row) => sum + row.votingPower, 0);
    if (power(voters) !== period.totalVotingPower) return null;
    for (const vote of ['yay', 'nay', 'pass']) {
        const rows = voters.filter((voter) => voter.status === `voted_${vote}`);
        if (rows.length !== period[`${vote}Ballots`] || power(rows) !== period[`${vote}VotingPower`]) return null;
    }
    return voters;
}

const ensureProposalStyles = () => ensureChamberStylesheet('l1-proposals-css', versionedAsset('/css/governance-proposals.min.css'));

async function fetchEpochData(epochIndex, currentPeriod = null, periodIndex = null) {
    const [epoch, baseProtocols, report] = await Promise.all([
        fetchJson(`${TZKT}/voting/epochs/${epochIndex}`),
        loadProtocolHistory(),
        loadGovernanceReport()
    ]);
    const protocols = withActiveProposalName(baseProtocols, report);
    const race = currentPeriod?.kind === 'proposal' && currentPeriod.status === 'active'
        ? proposalRace(epoch, currentPeriod) : null;
    if (race) await ensureProposalStyles();
    const proposal = race ? race.leader : ballotProposal(epoch, currentPeriod);
    if (!race && currentPeriod?.status === 'active' && proposalInfo(proposal?.hash)) await ensureProposalStyles();
    const votePeriod = periodIndex === null
        ? (race ? null : chooseVotePeriod(epoch, currentPeriod))
        : epoch.periods?.find((period) => period.index === periodIndex && isBallotPeriod(period));
    if (periodIndex !== null && !votePeriod) throw new Error('Requested ballot is missing from its epoch');
    const previousVotePeriod = votePeriod?.kind === 'promotion'
        ? epoch.periods?.find((period) => period.kind === 'exploration' && period.index < votePeriod.index) || null : null;
    const [voters, previousVoters] = await Promise.all([votePeriod, previousVotePeriod].map((period) =>
        fetchBallotRoster(period).catch(() => null)));
    return { epoch, proposal, race, votePeriod, voters, previousVotePeriod, previousVoters, protocols, report };
}

async function fetchChamberData(epochIndex, periodIndex = null) {
    if (periodIndex !== null) {
        const data = await fetchEpochData(epochIndex, null, periodIndex).catch(() => null);
        if (!data) return null;
        _currentEpochIndex = epochIndex;
        return { ...data, isLive: false, isLiveVote: false, currentPeriod: null };
    }
    if (epochIndex && epochIndex === _latestEpochIndex) epochIndex = null;
    if (epochIndex && !_chamberCache[epochIndex]?.isLive && _chamberCache[epochIndex]?.voters && _chamberCache[epochIndex]?.previousVoters && (Date.now() - _chamberCacheTime[epochIndex]) < CACHE_TTL) {
        _currentEpochIndex = epochIndex;
        return _chamberCache[epochIndex];
    }
    
    try {
        if (!epochIndex) {
            const currentPeriod = await fetchCurrentVotingPeriod({ force: true });
            rememberStage(currentPeriod);
            let activeEpoch = null;
            let isLive = false;
            
            if (currentPeriod.status === 'active') {
                activeEpoch = currentPeriod.epoch;
                isLive = true;
            }
            
            if (!activeEpoch) {
                const epochs = await fetchJson(`${TZKT}/voting/epochs?sort.desc=id&limit=10`);
                _latestEpochIndex = epochs[0]?.index || 83;
                const lastComplete = epochs.find(e => e.status === 'completed');
                activeEpoch = lastComplete ? lastComplete.index : 83;
            } else {
                _latestEpochIndex = activeEpoch;
            }
            
            epochIndex = activeEpoch;
            const data = await fetchEpochData(epochIndex, currentPeriod);
            data.isLive = isLive;
            data.isLiveVote = isLive && isBallotPeriod(currentPeriod) && isSamePeriod(currentPeriod, data.votePeriod);
            data.currentPeriod = currentPeriod;
            
            _chamberCache[epochIndex] = data;
            _chamberCacheTime[epochIndex] = Date.now();
            _currentEpochIndex = epochIndex;
            return data;
        }
        
        const data = await fetchEpochData(epochIndex);
        data.isLive = false;
        data.isLiveVote = false;
        data.currentPeriod = null;
        
        _chamberCache[epochIndex] = data;
        _chamberCacheTime[epochIndex] = Date.now();
        _currentEpochIndex = epochIndex;
        return data;
    } catch (err) {
        console.error('Chamber: fetch failed', err);
        return null;
    }
}

async function fetchBallotTimeline(periodIndex, visible = null) {
    // Only completed ballots can be reused across reads.
    if (!visible && _ballotTimelinePromises.has(periodIndex)) return _ballotTimelinePromises.get(periodIndex);

    // Fetch all ballot operations for a period, sorted by time
    // TzKT returns max 10000 per call, paginate if needed
    const promise = (async () => {
        const allBallots = [];
        let offset = 0;
        const limit = 1000;

        while (true) {
            if (visible && !visible()) return null;
            const url = `${TZKT}/operations/ballots?period=${periodIndex}&sort.asc=id&limit=${limit}&offset=${offset}`;
            const batch = await fetchJson(url);
            if (!Array.isArray(batch)) throw new Error('Missing ballot operation page');
            if (!batch.length) break;
            allBallots.push(...batch);
            if (batch.length < limit) break;
            offset += limit;
            // Safety: cap at 10k ballots
            if (offset >= 10000) break;
        }

        return allBallots.sort((a, b) => (new Date(a.timestamp) - new Date(b.timestamp)) || ((a.id || 0) - (b.id || 0)));
    })().catch(err => {
        if (!visible) _ballotTimelinePromises.delete(periodIndex);
        throw err;
    });

    if (!visible) _ballotTimelinePromises.set(periodIndex, promise);
    return promise;
}

function fmtPower(mutez) {
    const xtz = mutez / 1e6;
    if (xtz >= 1e6) return `${(xtz / 1e6).toFixed(1)}M`;
    if (xtz >= 1e3) return `${(xtz / 1e3).toFixed(0)}K`;
    return xtz.toFixed(0);
}

function fmtCountdown(endTime) {
    return formatLiveCountdown(endTime);
}

function liveCountdownAttrs(endTime, options = {}) {
    if (!endTime) return '';
    const attrs = [
        `data-live-countdown="${escapeHtml(endTime)}"`,
        options.prefix ? `data-live-prefix="${escapeHtml(options.prefix)}"` : '',
        options.suffix ? `data-live-suffix="${escapeHtml(options.suffix)}"` : '',
        options.ended ? `data-live-ended="${escapeHtml(options.ended)}"` : '',
        options.empty ? `data-live-empty="${escapeHtml(options.empty)}"` : ''
    ].filter(Boolean).join(' ');
    return ` ${attrs}`;
}

function validDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function fmtShortDate(value, includeYear = false) {
    const date = validDate(value);
    if (!date) return '';
    const opts = { month: 'short', day: 'numeric', timeZone: 'UTC' };
    if (includeYear) opts.year = 'numeric';
    return date.toLocaleDateString('en-US', opts);
}

function fmtBallotTime(value) {
    const date = validDate(value);
    if (!date) return 'time n/a';
    return date.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'UTC'
    });
}

function fmtUtcDateTime(value) {
    const date = validDate(value);
    if (!date) return '';
    return date.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'UTC'
    });
}

function fmtDateRange(startTime, endTime, includeYear = false) {
    const start = validDate(startTime);
    const end = validDate(endTime);
    if (!start && !end) return '';
    if (!start) return `Ends ${fmtShortDate(endTime, includeYear)}`;
    if (!end) return `Starts ${fmtShortDate(startTime, includeYear)}`;
    const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
    const startText = fmtShortDate(startTime, includeYear && !sameYear);
    const endText = fmtShortDate(endTime, includeYear);
    return `${startText} - ${endText}`;
}

function fmtDurationBetween(startTime, endTime) {
    const start = validDate(startTime);
    const end = validDate(endTime);
    if (!start || !end) return '';
    const diff = end - start;
    if (diff <= 0) return '';
    const days = Math.floor(diff / 86400000);
    const hours = Math.floor((diff % 86400000) / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
    return `${minutes}m`;
}

function periodStatusText(period, isLive) {
    if (!period) return 'Upcoming';
    if (period.status === 'active') {
        return isLive && period.endTime ? `${fmtCountdown(period.endTime)} left` : 'Active';
    }
    if (period.status === 'success') return period.kind === 'proposal' ? 'Selected' : 'Passed';
    if (period.status === 'no_proposals') return 'No proposal';
    if (period.status === 'no_quorum') return 'No quorum';
    if (period.status === 'no_supermajority') return 'No supermajority';
    if (period.status === 'failed') return 'Failed';
    return period.status ? periodTitle(period.status) : 'Recorded';
}

function calcSupermajority(period) {
    const yay = period?.yayVotingPower;
    const nay = period?.nayVotingPower;
    if (![yay, nay].every(Number.isFinite) || yay + nay <= 0) return null;
    return (yay / (yay + nay)) * 100;
}

function protocolHashMatches(hash, prefix) {
    if (!hash || !prefix) return false;
    return hash.startsWith(prefix) || hash.startsWith(prefix.slice(0, 8)) || prefix.startsWith(hash.slice(0, 8));
}

function protocolFromHash(hash, protocols = []) {
    const known = proposalInfo(hash);
    if (known) return known;
    const fromData = protocols.find(p => protocolHashMatches(hash, p.hash));
    if (fromData) return fromData;
    return null;
}

function extractProtoName(hash, protocols = []) {
    const protocol = protocolFromHash(hash, protocols);
    if (protocol?.name) return protocol.name;
    return hash.slice(0, 12) + '…';
}

async function loadProtocolHistory() {
    if (!_protocolHistoryPromise) {
        _protocolHistoryPromise = loadDataAsset('protocolData')
            .then(data => Array.isArray(data.protocols) ? data.protocols : [])
            .catch(err => {
                console.warn('Chamber: protocol history unavailable', err);
                return [];
            });
    }
    return _protocolHistoryPromise;
}

async function loadGovernanceVotes() {
    if (!_governanceVotesPromise) {
        _governanceVotesPromise = loadDataAsset('governanceVotes')
            .catch(err => {
                console.warn('Chamber: local governance vote history unavailable', err);
                return null;
            });
    }
    return _governanceVotesPromise;
}

async function loadGovernanceReport() {
    if (!_governanceReportPromise) {
        _governanceReportPromise = loadDataAsset('governanceReport')
            .catch(err => {
                console.warn('Chamber: governance report unavailable', err);
                return null;
            });
    }
    return _governanceReportPromise;
}

/**
 * Resolve a live, not-yet-activated proposal (e.g. one in its Promotion period)
 * by name without polluting the activated-protocol timeline. The refresh report
 * carries the canonical proposalName/proposalHash; inject a name-only lookup entry
 * so Tezos L1 Governance shows e.g. "Ushuaia" instead of a raw PsUshuai9… hash. Harmless
 * for historical epochs — the synthetic hash simply won't match their proposals.
 */
function withActiveProposalName(protocols, report) {
    const gov = report?.currentGovernance;
    const hash = gov?.proposalHash;
    const name = gov?.proposalName;
    if (!hash || !name) return protocols;
    if (protocols.some(p => protocolHashMatches(hash, p.hash))) return protocols;
    return [...protocols, { name, hash, active: true }];
}

// ─── Pipeline with staggered animation ───

function renderPipeline(epoch, isLive) {
    const periodMap = {};
    (epoch.periods || []).forEach(p => { periodMap[normalizedGovernanceStage(p.kind)] = p; });
    
    return STAGES.map((stage, i) => {
        const period = periodMap[stage.key];
        let stateClass = 'future';
        let statusText = 'Upcoming';
        let dateText = stage.key === 'adoption' ? 'After Promotion' : 'Pending dates';
        let durationText = '';
        
        if (period) {
            if (period.status === 'active') {
                stateClass = 'active';
                statusText = periodStatusText(period, isLive);
            } else if (period.status === 'success' || period.status === 'no_proposals') {
                stateClass = 'completed';
                statusText = periodStatusText(period, isLive);
            } else if (period.status === 'no_quorum' || period.status === 'no_supermajority') {
                stateClass = 'failed';
                statusText = periodStatusText(period, isLive);
            } else {
                statusText = periodStatusText(period, isLive);
            }
            dateText = fmtDateRange(period.startTime, period.endTime);
            durationText = fmtDurationBetween(period.startTime, period.endTime);
        }
        
        const delay = i * 120;
        
        return `
            <div class="chamber-stage ${stateClass} chamber-anim-fade" data-stage="${stage.key}" style="animation-delay:${delay}ms">
                <div class="stage-icon">${stage.icon}</div>
                <div class="stage-label">${stage.label}</div>
                <div class="stage-status">${escapeHtml(statusText)}</div>
                <div class="stage-dates">${escapeHtml(dateText || 'Pending dates')}</div>
                <div class="stage-duration">${durationText ? `${escapeHtml(durationText)} total` : escapeHtml(stage.key === 'adoption' ? 'if approved' : 'not scheduled')}</div>
                ${stateClass === 'active' && isLive ? '<div class="stage-pulse"></div>' : ''}
            </div>
            ${i < STAGES.length - 1 ? `<div class="stage-connector ${stateClass === 'completed' ? 'completed' : ''} chamber-anim-fade" style="animation-delay:${delay + 60}ms"><div class="connector-fill"></div></div>` : ''}
        `;
    }).join('');
}

function renderGovernanceProcess(epoch, { compact = false } = {}) {
    const startTime = epoch?.startTime || epoch?.periods?.[0]?.startTime;
    const endTime = epoch?.endTime || [...(epoch?.periods || [])].reverse().find(p => p.endTime)?.endTime;
    const rangeText = fmtDateRange(startTime, endTime, true) || 'Dates unavailable';
    const durationText = fmtDurationBetween(startTime, endTime);
    const activePeriod = (epoch?.periods || []).find(p => p.status === 'active');
    const activeLabel = activePeriod ? periodTitle(activePeriod.kind) : 'Historical epoch';

    const processBody = `
            <div class="chamber-process-summary">
                <div>
                    <span class="process-kicker">Governance process</span>
                    <h3>Proposal to activation path</h3>
                </div>
                <div class="process-window">
                    <span>Epoch ${escapeHtml(String(epoch?.index || ''))} · ${escapeHtml(activeLabel)}</span>
                    <strong>${escapeHtml(rangeText)}</strong>
                    ${durationText ? `<small>${escapeHtml(durationText)} visible window</small>` : ''}
                </div>
            </div>
            <p class="process-brief">Bakers select a proposal, run an Exploration vote, pause for Cooldown testing, then hold the final Promotion vote before Adoption.</p>
            <div class="chamber-process-steps">
                ${STAGES.map(stage => `
                    <div class="process-step">
                        <span class="process-step-label">${stage.icon} ${escapeHtml(stage.label)}</span>
                        <span>${escapeHtml(stage.detail)}</span>
                    </div>
                `).join('')}
            </div>
    `;

    if (compact) {
        return `
            <details class="chamber-process-card chamber-process-card-compact chamber-anim-fade" aria-label="Tezos governance process" style="animation-delay:620ms">
                <summary>How Tezos governance works</summary>
                ${processBody}
            </details>
        `;
    }

    return `
        <section class="chamber-process-card chamber-anim-fade" aria-label="Tezos governance process" style="animation-delay:80ms">
            ${processBody}
        </section>
    `;
}

// ─── Supermajority gauge with sweep animation ───

function renderSupermajorityGauge(period, data = {}, quiet = false) {
    const pct = calcSupermajority(period);
    if (pct === null) return '<div class="chamber-gauge-empty">No vote data</div>';
    
    const yay = period.yayVotingPower || 0;
    const nay = period.nayVotingPower || 0;
    const pass = period.passVotingPower || 0;
    const threshold = period.supermajority ?? 80;
    const passed = pct >= threshold;
    const isLiveVote = Boolean(data.isLiveVote && isSamePeriod(data.currentPeriod, period));
    const resultLabel = `${votePeriodTitle(period)} ${isLiveVote ? 'live vote' : 'result'}`;
    const contextLabel = isLiveVote
        ? 'Ballots are open now'
        : data.currentPeriod?.kind === 'testing'
            ? 'No ballots are open during Cooldown'
            : period.status === 'success'
                ? 'Completed on-chain vote'
                : 'Recorded on-chain vote';
    
    const radius = 80, cx = 100, cy = 100;
    const startAngle = -180;
    
    function polar(angle) {
        const rad = (angle * Math.PI) / 180;
        return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
    }
    function arc(s, e) {
        const sp = polar(s), ep = polar(e);
        return `M ${sp.x} ${sp.y} A ${radius} ${radius} 0 ${(e - s) > 180 ? 1 : 0} 1 ${ep.x} ${ep.y}`;
    }
    
    const valAngle = startAngle + (pct / 100) * 180;
    const thrAngle = startAngle + (threshold / 100) * 180;
    const thrPos = polar(thrAngle);
    const arcLength = (Math.abs(valAngle - startAngle) / 180) * Math.PI * radius;
    
    return `
        <div class="chamber-gauge chamber-anim-fade" style="animation-delay:200ms">
            <div class="gauge-context-label">${escapeHtml(resultLabel)}</div>
            <div class="gauge-context-meta">${escapeHtml(contextLabel)}</div>
            <svg viewBox="0 0 200 115" class="gauge-svg">
                <path d="${arc(startAngle, 0)}" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="14" stroke-linecap="round"/>
                <path d="${arc(startAngle, valAngle)}" fill="none" stroke="${passed ? 'var(--accent-cyan)' : 'var(--accent-pink)'}" stroke-width="14" stroke-linecap="round" class="gauge-arc ${passed ? 'passed' : 'failing'} gauge-sweep" style="stroke-dasharray:${arcLength};stroke-dashoffset:${quiet ? 0 : arcLength}"/>
                <line x1="${thrPos.x}" y1="${thrPos.y - 10}" x2="${thrPos.x}" y2="${thrPos.y + 10}" stroke="var(--accent-purple)" stroke-width="2.5" opacity="0.9"/>
            </svg>
            <div class="gauge-center">
                <div class="gauge-value ${passed ? 'passed' : 'failing'}" data-target="${pct.toFixed(1)}">${quiet ? pct.toFixed(1) : '0.0'}%</div>
                <div class="gauge-sublabel">Supermajority</div>
            </div>
            <div class="gauge-threshold-note">80% threshold · Yay / (Yay + Nay)</div>
            <div class="gauge-legend">
                <span class="legend-yay">🟢 YAY ${fmtPower(yay)}</span>
                <span class="legend-nay">🔴 NAY ${fmtPower(nay)}</span>
                <span class="legend-pass">🟡 PASS ${fmtPower(pass)}</span>
            </div>
            <div class="chamber-tooltip-hint">80% of voting stake must vote Yay (excluding Pass) for the proposal to advance</div>
        </div>
    `;
}

// ─── Quorum bar ───

function renderQuorumBar(period, quiet = false) {
    const quorum = calcEntryParticipation(period);
    const required = period.ballotsQuorum;
    if (quorum === null || !Number.isFinite(required)) return '<div class="quorum-meta">Quorum unavailable</div>';
    const passed = quorum >= required;
    const votedCount = calcEntryBallots(period);
    
    return `
        <div class="chamber-quorum chamber-anim-fade" style="animation-delay:400ms">
            <div class="quorum-header">
                <span class="quorum-title">${escapeHtml(votePeriodTitle(period))} Quorum</span>
                <span class="quorum-value ${passed ? 'passed' : 'failing'}">${quorum.toFixed(2)}% / ${required.toFixed(2)}% required</span>
            </div>
            <div class="quorum-bar-track">
                <div class="quorum-bar-fill ${passed ? 'passed' : 'failing'} quorum-animate" style="width: ${quiet ? Math.min(quorum, 100) : 0}%" data-target-width="${Math.min(quorum, 100)}%"></div>
                <div class="quorum-threshold" style="left: ${required}%"></div>
            </div>
            <div class="quorum-meta">${votedCount !== null && Number.isSafeInteger(period.totalBakers) ? `${votedCount} of ${period.totalBakers} bakers voted` : 'Baker count unavailable'}</div>
            <div class="chamber-tooltip-hint">Quorum measures participating voting power, including Pass.</div>
        </div>
    `;
}

// ─── Treemap heatmap with cascade animation ───

function renderBakerHeatmap(voters) {
    if (!voters?.length) return '';
    const sorted = [...voters].sort((a, b) => b.votingPower - a.votingPower);
    const top = sorted.slice(0, 50);
    const maxPower = top[0]?.votingPower || 1;
    
    const cells = top.map((v, idx) => {
        const ratio = v.votingPower / maxPower;
        const sqrtRatio = Math.sqrt(ratio);
        const size = Math.max(18, Math.round(sqrtRatio * 64));
        let colorClass = 'not-voted';
        if (v.status === 'voted_yay') colorClass = 'voted-yay';
        else if (v.status === 'voted_nay') colorClass = 'voted-nay';
        else if (v.status === 'voted_pass') colorClass = 'voted-pass';
        const address = v.delegate.address || '';
        const name = escapeHtml(v.delegate.alias || address.slice(0, 8) + '…');
        const delay = 300 + idx * 30;
        
        return `<a class="heatmap-cell ${colorClass} heatmap-cascade" href="https://tzkt.io/${escapeHtml(address)}" target="_blank" rel="noopener" style="width:${size}px;height:${size}px;animation-delay:${delay}ms" title="${name}: ${fmtPower(v.votingPower)} ꜩ — ${v.status === 'none' ? 'NOT VOTED' : v.status.replace('voted_', '').toUpperCase()}">
            ${size >= 32 ? `<span class="heatmap-label">${name.length > 6 ? name.slice(0, 5) + '…' : name}</span>` : ''}
        </a>`;
    }).join('');
    
    const yayCt = top.filter(v => v.status === 'voted_yay').length;
    const nayCt = top.filter(v => v.status === 'voted_nay').length;
    const passCt = top.filter(v => v.status === 'voted_pass').length;
    const noneCt = top.filter(v => v.status === 'none').length;
    
    return `
        <div class="chamber-heatmap chamber-anim-fade" style="animation-delay:300ms">
            <div class="heatmap-title">Baker Consensus Heatmap</div>
            <div class="heatmap-subtitle">Top 50 bakers · Box size approximates stake power · Color = vote</div>
            <div class="heatmap-scale">Largest: ${fmtPower(sorted[0]?.votingPower || 0)} ꜩ · Smallest shown: ${fmtPower(top[top.length - 1]?.votingPower || 0)} ꜩ</div>
            <div class="heatmap-grid">${cells}</div>
            <div class="heatmap-mobile-summary">
                <span>🟢 ${yayCt}</span>
                <span>🔴 ${nayCt}</span>
                <span>🟡 ${passCt}</span>
                <span>⬜ ${noneCt}</span>
            </div>
            <div class="heatmap-legend">
                <span class="legend-item"><span class="dot voted-yay"></span>Yay</span>
                <span class="legend-item"><span class="dot voted-nay"></span>Nay</span>
                <span class="legend-item"><span class="dot voted-pass"></span>Pass</span>
                <span class="legend-item"><span class="dot not-voted"></span>Not voted</span>
            </div>
        </div>
    `;
}

// ─── Momentum sparkline with projection ───

function renderMomentumSparkline(voters, isLiveVote, votePeriod) {
    if (!voters?.length) return '';
    const voted = voters.filter(v => v.status !== 'none');
    const total = voters.length;
    const totalPower = voters.reduce((s, v) => s + v.votingPower, 0);
    const cumPower = voted.reduce((s, v) => s + v.votingPower, 0);
    
    let projectionHtml = '';
    if (isLiveVote && votePeriod?.endTime) {
        const now = new Date();
        const start = new Date(votePeriod.startTime);
        const end = new Date(votePeriod.endTime);
        const elapsed = now - start;
        const duration = end - start;
        const pctElapsed = Math.min(elapsed / duration, 1);
        
        if (pctElapsed > 0.05 && pctElapsed < 1) {
            const currentParticipation = cumPower / totalPower;
            const projectedParticipation = Math.min(currentParticipation / pctElapsed, 1);
            const projPct = (projectedParticipation * 100).toFixed(1);
            
            const supermajority = calcSupermajority(votePeriod);
            const known = Number.isFinite(supermajority) && Number.isFinite(votePeriod.ballotsQuorum);
            const onTarget = known && supermajority >= (votePeriod.supermajority ?? 80)
                && projectedParticipation * 100 >= votePeriod.ballotsQuorum;
            const projStatus = !known ? 'UNAVAILABLE' : onTarget ? 'ON PACE' : 'AT RISK';
            const projClass = !known ? '' : onTarget ? 'proj-passing' : 'proj-risk';
            
            projectionHtml = `
                <div class="chamber-projection ${projClass}">
                    <span class="proj-label">\u26a1 Projected</span>
                    <span class="proj-value">${projStatus}</span>
                    <span class="proj-detail">${projPct}% participation by period end \u00b7 ${Math.round((1 - pctElapsed) * 100)}% time remaining</span>
                </div>
            `;
        }
    }
    
    // Render placeholder, then async-fill with time-ordered ballot data
    const periodIdx = votePeriod?.index;
    const startTime = votePeriod?.startTime;
    const endTime = votePeriod?.endTime;
    const quorumRequired = votePeriod?.ballotsQuorum;
    const quorumY = Number.isFinite(quorumRequired)
        ? Math.max(0, Math.min(60, 60 - (quorumRequired * 0.6)))
        : null;
    
    // Live ballots supply both the list and chart from the same receipt.
    if (periodIdx && !isLiveVote) {
        setTimeout(() => fillMomentumTimeline(periodIdx, totalPower, startTime, endTime, voted.length), 100);
    }
    
    return `
        <div class="chamber-momentum chamber-anim-fade" style="animation-delay:500ms">
            <div class="momentum-title">Vote Momentum</div>
            <div class="momentum-subtitle">${voted.length} of ${total} bakers \u00b7 ${(cumPower / totalPower * 100).toFixed(1)}% of stake</div>
            <div id="momentum-chart-container" style="position:relative;min-height:80px">
                <div class="momentum-loading" id="momentum-loading"><span data-text-pending="true">Loading timeline\u2026</span></div>
                <svg viewBox="-30 -8 335 80" class="momentum-svg" id="momentum-svg" data-period="${escapeHtml(String(periodIdx))}" preserveAspectRatio="none" style="display:none">
                    <defs>
                        <linearGradient id="momentumGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--accent-cyan)"/><stop offset="100%" stop-color="transparent"/></linearGradient>
                    </defs>
                    <text x="-4" y="4" fill="var(--text-tertiary, #555)" font-size="7" text-anchor="end" font-family="JetBrains Mono, monospace">100%</text>
                    <text x="-4" y="32" fill="var(--text-tertiary, #555)" font-size="7" text-anchor="end" font-family="JetBrains Mono, monospace">50%</text>
                    <text x="-4" y="62" fill="var(--text-tertiary, #555)" font-size="7" text-anchor="end" font-family="JetBrains Mono, monospace">0%</text>
                    <text x="0" y="72" fill="var(--text-tertiary, #555)" font-size="7" font-family="JetBrains Mono, monospace" id="momentum-x-start"></text>
                    <text x="300" y="72" fill="var(--text-tertiary, #555)" font-size="7" text-anchor="end" font-family="JetBrains Mono, monospace" id="momentum-x-end"></text>
                    <line x1="0" y1="30" x2="300" y2="30" stroke="rgba(255,255,255,0.04)" stroke-width="0.5"/>
                    ${quorumY !== null ? `<line class="momentum-quorum-line" x1="0" y1="${quorumY.toFixed(2)}" x2="300" y2="${quorumY.toFixed(2)}"/><text x="300" y="${Math.max(8, quorumY - 3).toFixed(2)}" fill="var(--chamber-watch-color, #f5b84b)" font-size="7" text-anchor="end" font-family="JetBrains Mono, monospace">quorum ${quorumRequired.toFixed(1)}%</text>` : ''}
                    <path id="momentum-area" fill="url(#momentumGrad)" opacity="0.3"/>
                    <path id="momentum-line" fill="none" stroke="var(--accent-cyan)" stroke-width="2"/>
                </svg>
            </div>
            ${projectionHtml}
        </div>
    `;
}

async function fillMomentumTimeline(periodIndex, totalPower, startTime, endTime, expectedCount, liveBallots = null) {
    const loading = document.getElementById('momentum-loading');
    const svg = document.getElementById('momentum-svg');
    if (!svg || svg.dataset.period !== String(periodIndex)) return;

    try {
        const ballots = liveBallots || await fetchBallotTimeline(periodIndex);
        if (!svg.isConnected) return;
        if (ballots.length !== expectedCount) {
            if (loading) loading.textContent = 'Ballot timeline incomplete';
            return;
        }
        if (!ballots.length) {
            if (loading) loading.textContent = 'No ballot data';
            return;
        }
        
        const start = new Date(startTime).getTime();
        const end = new Date(endTime).getTime();
        const duration = end - start;
        
        // Build cumulative power over time
        let cumPower = 0;
        const timePoints = [{ t: 0, pct: 0 }]; // start at 0
        
        for (const b of ballots) {
            cumPower += b.votingPower;
            const t = (new Date(b.timestamp).getTime() - start) / duration;
            timePoints.push({ t: Math.min(t, 1), pct: cumPower / totalPower * 100 });
        }
        
        // Downsample to ~100 points for smooth rendering
        const maxPoints = 100;
        let sampled = timePoints;
        if (timePoints.length > maxPoints) {
            const step = Math.floor(timePoints.length / maxPoints);
            sampled = [];
            for (let i = 0; i < timePoints.length; i += step) {
                sampled.push(timePoints[i]);
            }
            // Always include the last point
            if (sampled[sampled.length - 1] !== timePoints[timePoints.length - 1]) {
                sampled.push(timePoints[timePoints.length - 1]);
            }
        }
        
        const w = 300, h = 60;
        const pathD = sampled.map((p, i) => {
            const x = (p.t * w).toFixed(1);
            const y = (h - p.pct / 100 * h).toFixed(1);
            return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
        }).join(' ');
        
        const lastPt = sampled[sampled.length - 1];
        const areaD = pathD + ` L ${(lastPt.t * w).toFixed(1)} ${h} L 0 ${h} Z`;
        
        // Calculate path length for draw animation
        let pathLen = 0;
        for (let i = 1; i < sampled.length; i++) {
            const dx = (sampled[i].t - sampled[i-1].t) * w;
            const dy = (sampled[i].pct - sampled[i-1].pct) / 100 * h;
            pathLen += Math.sqrt(dx * dx + dy * dy);
        }
        
        // Set X axis labels
        const startDate = new Date(startTime);
        const endDate = new Date(endTime);
        const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        
        document.getElementById('momentum-x-start').textContent = fmt(startDate);
        document.getElementById('momentum-x-end').textContent = fmt(endDate);
        
        // Set paths
        document.getElementById('momentum-area').setAttribute('d', areaD);
        const line = document.getElementById('momentum-line');
        line.setAttribute('d', pathD);
        line.style.strokeDasharray = liveBallots ? '' : pathLen.toFixed(0);
        line.style.strokeDashoffset = liveBallots ? '0' : pathLen.toFixed(0);
        
        // Show SVG, hide loading
        if (loading) loading.style.display = 'none';
        svg.style.display = '';
        
        if (liveBallots) return;
        // Trigger draw animation
        requestAnimationFrame(() => {
            line.style.transition = 'stroke-dashoffset 1.5s cubic-bezier(0.16, 1, 0.3, 1)';
            line.style.strokeDashoffset = '0';
        });
        
    } catch (err) {
        console.error('Momentum timeline fetch failed:', err);
        if (loading) loading.textContent = 'Timeline unavailable';
    }
}

// ─── My Baker ───

function renderMyBakerVote(voters, votePeriod) {
    const myBaker = localStorage.getItem('tezos-systems-my-baker-address');
    if (!myBaker || !voters?.length) {
        return `<div class="chamber-my-baker chamber-anim-fade" style="animation-delay:500ms"><div class="my-baker-prompt"><a href="/#my-baker" class="set-baker-link">Set your baker</a> to track their vote</div></div>`;
    }
    const baker = voters.find(v => v.delegate.address === myBaker);
    if (!baker) return `<div class="chamber-my-baker chamber-anim-fade" style="animation-delay:500ms"><div class="my-baker-status">Baker not in voter list</div></div>`;
    
    const voted = baker.status !== 'none';
    const voteType = baker.status.replace('voted_', '').toUpperCase();
    const activeBallot = votePeriod?.status === 'active';
    const missingVoteText = activeBallot ? '⚠️ NOT YET VOTED' : 'DID NOT VOTE';
    return `
        <div class="chamber-my-baker ${voted ? 'voted' : 'not-voted'} chamber-anim-fade" style="animation-delay:500ms">
            <div class="my-baker-name">${escapeHtml(baker.delegate.alias || baker.delegate.address.slice(0, 12) + '…')}</div>
            <div class="my-baker-badge ${voted ? 'voted' : 'alert'}">${voted ? `✅ Voted ${voteType}` : missingVoteText}</div>
            <div class="my-baker-power">${fmtPower(baker.votingPower)} ꜩ</div>
            ${!voted && activeBallot ? '<div class="my-baker-cta">Your baker votes on your behalf — your delegated stake carries their decision</div>' : ''}
        </div>
    `;
}

// ─── Top voters table ───

function renderVoterRows(voters) {
    return voters.map((v, i) => {
        let icon = '⬜', cls = 'none';
        if (v.status === 'voted_yay') { icon = '🟢'; cls = 'yay'; }
        else if (v.status === 'voted_nay') { icon = '🔴'; cls = 'nay'; }
        else if (v.status === 'voted_pass') { icon = '🟡'; cls = 'pass'; }
        const name = escapeHtml(v.delegate.alias || v.delegate.address.slice(0, 12) + '…');
        return `<div class="voter-row" data-quiet-key="voter-${escapeHtml(v.delegate.address)}"><span class="voter-rank">${i + 1}</span><span class="voter-name" title="${escapeHtml(v.delegate.address)}">${name}</span><span class="voter-power">${fmtPower(v.votingPower)}</span><span class="voter-vote ${cls}">${icon}</span></div>`;
    }).join('');
}

function renderTopVoters(voters) {
    if (!voters?.length) return '';
    const top20 = [...voters].sort((a, b) => b.votingPower - a.votingPower).slice(0, 20);
    const filters = `
        <div class="voters-filters">
            <button class="voter-filter-btn active" data-filter="all">All</button>
            <button class="voter-filter-btn" data-filter="voted_yay">🟢 Yay</button>
            <button class="voter-filter-btn" data-filter="voted_nay">🔴 Nay</button>
            <button class="voter-filter-btn" data-filter="voted_pass">🟡 Pass</button>
            <button class="voter-filter-btn" data-filter="none">⬜ Not voted</button>
        </div>
    `;
    
    const html = `<div class="chamber-voters chamber-anim-fade" style="animation-delay:600ms">
        <div class="voters-title">Top 20 Bakers by Stake</div>
        <div class="chamber-tooltip-hint" style="margin-bottom:8px">All voting data is public on-chain. Baker identities are pseudonymous blockchain addresses.</div>
        <label class="chamber-table-search">Find baker<input type="search" data-voter-search placeholder="Alias or tz address" autocomplete="off"></label>
        ${filters}
        <div class="voters-list" id="chamber-voters-list">${renderVoterRows(top20)}</div>
    </div>`;
    
    window._chamberVoters = voters;
    return html;
}

function applyVoterFilters(container) {
    const filter = container.querySelector('.voter-filter-btn.active')?.dataset.filter || 'all';
    const query = container.querySelector('[data-voter-search]')?.value || '';
    let filtered = [...window._chamberVoters].sort((a, b) => b.votingPower - a.votingPower);
    if (filter !== 'all') filtered = filtered.filter((voter) => voter.status === filter);
    filtered = filtered.filter((voter) => matchesTextQuery(query, voter.delegate?.alias, voter.delegate?.address));
    const list = document.getElementById('chamber-voters-list');
    if (list) {
        quietlySyncHtml(list, renderVoterRows(filtered.slice(0, 20))
            || '<div class="lb-empty-inline">No bakers match this search.</div>');
    }
}

function initVoterFilters() {
    const container = document.querySelector('.chamber-voters');
    if (!container || !window._chamberVoters) return;

    const applyFilters = () => applyVoterFilters(container);
    container.querySelectorAll('.voter-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            container.querySelectorAll('.voter-filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            applyFilters();
        });
    });
    container.querySelector('[data-voter-search]')?.addEventListener('input', applyFilters);
}

// ─── Current stage chronological vote order ───

function ballotVoteMeta(ballot) {
    const vote = String(ballot?.vote || ballot?.status || '').replace(/^voted_/, '').toLowerCase();
    if (vote === 'yay') return { cls: 'yay', icon: '🟢', label: 'Yay' };
    if (vote === 'nay') return { cls: 'nay', icon: '🔴', label: 'Nay' };
    if (vote === 'pass') return { cls: 'pass', icon: '🟡', label: 'Pass' };
    return { cls: 'unknown', icon: '⬜', label: 'Unknown' };
}

function ballotDelegateName(ballot) {
    const address = ballot?.delegate?.address || ballot?.sender?.address || '';
    return ballot?.delegate?.alias
        || ballot?.sender?.alias
        || (address ? `${address.slice(0, 10)}…` : 'Unknown baker');
}

function renderCurrentStageVoteOrder(data) {
    if (!data?.votePeriod || !isBallotPeriod(data.votePeriod)) return '';
    const stageName = votePeriodTitle(data.votePeriod);
    const title = data.isLiveVote ? `Latest ${stageName} ballots` : `${stageName} Vote Order`;

    return `
        <section class="chamber-current-vote-order chamber-anim-fade${data.isLiveVote ? ' chamber-live-ballots' : ''}" id="chamber-current-vote-order" aria-label="${escapeHtml(stageName)} ballot order" style="animation-delay:640ms">
            <div class="current-vote-header">
                <div>
                    <div class="current-vote-title">${escapeHtml(title)}</div>
                    <div class="current-vote-context">${data.isLiveVote
                        ? '<span>Newest first · checking every 15s</span><span class="current-vote-refresh">Reading TzKT…</span>'
                        : '<span data-text-pending="true">Loading on-chain ballot order...</span>'}</div>
                </div>
                <div class="current-vote-controls">
                    <div class="current-vote-count"></div>
                    ${data.isLiveVote ? '<button type="button" class="current-vote-toggle" aria-controls="chamber-ballot-list" aria-expanded="false" hidden>Show all</button>' : ''}
                </div>
            </div>
            <div class="current-vote-list" id="chamber-ballot-list" role="list"></div>
        </section>
    `;
}

function renderCurrentStageVoteRow(ballot, index) {
    const vote = ballotVoteMeta(ballot);
    const address = ballot?.delegate?.address || ballot?.sender?.address || '';
    const bakerName = ballotDelegateName(ballot);
    const timeText = fmtBallotTime(ballot?.timestamp);
    const timeMs = validDate(ballot?.timestamp)?.getTime() || 0;
    const power = Number(ballot?.votingPower) || 0;
    const rowNumber = String(index + 1).padStart(2, '0');
    const title = `${timeText} UTC: ${bakerName} voted ${vote.label} with ${fmtPower(power)} ꜩ`;

    return `
        <div class="current-vote-row current-vote-${vote.cls}" role="listitem" data-quiet-key="ballot-${escapeHtml(String(ballot.id))}" data-ballot-time="${escapeHtml(String(timeMs))}" data-ballot-id="${escapeHtml(String(ballot?.id || ''))}" title="${escapeHtml(title)}">
            <span class="current-vote-rank">${rowNumber}</span>
            <span class="current-vote-time">${escapeHtml(timeText)} UTC</span>
            <span class="current-vote-baker" title="${escapeHtml(address)}">${escapeHtml(bakerName)}</span>
            <span class="current-vote-choice">${vote.icon} ${escapeHtml(vote.label)}</span>
            <span class="current-vote-power">${fmtPower(power)} ꜩ</span>
        </div>
    `;
}

// Archives are read-only. Reverse a copy for display so the underlying
// timeline, chart and epoch picker retain their original ordering.
function showArchivedVotes(list, items, renderRow, { search, matches, describe } = {}) {
    const controls = document.createElement('div');
    controls.className = 'archive-vote-controls';
    controls.innerHTML = `<select aria-label="${search ? 'Vote history order' : 'Ballot order'}">
        <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
    </select><button type="button" class="current-vote-toggle" aria-controls="${list.id}" aria-expanded="false"></button>`;
    list.before(controls);
    const order = controls.querySelector('select');
    const toggle = controls.querySelector('button');
    let expanded = false;
    function render() {
        const query = search?.value.trim();
        const rows = query ? items.filter(item => matches(item, query)) : [...items];
        if (order.value === 'newest') rows.reverse();
        describe?.(rows);
        toggle.hidden = rows.length <= BALLOT_PREVIEW_SIZE;
        toggle.textContent = expanded ? 'Show fewer' : `Show all ${rows.length}`;
        toggle.setAttribute('aria-expanded', String(expanded));
        const shown = expanded ? rows : rows.slice(0, BALLOT_PREVIEW_SIZE);
        list.innerHTML = shown.map(renderRow).join('') || '<div class="lb-empty-inline">No governance votes match this search.</div>';
    }
    toggle.addEventListener('click', () => { expanded = !expanded; render(); });
    order.addEventListener('change', render);
    search?.addEventListener('input', () => { expanded = false; render(); });
    render();
}

async function hydrateCurrentStageVoteOrder(data) {
    const container = document.getElementById('chamber-current-vote-order');
    if (!container || !data?.votePeriod) return;

    const context = container.querySelector('.current-vote-context');
    const count = container.querySelector('.current-vote-count');
    const list = container.querySelector('.current-vote-list');
    const stageName = votePeriodTitle(data.votePeriod);
    const stageScope = `Displayed ${stageName} result`;

    try {
        const ballots = await fetchBallotTimeline(data.votePeriod.index);
        const expected = calcEntryBallots(data.votePeriod);
        if (expected !== null && ballots.length !== expected) {
            context.textContent = `Ballot order incomplete. The period records ${expected} ballots.`;
            if (count) count.textContent = '';
            if (list) list.innerHTML = '';
            return;
        }
        if (!ballots.length) {
            context.textContent = `No ${stageName.toLowerCase()} ballots found for this stage yet.`;
            if (count) count.textContent = '';
            if (list) list.innerHTML = '';
            return;
        }

        context.textContent = stageScope;
        if (count) count.textContent = `${ballots.length} ballot${ballots.length === 1 ? '' : 's'}`;
        if (list) showArchivedVotes(list, ballots, renderCurrentStageVoteRow);
    } catch (err) {
        console.warn('Chamber: current stage vote order failed', err);
        context.textContent = 'Current-stage ballot order is unavailable right now.';
        if (count) count.textContent = '';
        if (list) list.innerHTML = '';
    }
}

// A period, its paged roster and its ballot operations are separate TzKT
// reads. Never replace a complete snapshot with a mixture of different heads.
function ballotOperationsMatch(period, voters, ballots) {
    if (!voters || !ballots || calcEntryBallots(period) !== ballots.length) return false;
    const byAddress = new Map(voters.map(voter => [voter.delegate.address, voter]));
    const ids = new Set();
    for (const ballot of ballots) {
        const address = ballot.delegate?.address || ballot.sender?.address;
        const voter = byAddress.get(address);
        if (!voter || voter.status !== `voted_${ballotVoteMeta(ballot).cls}` || voter.votingPower !== ballot.votingPower
            || !Number.isSafeInteger(ballot.id) || ids.has(ballot.id) || !validDate(ballot.timestamp)
            || (ballot.period?.index != null && ballot.period.index !== period.index)) return false;
        ids.add(ballot.id);
        byAddress.delete(address);
    }
    return true;
}

function syncLiveBallotStats(root, data) {
    quietlySyncHtml(root.querySelector('[data-chamber-arrival-key="chamber-Ballots cast"]'), calcEntryBallots(data.votePeriod));
    quietlySyncElement(root.querySelector('.chamber-grid-live-first'), renderBallotGrid(data, true));
    quietlySyncHtml(root.querySelector('#chamber-ballot-analysis'), renderGovernanceGapAnalysis(data) + renderHistoricalComparison(data));
    const directory = root.querySelector('.chamber-voters');
    if (directory) {
        window._chamberVoters = data.voters;
        applyVoterFilters(directory);
    } else {
        quietlySyncHtml(root.querySelector('#chamber-voter-directory'), renderTopVoters(data.voters));
        initVoterFilters();
    }
}

function currentPeriodButton() {
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'current-vote-toggle';
    open.textContent = 'View current period';
    open.onclick = () => navigateEpoch(0);
    return open;
}

function markQuietPeriodClosed(root, data) {
    const ended = `${periodTitle(data.currentPeriod.kind)} closed`;
    quietlyMutate(root, () => {
        const label = (selector, text) => {
            const node = root.querySelector(selector);
            if (node) node.textContent = text;
        };
        label('.chamber-badge', ended);
        label('.chamber-system-strip span:last-child', 'Period closed');
        label('.epoch-nav-label', `Epoch ${data.epoch.index}`);
        label('.chamber-reading-copy p', ended);
        label('.chamber-reading-note', 'This view preserves the previous period and its ballot history.');
        label('.governance-phase-main .feature-kicker', 'Governance clock');
        root.querySelectorAll('[data-live-countdown]').forEach(node => node.removeAttribute('data-live-countdown'));
        label('.governance-phase-main strong', ended);
        root.querySelector('.governance-phase-main p').replaceChildren(currentPeriodButton());
        root.querySelector('.governance-phase-step.active')?.classList.replace('active', 'complete');
        label('.chamber-now-kicker', 'Previous period');
        label('.chamber-now-main p', 'The period has ended. Open the current period to see what followed.');
        label('.chamber-now-card:first-child span', 'Previous state');
        label('.chamber-now-card:first-child small', 'Closed');
        label('.chamber-now-card:nth-child(2) span', 'Next milestone');
        label('.chamber-now-card:nth-child(2) strong', 'See current period');
        label('.chamber-now-card:nth-child(2) small', 'Timing may have changed');
        label('.chamber-now-watch span', 'Previous watch list');
        label('.chamber-intel-lede', ended);
        label('.chamber-intel-grid > div:last-child span', 'Previous period');
        label('.chamber-intel-grid > div:last-child small', 'Closed');
        label('.gauge-context-meta', 'Recorded ballot result');
        label('.chamber-stage.active .stage-status', 'Closed');
        root.querySelector('.chamber-stage.active .stage-pulse')?.remove();
        closeGovernanceShare(root);
        root.querySelector('.chamber-stage.active')?.classList.replace('active', 'completed');
        label('.chamber-historical-note', ended);
    });
}

// Cooldown and Adoption can move the estimated end time, but cannot add
// ballots. Keep the completed ledger and the reader's filters untouched.
function startQuietPeriod(root, data) {
    const hero = root.querySelector('#governance-phase-hero');
    const stop = startChamberPolling({
        intervalMs: CHAMBER_PERIOD_REFRESH_MS,
        isOpen: () => hero.closest('#chamber-modal.active'),
        async refresh({ isCurrent }) {
            const period = await fetchCurrentVotingPeriod({ force: true }).catch(() => null);
            if (!isCurrent()) return;
            const previous = data.currentPeriod;
            const same = isSamePeriod(period, previous);
            if (!period?.status || !Number.isInteger(period.epoch) || period.index < previous.index || period.epoch < previous.epoch
                || (same && (period.epoch !== previous.epoch || normalizedGovernanceStage(period.kind) !== normalizedGovernanceStage(previous.kind)))
                || (same && period.status === 'active' && !period.endTime)) {
                quietlySyncHtml(hero.querySelector('.feature-kicker'), 'Period check delayed');
                return;
            }
            if (!same || period.status !== 'active') {
                stop();
                markQuietPeriodClosed(root, data);
                return;
            }
            const stage = data.epoch.periods?.find(item => isSamePeriod(item, period));
            if (period.endTime === previous.endTime && (!stage || stage.endTime === period.endTime)) {
                const kicker = hero.querySelector('.feature-kicker');
                if (kicker.textContent !== 'Governance clock') quietlySyncHtml(kicker, 'Governance clock');
                return;
            }
            data.currentPeriod = period;
            if (stage) stage.endTime = period.endTime;
            quietlySyncElement(hero, renderGovernancePhaseHero(data));
            quietlySyncElement(root.querySelector('#chamber-now-panel'), renderGovernanceNow(data));
            quietlySyncElement(root.querySelector('#chamber-proposal-intel'), renderProposalIntel(data));
            quietlySyncHtml(root.querySelector('.chamber-pipeline'), renderPipeline(data.epoch, true));
        }
    });
    return stop;
}

function startLiveBallots(root, data) {
    const panel = root.querySelector('.chamber-live-ballots');
    const list = panel.querySelector('.current-vote-list');
    const count = panel.querySelector('.current-vote-count');
    const status = panel.querySelector('.current-vote-refresh');
    const toggle = panel.querySelector('.current-vote-toggle');
    const scroller = panel.closest('.chamber-content');
    let ballots = null, checkedAt = '', expanded = false, stopped = false, pending = null;
    const visible = () => !stopped && document.visibilityState === 'visible' && panel.closest('#chamber-modal.active');

    function paint() {
        const newest = ballots.slice(expanded ? 0 : -BALLOT_PREVIEW_SIZE).reverse();
        const markup = newest.map((row, i) => renderCurrentStageVoteRow(row, ballots.length - 1 - i).trim()).join('');
        const selection = document.getSelection();
        const selected = selection?.rangeCount && list.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
        quietlySyncHtml(list, markup);
        // A prepended receipt moves the selected text's path but retains its node.
        if (selected && !selected.collapsed && selected.startContainer.isConnected) {
            selection.removeAllRanges();
            selection.addRange(selected);
        }
        quietlyMutate(panel, () => {
            count.textContent = ballots.length ? `${ballots.length} ballot${ballots.length === 1 ? '' : 's'}` : 'No ballots yet';
            toggle.hidden = ballots.length <= BALLOT_PREVIEW_SIZE;
            toggle.setAttribute('aria-expanded', String(expanded));
            toggle.textContent = expanded ? 'Show fewer' : `Show all ${ballots.length}`;
        });
    }

    function showStatus(message, delayed = false) {
        quietlyMutate(status, () => {
            status.textContent = message;
            status.toggleAttribute('data-delayed', delayed);
        });
    }

    async function refresh(initial = false) {
        if (!visible() || pending) return;
        const request = pending = {};
        const current = () => pending === request && visible();
        try {
            const period = initial ? data.votePeriod : await fetchCurrentVotingPeriod({ force: true });
            if (!current()) return;
            if (!period.status || period.index < data.votePeriod.index
                || (isSamePeriod(period, data.votePeriod) && period.kind !== data.votePeriod.kind)) {
                throw new Error('Inconsistent voting period');
            }
            if (!isSamePeriod(period, data.votePeriod) || period.status !== 'active') {
                stop();
                const ended = `${votePeriodTitle(data.votePeriod)} closed`;
                quietlyMutate(root, () => {
                    root.querySelector('.chamber-badge.live').textContent = 'Vote ended';
                    root.querySelector('.chamber-system-strip span:last-child').textContent = ended;
                    root.querySelector('.epoch-nav-label').textContent = `Epoch ${data.epoch.index}`;
                    root.querySelector('.chamber-reading-copy p').textContent = ended;
                    root.querySelector('.chamber-reading-note').textContent = 'Last observed ballots. Final totals may differ.';
                    closeGovernanceShare(root);
                    const label = root.querySelector('.gauge-context-label');
                    if (label) {
                        label.textContent = ended;
                        root.querySelector('.gauge-context-meta').textContent = 'Last observed vote';
                    }
                    const timing = root.querySelector('#chamber-proposal-intel .chamber-intel-grid > div:last-child small');
                    if (timing) timing.textContent = ended;
                    panel.querySelector('.current-vote-context').replaceChildren(currentPeriodButton());
                });
                return;
            }
            const changed = ['totalBakers', 'totalVotingPower', 'yayBallots', 'nayBallots', 'passBallots',
                'yayVotingPower', 'nayVotingPower', 'passVotingPower'].some(key => period[key] !== data.votePeriod[key]);
            if (!ballots || changed) {
                const [voters, rows] = await Promise.all([
                    initial && data.voters ? data.voters : fetchBallotRoster(period, current),
                    fetchBallotTimeline(period.index, current)
                ]);
                if (!current()) return;
                if (!ballotOperationsMatch(period, voters, rows)) throw new Error('Ballot reads do not reconcile');
                const preserveAnchor = ballots && scroller.scrollTop && list.getBoundingClientRect().top < scroller.getBoundingClientRect().top;
                const oldHeight = list.scrollHeight;
                const updateStats = !initial || !data.voters;
                Object.assign(data, { votePeriod: period, currentPeriod: period, voters });
                ballots = rows;
                paint();
                if (updateStats) syncLiveBallotStats(root, data);
                quietlyMutate(root.querySelector('.chamber-momentum'), () =>
                    fillMomentumTimeline(period.index, period.totalVotingPower, period.startTime, period.endTime, ballots.length, ballots));
                if (preserveAnchor) scroller.scrollTop += list.scrollHeight - oldHeight;
            }
            checkedAt = new Date().toISOString().slice(11, 19) + ' UTC';
            showStatus(`Checked ${checkedAt}`);
        } catch {
            if (current()) showStatus(checkedAt ? `Delayed · as of ${checkedAt}` : 'Read delayed · retrying', true);
        } finally {
            if (pending === request) pending = null;
        }
    }

    function onVisibility() {
        if (visible()) refresh();
        else pending = null;
    }
    function stop() {
        stopped = true;
        pending = null;
        clearInterval(timer);
        document.removeEventListener('visibilitychange', onVisibility);
    }
    toggle.onclick = () => {
        expanded = !expanded;
        paint();
    };
    const timer = setInterval(() => refresh(), CHAMBER_LIVE_REFRESH_MS);
    document.addEventListener('visibilitychange', onVisibility);
    refresh(true);
    return stop;
}

// ─── Historical comparison ───

function isFailedVote(vote) {
    return ['no_quorum', 'no_supermajority'].includes(vote?.status);
}

function voteKey(vote) {
    return `${vote.epoch}:${vote.period}:${vote.kind}`;
}

function currentVoteKey(data) {
    if (!data?.votePeriod) return null;
    return `${data.epoch.index}:${data.votePeriod.index}:${data.votePeriod.kind}`;
}

function statusLabel(status) {
    const labels = {
        success: 'passed',
        active: 'active',
        no_quorum: 'failed quorum',
        no_supermajority: 'failed supermajority',
        no_proposals: 'no proposal',
        failed: 'failed',
        rejected: 'rejected'
    };
    return labels[status] || status || 'unknown';
}

function kindLabel(kind) {
    return kind === 'promotion' ? 'Promotion' : 'Exploration';
}

function voteDisplayName(vote, protocols = []) {
    const protocol = vote.proposalHash ? protocolFromHash(vote.proposalHash, protocols) : null;
    return protocol?.name
        || vote.protocolName
        || vote.displayName
        || vote.proposalAlias
        || (vote.proposalHash ? `${vote.proposalHash.slice(0, 8)}...` : `Epoch ${vote.epoch}`);
}

function pctText(value) {
    return Number.isFinite(value) ? `${value.toFixed(0)}%` : 'n/a';
}

function precisePctText(value) {
    return Number.isFinite(value) ? `${value.toFixed(1)}%` : 'n/a';
}

function bakerDisplay(voter) {
    const address = voter?.delegate?.address || '';
    return voter?.delegate?.alias || (address ? `${address.slice(0, 8)}...${address.slice(-5)}` : 'Unknown');
}

function voteStatusLabel(status) {
    if (status === 'voted_yay') return 'Yay';
    if (status === 'voted_nay') return 'Nay';
    if (status === 'voted_pass') return 'Pass';
    if (status === 'none') return 'Not voted';
    return status || 'Unknown';
}

function findPeriod(epoch, kind) {
    return (epoch?.periods || []).find((period) => period.kind === kind) || null;
}

function proposalDisplayName(data) {
    return data?.proposal?.hash ? extractProtoName(data.proposal.hash, data.protocols || []) : 'Current proposal';
}

function activeProtocolLore(data) {
    if (!data?.proposal?.hash) return null;
    return protocolFromHash(data.proposal.hash, data.protocols || []);
}

function governanceResolutionLine(data) {
    const period = data.currentPeriod || data.votePeriod;
    if (!period) return 'Resolution timing unavailable';
    const end = fmtUtcDateTime(period.endTime);
    if (data.currentPeriod?.kind === 'adoption' && end) {
        return `${proposalDisplayName(data)} activates around ${end} UTC`;
    }
    if (data.currentPeriod?.kind === 'testing') {
        const promotion = findPeriod(data.epoch, 'promotion');
        const adoption = findPeriod(data.epoch, 'adoption');
        const promotionStart = fmtUtcDateTime(promotion?.startTime);
        const activation = fmtUtcDateTime(adoption?.endTime || adoption?.startTime);
        if (promotionStart && activation) return `Promotion starts around ${promotionStart} UTC; activation window around ${activation} UTC if it passes`;
        if (period.endTime) return `Cooldown ends around ${end} UTC before the final vote`;
    }
    if (data.isLiveVote && end) return `${votePeriodTitle(data.votePeriod)} closes around ${end} UTC`;
    if (end) return `${periodTitle(period.kind)} window ends around ${end} UTC`;
    return 'Resolution timing unavailable';
}

function liveProposalContext(data) {
    const known = proposalInfo(data.proposal?.hash);
    if (known) return { href: known.href, bullets: [known.change, known.difference] };
    const candidates = [
        data.proposal?.hash,
        data.proposal?.alias,
        data.currentPeriod?.proposal?.hash,
        data.currentPeriod?.proposal?.alias,
        proposalDisplayName(data)
    ].filter(Boolean).map((value) => String(value).toLowerCase());
    return LIVE_PROPOSAL_CONTEXT.find((entry) =>
        entry.match.some((needle) => candidates.some((value) => value.includes(needle)))
    ) || null;
}

function renderProposalIntel(data) {
    const protocol = activeProtocolLore(data);
    const changes = Array.isArray(protocol?.changes) ? protocol.changes.slice(0, 3) : [];
    const liveContext = liveProposalContext(data);
    const proposalPeriod = findPeriod(data.epoch, 'proposal');
    const proposals = Array.isArray(data.epoch?.proposals) ? data.epoch.proposals : [];
    const rivals = Math.max(0, proposals.length - 1);
    const upvotes = data.proposal?.upvotes ? `${groupDigits(data.proposal.upvotes)} upvotes` : 'upvotes unavailable';
    const contextBullets = changes.length ? changes : liveContext?.bullets || [];
    const context = contextBullets.length
        ? contextBullets.map((change) => `<li>${escapeHtml(change)}</li>`).join('')
        : `<li>${escapeHtml(protocol?.headline || 'No published summary for this proposal yet.')}</li>`;
    const agoraHref = liveContext?.href || (data.proposal?.hash
        ? `https://www.tezosagora.org/search?q=${encodeURIComponent(data.proposal.hash)}`
        : 'https://www.tezosagora.org');
    const activePeriod = data.currentPeriod?.status === 'active'
        ? data.currentPeriod
        : (data.epoch?.periods || []).find((period) => period.status === 'active');
    const activeLabel = activePeriod ? periodTitle(activePeriod.kind) : (data.isLive ? 'Live governance' : 'Historical');
    const activeDetail = data.isLiveVote
        ? 'Ballots are open now'
        : activePeriod?.kind === 'adoption'
            ? 'No ballots open; activation runway'
            : activePeriod?.kind === 'testing'
                ? 'No ballots open; review before Promotion'
                : activePeriod?.kind === 'proposal'
                    ? 'Proposal upvote window'
                    : 'Showing recorded context';
    const activeTime = activePeriod?.endTime
        ? `Ends ${fmtUtcDateTime(activePeriod.endTime)} UTC`
        : data.report?.generatedAt
            ? `Report refreshed ${fmtUtcDateTime(data.report.generatedAt)} UTC`
            : 'Live timing unavailable';
    const proposalTiming = proposalPeriod?.endTime
        ? ` · proposal period ${proposalPeriod.status === 'active' ? 'ends' : 'ended'} ${escapeHtml(fmtUtcDateTime(proposalPeriod.endTime))} UTC`
        : '';

    return `
        <section class="chamber-intel-panel chamber-anim-fade" id="chamber-proposal-intel" style="animation-delay:120ms">
            <div class="chamber-intel-title">Proposal Intel</div>
            <div class="chamber-intel-lede">${escapeHtml(governanceResolutionLine(data))}</div>
            <div class="chamber-intel-grid">
                <div><span>Proposal race</span><strong>${escapeHtml(proposalDisplayName(data))}${rivals ? ` · ${rivals} rival${rivals === 1 ? '' : 's'}` : ''}</strong><small>${escapeHtml(upvotes)}${proposalTiming}</small></div>
                <div><span>Context</span><ul>${context}</ul></div>
                <div><span>Current period</span><strong>${escapeHtml(activeLabel)}</strong><small>${escapeHtml(activeDetail)} · ${escapeHtml(activeTime)}</small></div>
            </div>
            <a class="chamber-intel-link" href="${escapeHtml(agoraHref)}" target="_blank" rel="noopener">Agora research →</a>
        </section>
    `;
}

function activeGovernancePeriod(data) {
    if (data.currentPeriod?.status === 'active') return data.currentPeriod;
    return (data.epoch?.periods || []).find((period) => period.status === 'active') || null;
}

function normalizedGovernanceStage(kind) {
    return kind === 'cooldown' ? 'testing' : kind;
}

function governanceStageIndex(data) {
    const active = activeGovernancePeriod(data);
    const stage = normalizedGovernanceStage(active?.kind || data.currentPeriod?.kind || data.votePeriod?.kind || '');
    const index = STAGES.findIndex((item) => item.key === stage);
    if (index >= 0) return index;
    const lastResolved = [...(data.epoch?.periods || [])]
        .filter((period) => ['success', 'no_proposals', 'no_quorum', 'no_supermajority', 'failed'].includes(period.status))
        .sort((a, b) => (b.index || 0) - (a.index || 0))[0];
    const fallback = STAGES.findIndex((item) => item.key === normalizedGovernanceStage(lastResolved?.kind));
    return fallback >= 0 ? fallback : 0;
}

function governanceNextLine(data) {
    const active = activeGovernancePeriod(data);
    const stage = normalizedGovernanceStage(active?.kind || data.currentPeriod?.kind || '');
    if (!data.isLive && !active) return 'This epoch is complete; the receipts below show how it resolved.';
    if (stage === 'exploration') return 'If quorum and 80% Yay clear, the proposal enters Cooldown; otherwise it fails here.';
    if (stage === 'testing') return 'No ballots now. Promotion is the final baker vote.';
    if (stage === 'promotion') return 'If quorum and 80% Yay clear again, Adoption schedules activation.';
    if (stage === 'adoption') return 'Ballots are closed. Activation is the next chain event.';
    return 'Governance is between vote moments; read the latest receipt first, then the numbers below.';
}

function phaseCountdown(data) {
    const active = activeGovernancePeriod(data);
    const label = active ? periodTitle(active.kind) : (data.isLive ? periodTitle(data.currentPeriod?.kind) : 'Historical');
    if (!active?.endTime) {
        return {
            label,
            value: data.isLive ? `${label} · timing unavailable` : 'Historical · closed',
            attrs: ''
        };
    }
    return {
        label,
        value: `${label} · ${fmtCountdown(active.endTime)} left`,
        attrs: liveCountdownAttrs(active.endTime, { prefix: `${label} · `, suffix: ' left', ended: `${label} closing now` })
    };
}

function renderGovernancePhaseHero(data) {
    const activeIndex = governanceStageIndex(data);
    const countdown = phaseCountdown(data);
    const stages = STAGES.map((stage, index) => {
        const state = index < activeIndex ? 'complete' : index === activeIndex ? 'active' : 'future';
        return `
            <div class="governance-phase-step ${state}" data-stage="${escapeHtml(stage.key)}">
                <span class="governance-phase-dot" aria-hidden="true"></span>
                <span>${escapeHtml(stage.label)}</span>
            </div>
        `;
    }).join('');

    return `
        <section class="governance-phase-hero chamber-anim-fade" id="governance-phase-hero" aria-label="Governance phase and countdown" style="animation-delay:90ms">
            <div class="governance-phase-main">
                <span class="feature-kicker">Governance clock</span>
                <strong${countdown.attrs}>${escapeHtml(countdown.value)}</strong>
                <p>${escapeHtml(governanceNextLine(data))}</p>
            </div>
            <div class="governance-phase-stepper" role="list" aria-label="Governance phases">
                ${stages}
            </div>
        </section>
    `;
}

function proposalActionLabel(data) {
    const stage = activeGovernancePeriod(data)?.kind || data.currentPeriod?.kind || '';
    const proposalName = proposalDisplayName(data);
    if (stage === 'adoption') return `${proposalName} activation runway`;
    if (stage === 'testing') return `${proposalName} cooldown review`;
    if (isBallotPeriod(stage)) return `${proposalName} ${periodTitle(stage)} vote`;
    return data.isLive ? `${periodTitle(stage)} governance state` : 'Historical governance record';
}

function quietGovernanceSummary(data) {
    const stage = activeGovernancePeriod(data)?.kind || data.currentPeriod?.kind || '';
    const proposalName = proposalDisplayName(data);
    if (stage === 'adoption') {
        return `${proposalName} passed Promotion. The chain is in the activation runway, so baker ballots are closed while operators prepare for the protocol switch.`;
    }
    if (stage === 'testing') {
        return `${proposalName} passed Exploration. Cooldown is the no-ballot review window before bakers get the final Promotion vote.`;
    }

    if (!data.isLive) {
        return 'This governance epoch is complete. Tezos L1 Governance is showing the recorded vote receipts and the wider memory of past amendment outcomes.';
    }
    return `${periodTitle(stage)} is quiet for ballots right now. The useful signal is what just happened, what opens next, and what history says to watch.`;
}

function nextGovernanceMilestone(data) {
    const active = activeGovernancePeriod(data);
    const stage = active?.kind || data.currentPeriod?.kind || '';
    const endText = fmtUtcDateTime(active?.endTime);
    const countdown = active?.endTime ? fmtCountdown(active.endTime) : '';

    if (stage === 'adoption') {
        return {
            label: 'Next milestone',
            value: countdown && countdown !== 'Ended' ? `${countdown} to activation` : 'Activation pending',
            detail: endText ? `${endText} UTC` : 'Activation date unavailable',
            countdownEndTime: active?.endTime,
            countdownSuffix: ' to activation',
            countdownEnded: 'Activation pending'
        };
    }

    if (stage === 'testing') {
        const promotion = findPeriod(data.epoch, 'promotion');
        const startText = fmtUtcDateTime(promotion?.startTime);
        return {
            label: 'Next ballot',
            value: startText ? `${startText} UTC` : 'Promotion pending',
            detail: 'Promotion opens after Cooldown'
        };
    }

    if (data.votePeriod?.endTime) {
        return {
            label: 'Latest receipt',
            value: `${votePeriodTitle(data.votePeriod)} closed`,
            detail: `${fmtUtcDateTime(data.votePeriod.endTime)} UTC`
        };
    }

    return {
        label: 'Next milestone',
        value: 'Watching governance',
        detail: 'No live ballot or dated transition is available'
    };
}

function latestVoteReceipt(data) {
    const period = data.votePeriod;
    if (!period) {
        return {
            value: 'No vote receipt',
            detail: 'Waiting for Exploration or Promotion data'
        };
    }

    const yayPct = calcSupermajority(period);
    const turnout = Number.isFinite(period.participationPct)
        ? period.participationPct
        : calcEntryParticipation(period);
    const ballots = calcEntryBallots(period);
    const status = statusLabel(period.status);
    const metrics = [
        Number.isFinite(yayPct) ? `${precisePctText(yayPct)} Yay` : '',
        Number.isFinite(turnout) ? `${precisePctText(turnout)} turnout` : '',
        ballots !== null ? `${groupDigits(ballots)} ballots` : ''
    ].filter(Boolean).join(' · ');

    return {
        value: `${votePeriodTitle(period)} ${status}`,
        detail: metrics || 'Vote metrics unavailable'
    };
}

function governanceMemoryRows(data) {
    const failedVotes = data.report?.coverage?.voteHistory?.failedVotes;
    if (!Array.isArray(failedVotes) || !failedVotes.length) {
        return ['Historical failed-vote memory is warming up.'];
    }
    return failedVotes.slice(0, 3).map((vote) => {
        const name = vote.displayName || vote.proposalAlias || (vote.proposalHash ? vote.proposalHash.slice(0, 8) : `Epoch ${vote.epoch}`);
        const reason = statusLabel(vote.status);
        const turnout = Number.isFinite(vote.participationPct) ? `${precisePctText(vote.participationPct)} turnout` : 'turnout n/a';
        const yay = Number.isFinite(vote.yayPct) ? `${precisePctText(vote.yayPct)} Yay` : 'Yay n/a';
        return `${name}: ${reason}, ${turnout}, ${yay}`;
    });
}

function governanceWatchItems(data) {
    const stage = activeGovernancePeriod(data)?.kind || data.currentPeriod?.kind || '';
    if (stage === 'adoption') {
        return [
            'Prepare node and client upgrade paths before the activation timestamp.',
            'Audit the final Promotion receipt, then watch Network Health as activation approaches.',
            'Use Agora/TzKT to confirm the proposal source instead of treating quiet as stale data.'
        ];
    }
    if (stage === 'testing') {
        return [
            'Follow client and testnet feedback before Promotion opens.',
            'Confirm your baker is ready to cast the final vote once ballots resume.',
            'Compare turnout with prior failed votes; quiet review windows can still change sentiment.'
        ];
    }

    return [
        'Read the latest vote receipt before jumping to the historical log.',
        'Failed votes below show whether governance risk came from quorum or supermajority.',
        'Check the neighboring Health, LB, tz4, and Tezos X chambers while L1 voting is quiet.'
    ];
}

function renderGovernanceNow(data) {
    if (data.isLiveVote) return '';

    const active = activeGovernancePeriod(data);
    const stageLabel = active ? periodTitle(active.kind) : (data.isLive ? periodTitle(data.currentPeriod?.kind) : 'Historical');
    const stageDetail = active?.endTime ? `Ends ${fmtUtcDateTime(active.endTime)} UTC` : (data.isLive ? 'Live governance state' : 'Completed epoch');
    const milestone = nextGovernanceMilestone(data);
    const receipt = latestVoteReceipt(data);
    const memoryRows = governanceMemoryRows(data);
    const watchItems = governanceWatchItems(data);
    const generatedAt = fmtUtcDateTime(data.report?.generatedAt);

    return `
        <section class="chamber-now-panel chamber-anim-fade" id="chamber-now-panel" aria-label="Current governance state" style="animation-delay:160ms">
            <div class="chamber-now-main">
                <span class="chamber-now-kicker">What is happening now</span>
                <h3>${escapeHtml(proposalActionLabel(data))}</h3>
                <p>${escapeHtml(quietGovernanceSummary(data))}</p>
            </div>
            <div class="chamber-now-grid">
                <div class="chamber-now-card">
                    <span>Current state</span>
                    <strong>${escapeHtml(stageLabel)}</strong>
                    <small>${escapeHtml(stageDetail)}</small>
                </div>
                <div class="chamber-now-card">
                    <span>${escapeHtml(milestone.label)}</span>
                    <strong${liveCountdownAttrs(milestone.countdownEndTime, { suffix: milestone.countdownSuffix, ended: milestone.countdownEnded })}>${escapeHtml(milestone.value)}</strong>
                    <small>${escapeHtml(milestone.detail)}</small>
                </div>
                <div class="chamber-now-card">
                    <span>Latest vote</span>
                    <strong>${escapeHtml(receipt.value)}</strong>
                    <small>${escapeHtml(receipt.detail)}</small>
                </div>
            </div>
            <div class="chamber-now-watch">
                <div>
                    <span>Watch now</span>
                    <ul>${watchItems.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
                </div>
                <div class="chamber-now-memory">
                    <span>Governance memory</span>
                    ${memoryRows.map((row) => `<p>${escapeHtml(row)}</p>`).join('')}
                    ${generatedAt ? `<small>report refreshed ${escapeHtml(generatedAt)} UTC</small>` : ''}
                </div>
            </div>
        </section>
    `;
}

function summarizeStageDelta(data) {
    const current = Array.isArray(data.voters) ? data.voters : [];
    const previous = Array.isArray(data.previousVoters) ? data.previousVoters : [];
    if (!current.length || !previous.length) return null;
    const currentByAddress = new Map(current.map((voter) => [voter.delegate?.address, voter]));
    const previousVoted = previous.filter((voter) => voter.status !== 'none');
    const dropouts = previousVoted.filter((voter) => currentByAddress.get(voter.delegate?.address)?.status === 'none');
    const switchers = previousVoted.filter((voter) => {
        const next = currentByAddress.get(voter.delegate?.address);
        return next && next.status !== 'none' && next.status !== voter.status;
    });
    const dropoutPower = dropouts.reduce((sum, voter) => sum + Number(voter.votingPower || 0), 0);
    return { dropouts, switchers, dropoutPower };
}

function renderGovernanceGapAnalysis(data) {
    const voters = Array.isArray(data.voters) ? data.voters : [];
    const period = data.votePeriod;
    if (!period || !voters.length) return '';
    const totalPower = Number(period.totalVotingPower) || voters.reduce((sum, voter) => sum + Number(voter.votingPower || 0), 0);
    const votedPower = voters.filter((voter) => voter.status !== 'none').reduce((sum, voter) => sum + Number(voter.votingPower || 0), 0);
    const quorumRequired = period.ballotsQuorum;
    if (!Number.isFinite(quorumRequired)) return '';
    const requiredPower = totalPower * (quorumRequired / 100);
    const quorumGap = Math.max(0, requiredPower - votedPower);
    const nonVoters = voters.filter((voter) => voter.status === 'none').sort((a, b) => b.votingPower - a.votingPower);
    const topNonVoters = nonVoters.slice(0, 5);
    const yayVoters = voters.filter((voter) => voter.status === 'voted_yay').sort((a, b) => b.votingPower - a.votingPower);
    const yayPower = yayVoters.reduce((sum, voter) => sum + Number(voter.votingPower || 0), 0);
    const topFiveYayPower = yayVoters.slice(0, 5).reduce((sum, voter) => sum + Number(voter.votingPower || 0), 0);
    const concentration = yayPower > 0 ? (topFiveYayPower / yayPower) * 100 : null;
    const stageDelta = summarizeStageDelta(data);
    const rows = topNonVoters.length
        ? topNonVoters.map((voter) => `
            <div class="chamber-gap-row">
                <span>${escapeHtml(bakerDisplay(voter))}</span>
                <strong>${fmtPower(voter.votingPower)} ꜩ</strong>
            </div>
        `).join('')
        : '<div class="lb-empty-inline">No top non-voters in the displayed voter set.</div>';
    const switcherCopy = stageDelta
        ? `${stageDelta.dropouts.length} dropout${stageDelta.dropouts.length === 1 ? '' : 's'} from Exploration · ${stageDelta.switchers.length} switcher${stageDelta.switchers.length === 1 ? '' : 's'}`
        : period.kind === 'promotion' ? 'Exploration roster incomplete' : 'Stage dropout comparison appears during Promotion';
    const switcherRows = stageDelta?.switchers?.length
        ? stageDelta.switchers.slice(0, 3).map((voter) => {
            const next = voters.find((item) => item.delegate?.address === voter.delegate?.address);
            return `<span>${escapeHtml(bakerDisplay(voter))}: ${escapeHtml(voteStatusLabel(voter.status))} → ${escapeHtml(voteStatusLabel(next?.status))}</span>`;
        }).join('')
        : '';

    return `
        <section class="chamber-gap-panel chamber-anim-fade" id="chamber-gap-analysis" style="animation-delay:660ms">
            <div class="chamber-intel-title">Gap Analysis</div>
            <div class="chamber-intel-grid">
                <div><span>Quorum gap</span><strong>${quorumGap > 0 ? `${fmtPower(quorumGap)} ꜩ` : 'Closed'}</strong><small>${precisePctText((votedPower / totalPower) * 100)} turnout / ${precisePctText(quorumRequired)} required</small></div>
                <div><span>Top 5 Yay concentration</span><strong>${Number.isFinite(concentration) ? precisePctText(concentration) : 'n/a'}</strong><small>${fmtPower(topFiveYayPower)} ꜩ of Yay power</small></div>
                <div><span>Stage movement</span><strong>${escapeHtml(switcherCopy)}</strong><small>${stageDelta ? `${fmtPower(stageDelta.dropoutPower)} ꜩ missing from prior-stage voters` : 'Promotion-only comparison'}</small>${switcherRows ? `<div class="chamber-switcher-list">${switcherRows}</div>` : ''}</div>
            </div>
            <div class="chamber-gap-list">
                <div class="chamber-gap-heading">Largest non-voters</div>
                ${rows}
            </div>
        </section>
    `;
}

function voteTone(vote) {
    if (vote.status === 'active') return 'active';
    if (isFailedVote(vote)) return 'failed';
    if (vote.status === 'success') return 'passed';
    return 'neutral';
}

function voteFillStyle(vote) {
    if (vote.status === 'active') return 'background:linear-gradient(90deg, var(--accent-cyan), var(--accent-purple));';
    if (isFailedVote(vote)) return 'background:linear-gradient(90deg, rgba(255, 80, 110, 0.85), rgba(255, 145, 70, 0.7));';
    return 'background:rgba(255,255,255,0.18);';
}

function chooseHistoricalVotes(data, history) {
    const votes = Array.isArray(history?.periodVotes) ? history.periodVotes : [];
    const ordered = votes
        .filter(v => ['exploration', 'promotion'].includes(v.kind))
        .filter(v => v.yayPct !== null || v.status === 'active' || isFailedVote(v))
        .sort((a, b) => (b.epoch - a.epoch) || (b.period - a.period));

    const currentKey = currentVoteKey(data);
    const selected = new Map();

    for (const vote of ordered.filter(isFailedVote)) {
        selected.set(voteKey(vote), vote);
    }

    for (const vote of ordered) {
        if (voteKey(vote) === currentKey) continue;
        if (selected.size >= HISTORY_CONTEXT_ROWS && !isFailedVote(vote)) continue;
        selected.set(voteKey(vote), vote);
        if (selected.size >= HISTORY_CONTEXT_ROWS) break;
    }

    if (selected.size < HISTORY_CONTEXT_ROWS) {
        for (const vote of ordered) {
            if (voteKey(vote) === currentKey) continue;
            selected.set(voteKey(vote), vote);
            if (selected.size >= HISTORY_CONTEXT_ROWS) break;
        }
    }

    return [...selected.values()]
        .sort((a, b) => (b.epoch - a.epoch) || (b.period - a.period));
}

function compareVotesChronologically(a, b) {
    const epochDelta = (a.epoch || 0) - (b.epoch || 0);
    if (epochDelta) return epochDelta;
    const periodDelta = (a.period || 0) - (b.period || 0);
    if (periodDelta) return periodDelta;
    const aStart = validDate(a.startTime)?.getTime() || 0;
    const bStart = validDate(b.startTime)?.getTime() || 0;
    return aStart - bStart;
}

function chronologicalVotes(history) {
    const votes = Array.isArray(history?.periodVotes) ? history.periodVotes : [];
    return votes
        .filter(vote => ['exploration', 'promotion'].includes(vote.kind))
        .sort(compareVotesChronologically);
}

function renderVoteHistoryRow(vote, protocols) {
    const tone = voteTone(vote);
    const name = voteDisplayName(vote, protocols);
    const yay = typeof vote.yayPct === 'number' ? vote.yayPct : Number.NaN;
    const status = statusLabel(vote.status);
    const participation = typeof vote.participationPct === 'number' ? vote.participationPct : Number.NaN;
    const width = Number.isFinite(participation) ? Math.max(0, Math.min(100, participation)) : 0;
    const quorumRequirement = typeof vote.ballotsQuorum === 'number' ? vote.ballotsQuorum : Number.NaN;
    const quorum = precisePctText(participation);
    const required = precisePctText(quorumRequirement);
    const title = `Epoch ${vote.epoch} ${kindLabel(vote.kind)}: ${name} ${status}. Yay ${precisePctText(yay)}; participation ${quorum}; quorum ${required}.`;

    return `
        <div class="comparison-row vote-history-row vote-${tone}" title="${escapeHtml(title)}">
            <span class="comparison-name vote-history-name">E${escapeHtml(String(vote.epoch))} ${kindLabel(vote.kind)} ${escapeHtml(name)}</span>
            <div class="comparison-bar-track"><div class="comparison-bar-fill" style="width:${width}%;${voteFillStyle(vote)}"></div></div>
            <span class="comparison-pct vote-history-pct">${pctText(participation)}</span>
            <span class="vote-history-status">${escapeHtml(status)} · Yay ${pctText(yay)} · quorum ${quorum}/${required}</span>
        </div>
    `;
}

function renderChronologicalVoteLog() {
    return `
        <section class="chamber-vote-log chamber-anim-fade" id="chamber-vote-log" aria-label="Chronological governance vote log" style="animation-delay:760ms">
            <div class="vote-log-header">
                <div>
                    <div class="comparison-title">Chronological Vote Log</div>
                    <div class="vote-log-context"><span data-text-pending="true">Loading local governance vote history…</span></div>
                </div>
                <div class="vote-log-count"></div>
            </div>
            <label class="chamber-table-search">Find vote<input type="search" data-vote-log-search placeholder="Protocol, epoch, phase, or status" autocomplete="off"></label>
            <div id="chamber-history-list" class="vote-log-table" role="list"></div>
        </section>
    `;
}

function renderChronologicalVoteRow(vote, protocols, index) {
    const tone = voteTone(vote);
    const name = voteDisplayName(vote, protocols);
    const phase = kindLabel(vote.kind);
    const status = statusLabel(vote.status);
    const startDate = fmtShortDate(vote.startTime, true);
    const endDate = fmtShortDate(vote.endTime, true);
    const dateText = startDate && endDate ? `${startDate} - ${endDate}` : startDate || endDate || `Period ${vote.period}`;
    const yay = typeof vote.yayPct === 'number' ? vote.yayPct : Number.NaN;
    const participation = typeof vote.participationPct === 'number' ? vote.participationPct : Number.NaN;
    const rowNumber = String(index + 1).padStart(2, '0');
    const title = `Epoch ${vote.epoch}, period ${vote.period}: ${name} ${phase} ${status}. Yay ${precisePctText(yay)}; participation ${precisePctText(participation)}.`;

    return `
        <div class="vote-log-row vote-${tone}" data-chamber-arrival="row" role="listitem" data-vote-epoch="${escapeHtml(String(vote.epoch || ''))}" data-vote-period="${escapeHtml(String(vote.period || ''))}" data-vote-start="${escapeHtml(vote.startTime || '')}" title="${escapeHtml(title)}">
            <span class="vote-log-index">${rowNumber}</span>
            <span class="vote-log-date">${escapeHtml(dateText)}</span>
            <span class="vote-log-name">${escapeHtml(name)}</span>
            <span class="vote-log-meta">E${escapeHtml(String(vote.epoch || '?'))} P${escapeHtml(String(vote.period || '?'))} · ${phase} · ${escapeHtml(status)}</span>
            <span class="vote-log-metric">${pctText(yay)} Yay</span>
            <span class="vote-log-metric">${pctText(participation)} turnout</span>
        </div>
    `;
}

function renderHistoricalComparison(data) {
    if (!data.votePeriod) return '';
    
    const currentPct = calcSupermajority(data.votePeriod);
    if (currentPct === null) return '';
    
    const proposalName = data.proposal?.hash ? extractProtoName(data.proposal.hash, data.protocols || []) : `Epoch ${data.epoch.index}`;
    const currentName = data.isLiveVote ? proposalName : `${proposalName} ${votePeriodTitle(data.votePeriod)} result`;
    
    const history = data.comparisonHistory;
    const votes = chooseHistoricalVotes(data, history);
    const context = history === undefined ? '<span data-text-pending="true">Loading local governance vote history…</span>'
        : escapeHtml(historicalComparisonContext(currentName, currentPct, votes, history));
    return `
        <div class="chamber-comparison chamber-anim-fade" id="chamber-historical-context" style="animation-delay:700ms">
            <div class="comparison-title">Historical Context</div>
            <div class="comparison-context">${context}</div>
            <div class="comparison-current">
                <span class="comparison-name current">${currentName}</span>
                <div class="comparison-bar-track"><div class="comparison-bar-fill current" style="width:${currentPct}%"></div></div>
                <span class="comparison-pct current">${currentPct.toFixed(0)}%</span>
            </div>
            <div class="comparison-rows vote-history-list">${votes.map(vote => renderVoteHistoryRow(vote, data.protocols || [])).join('')}</div>
        </div>
    `;
}

function historicalComparisonContext(currentName, currentPct, votes, history) {
    if (!votes.length) return 'Local governance vote history is unavailable right now.';
    const failedCount = votes.filter(isFailedVote).length;
    const totalFailures = history?.failedVoteCount ?? failedCount;
    const coveredPeriods = history?.periodVoteCount ?? votes.length;
    const coveredEpochs = history?.epochCount ?? 0;
    if (currentPct >= 99.9) {
        return `${currentName}: ${currentPct.toFixed(1)}% — unanimous consensus. Local history covers ${coveredPeriods} exploration/promotion votes across ${coveredEpochs} epochs; all ${totalFailures} failed votes are included below.`;
    } else if (currentPct >= 95) {
        return `${currentName}: ${currentPct.toFixed(1)}% — near-unanimous. This 20-row view includes every failed exploration/promotion vote plus recent passed or active periods.`;
    } else if (currentPct >= 80) {
        return `${currentName}: ${currentPct.toFixed(1)}% — passing but contested. This 20-row view includes every failed exploration/promotion vote plus recent passed or active periods.`;
    } else {
        return `${currentName}: ${currentPct.toFixed(1)}% — below supermajority threshold. This 20-row view includes every failed exploration/promotion vote plus recent passed or active periods.`;
    }
}

async function hydrateHistoricalComparison(data) {
    const container = document.getElementById('chamber-historical-context');
    if (!container && !data.isLiveVote) return;
    data.comparisonHistory = await loadGovernanceVotes().catch(() => null);
    if (container?.isConnected) quietlySyncElement(container, renderHistoricalComparison(data));
}

async function hydrateChronologicalVoteLog(data) {
    const container = document.getElementById('chamber-vote-log');
    if (!container) return;

    const context = container.querySelector('.vote-log-context');
    const count = container.querySelector('.vote-log-count');
    const rowsEl = container.querySelector('.vote-log-table');

    try {
        const [history, fallbackProtocols] = await Promise.all([
            loadGovernanceVotes(),
            loadProtocolHistory()
        ]);
        const protocols = Array.isArray(data?.protocols) && data.protocols.length ? data.protocols : fallbackProtocols;
        const votes = chronologicalVotes(history);
        const picker = container.closest('.chamber-body')?.querySelector('#chamber-period-picker');
        if (picker) {
            picker.replaceChildren(new Option(data.isLive ? 'Current epoch · choose a past ballot' : 'Return to current epoch', ''));
            for (const vote of [...votes].reverse()) {
                if (vote.status === 'active' || !Number.isInteger(vote.period) || !Number.isInteger(vote.epoch)) continue;
                const label = `P${vote.period} · ${kindLabel(vote.kind)} · ${voteDisplayName(vote, protocols)}`;
                picker.add(new Option(label, `${vote.epoch}/${vote.period}`, false, !data.isLive && vote.period === data.votePeriod?.index));
            }
            picker.disabled = data.isLive && picker.options.length === 1;
            if (picker.disabled) picker.options[0].text = 'Ballot history unavailable';
            picker.addEventListener('change', () => {
                const [epoch, period] = picker.value ? picker.value.split('/').map(Number) : [_latestEpochIndex, null];
                navigateEpoch(epoch - _currentEpochIndex, period);
            });
        }
        if (!votes.length) {
            context.textContent = 'Local governance vote history is unavailable right now.';
            if (count) count.textContent = '';
            if (rowsEl) rowsEl.innerHTML = '';
            return;
        }

        showArchivedVotes(rowsEl, votes, (vote, index) => renderChronologicalVoteRow(vote, protocols, index), {
            search: container.querySelector('[data-vote-log-search]'),
            matches: (vote, query) => matchesTextQuery(query, voteDisplayName(vote, protocols),
                vote.epoch, vote.period, kindLabel(vote.kind), statusLabel(vote.status)),
            describe: rows => {
                const total = rows.length === votes.length ? votes.length : `${rows.length} of ${votes.length}`;
                context.textContent = `${total} exploration and promotion votes`;
                if (count) count.textContent = rows.length ? `E${rows[0].epoch} → E${rows.at(-1).epoch}` : '';
            }
        });
    } catch (err) {
        console.warn('Chamber: chronological vote log failed', err);
        context.textContent = 'Local governance vote history is unavailable right now.';
        if (count) count.textContent = '';
        if (rowsEl) rowsEl.innerHTML = '';
    }
}

// ─── Epoch navigation ───

function renderEpochNav(epochIndex, isLive) {
    const canPrev = epochIndex > _earliestEpochIndex;
    const canNext = _latestEpochIndex && epochIndex < _latestEpochIndex;
    
    return `
        <div class="chamber-epoch-nav">
            <button aria-label="Previous epoch" class="epoch-nav-btn ${canPrev ? '' : 'disabled'}" id="chamber-prev-epoch" ${canPrev ? '' : 'disabled'}>◀</button>
            <span class="epoch-nav-label">Epoch ${epochIndex}${isLive ? ' · ⚡ LIVE' : ''}</span>
            <button aria-label="Next epoch" class="epoch-nav-btn ${canNext ? '' : 'disabled'}" id="chamber-next-epoch" ${canNext ? '' : 'disabled'}>▶</button>
        </div>
        <select class="my-baker-input" id="chamber-period-picker" aria-label="Jump to a governance ballot" style="display:block;max-width:100%;width:22rem;margin:10px auto" disabled>
            <option>Loading ballot history…</option>
        </select>
    `;
}

// ─── Proposal header ───

function renderProposalHeader(data) {
    const { epoch, proposal, isLive, isLiveVote, currentPeriod } = data;
    let proposalName = 'No Active Proposal', proposalHash = '', submitter = '', submitterPower = '';
    
    if (proposal) {
        proposalName = extractProtoName(proposal.hash, data.protocols || []);
        proposalHash = proposal.hash || '';
        submitter = proposal.initiator?.alias || (proposal.initiator?.address?.slice(0, 10) + '…') || '';
        if (proposal.upvotes) submitterPower = `${proposal.upvotes} upvotes`;
    }
    
    let badge = '<span class="chamber-badge historical">📁 HISTORICAL</span>';
    if (isLiveVote) {
        badge = '<span class="chamber-badge live">⚡ LIVE VOTE</span>';
    } else if (isLive && currentPeriod) {
        const tone = currentPeriod.kind === 'testing' ? 'cooldown' : currentPeriod.kind === 'adoption' ? 'adoption' : 'current';
        badge = `<span class="chamber-badge ${tone}">${escapeHtml(periodTitle(currentPeriod.kind))}</span>`;
    }
    
    const systemState = isLiveVote
        ? `Live ${periodTitle(currentPeriod?.kind)} vote`
        : isLive && currentPeriod
            ? `${periodTitle(currentPeriod.kind)} period`
            : 'Historical record';

    return `
        <div class="chamber-header chamber-anim-fade">
            <div class="lb-system-strip chamber-system-strip">
                <span class="lb-system-brand">Tezos.Systems</span>
                <span>Governance</span>
                <span>${escapeHtml(systemState)}</span>
            </div>
            <div class="chamber-title-row">
                <h2 class="chamber-title">Tezos L1 Governance</h2>
                ${badge}
                ${isLive && currentPeriod ? `<button type="button" class="chamber-share-btn" id="chamber-share-vote"${isLiveVote ? '>Share vote' : ' aria-label="Share this governance period">Share'}</button>` : ''}
            </div>
            <div class="chamber-proposal-info">
                <div class="proposal-name">${escapeHtml(proposalName)}</div>
                ${proposalHash ? `<div class="proposal-hash" title="${escapeHtml(proposalHash)}">${escapeHtml(proposalHash.slice(0, 24))}…</div>` : ''}
                ${submitter ? `<div class="proposal-submitter">by <strong>${escapeHtml(submitter)}</strong>${submitterPower ? ` · ${escapeHtml(submitterPower)}` : ''}</div>` : ''}
            </div>
            ${renderEpochNav(escapeHtml(String(epoch.index)), isLive)}
        </div>
    `;
}

// ─── Post-render animation triggers ───

function triggerAnimations() {
    const gaugeArc = document.querySelector('.gauge-sweep');
    if (gaugeArc) {
        requestAnimationFrame(() => {
            gaugeArc.style.transition = 'stroke-dashoffset 1.2s cubic-bezier(0.16, 1, 0.3, 1)';
            gaugeArc.style.strokeDashoffset = '0';
        });
    }
    
    const gaugeVal = document.querySelector('.gauge-value[data-target]');
    if (gaugeVal) {
        const target = parseFloat(gaugeVal.dataset.target);
        const duration = 1200;
        const start = performance.now();
        function tick(now) {
            if (!gaugeVal.isConnected || gaugeVal.closest('[data-quiet-refresh-settled]')) return;
            const elapsed = now - start;
            const progress = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            gaugeVal.textContent = (target * eased).toFixed(1) + '%';
            if (progress < 1) requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
    }
    
    const quorumFill = document.querySelector('.quorum-animate');
    if (quorumFill) {
        const targetWidth = quorumFill.dataset.targetWidth;
        requestAnimationFrame(() => {
            quorumFill.style.transition = 'width 0.8s cubic-bezier(0.16, 1, 0.3, 1) 0.5s';
            quorumFill.style.width = targetWidth;
        });
    }
    
    const momentumLine = document.querySelector('.momentum-line-anim');
    if (momentumLine) {
        requestAnimationFrame(() => {
            momentumLine.style.transition = 'stroke-dashoffset 1.5s cubic-bezier(0.16, 1, 0.3, 1) 0.6s';
            momentumLine.style.strokeDashoffset = '0';
        });
    }
}

// ─── Main render ───

function renderBallotGrid(data, quiet = false) {
    const { votePeriod, voters, isLiveVote } = data;
    return `
        <div class="chamber-grid ${isLiveVote ? 'chamber-grid-live-first' : ''}">
            <div class="chamber-col-left">
                ${renderSupermajorityGauge(votePeriod, data, quiet)}
                ${renderQuorumBar(votePeriod, quiet)}
                ${voters ? renderMyBakerVote(voters, votePeriod) : '<div class="quorum-meta" role="status">Incomplete voter roster. Individual votes and stage comparisons are unavailable. Turnout uses period totals.</div>'}
            </div>
            <div class="chamber-col-right">
                ${renderBakerHeatmap(voters)}
                ${renderMomentumSparkline(voters, isLiveVote, votePeriod)}
            </div>
        </div>
    `;
}

function renderChamber(data, container) {
    const { epoch, votePeriod, voters, isLive, isLiveVote, currentPeriod } = data;
    const footerNote = !isLive
        ? `Historical epoch ${epoch.index}${votePeriod ? ` · period ${votePeriod.index}` : ''}`
        : !isLiveVote && votePeriod
            ? `Current ${periodTitle(currentPeriod?.kind)} period; showing latest ${votePeriodTitle(votePeriod)} result`
            : '';
    const liveGridHtml = data.race ? '' : votePeriod ? `
        ${renderBallotGrid(data)}
        ${isLiveVote ? '' : renderCurrentStageVoteOrder(data)}
        <div id="chamber-ballot-analysis">
            ${renderGovernanceGapAnalysis(data)}
            ${renderHistoricalComparison(data)}
        </div>
        ${renderChronologicalVoteLog()}
        <div id="chamber-voter-directory">${renderTopVoters(voters)}</div>
    ` : `
        <div class="chamber-no-votes">
            <div class="no-votes-icon">🏛️</div>
            <div class="no-votes-text">No active vote in this epoch</div>
            <div class="no-votes-sub">Ballot receipts appear during Exploration and Promotion.</div>
        </div>
        ${renderChronologicalVoteLog()}
    `;
    const processHtml = renderGovernanceProcess(epoch, { compact: true });
    const pipelineHtml = `<div class="chamber-pipeline ${isLiveVote ? 'chamber-pipeline-compact' : ''}">${renderPipeline(epoch, isLive)}</div>`;

    stopPeriodPolling?.();
    stopPeriodPolling = null;
    const overview = data.race ? `
        <div id="chamber-proposals"></div>
        ${processHtml}
        ${renderEpochNav(epoch.index, isLive)}
        <details class="chamber-disclosure" data-chamber-disclosure data-quiet-key="l1-history">
            <summary>Historical Exploration and Promotion ballots</summary>${renderChronologicalVoteLog()}
        </details>` : `
        ${renderProposalHeader(data)}
        ${renderChamberVerdict({ key: 'chamber', state: isLive ? 'observed' : 'archive', sentence: isLive ? `Tezos governance epoch ${epoch.index} is in its ${periodTitle(currentPeriod?.kind)} period.` : `Epoch ${epoch.index} is a historical governance epoch.`, note: isLive ? 'The current period is distinct from any earlier ballot result shown below.' : 'Its ballots are not the current live vote.', receipts: [['Epoch', epoch.index], ['Ballots cast', calcEntryBallots(votePeriod) ?? 'Unavailable']] })}
        ${isLiveVote ? renderCurrentStageVoteOrder(data) : ''}
        ${renderGovernancePhaseHero(data)}
        ${renderGovernanceNow(data)}
        ${renderProposalIntel(data)}
        ${isLive && proposalInfo(data.proposal?.hash) ? renderExplainers([{ hash: data.proposal.hash, name: proposalDisplayName(data) }]) : ''}
        ${liveGridHtml + pipelineHtml + processHtml}`;
    container.innerHTML = `
        ${overview}
        <div class="chamber-footer chamber-anim-fade" style="animation-delay:800ms">
            <a href="https://tzkt.io/governance" target="_blank" rel="noopener">TzKT Governance →</a>
            <a href="https://www.tezosagora.org" target="_blank" rel="noopener">Agora →</a>
            <a class="panel-direct-link" href="/chamber/" aria-label="Direct link to Tezos L1 Governance">Direct: /chamber/</a>
            <span class="chamber-epoch">Epoch ${epoch.index}</span>
            ${footerNote ? `<span class="chamber-historical-note">${escapeHtml(footerNote)}</span>` : ''}
        </div>
    `;
    
    if (data.race) {
        stopPeriodPolling = showProposalRace(container.querySelector('#chamber-proposals'), data.race,
            path => fetchJson(`${TZKT}/${path}`), CHAMBER_LIVE_REFRESH_MS, () => navigateEpoch(0), shareRace);
    }
    if (isLiveVote) stopPeriodPolling = startLiveBallots(container, data);
    else {
        if (isLive && !data.race && ['testing', 'cooldown', 'adoption'].includes(currentPeriod?.kind)) {
            stopPeriodPolling = startQuietPeriod(container, data);
        }
        hydrateCurrentStageVoteOrder(data);
    }
    hydrateHistoricalComparison(data);
    hydrateChronologicalVoteLog(data);
    initChamberShare(data);
    startLiveTimeTicker(container);
    settleChamberArrival(container, { quiet: false });
    requestAnimationFrame(() => requestAnimationFrame(triggerAnimations));
}

function liveVoteShare(data) {
    const proposalName = data.proposal?.hash
        ? extractProtoName(data.proposal.hash, data.protocols || [])
        : 'Tezos governance';
    const stage = periodTitle(data.currentPeriod?.kind || data.votePeriod?.kind);
    const supermajority = calcSupermajority(data.votePeriod);
    const participation = calcEntryParticipation(data.votePeriod);
    const quorum = Number(data.votePeriod?.ballotsQuorum);
    const threshold = Number(data.votePeriod?.supermajority) || 80;
    const votedCount = calcEntryBallots(data.votePeriod);
    const voterCount = data.votePeriod?.totalBakers;
    const closeLine = data.currentPeriod?.endTime ? `${fmtUtcDateTime(data.currentPeriod.endTime)} UTC` : 'Timing n/a';
    return {
        title: proposalName,
        details: {
            proposalName,
            stage,
            summary: governanceResolutionLine(data),
            directUrl: 'tezos.systems/chamber/',
            stats: [
                {
                    label: 'Quorum',
                    value: Number.isFinite(participation) && Number.isFinite(quorum)
                        ? `${participation.toFixed(1)}% / ${quorum.toFixed(1)}%`
                        : 'n/a',
                    tone: Number.isFinite(participation) && Number.isFinite(quorum) && participation >= quorum ? 'good' : 'risk',
                    progress: participation,
                    threshold: quorum
                },
                {
                    label: 'Yay vote',
                    value: Number.isFinite(supermajority)
                        ? `${supermajority.toFixed(1)}% / ${threshold.toFixed(0)}%`
                        : 'n/a',
                    tone: Number.isFinite(supermajority) && supermajority >= threshold ? 'good' : 'risk',
                    progress: supermajority,
                    threshold
                },
                {
                    label: 'Bakers voted',
                    value: voterCount && votedCount !== null ? `${votedCount} / ${voterCount}` : 'n/a',
                    tone: votedCount ? 'neutral' : 'risk'
                },
                {
                    label: 'Closes',
                    value: closeLine
                }
            ]
        },
        text: `${proposalName} is in a live ${stage} vote on Tezos.\n\nTrack quorum, supermajority, and baker votes at tezos.systems/chamber/`
    };
}

async function quietPeriodShare(data) {
    const { quietPeriodCard } = await import('./governance-share.js');
    const name = proposalDisplayName(data);
    const vote = data.votePeriod;
    const ballots = calcEntryBallots(vote);
    return {
        title: name,
        ...quietPeriodCard({
            name,
            period: data.currentPeriod,
            result: vote && {
                title: votePeriodTitle(vote),
                participation: calcEntryParticipation(vote),
                quorum: Number(vote.ballotsQuorum),
                yay: calcSupermajority(vote),
                threshold: Number(vote.supermajority) || 80,
                ballots: vote.totalBakers && ballots !== null ? `${ballots} / ${vote.totalBakers}` : ''
            }
        })
    };
}

async function shareRace(button, race) {
    await runGovernanceShare(button, async () => {
        const { proposalRaceCard } = await import('./governance-share.js');
        const card = proposalRaceCard(race);
        return { title: card.details.proposalName, ...card };
    });
}

async function runGovernanceShare(button, buildCard) {
    // A live refresh can redraw the button while its image is being made.
    if (governanceShareBusy) return;
    governanceShareBusy = true;
    const originalText = button.textContent;
    const settle = () => {
        button.textContent = originalText;
        button.disabled = Boolean(button.dataset.shareClosed);
    };
    button.disabled = true;
    button.textContent = 'Capturing...';
    try {
        const target = document.querySelector('#chamber-modal .chamber-grid') || document.querySelector('#chamber-modal .chamber-body');
        if (!target) throw new Error('Share target unavailable');
        const { title, details, text } = await buildCard();
        const { captureBrandedChamberShare, showShareModal } = await import('../ui/share.js');
        const canvas = await captureBrandedChamberShare(target, details);
        showShareModal(canvas, [{ label: 'Governance', text }], `Tezos L1 Governance: ${title}`);
        settle();
    } catch (error) {
        console.warn('Chamber share failed', error);
        button.textContent = 'Share failed';
        setTimeout(settle, 1800);
    } finally {
        governanceShareBusy = false;
    }
}

function initChamberShare(data) {
    // The Proposal room redraws its own header, so it wires its own button.
    const button = data.race ? null : document.getElementById('chamber-share-vote');
    if (!button || button.dataset.chamberShareWired) return;
    button.dataset.chamberShareWired = '1';
    button.addEventListener('click', (event) => {
        event.stopPropagation();
        runGovernanceShare(button, () => data.isLiveVote ? liveVoteShare(data) : quietPeriodShare(data));
    });
}

// ─── Epoch navigation handlers ───

async function navigateEpoch(direction, periodIndex = null) {
    const newIndex = _currentEpochIndex + direction;
    if (newIndex < _earliestEpochIndex || (_latestEpochIndex && newIndex > _latestEpochIndex)) return;
    
    const body = document.querySelector('#chamber-modal.active .chamber-body');
    if (!body) return;
    
    stopPeriodPolling?.();
    stopPeriodPolling = null;
    // The epoch being read stays in place, dimmed, until its replacement is ready.
    if (body.getAttribute('aria-busy') === 'true') return;
    body.setAttribute('aria-busy', 'true');
    
    const data = await fetchChamberData(newIndex, periodIndex).finally(() => body.removeAttribute('aria-busy'));
    if (!body.closest('#chamber-modal.active')) return;
    if (!data) {
        body.innerHTML = `<div class="chamber-error"><div class="chamber-pending-context"><span>Tezos Systems</span><b aria-hidden="true">/</b><strong>L1 Governance</strong></div><div class="error-icon">⚠️</div><div class="error-title">Epoch ${escapeHtml(String(newIndex))} not found</div><button class="chamber-retry-btn" data-chamber-nav="0">Go back</button></div>`;
        const retryBtn = body.querySelector('[data-chamber-nav]');
        if (retryBtn) retryBtn.addEventListener('click', () => navigateEpoch(Number(retryBtn.dataset.chamberNav)));
        return;
    }
    
    renderChamber(data, body);
    initVoterFilters();
    initEpochNavListeners();
}

function initEpochNavListeners() {
    const prev = document.getElementById('chamber-prev-epoch');
    const next = document.getElementById('chamber-next-epoch');
    if (prev) prev.addEventListener('click', () => navigateEpoch(-1));
    if (next) next.addEventListener('click', () => navigateEpoch(1));
    window._chamberNav = navigateEpoch;
}

// ─── Open / Close ───

// Each stage of a vote is a different room to look at. Remember the one the
// network was in, so the frame is right before the sources answer.
const STAGE_KEY = 'tezos-systems-l1-stage';
const STAGE_PLANS = { none: noProposalsPlan, one: oneProposalPlan, several: proposalsPlan, ballot: ballotPlan, between: betweenPlan };

function rememberStage(period) {
    try { localStorage.setItem(STAGE_KEY, JSON.stringify(governanceStage(period))); } catch { /* private mode */ }
}

function expectedShape() {
    let seen = null;
    try { seen = JSON.parse(localStorage.getItem(STAGE_KEY)); } catch { /* unreadable: use the published stage */ }
    return governanceShape([seen, publishedStage]);
}

function paintOpeningFrame(body) {
    const plan = STAGE_PLANS[expectedShape()];
    const proposals = plan !== ballotPlan && plan !== betweenPlan;
    paintChamberFrame(body, plan, { label: 'Opening Tezos L1 Governance', title: proposals ? '' : 'Tezos L1 Governance' });
    const head = body.querySelector('.chamber-frame-head');
    if (!proposals || !head || document.getElementById('l1-proposals-css')?.sheet) return;
    // Its place is already held; show the title once its own styles are here.
    head.style.visibility = 'hidden';
    ensureProposalStyles().catch(() => {}).finally(() => { head.style.visibility = ''; });
}

export async function openChamber({ isCurrent = () => true } = {}) {
    if (!isCurrent()) return;
    let overlay = document.getElementById('chamber-modal');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'chamber-modal';
        overlay.className = 'modal-overlay chamber-overlay';
        overlay.innerHTML = `
            <div class="modal-content modal-large chamber-content">
                <button class="modal-close chamber-close" aria-label="Close" style="z-index:3">&times;</button>
                <div class="chamber-body">
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        paintOpeningFrame(overlay.querySelector('.chamber-body'));
        
        overlay.querySelector('.chamber-close').addEventListener('click', closeChamber);
        overlay.addEventListener('click', e => { if (e.target === overlay) closeChamber(); });
    }
    overlay.classList.add('active');
    activateChamberDialog(overlay, {
        close: closeChamber,
        dialogSelector: '.chamber-content',
        label: 'Tezos L1 Governance Chamber',
        restoreFocusSelector: '#chamber-entry-card'
    });
    lockPageScrollForChamber();
    const content = overlay.querySelector('.chamber-content');
    if (content) content.scrollTop = 0;
    
    let data;
    try {
        data = await fetchChamberData();
    } catch (err) {
        if (!isCurrent()) return;
        console.error('Chamber fetch error:', err);
    }
    if (!isCurrent() || !overlay.classList.contains('active')) return;
    if (!data) {
        overlay.querySelector('.chamber-body').innerHTML = `
            <div class="chamber-error">
                <div class="chamber-pending-context"><span>Tezos Systems</span><b aria-hidden="true">/</b><strong>L1 Governance</strong></div>
                <div class="error-icon">⚠️</div>
                <div class="error-title">Couldn't reach governance data</div>
                <div class="error-detail">TzKT API may be temporarily unavailable. Try again in a moment.</div>
                <button class="chamber-retry-btn" id="chamber-retry-open">Retry</button>
            </div>
        `;
        const retryBtn = overlay.querySelector('#chamber-retry-open');
        if (retryBtn) {
            retryBtn.addEventListener('click', () => {
                openChamber();
            });
        }
        return;
    }
    
    renderChamber(data, overlay.querySelector('.chamber-body'));
    initVoterFilters();
    initEpochNavListeners();
    
    window._chamberShareVote = (bakerName, vote) => {
        const text = `My baker ${bakerName} voted ${vote} on the latest Tezos governance proposal 🗳️\n\nTrack live governance at tezos.systems`;
        const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(url, '_blank', 'width=550,height=420');
    };
}

export function closeChamber() {
    const overlay = document.getElementById('chamber-modal');
    if (!requestChamberClose(overlay)) return;
    stopPeriodPolling?.();
    stopPeriodPolling = null;
    if (overlay) {
        overlay.classList.remove('active');
        deactivateChamberDialog(overlay);
    }
    unlockPageScrollForChamber();
}

// ─── Entry card with live mini-status ───

export function initChamber() {
    const launcherBtn = document.getElementById('chamber-toggle');
    if (launcherBtn && !launcherBtn.dataset.chamberWired) {
        launcherBtn.dataset.chamberWired = '1';
        launcherBtn.addEventListener('click', openChamber);
    }

    const govSection = document.getElementById('governance-section');
    
    const header = govSection?.querySelector('.section-title');
    if (header) {
        header.style.cursor = 'pointer';
        header.title = 'Open Tezos L1 Governance';
        header.addEventListener('click', openChamber);
    }
    
    const grid = document.getElementById('chambers-grid') || govSection?.querySelector('.stats-grid');
    const existingCard = document.getElementById('chamber-entry-card');
    if (existingCard) {
        wireChamberLauncher(existingCard, {
            open: openChamber,
            label: 'Open Tezos L1 Governance Chamber',
            titleSelector: '.stat-label'
        });
        loadEntryCardStatus({ force: true });
        startEntryCardRefresh();
        return;
    }
    if (grid) {
        const card = document.createElement('div');
        card.id = 'chamber-entry-card';
        card.className = 'stat-card chamber-entry-card chamber-entry-wide';
        card.dataset.chamberEntrySize = 'wide';
        card.innerHTML = `
            <button class="card-copy-link" type="button" data-copy-hash="#chamber" aria-label="Copy Tezos L1 Governance direct link" title="Copy Tezos L1 Governance link">🔗</button>
            <div class="card-inner">
                <div class="card-front chamber-entry-front">
                    <h2 class="stat-label">Tezos L1 Governance</h2>
                    <div class="stat-value chamber-entry-icon" id="chamber-entry-hero">${CHAMBER_MARK_SVG}</div>
                    <p class="stat-description">Five-stage baker voting cycle</p>
                    <div class="chamber-entry-status" id="chamber-entry-mini">Checking the current voting period</div>
                    <div class="chamber-entry-metrics" id="chamber-entry-metrics">
                        <div class="chamber-entry-metric"><span>Cycle</span><strong>5 stages</strong></div>
                        <div class="chamber-entry-metric"><span>Voters</span><strong>Bakers</strong></div>
                        <div class="chamber-entry-metric"><span>Ballots</span><strong>On-chain</strong></div>
                        <div class="chamber-entry-metric"><span>Source</span><strong>TzKT</strong></div>
                    </div>
                </div>
            </div>
        `;
        grid.prepend(card);
        wireChamberLauncher(card, {
            open: openChamber,
            label: 'Open Tezos L1 Governance Chamber',
            titleSelector: '.stat-label'
        });
        
        loadEntryCardStatus({ force: true });
        startEntryCardRefresh();
    }
}

function setEntryHero(heroEl, text = '') {
    if (!heroEl) return;
    const cleanText = String(text || '').trim();
    heroEl.classList.toggle('has-proposal-name', Boolean(cleanText));
    quietlySyncHtml(heroEl, cleanText
        ? `${CHAMBER_MARK_SVG}<span>${escapeHtml(cleanText)}</span>`
        : CHAMBER_MARK_SVG);
}

function formatEntryPct(value, decimals = 1) {
    if (!Number.isFinite(value)) return '--';
    return `${value.toFixed(decimals)}%`;
}

function entryCountdown(endTime) {
    if (!endTime) return '--';
    return fmtCountdown(endTime);
}

function calcEntryParticipation(period) {
    const total = period?.totalVotingPower;
    const powers = [period?.yayVotingPower, period?.nayVotingPower, period?.passVotingPower];
    if (!Number.isFinite(total) || total <= 0 || !powers.every((n) => Number.isFinite(n) && n >= 0)) return null;
    const voted = powers.reduce((sum, value) => sum + value, 0);
    return voted <= total ? voted / total * 100 : null;
}

function calcEntryBallots(period) {
    const counts = [period?.yayBallots, period?.nayBallots, period?.passBallots];
    if (counts.every((n) => Number.isSafeInteger(n) && n >= 0)) return counts.reduce((sum, n) => sum + n, 0);
    return Number.isSafeInteger(period?.ballotsCount) && period.ballotsCount >= 0 ? period.ballotsCount : null;
}

function setEntryMetrics(metricsEl, metrics) {
    if (!metricsEl) return;
    metricsEl.hidden = false;
    quietlySyncHtml(metricsEl, metrics.map((metric) => `
        <div class="chamber-entry-metric ${metric.className || ''}">
            <span>${escapeHtml(metric.label)}</span>
            <strong${liveCountdownAttrs(metric.countdownEndTime, {
                suffix: metric.countdownSuffix,
                ended: metric.countdownEnded,
                empty: metric.countdownEmpty
            })}>${escapeHtml(metric.value)}</strong>
        </div>
    `).join(''));
}

function clearEntryMetrics(card, metricsEl) {
    card?.classList.remove('chamber-entry-wide', 'chamber-entry-risk', 'chamber-entry-adoption');
    if (card) card.dataset.chamberEntrySize = 'compact';
    if (!metricsEl) return;
    metricsEl.hidden = true;
    quietlySyncHtml(metricsEl, '');
}

async function resolveEntryProposalName(currentPeriod) {
    try {
        const [epochResult, protocolsResult, reportResult] = await Promise.allSettled([
            fetch(`${TZKT}/voting/epochs/current`).then((response) => response.ok ? response.json() : null),
            loadProtocolHistory(),
            loadGovernanceReport()
        ]);
        const epoch = epochResult.status === 'fulfilled' ? epochResult.value : null;
        const report = reportResult.status === 'fulfilled' ? reportResult.value : null;
        const protocols = protocolsResult.status === 'fulfilled'
            ? withActiveProposalName(protocolsResult.value, report)
            : [];
        const proposal = ballotProposal(epoch, currentPeriod)
            || epoch?.proposal
            || currentPeriod?.proposal
            || currentPeriod?.proposalHash
            || report?.activeProposal
            || null;
        const hash = typeof proposal === 'string'
            ? proposal
            : proposal?.hash || proposal?.proposalHash || proposal?.payload || proposal?.protocolHash || '';
        const name = hash ? extractProtoName(hash, protocols) : '';
        return name && !/^Proto[A-Za-z0-9]/.test(name) ? name : name || 'Live Proposal';
    } catch {
        return 'Live Proposal';
    }
}

function startEntryCardRefresh() {
    const card = document.getElementById('chamber-entry-card');
    if (!card || _chamberEntryTimer) return;

    card.dataset.chamberLive = 'true';
    card.dataset.chamberRefreshInterval = String(CHAMBER_ENTRY_REFRESH_MS);
    _chamberEntryTimer = window.setInterval(() => {
        if (document.hidden) return;
        loadEntryCardStatus({ force: true });
    }, CHAMBER_ENTRY_REFRESH_MS);

    if (!_chamberEntryVisibilityWired) {
        _chamberEntryVisibilityWired = true;
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) loadEntryCardStatus({ force: true });
        });
    }
}

async function loadEntryCardStatus({ force = false } = {}) {
    if (_chamberEntryRefreshInFlight || document.visibilityState !== 'visible') return;
    _chamberEntryRefreshInFlight = true;
    try {
        const mini = document.getElementById('chamber-entry-mini');
        if (!mini) return;
        const card = mini.closest('.chamber-entry-card');
        const metricsEl = document.getElementById('chamber-entry-metrics');
        const heroEl = document.getElementById('chamber-entry-hero');
        const description = card?.querySelector('.stat-description');
        
        const currentPeriod = await fetchCurrentVotingPeriod({ force });
        if (!currentPeriod || typeof currentPeriod !== 'object') {
            throw new Error('Current voting period unavailable');
        }
        if (document.visibilityState !== 'visible') return;
        const isProposal = currentPeriod.status === 'active' && currentPeriod.kind === 'proposal';
        const race = isProposal
            ? proposalRace(await fetchJson(`${TZKT}/voting/epochs/${currentPeriod.epoch}`), currentPeriod)
            : null;
        const isActive = currentPeriod.status === 'active' && !isProposal;
        const proposalName = isActive ? await resolveEntryProposalName(currentPeriod) : '';
        if (document.visibilityState !== 'visible') return;
        if (card) {
            card.classList.remove('chamber-data-stale');
            const updatedAt = Date.now();
            card.dataset.updatedLabel = formatFreshnessStamp(updatedAt, { source: 'TzKT' });
            setDataFreshnessState(card, updatedAt, CHAMBER_ENTRY_REFRESH_MS * 2);
        }
        const isLiveVote = isActive && isBallotPeriod(currentPeriod);
        const stageName = periodTitle(currentPeriod.kind);
        if (race?.candidates.length) {
            const { candidates, leader, period, threshold, tied } = race;
            setEntryHero(heroEl, leader?.name || (tied ? 'Tied for lead' : 'Proposals'));
            if (description) description.textContent = leader && candidates.length > 1 ? 'Leading proposal' : 'Proposal period';
            quietlySyncHtml(mini, '<span class="entry-live-dot"></span> Upvotes open · refresh 60s');
            mini.classList.add('live');
            card?.classList.remove('chamber-entry-adoption', 'chamber-entry-risk');
            card?.classList.add('chamber-entry-live', 'chamber-entry-wide');
            if (card) card.dataset.chamberEntrySize = 'wide';
            setEntryMetrics(metricsEl, [
                { label: 'Time left', value: entryCountdown(period.endTime), countdownEndTime: period.endTime },
                { label: 'Candidates', value: groupDigits(candidates.length) },
                { label: 'Top power', value: supportPercent(candidates[0], race) },
                { label: 'Threshold', value: threshold === null ? 'Unknown' : `${period.upvotesQuorum}%` }
            ]);
        } else if (isLiveVote) {
            const supermajority = calcSupermajority(currentPeriod);
            const participation = calcEntryParticipation(currentPeriod);
            const quorum = currentPeriod.ballotsQuorum;
            const threshold = Number(currentPeriod.supermajority) || 80;
            const ballots = calcEntryBallots(currentPeriod);
            const quorumMet = Number.isFinite(participation) && Number.isFinite(quorum) && participation >= quorum;
            const yayMet = Number.isFinite(supermajority) && supermajority >= threshold;
            setEntryHero(heroEl, proposalName);
            if (description) description.textContent = `${stageName} ballot open`;
            quietlySyncHtml(mini, `<span class="entry-live-dot"></span> Live ${stageName} vote · refresh 60s`);
            mini.classList.add('live');
            card?.classList.remove('chamber-entry-adoption');
            card?.classList.add('chamber-entry-live', 'chamber-entry-wide');
            if (card) card.dataset.chamberEntrySize = 'wide';
            card?.classList.toggle('chamber-entry-risk', !quorumMet || !yayMet);
            setEntryMetrics(metricsEl, [
                {
                    label: 'Time left',
                    value: entryCountdown(currentPeriod.endTime),
                    countdownEndTime: currentPeriod.endTime
                },
                {
                    label: quorumMet ? 'Quorum met' : 'Quorum gap',
                    value: !Number.isFinite(participation) || !Number.isFinite(quorum) ? 'Unavailable' : quorumMet
                        ? `${formatEntryPct(participation)} ok`
                        : `${formatEntryPct(Math.max(0, quorum - participation))} short`,
                    className: quorumMet ? 'is-good' : 'is-risk'
                },
                {
                    label: yayMet ? 'Yay met' : 'Yay watch',
                    value: `${formatEntryPct(supermajority)}${yayMet ? ' ok' : ` / ${formatEntryPct(threshold, 0)}`}`,
                    className: yayMet ? 'is-good' : 'is-risk'
                },
                {
                    label: 'Ballots',
                    value: ballots !== null ? ballots.toLocaleString() : 'Unavailable'
                }
            ]);
        } else if (isActive) {
            setEntryHero(heroEl, proposalName || stageName);
            if (description) description.textContent = `${stageName} period`;
            mini.classList.remove('live');
            card?.classList.remove('chamber-entry-live');
            if (currentPeriod.kind === 'adoption') {
                const activationTime = fmtUtcDateTime(currentPeriod.endTime);
                mini.textContent = 'No ballots: final runway before the protocol switch.';
                card?.classList.remove('chamber-entry-risk');
                card?.classList.add('chamber-entry-adoption', 'chamber-entry-wide');
                if (card) card.dataset.chamberEntrySize = 'wide';
                setEntryMetrics(metricsEl, [
                    {
                        label: 'Time left',
                        value: entryCountdown(currentPeriod.endTime),
                        countdownEndTime: currentPeriod.endTime,
                        countdownEnded: 'Activation pending'
                    },
                    {
                        label: 'Activation',
                        value: activationTime ? `${activationTime} UTC` : 'Date pending'
                    },
                    {
                        label: 'Ballots',
                        value: 'Closed'
                    },
                    {
                        label: 'Next',
                        value: 'Protocol switch'
                    }
                ]);
            } else {
                const detail = currentPeriod.kind === 'testing'
                    ? 'testing and review'
                    : 'no ballots open';
                mini.textContent = `${stageName} · ${detail}`;
                clearEntryMetrics(card, metricsEl);
            }
        } else {
            const isQuietProposalPeriod = race?.candidates.length === 0;
            setEntryHero(heroEl, isQuietProposalPeriod ? 'No Proposal' : '');
            if (description) description.textContent = isQuietProposalPeriod
                ? 'L1 · Proposal period'
                : 'Governance watch';
            mini.textContent = isQuietProposalPeriod
                ? 'No active L1 proposal · refresh 60s'
                : 'Governance idle';
            mini.classList.remove('live');
            card?.classList.remove('chamber-entry-live', 'chamber-entry-risk', 'chamber-entry-adoption');
            if (isQuietProposalPeriod) {
                card?.classList.add('chamber-entry-wide');
                if (card) card.dataset.chamberEntrySize = 'wide';
                setEntryMetrics(metricsEl, [
                    {
                        label: 'Period ends',
                        value: entryCountdown(currentPeriod.endTime),
                        countdownEndTime: currentPeriod.endTime,
                        countdownEnded: 'Window closing'
                    },
                    {
                        label: 'Candidates',
                        value: 'None'
                    },
                    {
                        label: 'Ballots',
                        value: 'Not open'
                    },
                    {
                        label: 'Next',
                        value: 'Proposal window'
                    }
                ]);
            } else {
                clearEntryMetrics(card, metricsEl);
            }
        }
    } catch (error) {
        if (document.visibilityState !== 'visible') return;
        console.warn('Tezos L1 Governance entry refresh failed:', error);
        const mini = document.getElementById('chamber-entry-mini');
        const card = mini?.closest('.chamber-entry-card');
        if (card) {
            card.classList.add('chamber-data-stale');
            card.dataset.freshnessState = 'stale';
            if (card.dataset.updatedLabel) {
                card.dataset.updatedLabel = `${card.dataset.updatedLabel.replace(/\s+·\s+refresh delayed$/, '')} · refresh delayed`;
            } else {
                card.dataset.updatedLabel = 'current period unavailable · retrying';
            }
        }
        if (mini && !card?.dataset.freshnessTimestamp) {
            mini.textContent = 'Current period temporarily unavailable · retrying';
        }
    } finally {
        _chamberEntryRefreshInFlight = false;
    }
}

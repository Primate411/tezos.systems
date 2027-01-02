import { paintChamberFrame } from '../ui/chamber-frame.js';
import ballotPlan from '../ui/chamber-plans/chamber.mjs';
import betweenPlan from '../ui/chamber-plans/chamber-between.mjs';
import proposalsPlan from '../ui/chamber-plans/chamber-proposals.mjs';
import oneProposalPlan from '../ui/chamber-plans/chamber-proposals-one.mjs';
import noProposalsPlan from '../ui/chamber-plans/chamber-proposals-none.mjs';
import { governanceShape, governanceStage } from '../core/governance-stage.mjs';
import publishedStage from '../../data/governance-stage.mjs';
import { renderChamberDisclosure, renderChamberRows, renderChamberVerdict, settleChamberArrival, syncChamberVerdict } from '../ui/chamber-reading.js';
import { requestChamberClose } from '../ui/chamber-accessibility.js';
/**
 * Tezos L1 Governance: the room for every stage of an upgrade vote. Proposal
 * rounds are drawn by governance-proposals.js; this file owns ballots, the
 * quiet stages between them, past votes and the dashboard card. Data: TzKT.
 */

import { escapeHtml, formatFreshnessStamp, formatLiveCountdown, groupDigits, matchesTextQuery, setDataFreshnessState, startLiveTimeTicker } from '../core/utils.js';
import { ballotProposal, proposalInfo, proposalRace, supportPercent } from '../core/proposal-race.mjs';
import { STAGES, closeGovernanceShare, closeTally, findMyBaker, openFoldedList, renderExplainers, renderMyBaker, renderStageClock, renderTally, renderVoteHeader, showProposalRace } from './governance-proposals.js';
import { quietlyMutate, quietlySyncElement, quietlySyncHtml } from '../core/quiet-refresh.js';
import { startChamberPolling } from '../core/chamber-polling.js';
import { versionedAsset } from '../core/asset-version.js';
import { ensureChamberStylesheet } from '../ui/chamber-styles.js';
import { API_URLS } from '../core/config.js';
import { loadDataAsset } from '../core/data-assets.js';
import { fetchCurrentVotingPeriod, fetchWithDeadline } from '../core/api.js';
import { activateChamberDialog, deactivateChamberDialog, wireChamberLauncher } from '../ui/chamber-accessibility.js';

const TZKT = API_URLS.tzkt;
const CHAMBER_ENTRY_REFRESH_MS = 60000;
const CHAMBER_LIVE_REFRESH_MS = 15000;
const BALLOT_PREVIEW_SIZE = 6;
const CHAMBER_PERIOD_REFRESH_MS = 60_000;
let stopPeriodPolling;
const CHAMBER_MARK_SVG = '<svg class="chamber-entry-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M12 25h40M18 25v25M30 25v25M42 25v25M14 50h36M10 56h44M32 8l22 12H10L32 8Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let _chamberEntryTimer = null;
let _chamberEntryVisibilityWired = false;
let _chamberEntryRefreshInFlight = false;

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
    const statuses = period.kind === 'proposal' ? ['none', 'upvoted'] : ['none', 'voted_yay', 'voted_nay', 'voted_pass'];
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
                || !statuses.includes(voter.status)) return null;
            addresses.add(address);
            voters.push(voter);
        }
    }
    const power = (rows) => rows.reduce((sum, row) => sum + row.votingPower, 0);
    if (power(voters) !== period.totalVotingPower) return null;
    if (period.kind === 'proposal') return voters;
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
        loadGovernanceReport(),
        ensureProposalStyles()
    ]);
    const protocols = withActiveProposalName(baseProtocols, report);
    const race = currentPeriod?.kind === 'proposal' && currentPeriod.status === 'active'
        ? proposalRace(epoch, currentPeriod) : null;
    const proposal = race ? race.leader : ballotProposal(epoch, currentPeriod);
    const votePeriod = periodIndex === null
        ? (race ? null : chooseVotePeriod(epoch, currentPeriod))
        : epoch.periods?.find((period) => period.index === periodIndex && isBallotPeriod(period));
    if (periodIndex !== null && !votePeriod) throw new Error('Requested ballot is missing from its epoch');
    const [voters, mine] = votePeriod ? await Promise.all([
        fetchBallotRoster(votePeriod).catch(() => null), findMyBaker(path => fetchJson(`${TZKT}/${path}`))
    ]) : [[], null];
    return { epoch, proposal, race, votePeriod, voters, mine, protocols, report };
}

async function fetchChamberData(epochIndex, periodIndex = null) {
    if (periodIndex !== null) {
        const data = await fetchEpochData(epochIndex, null, periodIndex).catch(() => null);
        if (!data) return null;
        _currentEpochIndex = epochIndex;
        return { ...data, isLive: false, isLiveVote: false, currentPeriod: null };
    }
    if (epochIndex && epochIndex === _latestEpochIndex) epochIndex = null;
    if (epochIndex && !_chamberCache[epochIndex]?.isLive && _chamberCache[epochIndex]?.voters && (Date.now() - _chamberCacheTime[epochIndex]) < CACHE_TTL) {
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

// ─── The vote itself ───

const pct = value => Number.isFinite(value) ? `${value.toFixed(1)}%` : 'Not known';

/** Yes and turnout, each against the line it has to cross. */
function renderVoteBars(period) {
    const yes = calcSupermajority(period);
    const turnout = calcEntryParticipation(period);
    const bar = (label, value, target, detail) => `<div class="vote-bar${Number.isFinite(value) && Number.isFinite(target) && value >= target ? ' is-met' : ''}">
        <div class="pr-pair"><h4>${label}</h4><strong>${pct(value)}</strong></div>
        <div class="pr-track" aria-hidden="true"><i style="width:${Number.isFinite(value) ? Math.min(100, value) : 0}%"></i>${Number.isFinite(target) ? `<b style="left:${Math.min(100, target)}%"></b>` : ''}</div>
        <p>${detail}${Number.isFinite(target) ? `${detail ? ' ' : ''}Needs ${pct(target)}.` : ''}</p>
    </div>`;
    const amount = value => Number.isFinite(value) ? `${fmtPower(value)}\u00a0ꜩ` : '—';
    const cast = ['yay', 'nay', 'pass'].map(vote => ({ count: period[`${vote}Ballots`], power: period[`${vote}VotingPower`] }));
    const counted = cast.every(({ count }) => Number.isSafeInteger(count) && count >= 0);
    // Bakers first, then the tez behind them: the vote is decided by tez.
    const side = ({ count, power }, word, index) => !counted ? `${amount(power)} ${word}`
        : `${count}${index ? '' : ` baker${count === 1 ? '' : 's'}`} ${word}${count ? ` (${amount(power)})` : ''}`;
    const voted = cast.reduce((sum, { power }) => sum + power, 0);
    return `${bar('Yes', yes, period.supermajority ?? 80, `${['yes', 'no', 'pass'].map((word, index) => side(cast[index], word, index)).join(', ')}.`)}
        ${bar('Turnout', turnout, period.ballotsQuorum, turnout === null ? '' : `${amount(voted)} of ${amount(period.totalVotingPower)}.`)}`;
}

// ─── How the votes came in ───

function renderVoteTimeline(data) {
    const { voters, votePeriod, isLiveVote } = data;
    if (!voters?.length || !votePeriod?.index) return '';
    const quorum = votePeriod.ballotsQuorum;
    // Live ballots supply both the list and the chart from the same read.
    if (!isLiveVote) {
        const cast = voters.filter(voter => voter.status !== 'none').length;
        setTimeout(() => fillMomentumTimeline(votePeriod.index, votePeriod.totalVotingPower, votePeriod.startTime, votePeriod.endTime, cast), 100);
    }
    return `<div class="chamber-momentum">
        <h4>Turnout over time</h4>
        <div class="vote-timeline">
            <svg viewBox="0 0 300 60" class="momentum-svg" id="momentum-svg" data-period="${escapeHtml(String(votePeriod.index))}" preserveAspectRatio="none" aria-hidden="true">
                ${Number.isFinite(quorum) ? `<line class="momentum-quorum-line" x1="0" y1="${(60 - quorum * 0.6).toFixed(2)}" x2="300" y2="${(60 - quorum * 0.6).toFixed(2)}"/>` : ''}
                <path id="momentum-area"/><path id="momentum-line"/>
            </svg>
            ${Number.isFinite(quorum) ? `<span class="room-axis" style="top:${(100 - quorum).toFixed(1)}%">${quorum.toFixed(0)}% needed</span>` : ''}
            <p class="room-note" id="momentum-loading"><span data-text-pending="true">Reading the votes</span></p>
        </div>
        <div class="room-dates"><span>${escapeHtml(fmtShortDate(votePeriod.startTime))}</span><span>${escapeHtml(fmtShortDate(votePeriod.endTime))}</span></div>
    </div>`;
}

async function fillMomentumTimeline(periodIndex, totalPower, startTime, endTime, expectedCount, liveBallots = null) {
    const loading = document.getElementById('momentum-loading');
    const svg = document.getElementById('momentum-svg');
    if (!svg || svg.dataset.period !== String(periodIndex)) return;

    try {
        const ballots = liveBallots || await fetchBallotTimeline(periodIndex);
        if (!svg.isConnected) return;
        if (ballots.length !== expectedCount) {
            if (loading) loading.textContent = 'Some votes are missing, so there is no chart yet.';
            return;
        }
        if (!ballots.length) {
            if (loading) loading.textContent = 'No votes yet.';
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
        
        // Set paths
        document.getElementById('momentum-area').setAttribute('d', areaD);
        document.getElementById('momentum-line').setAttribute('d', pathD);
        if (loading) loading.hidden = true;
    } catch (err) {
        console.error('Momentum timeline fetch failed:', err);
        if (loading) loading.textContent = 'The votes could not be read.';
    }
}

// ─── My Baker ───

const VOTES = { voted_yay: 'Yes', voted_nay: 'No', voted_pass: 'Pass', none: 'Not yet' };
const voteWord = (status, open) => status === 'none' && !open ? 'Did not vote' : VOTES[status] || 'Unknown';

function renderMyBakerVote({ voters, votePeriod, mine }) {
    if (!mine || !voters?.length) return '';
    const own = address => address && voters.find(v => v.delegate.address === address);
    const baker = own(mine.saved) || own(mine.address);
    return baker ? renderMyBaker(mine, bakerDisplay(baker), voteWord(baker.status, votePeriod?.status === 'active')) : renderMyBaker(mine);
}

// ─── Who has voted ───

function renderVoteTally({ voters, votePeriod }) {
    if (!votePeriod) return '';
    const missing = voters?.filter(voter => voter.status === 'none').sort((a, b) => b.votingPower - a.votingPower).map(bakerDisplay);
    return renderTally({
        voted: calcEntryBallots(votePeriod), total: votePeriod.totalBakers, percent: calcEntryParticipation(votePeriod),
        missing, word: votePeriod.status === 'active' ? 'still to vote' : 'absent'
    });
}

/** The line about missing bakers opens the full list, already filtered to them. */
function showMissingVoters(root) {
    const list = root.querySelector('.chamber-voters');
    list?.querySelector('[data-filter="none"]').click();
    openFoldedList(root, list?.closest('details'));
}

// ─── Every baker ───

function renderVoterRows(voters) {
    const open = Boolean(window._chamberVoterVoteOpen);
    const list = renderChamberRows('l1-voters', voters.map((v) => `<div class="chamber-row voter-row" data-quiet-key="voter-${escapeHtml(v.delegate.address)}"><span title="${escapeHtml(v.delegate.address)}">${escapeHtml(bakerDisplay(v))}</span><strong class="voter-vote" data-vote="${escapeHtml(v.status.replace('voted_', ''))}">${voteWord(v.status, open)}</strong><small>${fmtPower(v.votingPower)} ꜩ</small></div>`), { noun: 'bakers' });
    return list.rows + list.more;
}

function renderTopVoters(voters, open) {
    if (!voters?.length) return '';
    const largest = [...voters].sort((a, b) => b.votingPower - a.votingPower);
    window._chamberVoters = voters;
    window._chamberVoterVoteOpen = open;
    const filters = [['all', 'All'], ['voted_yay', 'Yes'], ['voted_nay', 'No'], ['voted_pass', 'Pass'], ['none', open ? 'Not yet' : 'Did not vote']];
    return renderChamberDisclosure('chamber-voters', 'How each baker voted', `<div class="chamber-voters">
        <div class="room-filters"><input type="search" data-voter-search placeholder="Find a baker" aria-label="Find a baker" autocomplete="off"></div>
        <div class="room-range">${filters.map(([key, label]) => `<button type="button" class="voter-filter-btn${key === 'all' ? ' active' : ''}" data-filter="${key}" aria-pressed="${key === 'all'}">${label}</button>`).join('')}</div>
        <div class="voters-list" id="chamber-voters-list">${renderVoterRows(largest)}</div>
    </div>`);
}

function applyVoterFilters(container) {
    const filter = container.querySelector('.voter-filter-btn.active')?.dataset.filter || 'all';
    const query = container.querySelector('[data-voter-search]')?.value || '';
    let filtered = [...window._chamberVoters].sort((a, b) => b.votingPower - a.votingPower);
    if (filter !== 'all') filtered = filtered.filter((voter) => voter.status === filter);
    filtered = filtered.filter((voter) => matchesTextQuery(query, voter.delegate?.alias, voter.delegate?.address));
    const list = document.getElementById('chamber-voters-list');
    if (list) {
        quietlySyncHtml(list, renderVoterRows(filtered)
            || '<p class="room-note">Nobody matched.</p>');
    }
}

function initVoterFilters() {
    const container = document.querySelector('.chamber-voters');
    if (!container || !window._chamberVoters) return;

    const applyFilters = () => applyVoterFilters(container);
    container.querySelectorAll('.voter-filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            container.querySelectorAll('.voter-filter-btn').forEach(b => {
                b.classList.toggle('active', b === btn);
                b.setAttribute('aria-pressed', String(b === btn));
            });
            applyFilters();
        });
    });
    container.querySelector('[data-voter-search]')?.addEventListener('input', applyFilters);
}

// ─── Current stage chronological vote order ───

function ballotVoteMeta(ballot) {
    const vote = String(ballot?.vote || ballot?.status || '').replace(/^voted_/, '').toLowerCase();
    if (['yay', 'nay', 'pass'].includes(vote)) return { cls: vote, label: VOTES[`voted_${vote}`] };
    return { cls: 'unknown', label: 'Unknown' };
}

function ballotDelegateName(ballot) {
    const address = ballot?.delegate?.address || ballot?.sender?.address || '';
    return ballot?.delegate?.alias
        || ballot?.sender?.alias
        || (address ? `${address.slice(0, 10)}…` : 'Unknown baker');
}

function renderCurrentStageVoteOrder(data) {
    if (!data?.votePeriod || !isBallotPeriod(data.votePeriod)) return '';
    const live = data.isLiveVote;
    return `
        <section class="room-panel chamber-current-vote-order${live ? ' chamber-live-ballots' : ''}" id="chamber-current-vote-order" aria-label="Votes, newest first">
            <h3>Latest votes</h3>
            <p class="room-note current-vote-context">${live ? '<span class="current-vote-refresh">Checking…</span>' : '<span data-text-pending="true">Reading the votes</span>'}</p>
            <div class="current-vote-list" id="chamber-ballot-list" role="list"></div>
            ${live ? '<button type="button" class="chamber-more current-vote-toggle" aria-controls="chamber-ballot-list" aria-expanded="false" hidden>Show all</button>' : ''}
        </section>
    `;
}

function renderCurrentStageVoteRow(ballot) {
    const vote = ballotVoteMeta(ballot);
    const address = ballot?.delegate?.address || ballot?.sender?.address || '';
    const timeMs = validDate(ballot?.timestamp)?.getTime() || 0;
    return `
        <div class="chamber-row current-vote-row" role="listitem" data-quiet-key="ballot-${escapeHtml(String(ballot.id))}" data-ballot-time="${escapeHtml(String(timeMs))}" data-ballot-id="${escapeHtml(String(ballot?.id || ''))}">
            <span class="current-vote-baker" title="${escapeHtml(address)}">${escapeHtml(ballotDelegateName(ballot))}</span>
            <strong class="voter-vote" data-vote="${vote.cls}">${vote.label}</strong>
            <small>${escapeHtml(fmtBallotTime(ballot?.timestamp))} UTC</small><small>${fmtPower(Number(ballot?.votingPower) || 0)} ꜩ</small>
        </div>
    `;
}

// Finished votes are read-only: show a few, newest first, and the rest on ask.
function showArchivedVotes(list, items, renderRow, { search, matches, describe } = {}) {
    const toggle = document.createElement('button');
    Object.assign(toggle, { type: 'button', className: 'chamber-more current-vote-toggle' });
    toggle.setAttribute('aria-controls', list.id);
    list.after(toggle);
    let expanded = false;
    function render() {
        const query = search?.value.trim();
        const rows = (query ? items.filter(item => matches(item, query)) : [...items]).reverse();
        describe?.(rows);
        toggle.hidden = rows.length <= BALLOT_PREVIEW_SIZE;
        toggle.textContent = expanded ? 'Show fewer' : `Show all ${rows.length}`;
        toggle.setAttribute('aria-expanded', String(expanded));
        list.innerHTML = (expanded ? rows : rows.slice(0, BALLOT_PREVIEW_SIZE)).map(renderRow).join('') || '<p class="room-note">Nothing matched.</p>';
    }
    toggle.addEventListener('click', () => { expanded = !expanded; render(); });
    search?.addEventListener('input', () => { expanded = false; render(); });
    render();
}

async function hydrateCurrentStageVoteOrder(data) {
    const container = document.getElementById('chamber-current-vote-order');
    if (!container || !data?.votePeriod) return;

    const context = container.querySelector('.current-vote-context');
    const list = container.querySelector('.current-vote-list');
    const say = text => { context.textContent = text; };

    try {
        const ballots = await fetchBallotTimeline(data.votePeriod.index);
        const expected = calcEntryBallots(data.votePeriod);
        if (expected !== null && ballots.length !== expected) say(`Some votes are missing. There should be ${expected}.`);
        else if (!ballots.length) say('Nobody voted.');
        else {
            say(`${ballots.length} vote${ballots.length === 1 ? '' : 's'}`);
            showArchivedVotes(list, ballots, renderCurrentStageVoteRow);
        }
    } catch (err) {
        console.warn('Chamber: current stage vote order failed', err);
        say('The votes could not be read right now.');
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
    syncChamberVerdict(root, governanceReading(data));
    const tally = root.querySelector('.vote-tally');
    if (tally) quietlySyncElement(tally, renderVoteTally(data));
    quietlySyncElement(root.querySelector('.chamber-grid'), renderBallotGrid(data));
    const directory = root.querySelector('.chamber-voters');
    if (directory) {
        window._chamberVoters = data.voters;
        applyVoterFilters(directory);
    } else {
        quietlySyncHtml(root.querySelector('#chamber-voter-directory'), renderTopVoters(data.voters, true));
        initVoterFilters();
    }
}

function currentPeriodButton() {
    const open = document.createElement('button');
    Object.assign(open, { type: 'button', className: 'chamber-more current-period', textContent: 'See what is happening now' });
    open.onclick = () => navigateEpoch();
    return open;
}

/** The stage on screen has ended: say so, stop its clock, and let the reader choose when to move on. */
function markPeriodClosed(root, kind, note) {
    quietlyMutate(root, () => {
        root.querySelectorAll('[data-live-countdown]').forEach(node => node.removeAttribute('data-live-countdown'));
        root.querySelector('.chamber-reading-copy p').textContent = `${periodTitle(kind)} has closed.`;
        root.querySelector('.chamber-reading-note').textContent = note;
        root.querySelector('.governance-phase-main .feature-kicker').textContent = periodTitle(kind);
        root.querySelector('.governance-phase-main strong').textContent = 'Closed';
        root.querySelector('.governance-phase-main p').replaceChildren(currentPeriodButton());
        root.querySelector('.vote-steps .active')?.classList.replace('active', 'complete');
        if (isBallotPeriod(kind)) closeTally(root);
        closeGovernanceShare(root);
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
                quietlySyncHtml(hero.querySelector('.feature-kicker'), 'Check delayed');
                return;
            }
            if (!same || period.status !== 'active') {
                stop();
                markPeriodClosed(root, previous.kind, 'This is how it stood at the end.');
                return;
            }
            data.currentPeriod = period;
            const stage = data.epoch.periods?.find(item => isSamePeriod(item, period));
            if (stage) stage.endTime = period.endTime;
            syncChamberVerdict(root, governanceReading(data));
            quietlySyncElement(hero, renderStageClock(normalizedGovernanceStage(period.kind), period.endTime));
        }
    });
    return stop;
}

function startLiveBallots(root, data) {
    const panel = root.querySelector('.chamber-live-ballots');
    const list = panel.querySelector('.current-vote-list');
    const status = panel.querySelector('.current-vote-refresh');
    const toggle = panel.querySelector('.current-vote-toggle');
    const scroller = panel.closest('.chamber-content');
    let ballots = null, checkedAt = '', expanded = false, stopped = false, pending = null;
    const visible = () => !stopped && document.visibilityState === 'visible' && panel.closest('#chamber-modal.active');

    function paint() {
        const newest = ballots.slice(expanded ? 0 : -BALLOT_PREVIEW_SIZE).reverse();
        const markup = newest.map(row => renderCurrentStageVoteRow(row).trim()).join('');
        const selection = document.getSelection();
        const selected = selection?.rangeCount && list.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
        quietlySyncHtml(list, markup);
        // A prepended receipt moves the selected text's path but retains its node.
        if (selected && !selected.collapsed && selected.startContainer.isConnected) {
            selection.removeAllRanges();
            selection.addRange(selected);
        }
        quietlyMutate(panel, () => {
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
                markPeriodClosed(root, data.votePeriod.kind, 'These are the last votes seen here. The final result may differ.');
                showStatus('Closed');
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
            checkedAt = new Date().toISOString().slice(11, 16) + ' UTC';
            showStatus(`Checked ${checkedAt}`);
        } catch {
            if (current()) showStatus(checkedAt ? `Late, last checked ${checkedAt}` : 'Slow to answer, trying again', true);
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

// ─── Names and past votes ───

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

function bakerDisplay(voter) {
    const address = voter?.delegate?.address || '';
    return voter?.delegate?.alias || (address ? `${address.slice(0, 8)}...${address.slice(-5)}` : 'Unknown');
}

function findPeriod(epoch, kind) {
    return (epoch?.periods || []).find((period) => period.kind === kind) || null;
}

function proposalDisplayName(data) {
    return data?.proposal?.hash ? extractProtoName(data.proposal.hash, data.protocols || []) : 'Current proposal';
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

/** What a proposal with no written explainer is known to change. */
function renderProposalNotes(data) {
    if (data.isLive && proposalInfo(data.proposal?.hash)) return renderExplainers([{ hash: data.proposal.hash, name: proposalDisplayName(data) }]);
    const protocol = data.proposal?.hash ? protocolFromHash(data.proposal.hash, data.protocols || []) : null;
    const changes = Array.isArray(protocol?.changes) ? protocol.changes.slice(0, 5) : [];
    if (!changes.length) return '';
    return `<div class="chamber-more-detail">${renderChamberDisclosure('chamber-changes', `What ${proposalDisplayName(data)} changes`, `<ul>${changes.map(change => `<li>${escapeHtml(change)}</li>`).join('')}</ul>`)}</div>`;
}

function normalizedGovernanceStage(kind) {
    return kind === 'cooldown' ? 'testing' : kind;
}

/** The room's answer for the stage, or the past vote, on screen. */
function governanceReading(data) {
    const base = { key: 'chamber', state: data.isLive ? 'observed' : 'archive' };
    const vote = data.votePeriod;
    const name = proposalDisplayName(data);
    const which = vote?.kind === 'promotion' ? 'final vote' : 'first of two votes';
    if (!data.isLive) {
        if (!vote) return { ...base, sentence: 'This round never reached a vote.', note: 'No upgrade had enough support.' };
        const results = { success: `${name} passed.`, no_quorum: `${name} fell short of voters.`, no_supermajority: `${name} was voted down.` };
        return { ...base, sentence: results[vote.status] || `The vote on ${name}.`, note: `${votePeriodTitle(vote)}, the ${which}, ${fmtDateRange(vote.startTime, vote.endTime, true)}.` };
    }
    const until = fmtUtcDateTime(data.currentPeriod?.endTime);
    const stage = normalizedGovernanceStage(data.currentPeriod?.kind);
    if (data.isLiveVote) {
        const yes = calcSupermajority(vote);
        const turnout = calcEntryParticipation(vote);
        // Votes gather in the last days, so a quiet start is normal and not a warning.
        const early = turnout < vote.ballotsQuorum && new Date(data.currentPeriod.endTime) - Date.now() > 3 * 86_400_000;
        const sentence = yes === null || turnout === null || early ? `Bakers are voting on ${name}.`
            : yes < (vote.supermajority ?? 80) ? `${name} needs more yes votes.`
                : turnout < vote.ballotsQuorum ? `${name} needs more bakers to vote.`
                    : `${name} is on course to pass.`;
        return { ...base, sentence, note: `This is the ${which}. Most bakers vote in the last days.` };
    }
    if (stage === 'testing') return { ...base, sentence: `${name} is being tested.`, note: until ? `It passed the first vote. The final one opens around ${until} UTC.` : 'It passed the first vote. The final one comes next.' };
    if (stage === 'adoption') return { ...base, sentence: `${name} is about to go live.`, note: until ? `It passed both votes and starts around ${until} UTC.` : 'It passed both votes.' };
    return { ...base, sentence: 'No vote is open.', note: 'The last result is below.' };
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

const OUTCOMES = { success: 'Passed', active: 'Open now', no_quorum: 'Too few voters', no_supermajority: 'Voted down' };

function renderPastVotes() {
    return renderChamberDisclosure('l1-history', 'Past votes', `
        <section id="chamber-vote-log" aria-label="Past votes, newest first">
            <div class="room-filters"><input type="search" data-vote-log-search placeholder="Find an upgrade" aria-label="Find an upgrade" autocomplete="off"></div>
            <p class="room-note vote-log-context"><span data-text-pending="true">Reading past votes</span></p>
            <div id="chamber-history-list" class="vote-log-table"></div>
        </section>`);
}

function renderChronologicalVoteRow(vote, protocols) {
    const open = Number.isInteger(vote.period) && Number.isInteger(vote.epoch) && vote.status !== 'active';
    const yes = typeof vote.yayPct === 'number' ? `${vote.yayPct.toFixed(0)}% yes` : '';
    const turnout = typeof vote.participationPct === 'number' ? `${vote.participationPct.toFixed(0)}% turnout` : '';
    return `<button type="button" class="chamber-row vote-log-row" data-quiet-key="vote-${escapeHtml(String(vote.period || ''))}" data-vote-epoch="${escapeHtml(String(vote.epoch || ''))}" data-vote-period="${escapeHtml(String(vote.period || ''))}" data-vote-start="${escapeHtml(vote.startTime || '')}"${open ? '' : ' disabled'}>
        <span>${escapeHtml(voteDisplayName(vote, protocols))}</span><strong>${escapeHtml(OUTCOMES[vote.status] || 'Recorded')}</strong>
        <small>${escapeHtml([kindLabel(vote.kind), fmtShortDate(vote.endTime || vote.startTime, true)].filter(Boolean).join(', '))}</small><small>${[yes, turnout].filter(Boolean).join(', ')}</small>
    </button>`;
}

async function hydrateChronologicalVoteLog(data) {
    const container = document.getElementById('chamber-vote-log');
    if (!container) return;

    const context = container.querySelector('.vote-log-context');
    const rowsEl = container.querySelector('.vote-log-table');
    const missing = () => { context.textContent = 'Past votes could not be read right now.'; };
    rowsEl.onclick = ({ target }) => {
        const row = target.closest('.vote-log-row');
        if (row) navigateEpoch(Number(row.dataset.voteEpoch), Number(row.dataset.votePeriod));
    };

    try {
        const [history, fallbackProtocols] = await Promise.all([
            loadGovernanceVotes(),
            loadProtocolHistory()
        ]);
        const protocols = Array.isArray(data?.protocols) && data.protocols.length ? data.protocols : fallbackProtocols;
        const votes = chronologicalVotes(history);
        if (!votes.length) return missing();
        showArchivedVotes(rowsEl, votes, vote => renderChronologicalVoteRow(vote, protocols), {
            search: container.querySelector('[data-vote-log-search]'),
            matches: (vote, query) => matchesTextQuery(query, voteDisplayName(vote, protocols),
                kindLabel(vote.kind), OUTCOMES[vote.status], fmtShortDate(vote.endTime, true)),
            describe: rows => { context.textContent = rows.length === votes.length ? `${votes.length} votes. Pick one to open it.` : `${rows.length} of ${votes.length} votes`; }
        });
    } catch (err) {
        console.warn('Chamber: past votes failed', err);
        missing();
    }
}

// ─── Main render ───

/** The share picture captures this panel. */
function renderBallotGrid(data) {
    const { votePeriod, voters } = data;
    return `<section class="room-panel chamber-grid" aria-label="Result">
        ${renderVoteBars(votePeriod)}
        ${renderMyBakerVote(data)}
        ${renderVoteTimeline(data)}
        ${voters ? '' : '<p class="room-note" role="status">The list of bakers is incomplete, so single votes are not shown. The totals above are complete.</p>'}
    </section>`;
}

function renderRules() {
    return renderChamberDisclosure('chamber-rules', 'How a vote works', `
        <dl class="vote-rules">${STAGES.map(({ label, detail }) => `<div><dt>${label}</dt><dd>${detail}</dd></div>`).join('')}</dl>
        <p>The whole path takes about ten weeks. Bakers vote for the people who delegate or stake with them.</p>
        <p><a href="https://octez.tezos.com/docs/active/voting.html" target="_blank" rel="noopener">The full rules ↗</a> <a href="https://www.tezosagora.org" target="_blank" rel="noopener">Tezos Agora ↗</a> <a href="https://tzkt.io/governance" target="_blank" rel="noopener">TzKT ↗</a></p>`);
}

function renderChamber(data, container) {
    const { votePeriod, voters, isLive, isLiveVote, currentPeriod } = data;
    const quiet = isLive && !isLiveVote && ['testing', 'cooldown', 'adoption'].includes(currentPeriod?.kind);

    stopPeriodPolling?.();
    stopPeriodPolling = null;
    container.innerHTML = data.race ? `
        <div id="chamber-proposals"></div>
        <div class="chamber-more-detail">${renderRules()}${renderPastVotes()}</div>` : `
        ${renderVoteHeader({ share: isLive && currentPeriod ? isLiveVote ? 'Share this vote' : 'Share this stage' : '', meta: isLive ? '' : 'Past vote' })}
        ${renderChamberVerdict(governanceReading(data))}
        ${quiet ? '' : renderVoteTally(data)}
        ${isLiveVote || quiet ? renderStageClock(normalizedGovernanceStage(currentPeriod.kind), currentPeriod.endTime) : isLive ? '' : '<p class="vote-back"></p>'}
        ${quiet && votePeriod ? `<h3 class="vote-last">Last vote: ${votePeriodTitle(votePeriod)}</h3>${renderVoteTally(data)}` : ''}
        ${votePeriod ? renderBallotGrid(data) : ''}
        ${renderProposalNotes(data)}
        ${renderCurrentStageVoteOrder(data)}
        <div class="chamber-more-detail">
            <div id="chamber-voter-directory">${renderTopVoters(voters, isLiveVote)}</div>
            ${renderRules()}${renderPastVotes()}
        </div>`;
    container.querySelector('.vote-back')?.append(currentPeriodButton());
    if (!data.race) container.querySelector('.vote-tally')?.addEventListener('click', ({ target }) => {
        if (target.closest('[data-tally-left]')) showMissingVoters(container);
    });

    if (data.race) {
        stopPeriodPolling = showProposalRace(container.querySelector('#chamber-proposals'), data.race,
            path => fetchJson(`${TZKT}/${path}`), CHAMBER_LIVE_REFRESH_MS, () => navigateEpoch(), shareRace, fetchBallotRoster);
    }
    if (isLiveVote) stopPeriodPolling = startLiveBallots(container, data);
    else {
        if (quiet) stopPeriodPolling = startQuietPeriod(container, data);
        hydrateCurrentStageVoteOrder(data);
    }
    hydrateChronologicalVoteLog(data);
    initChamberShare(data);
    startLiveTimeTicker(container);
    settleChamberArrival(container, { quiet: false });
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

/** Opens a past vote, or the current stage when no epoch is given. */
async function navigateEpoch(epochIndex = null, periodIndex = null) {
    const body = document.querySelector('#chamber-modal.active .chamber-body');
    if (!body) return;
    
    stopPeriodPolling?.();
    stopPeriodPolling = null;
    // The epoch being read stays in place, dimmed, until its replacement is ready.
    if (body.getAttribute('aria-busy') === 'true') return;
    body.setAttribute('aria-busy', 'true');
    
    const data = await fetchChamberData(epochIndex, periodIndex).finally(() => body.removeAttribute('aria-busy'));
    if (!body.closest('#chamber-modal.active')) return;
    if (!data) {
        body.innerHTML = '<div class="chamber-error"><div class="error-title">That vote did not load</div></div>';
        body.firstElementChild.append(currentPeriodButton());
        return;
    }
    
    renderChamber(data, body);
    body.closest('.chamber-content').scrollTop = 0;
    initVoterFilters();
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
    paintChamberFrame(body, plan, { label: 'Opening Tezos L1 Governance', title: 'Tezos L1 Governance' });
    ensureProposalStyles().catch(() => {});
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
                <div class="error-title">The vote did not load</div>
                <div class="error-detail">The data source did not answer. Please try again in a moment.</div>
                <button class="chamber-retry-btn" id="chamber-retry-open">Try again</button>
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

/**
 * Governance beacon
 *
 * A live L1 or L2 vote lights a small capsule beside the protocol chip: one
 * ring per layer fills with elapsed time while a thread of light laps the edge.
 * The readable detail waits in its popover.
 */

import { fetchVotingStatus, getVotingPeriodName } from './governance.js';
import { API_URLS } from '../core/config.js';
import { fetchCurrentVotingPeriod, fetchWithRetry } from '../core/api.js';
import { versionedAsset } from '../core/asset-version.js';
import { ETHERLINK_GOVERNANCE_CURRENT_CONTRACTS } from '../core/etherlink-governance-contracts.mjs';
import { formatGovTimeLeft } from '../core/governance-time.js';
import { escapeHtml } from '../core/utils.js';
import { quietlyMutate, quietlySyncHtml } from '../core/quiet-refresh.js';

const ROOT_ID = 'governance-signal';
const POPOVER_ID = 'governance-signal-popover';
const SAVED_BAKER_KEY = 'tezos-systems-my-baker-address';
const ALERTS_ENABLED_KEY = 'tezos-systems-governance-alerts-enabled';
const ALERT_NOTIFIED_KEY = 'tezos-systems-governance-alert-notified';
const REFRESH_MS = 10 * 60 * 1000;
const CLOSING_MS = 24 * 60 * 60 * 1000;
const SHED_ORDER = ['phase', 'what', 'time', 'label', 'dock'];
const L1_STAGES = ['proposal', 'exploration', 'cooldown', 'promotion', 'adoption'];
const L2_STAGES = ['proposal', 'promotion', 'cooldown'];

let refreshTimer = null;
let refreshRun = 0;
let l1Signal = null;
let l2Signals = [];

function canNotify() {
    return typeof window.Notification === 'function' && typeof Notification.requestPermission === 'function';
}

function alertsEnabled() {
    return localStorage.getItem(ALERTS_ENABLED_KEY) === '1' && canNotify() && Notification.permission === 'granted';
}

function track(action, details = {}) {
    window.trackTezosSystemsEvent?.(`governance_alert_${action}`, details);
}

function plural(count, noun) {
    return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function percent(value) {
    return `${value > 0 && value < 0.1 ? '<0.1' : value.toFixed(1)}%`;
}

function isOpen(signal) {
    return Date.parse(signal?.endTime) > Date.now();
}

function hasSubmittedProposal(period) {
    if (period.proposalsCount !== undefined && period.proposalsCount !== null) return Number(period.proposalsCount) > 0;
    return Boolean(period.proposalHash || period.proposalName || period.proposal?.hash || period.proposal?.alias);
}

export function alertablePeriod(period) {
    if (period?.kind === 'proposal') return hasSubmittedProposal(period);
    return ['exploration', 'promotion'].includes(period?.kind);
}

async function fetchBakerVoteStatus(address) {
    const module = await import(versionedAsset('/js/features/my-tezos.js'));
    return module.fetchBakerVoteStatus(address);
}

/* ---------- Signals ---------- */

function l1SignalFrom(period, vote, savedBaker) {
    const ballot = period.kind !== 'proposal';
    const phase = getVotingPeriodName(period.kind).replace(/\s+(Period|Vote)$/i, '');
    const name = period.proposalName || period.proposal?.alias || period.proposal?.hash?.slice(0, 8) || 'Current proposal';
    const total = Number(period.totalVotingPower);
    const cast = [period.yayVotingPower, period.nayVotingPower, period.passVotingPower];
    const turnout = Number.isFinite(period.participationPct) ? period.participationPct
        : total > 0 && cast.every(Number.isFinite) ? 100 * cast.reduce((sum, power) => sum + power, 0) / total : null;
    const known = (period.candidates || []).filter(candidate => Number.isFinite(candidate.percent));
    const rows = ballot
        ? [{ name, value: turnout, required: period.ballotsQuorum, unit: 'turnout' }]
        : known.length
            ? known.map(candidate => ({ name: candidate.name, value: candidate.percent, required: period.upvotesQuorum, unit: 'support' }))
            : [{ name }];
    return {
        id: 'l1',
        layer: 'L1',
        kind: period.kind,
        phase,
        prefix: ballot ? phase : '',
        short: ballot ? 'vote' : plural(Number(period.proposalsCount) || rows.length, 'proposal'),
        title: ballot ? `${phase} vote` : `${phase} window`,
        name,
        rows,
        stages: L1_STAGES,
        startTime: period.startTime,
        endTime: period.endTime,
        route: '/chamber/',
        savedBaker,
        vote
    };
}

function l2SignalFrom(item) {
    const track = item.label.charAt(0) + item.label.slice(1).toLowerCase();
    return {
        id: `l2-${item.key}`,
        key: item.key,
        layer: 'L2',
        kind: item.ballot ? 'promotion' : 'proposal',
        prefix: track,
        short: item.ballot ? 'vote' : 'proposal',
        title: `${track} track ${item.ballot ? 'vote' : 'proposal'}`,
        name: item.title,
        rows: [{ name: item.title, value: item.progress, required: item.required, unit: item.ballot ? 'turnout' : 'support' }],
        stages: L2_STAGES,
        startTime: item.startTime,
        endTime: item.endTime,
        route: '/l2chamber/'
    };
}

/**
 * Contract storage keeps finished ballots. Flag only contexts that could still
 * be open; the L2 Chamber's verified reader then decides.
 */
export function l2MayBeLive(storage, headLevel) {
    const context = storage?.voting_context;
    const ballot = context?.period;
    if (!ballot) return false;
    const { started_at_level: start, period_length: length } = storage.config || {};
    const index = Math.floor((headLevel - Number(start)) / Number(length));
    if (Number(context.period_index) < index - 1) return false;
    if (ballot.promotion || ballot.promotion_vote) return true;
    return Boolean(ballot.proposal && (ballot.proposal.winner_candidate || Number(ballot.proposal.max_upvotes_voting_power) > 0));
}

async function readL2Signals() {
    const contracts = Object.values(ETHERLINK_GOVERNANCE_CURRENT_CONTRACTS);
    const [period, rows] = await Promise.all([
        fetchCurrentVotingPeriod(),
        fetchWithRetry(`${API_URLS.tzkt}/contracts?address.in=${contracts.join(',')}&includeStorage=true&select=address,storage`,
            { cache: 'no-store', memoryCache: false }, 1)
    ]);
    if (!Array.isArray(rows) || !contracts.every(address => rows.some(row => row?.address === address && row.storage?.config))) {
        throw new Error('L2 governance storage unavailable');
    }
    const start = Date.parse(period.startTime);
    const blockMs = (Date.parse(period.endTime) - start) / (period.lastLevel - period.firstLevel);
    const headLevel = period.firstLevel + Math.floor((Date.now() - start) / blockMs);
    if (!Number.isFinite(headLevel)) throw new Error('Current level unavailable');
    if (!rows.some(row => l2MayBeLive(row.storage, headLevel))) return [];

    const module = await import(versionedAsset('/js/features/etherlink-governance.js'));
    const { live, delayed } = await module.readLiveL2Proposals();
    const signals = live.map(l2SignalFrom);
    // A delayed track keeps its last verified reading until its window closes.
    return [...signals, ...l2Signals.filter(signal => delayed.includes(signal.key))];
}

async function readL1Signal() {
    const period = await fetchVotingStatus();
    if (!period) throw new Error('Voting period unavailable');
    if (!alertablePeriod(period)) return null;
    const savedBaker = localStorage.getItem(SAVED_BAKER_KEY) || '';
    const vote = savedBaker ? await fetchBakerVoteStatus(savedBaker).catch(() => null) : null;
    return l1SignalFrom(period, vote, savedBaker);
}

/* ---------- Rendering ---------- */

function isClosing(signal) {
    return Date.parse(signal.endTime) - Date.now() < CLOSING_MS;
}

function elapsedShare(signal) {
    const start = Date.parse(signal.startTime);
    const share = (Date.now() - start) / (Date.parse(signal.endTime) - start);
    return Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0;
}

function shortTimeLeft(signal) {
    return formatGovTimeLeft(signal.endTime).split(' ')[0].replace('ending', 'now').replace(/^0h$/, '<1h');
}

function bakerState(signal) {
    if (!signal?.savedBaker || !signal.vote) return '';
    return signal.vote.voted ? 'voted' : 'waiting';
}

function renderSegment(signal, count = 1) {
    const state = bakerState(signal);
    return `
        <span class="gov-signal-layer" data-quiet-key="${signal.layer}" data-layer="${signal.layer}" data-closing="${isClosing(signal)}">
            <span class="gov-signal-ring" style="--elapsed:${elapsedShare(signal).toFixed(3)}"></span>
            <b>${signal.layer}</b>
            <span class="gov-signal-what">${signal.prefix && count === 1 ? `<span class="gov-signal-phase">${escapeHtml(signal.prefix)} </span>` : ''}${escapeHtml(count > 1 ? `${count} tracks` : signal.short)}</span>
            <span class="gov-signal-time">${escapeHtml(shortTimeLeft(signal))}</span>
            ${state ? `<span class="gov-signal-baker" data-state="${state}">${state === 'voted' ? '✓' : ''}</span>` : ''}
        </span>`;
}

function renderRow(row) {
    if (!Number.isFinite(row.value)) return `<li class="gov-signal-row"><span>${escapeHtml(row.name)}</span></li>`;
    const required = Number.isFinite(row.required) && row.required > 0 ? row.required : null;
    // The needed share sits at three quarters, so a passing bar visibly clears it.
    const fill = required ? Math.min(100, 75 * row.value / required) : Math.min(100, row.value);
    return `
        <li class="gov-signal-row">
            <span>${escapeHtml(row.name)}</span>
            <span class="gov-signal-figure"><b>${percent(row.value)}</b> ${escapeHtml(row.unit)}${required ? ` · ${percent(required).replace('.0%', '%')} needed` : ''}</span>
            <i class="gov-signal-bar${required ? ' has-mark' : ''}" style="--fill:${fill.toFixed(1)}%" aria-hidden="true"></i>
        </li>`;
}

function renderDetail(signal) {
    const stage = signal.stages.indexOf(signal.kind);
    return `
        <section class="gov-signal-item" data-quiet-key="${signal.id}" data-layer="${signal.layer}">
            <a class="gov-signal-head" href="${signal.route}" data-governance-alert-action="${signal.layer === 'L1' ? 'chamber' : 'l2chamber'}">
                <b class="gov-signal-tag">${signal.layer}</b>
                <strong>${escapeHtml(signal.title)}</strong>
                <span>${escapeHtml(formatGovTimeLeft(signal.endTime))}${isOpen(signal) ? ' left' : ''}</span>
            </a>
            <ol class="gov-signal-stages">${signal.stages.map((name, index) => `<li${index < stage ? ' class="is-done"' : index === stage ? ' aria-current="step"' : ''}>${name}</li>`).join('')}</ol>
            <ul class="gov-signal-rows">${signal.rows.map(renderRow).join('')}</ul>
        </section>`;
}

function bakerLine(signal) {
    if (!signal) return '';
    const vote = signal.vote;
    let text = 'Save your baker to see its vote here';
    if (signal.savedBaker) {
        text = !vote ? 'Your baker’s vote is not available yet'
            : !vote.voted ? 'Your baker has not voted yet'
                : vote.voteType === 'upvote' ? 'Your baker has upvoted'
                    : `Your baker voted ${String(vote.vote || '').toUpperCase()}`;
    }
    return `<a class="gov-signal-mine" href="#my-tezos" data-governance-alert-action="my-tezos"><span class="gov-signal-baker" data-state="${bakerState(signal) || 'unknown'}" aria-hidden="true">${bakerState(signal) === 'voted' ? '✓' : ''}</span>${escapeHtml(text)}</a>`;
}

function describe(signals) {
    const parts = signals.map(signal => `${signal.layer} ${signal.title}, ${formatGovTimeLeft(signal.endTime)} left`);
    const state = bakerState(l1Signal);
    if (state) parts.push(state === 'voted' ? 'your baker has voted' : 'your baker has not voted yet');
    return `Live governance: ${parts.join('; ')}. Show details`;
}

function render() {
    const root = document.getElementById(ROOT_ID);
    const popover = document.getElementById(POPOVER_ID);
    if (!root || !popover) return;
    const l2 = l2Signals.filter(isOpen).sort((a, b) => Date.parse(a.endTime) - Date.parse(b.endTime));
    const l1 = isOpen(l1Signal) ? l1Signal : null;
    const signals = [l1, ...l2].filter(Boolean);
    const wasL1 = root.dataset.l1 === 'true';
    root.dataset.l1 = String(Boolean(l1));

    if (!signals.length) {
        if (popover.matches(':popover-open')) popover.hidePopover();
        if (!root.hidden) quietlyMutate(root, () => { root.hidden = true; });
        fitBeacon(root);
    } else {
        quietlySyncHtml(root.querySelector('.gov-signal-layers'), [
            l1 ? renderSegment(l1) : '', l2.length ? renderSegment(l2[0], l2.length) : ''
        ].join(''));
        root.setAttribute('aria-label', describe(signals));
        root.dataset.layers = String(Number(Boolean(l1)) + Number(Boolean(l2.length)));
        root.dataset.closing = String(signals.some(isClosing));
        quietlySyncHtml(popover, `
            ${signals.map(renderDetail).join('')}
            <footer class="gov-signal-foot">
                ${bakerLine(l1)}
                <span class="gov-signal-tools">
                    ${canNotify() ? `<button type="button" data-governance-alert-action="notify">${alertsEnabled() ? 'Reminders on' : 'Remind me'}</button>` : ''}
                    <a href="/feed.xml" type="application/rss+xml" data-governance-alert-action="rss">RSS</a>
                </span>
            </footer>`);
        root.hidden = false;
        fitBeacon(root);
    }
    // Live Pulse drops its own L1 governance signal while the beacon carries it.
    if (wasL1 !== Boolean(l1)) {
        window.dispatchEvent(new CustomEvent('governance-alert-state', { detail: { visible: Boolean(l1) } }));
    }
}

/* ---------- Reminders ---------- */

function sendNotification(signal) {
    if (!signal || !isOpen(signal) || !alertsEnabled()) return;
    const { vote, savedBaker, kind } = signal;
    const label = vote?.proposal || signal.name;
    const key = [kind, signal.startTime || '', signal.endTime || '', label,
        vote?.voted ? `voted-${vote.vote || vote.voteType || 'yes'}` : 'open'].join('|');
    if (localStorage.getItem(ALERT_NOTIFIED_KEY) === key) return;
    const waiting = Boolean(savedBaker && vote && !vote.voted);
    try {
        const notification = new Notification(waiting ? 'Your baker has not voted yet' : 'Tezos governance is live', {
            body: waiting ? `${label}: ${formatGovTimeLeft(signal.endTime)} left.` : `${signal.phase}: ${label}.`,
            tag: 'tezos-systems-governance-alert'
        });
        notification.onclick = () => {
            window.focus();
            window.location.hash = 'chamber';
            track('notification_click', { kind });
            notification.close();
        };
        localStorage.setItem(ALERT_NOTIFIED_KEY, key);
        track('notification_sent', { kind, saved_baker: savedBaker ? 'yes' : 'no' });
    } catch (_) {}
}

/* ---------- Wiring ---------- */

/** Drop words until the beacon fits; a centred header then balances the pair. */
function fitBeacon(root) {
    const group = root.parentElement;
    const row = group.parentElement;
    const balance = (pair, whole) => {
        group.style.setProperty('--gov-pair-shift', pair);
        row.style.setProperty('--gov-shift', whole);
    };
    if (root.hidden) return balance('none', 'none');
    // No offset parent while HEN mode hides the header; its return re-observes.
    if (!root.offsetParent) return;
    const page = document.documentElement.clientWidth;
    const chip = group.getBoundingClientRect();
    const title = row.querySelector('.title').getBoundingClientRect();
    const controls = document.querySelector('.header .controls')?.getBoundingClientRect();
    const besideTitle = title.bottom > chip.top + 1;
    const besideControls = controls && controls.top < chip.bottom && controls.bottom > chip.top;
    const centred = window.matchMedia('(max-width: 800px)').matches;
    for (let shed = 0; shed <= SHED_ORDER.length; shed++) {
        root.dataset.shed = SHED_ORDER.slice(0, shed).join(' ');
        // Layout offsets: the arrival animation transforms the painted box.
        const reach = root.offsetLeft + root.offsetWidth;
        if (centred && !root.dataset.shed.includes('dock')) {
            const lead = besideTitle ? chip.left - title.left : 0;
            if (lead + reach > page - 24) continue;
            const shift = `${-(reach - chip.width) / 2}px`;
            return besideTitle ? balance('none', shift) : balance(shift, 'none');
        }
        balance('none', 'none');
        if (chip.left + reach <= (besideControls ? controls.left : page) - 8) return;
    }
}

function placePopover(root, popover) {
    const anchor = root.getBoundingClientRect();
    const room = document.documentElement.clientWidth - popover.offsetWidth - 12;
    popover.style.left = `${Math.max(12, Math.min(anchor.left, room)) + window.scrollX}px`;
    popover.style.top = `${anchor.bottom + 10 + window.scrollY}px`;
}

function wire(root, popover) {
    if (root.dataset.governanceAlertWired === 'true') return;
    root.dataset.governanceAlertWired = 'true';
    const fit = () => fitBeacon(root);
    window.addEventListener('resize', fit);
    window.addEventListener('themechange', () => requestAnimationFrame(fit));
    // Lazy theme sheets, web fonts and the My Tezos label can all resize the row.
    if (typeof ResizeObserver === 'function') {
        const observer = new ResizeObserver(fit);
        for (const node of [root.offsetParent || root.parentElement, document.querySelector('.header .title'), document.querySelector('.header .controls')]) {
            if (node) observer.observe(node);
        }
    }
    if (typeof popover.showPopover !== 'function') {
        popover.hidden = true;
        root.addEventListener('click', () => { window.location.href = l1Signal ? '/chamber/' : '/l2chamber/'; });
        return;
    }
    popover.addEventListener('toggle', event => {
        const open = event.newState === 'open';
        root.setAttribute('aria-expanded', String(open));
        if (open) {
            placePopover(root, popover);
            track('open', { kind: l1Signal?.kind || 'l2' });
        }
    });
    window.addEventListener('resize', () => {
        if (popover.matches(':popover-open')) placePopover(root, popover);
    });
    popover.addEventListener('click', async event => {
        const control = event.target.closest('[data-governance-alert-action]');
        if (!control) return;
        const action = control.dataset.governanceAlertAction;
        track(action, { kind: l1Signal?.kind || 'l2', saved_baker: l1Signal?.savedBaker ? 'yes' : 'no' });
        if (action !== 'notify') {
            popover.hidePopover();
            return;
        }
        const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (permission !== 'granted') return;
        localStorage.setItem(ALERTS_ENABLED_KEY, '1');
        control.textContent = 'Reminders on';
        sendNotification(l1Signal);
    });
}

async function refreshGovernanceAlert() {
    const run = ++refreshRun;
    // Each layer settles alone: a delayed source keeps its last reading.
    await Promise.all([
        readL1Signal().then(signal => {
            if (run !== refreshRun) return;
            l1Signal = signal;
            render();
            sendNotification(signal);
        }),
        readL2Signals().then(signals => {
            if (run !== refreshRun) return;
            l2Signals = signals;
            render();
        })
    ].map(read => read.catch(() => { if (run === refreshRun) render(); })));
}

export function initGovernanceAlerts() {
    const root = document.getElementById(ROOT_ID);
    const popover = document.getElementById(POPOVER_ID);
    if (!root || !popover) return;
    wire(root, popover);
    refreshGovernanceAlert();
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
        if (document.visibilityState === 'visible') refreshGovernanceAlert();
    }, REFRESH_MS);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') refreshGovernanceAlert();
    });
    window.addEventListener('my-baker-updated', refreshGovernanceAlert);
}

/**
 * One baker's whole governance record, over the L1 Governance room. Loaded, with
 * its 1.6 MB history, only when a reader taps a baker's name.
 */
import { loadDataAsset } from '../core/data-assets.js';
import { assertCareerArtifact } from '../core/governance-careers.js';
import { bakerCareer, isBallotKind, readRounds } from '../core/governance-record.mjs';
import { escapeHtml as esc } from '../core/utils.js';
import { activateChamberDialog, deactivateChamberDialog } from '../ui/chamber-accessibility.js';
import { renderChamberRows } from '../ui/chamber-reading.js';
import { pendingText } from '../ui/text-loading.js';
import { stageAttributes } from './governance-history.js';

const month = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', year: 'numeric' });
const day = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const KINDS = { proposal: 'Proposal', exploration: 'Exploration', promotion: 'Promotion' };
let checkedCareers = null;
let onStage = null;
let request = 0;

function readCareers() {
    checkedCareers ||= loadDataAsset('governanceCareers').then(assertCareerArtifact).catch(error => { checkedCareers = null; throw error; });
    return checkedCareers;
}

function header(address, name) {
    return `<header class="baker-record-head"><h2 id="baker-record-title">${esc(name)}</h2>
        <a href="https://tzkt.io/${encodeURIComponent(address)}" target="_blank" rel="noopener">${esc(`${address.slice(0, 8)}…${address.slice(-5)}`)} on TzKT ↗</a></header>`;
}

const figures = items => `<dl class="baker-record-figures">${items.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;

function renderPending(address, name) {
    return `${header(address, name)}
        <p class="baker-record-answer">${pendingText('Voted in 00 of 00 ballots.')}</p><p class="room-note">${pendingText('Since it first took part in Jan 2020.')}</p>
        ${figures([['In a row now', pendingText('00')], ['Longest run', pendingText('00')], ['Proposal rounds', pendingText('00')]])}
        <div class="baker-record-marks" aria-hidden="true">${'<i></i>'.repeat(48)}</div>
        <div>${`<div class="chamber-row"><span>${pendingText('Upgrade')}</span><strong>${pendingText('Voted')}</strong><small>${pendingText('Exploration, Jan 2020')}</small></div>`.repeat(6)}</div>`;
}

function renderRecord(address, name, artifact, rounds) {
    const career = bakerCareer(artifact.records[address], artifact.periodLedger);
    const counted = `Counted up to ${day.format(Date.parse(artifact.generatedAt))}.`;
    if (!career.stages.length) {
        return `${header(address, name)}<p class="baker-record-answer">No votes yet.</p><p class="room-note">This baker has never backed a proposal or voted. ${counted}</p>`;
    }
    const upgrades = new Map(rounds.map(round => [round.epoch, round.name]));
    const rows = career.stages.map(stage => {
        // This file is hours older than the live list, so an open vote never reads as missed.
        const open = stage.status === 'active';
        const answer = stage.kind === 'proposal' ? `Backed ${stage.backed}` : stage.voted ? 'Voted' : open ? 'Open now' : 'Did not vote';
        return `<button type="button" class="chamber-row vote-log-row" data-quiet-key="career-${stage.index}" ${stageAttributes(stage.epoch, stage)}>
            <span>${esc(upgrades.get(stage.epoch) || `Round ${stage.epoch}`)}</span><strong class="voter-vote"${stage.kind !== 'proposal' && !stage.voted ? ' data-vote="none"' : ''}>${answer}</strong>
            <small>${KINDS[stage.kind]}, ${esc(month.format(Date.parse(stage.startTime)))}</small></button>`;
    });
    const list = renderChamberRows(`career-${address}`, rows, { limit: 8 });
    const since = month.format(Date.parse(career.since));
    const answer = career.ballots.length ? `Voted in ${career.voted} of ${career.ballots.length} ballot${career.ballots.length === 1 ? '' : 's'}.` : 'No ballot has finished yet.';
    return `${header(address, name)}
        <p class="baker-record-answer">${answer}</p><p class="room-note">Since it first took part in ${esc(since)}. ${counted}</p>
        ${figures([['In a row now', career.streak], ['Longest run', career.longest], ['Proposal rounds', career.rounds]])}
        ${career.ballots.length > 1 ? `<div class="baker-record-marks" role="img" aria-label="${career.voted} ballots voted in, ${career.ballots.length - career.voted} missed">${career.ballots.map(({ voted }) => `<i${voted ? ' class="is-voted"' : ''}></i>`).join('')}</div>
        <p class="room-note">One mark per Exploration or Promotion vote, oldest first. Filled means it voted. An empty one can also mean it was not baking then.</p>` : ''}
        <div>${list.rows}${list.more}</div>`;
}

function close({ restoreFocus = true } = {}) {
    const overlay = document.getElementById('baker-record-modal');
    request += 1;
    overlay?.classList.remove('active');
    deactivateChamberDialog(overlay, { restoreFocus });
}

function createDialog() {
    const overlay = document.createElement('div');
    overlay.id = 'baker-record-modal';
    overlay.className = 'modal-overlay chamber-overlay';
    overlay.innerHTML = '<div class="modal-content chamber-content"><button type="button" class="modal-close chamber-close" aria-label="Close">&times;</button><div class="chamber-body"></div></div>';
    overlay.addEventListener('click', ({ target }) => {
        if (target === overlay || target.closest('.chamber-close')) { close(); return; }
        const stage = target.closest('[data-stage-period], [data-stage-now]');
        if (!stage) return;
        close({ restoreFocus: false });
        if (stage.hasAttribute('data-stage-now')) onStage();
        else onStage(Number(stage.dataset.stageEpoch), Number(stage.dataset.stagePeriod));
    });
    document.body.appendChild(overlay);
    return overlay;
}

/** `history` and `protocols` are promises the room already holds. */
export async function showBakerRecord({ address, name, history, protocols, nameOf, openStage }) {
    const overlay = document.getElementById('baker-record-modal') || createDialog();
    const body = overlay.querySelector('.chamber-body');
    const mine = ++request;
    onStage = openStage;
    body.innerHTML = renderPending(address, name);
    overlay.classList.add('active');
    activateChamberDialog(overlay, { close, dialogSelector: '.chamber-content', titleId: 'baker-record-title', lockScroll: true });
    overlay.querySelector('.chamber-content').scrollTop = 0;
    try {
        const [artifact, votes, known] = await Promise.all([readCareers(), history, protocols]);
        if (mine !== request) return;
        const { rounds } = readRounds(votes, null, proposal => nameOf(proposal, known));
        body.innerHTML = renderRecord(address, name, artifact, rounds);
    } catch (error) {
        if (mine !== request) return;
        console.warn('Chamber: baker record unavailable', error);
        body.innerHTML = `${header(address, name)}<p class="baker-record-answer">This record did not load.</p><button type="button" class="chamber-more">Try again</button>`;
        body.querySelector('button').onclick = () => showBakerRecord({ address, name, history, protocols, nameOf, openStage });
    }
}

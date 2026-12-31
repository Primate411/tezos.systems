/**
 * Baker Directory view: is each baker ready for the next protocol activation?
 * The directory owns the baker rows and the refresh; this owns the schedule.
 */
import { renderChamberRows } from '../ui/chamber-reading.js';
import { API_URLS } from '../core/config.js';
import { fetchCurrentVotingPeriod, fetchWithRetry } from '../core/api.js';
import { normalizeBakerSoftware } from '../core/octez-versions.js';
import { delegatorUpgradeAlert, readinessBoard, upcomingUpgrade } from '../core/upgrade-readiness.mjs';
import { escapeHtml, formatMutez, pluralize } from '../core/utils.js';

const TTL = 10 * 60 * 1000;
const PERIOD_NAMES = { proposal: 'Proposal', exploration: 'Exploration', testing: 'Cooldown', cooldown: 'Cooldown', promotion: 'Promotion', adoption: 'Adoption' };
const day = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
let cached = null;
let cachedAt = 0;
let inFlight = null;

export async function fetchUpcomingUpgrade() {
    if (cached && Date.now() - cachedAt < TTL) return cached;
    const period = await fetchCurrentVotingPeriod();
    inFlight ||= fetchWithRetry(`${API_URLS.tzkt}/voting/epochs/${period.epoch}`, { memoryCache: false }, 2).then((epoch) => {
        const upgrade = upcomingUpgrade(period, epoch);
        if (!upgrade) throw new Error('Voting period and epoch do not match');
        cached = upgrade;
        cachedAt = Date.now();
        return upgrade;
    }).finally(() => { inFlight = null; });
    return inFlight;
}

function upgradeDay(value) {
    return day.format(new Date(value));
}

/** What My Tezos tells a delegator or baker, with its date already written out. */
export async function upgradeAlertFor(software) {
    const alert = delegatorUpgradeAlert(software, await fetchUpcomingUpgrade());
    return alert && { ...alert, day: upgradeDay(alert.activation) };
}

const STATUS = {
    scheduled: { ready: 'Ready', behind: 'Not ready', unknown: 'Not reported' },
    voting: { ready: 'Ready', behind: 'Not yet', unknown: 'Not reported' }
};

function headline(upgrade, board, total) {
    const name = upgrade.names.join(' or ');
    const when = upgradeDay(upgrade.activation);
    if (!upgrade.required) return {
        title: `${name} could be next`,
        text: `Its authors have not named the Octez version it needs, so readiness cannot be checked yet. If bakers adopt it, it would activate around ${when}.`
    };
    const counted = `${board.ready} of ${total} bakers, with ${board.readyShare.toFixed(board.readyShare && board.readyShare < 10 ? 1 : 0)}% of baking power, run Octez ${upgrade.required} or later.`;
    if (upgrade.stage === 'scheduled') return {
        title: `${name} activates around ${when}`,
        text: `${counted} A baker still on an older version then cannot bake, and its delegators and stakers stop earning until it upgrades.`
    };
    return {
        title: board.ready ? `${board.ready} ${pluralize(board.ready, 'baker')} already ready for ${name}` : `Nothing to do yet for ${name}`,
        text: `${board.ready ? counted : `It needs Octez ${upgrade.required}, and no baker runs that yet.`} The vote is in its ${PERIOD_NAMES[upgrade.kind]} stage. If bakers adopt it, it would activate around ${when}.`
    };
}

export function renderUpgradeBoard({ upgrade, bakers, matches, detail, search }) {
    const shell = (body) => `<section class="baker-directory-view baker-upgrade-view" aria-labelledby="baker-upgrade-title">${body}</section>`;
    if (upgrade.stage === 'none') return shell('<div class="room-lead"><h2 id="baker-upgrade-title">No upgrade is proposed right now</h2><p>When bakers propose one, this shows who already runs the Octez version it needs.</p></div>');
    const rows = bakers.map((baker) => ({ address: baker.address, name: baker.name, power: Number(baker.bakingPower) || 0, software: normalizeBakerSoftware(baker) }));
    const board = readinessBoard(rows, upgrade);
    const { title, text } = headline(upgrade, board, rows.length);
    const shown = board.rows.filter(({ address }) => matches.has(address));
    const label = STATUS[upgrade.stage];
    const list = renderChamberRows('baker-upgrade', shown.map((row) => `
        <tr data-address="${escapeHtml(row.address)}" data-readiness="${row.state}">
            <td><button type="button" class="baker-directory-name-button" data-bdc-select="${escapeHtml(row.address)}">${escapeHtml(row.name)}</button></td>
            <td>${row.software.known ? `<span class="baker-upgrade-version">${escapeHtml(row.software.version)} </span>` : ''}<span class="baker-upgrade-state" data-stage="${upgrade.stage}" data-state="${row.state}">${label[row.state]}</span></td>
            <td class="is-number is-extra">${formatMutez(row.power)}</td>
        </tr>`), { limit: 10, noun: 'bakers', tag: 'tbody' });
    return shell(`
        <div class="room-lead">
            <h2 id="baker-upgrade-title">${escapeHtml(title)}</h2>
            <p>${escapeHtml(text)}</p>
            <p>${upgrade.source ? `<a href="${escapeHtml(upgrade.source)}" target="_blank" rel="noopener noreferrer">Where the version is announced ↗</a> · ` : ''}<a href="/governance/">Follow the vote</a></p>
        </div>
        ${detail}
        <section class="room-panel"><h3>What each baker runs</h3>
        <p class="room-note">The last version TzKT saw in one of their blocks${upgrade.stage === 'scheduled' ? '. Those not ready come first' : ''}.</p>
        ${search}
        <div class="room-table-wrap">
            <table class="room-table chamber-table baker-directory-table baker-upgrade-table">
                <thead><tr><th scope="col">Baker</th><th scope="col">Octez version</th><th scope="col" class="is-number is-extra">Baking power</th></tr></thead>
                <tbody>${list.rows}</tbody>
            </table>
        </div>${list.more}</section>`);
}

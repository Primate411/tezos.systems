/**
 * Which bakers can follow the next protocol activation. DOM-free.
 *
 * The voting period says what could activate and when; proposal-race.mjs says
 * which Octez version its authors named; TzKT says what each baker last ran.
 */
import { ballotProposal, compareVersionLabels, proposalInfo } from './proposal-race.mjs';

// Full voting periods still to run after the current one ends.
const PERIODS_LEFT = { proposal: 4, exploration: 3, testing: 2, cooldown: 2, promotion: 1, adoption: 0 };

/** null when the receipts do not belong together, stage 'none' when nothing is proposed. */
export function upcomingUpgrade(period, epoch) {
    if (!(period?.kind in PERIODS_LEFT) || epoch?.index !== period.epoch || !Array.isArray(epoch.proposals)) return null;
    const start = Date.parse(period.startTime);
    const end = Date.parse(period.endTime);
    if (!(end > start)) return null;
    const targets = period.kind === 'proposal'
        ? [...epoch.proposals].sort((a, b) => (b.votingPower || 0) - (a.votingPower || 0))
        : [ballotProposal(epoch, period)].filter(Boolean);
    if (!targets.length) return { stage: 'none', kind: period.kind, names: [], required: null, activation: null };
    const known = targets.map(({ hash }) => proposalInfo(hash)).filter(Boolean);
    return {
        // Only an adopted protocol is certain to activate.
        stage: period.kind === 'adoption' ? 'scheduled' : 'voting',
        kind: period.kind,
        names: targets.map(({ hash }) => proposalInfo(hash)?.name || `${hash.slice(0, 10)}…`),
        required: known.find(({ octez }) => octez)?.octez || null,
        source: known.find(({ octez }) => octez)?.href || null,
        activation: new Date(end + PERIODS_LEFT[period.kind] * (end - start)).toISOString()
    };
}

/** 'ready' | 'behind' | 'unknown' for one baker's reported version. */
export function versionReadiness({ known, version }, required) {
    if (!known || !required) return 'unknown';
    return compareVersionLabels(version, required) >= 0 ? 'ready' : 'behind';
}

/** Every baker with its state, and what share of baking power is ready. */
export function readinessBoard(bakers, upgrade) {
    const rows = bakers.map((baker) => ({ ...baker, state: versionReadiness(baker.software, upgrade.required) }));
    const total = rows.reduce((sum, { power }) => sum + power, 0);
    const count = (state) => rows.filter((row) => row.state === state).length;
    const ready = rows.filter(({ state }) => state === 'ready').reduce((sum, { power }) => sum + power, 0);
    const order = upgrade.stage === 'scheduled' ? ['behind', 'unknown', 'ready'] : ['ready', 'behind', 'unknown'];
    return {
        rows: rows.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || b.power - a.power),
        ready: count('ready'), behind: count('behind'), unknown: count('unknown'),
        readyShare: total > 0 ? ready / total * 100 : 0
    };
}

/** What a delegator must hear: only once activation is certain and their baker is behind. */
export function delegatorUpgradeAlert(software, upgrade) {
    if (upgrade?.stage !== 'scheduled' || versionReadiness(software, upgrade.required) !== 'behind') return null;
    return { name: upgrade.names[0], required: upgrade.required, version: software.version, activation: upgrade.activation };
}

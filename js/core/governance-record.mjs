/**
 * What past votes add up to: how each round and stage ended, and how often a
 * baker takes part. DOM-free, over TzKT epochs and the repo's own vote files
 * (governance-careers.js checks those before anything here reads them).
 */
/** The five official stages of an upgrade, in order. */
export const STAGES = [
    { key: 'proposal', label: 'Proposal', detail: 'Bakers suggest upgrades and back the ones they like. Only the leader goes on, and only with enough support.' },
    { key: 'exploration', label: 'Exploration', detail: 'The first vote. It needs enough voters, and 80% of the yes and no votes must be yes.' },
    { key: 'testing', label: 'Cooldown', detail: 'No voting. The upgrade is tested and reviewed.' },
    { key: 'promotion', label: 'Promotion', detail: 'The final vote, with the same rules as the first.' },
    { key: 'adoption', label: 'Adoption', detail: 'Everyone gets time to update, then the upgrade goes live.' }
];

export const stageKey = kind => kind === 'cooldown' ? 'testing' : kind;
export const isBallotKind = kind => kind === 'exploration' || kind === 'promotion';

/** Yes as a share of the yes and no votes, by tez. */
export function calcSupermajority(period) {
    const yay = period?.yayVotingPower;
    const nay = period?.nayVotingPower;
    if (![yay, nay].every(Number.isFinite) || yay + nay <= 0) return null;
    return (yay / (yay + nay)) * 100;
}

export function calcParticipation(period) {
    const total = period?.totalVotingPower;
    const powers = [period?.yayVotingPower, period?.nayVotingPower, period?.passVotingPower];
    if (!Number.isFinite(total) || total <= 0 || !powers.every(n => Number.isFinite(n) && n >= 0)) return null;
    const voted = powers.reduce((sum, value) => sum + value, 0);
    return voted <= total ? voted / total * 100 : null;
}

const byPower = proposals => [...proposals || []].sort((a, b) => b.votingPower - a.votingPower || a.hash.localeCompare(b.hash));
const share = value => value > 0 && value < 1 ? '<1%' : `${Math.floor(value)}%`;

/** Two figures for a finished ballot. Rounded down, so 79.9% never reads as the 80% it missed. */
export function ballotFigures(period) {
    const yes = calcSupermajority(period);
    const turnout = calcParticipation(period);
    return [yes === null ? '' : `${share(yes)} yes`, turnout === null ? '' : `${share(turnout)} turnout`].filter(Boolean).join(', ');
}

/** How one stage ended, in two or three words. `nameOf` names a proposal. */
export function stageResult(period, proposals, nameOf) {
    const { kind, status } = period;
    if (status === 'active') return 'Open now';
    if (kind === 'proposal') {
        const first = byPower(proposals)[0];
        if (!first) return 'No proposal';
        return status === 'success' ? `${nameOf(first)} won` : 'Too little support';
    }
    if (isBallotKind(kind)) return { success: 'Passed', no_quorum: 'Too few voters', no_supermajority: 'Voted down' }[status] || 'Recorded';
    return kind === 'adoption' ? 'Went live' : 'Done';
}

/** One governance round: every proposal, and each stage it reached. */
export function readRound(epoch, nameOf) {
    const proposals = byPower(epoch.proposals);
    const stages = [...epoch.periods || []].sort((a, b) => a.index - b.index);
    const last = stages.at(-1);
    const open = last?.status === 'active';
    return {
        epoch: epoch.index, startTime: epoch.startTime || stages[0]?.startTime, proposals, stages, last, open,
        name: proposals.length ? nameOf(proposals[0]) : '',
        result: open ? 'Open now' : epoch.status === 'completed' ? 'Went live' : stageResult(last, proposals, nameOf)
    };
}

/** Rounds with a proposal, oldest first. A fresher copy of one epoch replaces the published one. */
export function readRounds(history, fresh, nameOf) {
    const epochs = new Map((history?.epochs || []).map(epoch => [epoch.index, epoch]));
    if (fresh?.periods?.length) epochs.set(fresh.index, { ...epochs.get(fresh.index), ...fresh });
    const all = [...epochs.values()].sort((a, b) => a.index - b.index);
    const rounds = all.filter(epoch => epoch.proposals?.length && epoch.periods?.length);
    return { rounds: rounds.map(epoch => readRound(epoch, nameOf)), empty: all.filter(epoch => epoch.status === 'no_proposals').length };
}

/** The last stage of this epoch that had a result, before the one on screen. */
export function previousResult(epoch, periodIndex) {
    return [...epoch?.periods || []].filter(({ index, kind, status }) => index < periodIndex && status !== 'active'
        && (kind === 'proposal' || isBallotKind(kind))).sort((a, b) => b.index - a.index)[0] || null;
}

/** That result in one line: `[stage, outcome]`. */
export function previousLine(period, proposals, nameOf) {
    if (period.kind !== 'proposal') return [period.kind === 'promotion' ? 'Promotion' : 'Exploration', [stageResult(period, proposals, nameOf), ballotFigures(period)].filter(Boolean).join(', ')];
    const [first, second, ...rest] = byPower(proposals);
    const bakers = `${first.upvotes} baker${first.upvotes === 1 ? '' : 's'}`;
    return ['Proposal', !second ? `${nameOf(first)} was the only one, with ${bakers}`
        : rest.length ? `${nameOf(first)} won with ${bakers}, ahead of ${rest.length + 1} others`
            : `${nameOf(first)} won with ${bakers}, ${nameOf(second)} had ${second.upvotes}`];
}

// ─── How often a baker votes ───

/** What a baker usually does, in a few words. '' when the record does not cover them. */
export function usualRecord(signal) {
    if (!signal) return '';
    const { currentBallotPeriodStreak: streak, lifetimeBallots: ballots } = signal;
    if (streak > 1) return `Voted in ${streak} straight ballots`;
    if (streak) return 'Voted in the last ballot';
    return ballots ? `Voted in ${ballots} ballot${ballots === 1 ? '' : 's'}, not the last one` : 'No finished ballot yet';
}

/**
 * One baker across every stage since they first took part. The record lists
 * only what they did, so a ballot they missed has to come from the ledger.
 */
export function bakerCareer(record, { periods, latestCompletedBallotPeriodIndex: latest }) {
    const activity = new Map((record?.periodActivity || []).map(row => [row.periodIndex, row]));
    const first = Math.min(...activity.keys());
    const stages = periods.filter(({ index }) => index >= first).map(period => {
        const { ballots = 0, proposals = 0 } = activity.get(period.index) || {};
        return { ...period, voted: ballots > 0, backed: proposals };
    });
    const ballots = stages.filter(({ kind, index }) => isBallotKind(kind) && index <= latest);
    return {
        since: stages[0]?.startTime || null,
        ballots, voted: ballots.filter(({ voted }) => voted).length,
        streak: record?.currentBallotPeriodStreak || 0, longest: record?.longestBallotPeriodStreak || 0,
        rounds: stages.filter(({ backed }) => backed).length,
        stages: stages.filter(({ kind, backed }) => isBallotKind(kind) || backed).reverse()
    };
}

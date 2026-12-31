/**
 * Share cards for the governance periods without a ballot. A shared picture
 * outlives its countdown, so every card also prints the closing time in UTC.
 */
import { supportPercent } from '../core/proposal-race.mjs';
import { formatLiveCountdown, formatUtcDateTime } from '../core/utils.js';
import { formatProposalPower, raceSummary } from './governance-proposals.js';

const DIRECT_URL = 'tezos.systems/chamber/';
const SHOWN_PROPOSALS = 3;

function clock(label, period, level = null) {
    const time = Date.parse(period.endTime);
    if (!Number.isFinite(time)) return { label, value: 'Timing unavailable', detail: '', closes: '' };
    const closes = `${formatUtcDateTime(period.endTime)} UTC`;
    return {
        label, closes,
        value: formatLiveCountdown(period.endTime, { includeSeconds: false, endedText: 'Closing now' }),
        detail: `Estimated ${closes}${Number.isSafeInteger(level) ? ` · level ${level.toLocaleString('en-US')}` : ''}`
    };
}

export function proposalRaceCard(race) {
    const { candidates, leader, period, threshold } = race;
    const [sentence, summary] = raceSummary(race);
    const title = sentence.replace(/\.$/, ''); // A headline on the picture, a sentence in the room.
    const timing = clock('Proposal period closes in', period);
    const quorum = threshold === null ? null : period.upvotesQuorum;
    const shown = candidates.slice(0, SHOWN_PROPOSALS);
    const hidden = candidates.length - shown.length;
    // Leave room to the right of the threshold so its marker is never the bar's edge.
    const scale = 1.12 * Math.max(quorum || 0, ...shown.map(({ percent }) => percent || 0), 1);
    const second = candidates[1];
    const stats = [];
    if (quorum !== null) stats.push({ label: 'Needed to advance', value: `${quorum}% · ${formatProposalPower(threshold)}` });
    if (leader && second) stats.push({ label: `Lead over ${second.name}`, value: formatProposalPower(leader.power - second.power) });

    return {
        details: {
            proposalName: title, summary, stats, countdown: timing, directUrl: DIRECT_URL,
            stage: 'Proposal', room: 'Proposal standings',
            rows: shown.map((candidate) => ({
                label: candidate.name,
                value: supportPercent(candidate, race),
                detail: `${formatProposalPower(candidate.power)} · ${candidate.upvotes ?? '—'} upvote${candidate.upvotes === 1 ? '' : 's'}`,
                status: quorum === null ? '' : candidate.power >= threshold ? 'Threshold met' : `${quorum}% needed`,
                passed: quorum !== null && candidate.power >= threshold,
                fill: 100 * (candidate.percent || 0) / scale,
                marker: quorum === null ? null : 100 * quorum / scale
            })),
            legend: quorum === null ? '' : `The line marks the ${quorum}% needed to advance.`,
            more: hidden ? `+${hidden} more proposal${hidden === 1 ? '' : 's'}` : ''
        },
        text: [
            candidates.length ? 'Which upgrade does Tezos vote on next?' : 'The Tezos Proposal period is open for the next upgrade.',
            shown.map((candidate) => `${candidate.name}: ${supportPercent(candidate, race)}`).join('\n'),
            [quorum !== null && `${quorum}% support needed.`, timing.closes && `Closes around ${timing.closes}.`].filter(Boolean).join(' '),
            `Follow the race at ${DIRECT_URL}`
        ].filter(Boolean).join('\n\n')
    };
}

/** Cooldown and Adoption: what comes next, over the ballot that led here. */
export function quietPeriodCard({ name, period, result }) {
    const adoption = period.kind === 'adoption';
    // The new period, or the new protocol, starts one block after this one ends.
    const nextLevel = Number.isSafeInteger(period.lastLevel) ? period.lastLevel + 1 : null;
    const timing = clock(adoption ? 'Activates in' : 'Promotion vote opens in', period, nextLevel);
    const row = (label, value, target) => Number.isFinite(value) && Number.isFinite(target) ? {
        label: `${result.title} ${label}`,
        value: `${value.toFixed(1)}%`,
        detail: `${target.toFixed(1)}% needed`,
        status: value >= target ? 'Passed' : 'Not met',
        passed: value >= target,
        fill: value,
        marker: target
    } : null;
    return {
        details: {
            proposalName: name, countdown: timing, directUrl: DIRECT_URL,
            stage: adoption ? 'Adoption' : 'Cooldown',
            room: adoption ? 'Countdown to activation' : 'Cooldown before the final vote',
            summary: adoption
                ? 'Bakers approved this upgrade. Adoption gives everyone time to update before it goes live.'
                : 'Bakers have one more vote to go. The upgrade activates only if Promotion passes.',
            stats: result?.ballots ? [{ label: `${result.title} ballots`, value: result.ballots }] : [],
            rows: result ? [row('turnout', result.participation, result.quorum), row('yay', result.yay, result.threshold)].filter(Boolean) : []
        },
        text: [
            adoption ? `${name} is on its way to Tezos mainnet.` : `${name} is in Cooldown, one vote away from Tezos mainnet.`,
            timing.closes && (adoption ? `Activation is estimated for ${timing.closes}.` : `The Promotion vote opens around ${timing.closes}.`),
            `Follow it at ${DIRECT_URL}`
        ].filter(Boolean).join('\n\n')
    };
}

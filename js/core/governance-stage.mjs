/**
 * Which finished shape the L1 Governance room will take, decided before its
 * sources answer. Two receipts can tell: the stage this browser last read, and
 * the one published with the site (data/governance-stage.mjs).
 */
const NEXT = { exploration: 'testing', testing: 'promotion', cooldown: 'promotion', promotion: 'adoption', adoption: 'proposal' };

/** The few facts of a TzKT voting period that decide the room's shape. */
export function governanceStage(period) {
    const { index, kind, endTime, proposalsCount = 0, topVotingPower = 0, totalVotingPower = 0, upvotesQuorum = 0 } = period || {};
    return {
        index, kind, endTime,
        proposals: kind === 'proposal' ? Number(proposalsCount) || 0 : 0,
        // A leader past the threshold means Exploration opens next.
        advances: kind === 'proposal' && totalVotingPower > 0 && topVotingPower * 100 >= totalVotingPower * upvotesQuorum && topVotingPower > 0
    };
}

const usable = stage => Number.isInteger(stage?.index) && Boolean(stage.kind) && Number.isFinite(Date.parse(stage.endTime));

/** Returns 'none' | 'one' | 'several' | 'ballot' | 'between'. */
export function governanceShape(receipts, now = Date.now()) {
    // The later period wins; in the same period upvoted proposals only accumulate.
    const stage = receipts.filter(usable).sort((a, b) => b.index - a.index || b.proposals - a.proposals)[0];
    if (!stage) return 'none';
    let { kind, proposals } = stage;
    if (Date.parse(stage.endTime) <= now) {
        kind = kind === 'proposal' ? (stage.advances ? 'exploration' : 'proposal') : NEXT[kind];
        proposals = 0;
    }
    if (kind === 'exploration' || kind === 'promotion') return 'ballot';
    if (kind === 'testing' || kind === 'cooldown' || kind === 'adoption') return 'between';
    return proposals > 1 ? 'several' : proposals === 1 ? 'one' : 'none';
}

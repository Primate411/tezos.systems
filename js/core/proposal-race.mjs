// Proposal names are keyed by full hash. Two variants can share a forum
// thread, a submitter and even the same operation hash.
const VIENNA = {
    href: 'https://forum.tezosagora.org/t/vienna-two-tezos-protocol-proposals-to-stay-ahead-of-quantum-and-ai-threats/7301',
    change: 'Users could switch to post-quantum keys without changing their Tezos address.',
    // The Octez version its authors say will carry it (upgrade-readiness.mjs).
    octez: '27.0'
};
const PROPOSALS = new Map([
    ['PsViennaAZVMmEM7Fm8VfaY6fyRkyLiN7Cv96jM2yJywf24zK1N', {
        ...VIENNA, name: 'Vienna A', color: 1,
        difference: 'Keeps all five stages for future upgrades (about 10 weeks).'
    }],
    ['PtViennaBpBo7SqMhW2PbXBeBDnKS4QyyaBb3pQNkAx86WL8Ezc', {
        ...VIENNA, name: 'Vienna B', color: 0,
        difference: 'Drops Exploration and Cooldown for future upgrades (about 6 weeks).'
    }]
]);

export function proposalInfo(hash) {
    return PROPOSALS.get(hash);
}

// Beyond Proposal, use the surviving hash, not the order of the submissions.
export function ballotProposal(epoch, period) {
    const proposals = epoch?.proposals || [];
    const hash = period?.proposal?.hash || period?.proposalHash;
    if (hash) return proposals.find(p => p.hash === hash) || { hash };
    return proposals.find(p => p.status === 'accepted') || proposals.find(p => p.status === 'active')
        || [...proposals].sort((a, b) => b.lastPeriod - a.lastPeriod || b.votingPower - a.votingPower)[0] || null;
}

export function supportPercent(candidate, { threshold, period }) {
    const { percent, power } = candidate;
    if (percent === null) return '—';
    if (percent > 0 && percent < 0.005) return '<0.01%';
    if (threshold !== null && power < threshold && Number(percent.toFixed(2)) === period.upvotesQuorum) return `<${percent.toFixed(2)}%`;
    return `${percent.toFixed(2)}%`;
}

const validPower = value => Number.isSafeInteger(value) && value >= 0;

/** `nameOf` names past proposals, which no list here covers. */
export function proposalRace(epoch, period, nameOf = () => '') {
    if (epoch?.index !== period.epoch || !Array.isArray(epoch.proposals)) throw new Error('Proposal list unavailable');
    const snapshot = epoch.periods?.find(p => p.index === period.index);
    // An open round must still be open; a finished one must be the one asked for.
    if (snapshot && (snapshot.kind !== 'proposal' || snapshot.status !== (period.status || 'active'))) throw new Error('Proposal period changed');
    // Use the totals returned alongside the candidates. The current-period
    // request may have preceded the epoch request by several blocks.
    const current = { ...period, ...snapshot };
    const { totalVotingPower: total, upvotesQuorum: quorum, proposalsCount } = current;
    const hashes = epoch.proposals.map(p => p.hash).sort();
    if ((proposalsCount != null && proposalsCount !== hashes.length) || new Set(hashes).size !== hashes.length
        || !hashes.every(hash => typeof hash === 'string' && hash)) throw new Error('Incomplete proposal list');

    // Octez truncates the minimum to whole mutez before comparing support.
    const threshold = validPower(total) && total && Number.isFinite(quorum) && quorum >= 0 && quorum <= 100
        ? Number(BigInt(total) * BigInt(Math.round(quorum * 100)) / 10000n) : null;
    const paletteOffset = hashes.some(proposalInfo) ? 2 : 0;
    const candidates = epoch.proposals.map(p => {
        const info = proposalInfo(p.hash);
        const power = validPower(p.votingPower) ? p.votingPower : null;
        return {
            hash: p.hash, initiator: p.initiator, upvotes: p.upvotes, ...info, power,
            name: info?.name || nameOf(p) || p.alias || p.extras?.alias || p.metadata?.alias || `${p.hash.slice(0, 10)}…${p.hash.slice(-5)}`,
            color: info?.color ?? (hashes.indexOf(p.hash) + paletteOffset) % 6,
            percent: power !== null && validPower(total) && total > 0 ? 100 * power / total : null
        };
    }).sort((a, b) => b.power - a.power || a.hash.localeCompare(b.hash));
    const ranked = candidates.length > 0 && candidates.every(p => p.power !== null);
    const tied = ranked && candidates[0].power === candidates[1]?.power;
    const leader = ranked && !tied ? candidates[0] : null;
    const gap = leader && threshold !== null ? Math.max(0, threshold - leader.power) : null;
    return { period: current, candidates, threshold, leader, tied, gap };
}

// Group by baker first. A single operation can back several candidates,
// but a baker's power only counts once for any one candidate.
export function proposalSupporters(race, operations) {
    const bakers = new Map();
    const totals = new Map(race.candidates.map(p => [p.hash, { count: 0, power: 0 }]));
    for (const op of operations) {
        if (op.duplicated) continue;
        const address = op.delegate?.address;
        const hash = op.proposal?.hash;
        const tally = totals.get(hash);
        if (!address || !tally || !op.hash || !validPower(op.votingPower) || op.period?.index !== race.period.index) {
            throw new Error('Invalid proposal operation');
        }
        const baker = bakers.get(address) || {
            address, alias: op.delegate.alias, power: op.votingPower, supports: new Map()
        };
        if (baker.power !== op.votingPower) throw new Error('Inconsistent baker power');
        if (baker.supports.has(hash)) continue;
        baker.supports.set(hash, op);
        bakers.set(address, baker);
        tally.count++;
        tally.power += baker.power;
    }
    for (const candidate of race.candidates) {
        const { count, power } = totals.get(candidate.hash);
        if (count !== candidate.upvotes || power !== candidate.power) throw new Error('Upvotes do not match the epoch');
    }
    if (bakers.size > race.period.totalBakers) throw new Error('Baker count exceeds the voting list');
    return [...bakers.values()];
}

// Turnout counts distinct bakers. The activity list counts distinct operations:
// several proposals signed together share a row, a later action gets its own.
export function proposalOperationRows(bakers) {
    const rows = [];
    for (const { address, alias, power, supports } of bakers) {
        const actions = new Map();
        for (const [proposal, vote] of supports) {
            let row = actions.get(vote.hash);
            if (!row) {
                row = { address, alias, power, hash: vote.hash, level: vote.level, id: vote.id,
                    timestamp: vote.timestamp, proposals: [] };
                actions.set(vote.hash, row);
                rows.push(row);
            }
            row.proposals.push(proposal);
        }
    }
    return rows.sort((a, b) => b.level - a.level || b.id - a.id || Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

// Octez version labels such as v26.1. They live here, beside the version each
// proposal needs, because startup already loads this module.
export function versionParts(version) {
    const parts = String(version || '').match(/\d+/g);
    return parts ? parts.map((part) => Number(part)) : [];
}

export function compareVersionLabels(a, b) {
    const left = versionParts(a);
    const right = versionParts(b);
    if (!left.length && !right.length) return String(a || '').localeCompare(String(b || ''));
    if (!left.length) return -1;
    if (!right.length) return 1;
    const length = Math.max(left.length, right.length);
    for (let index = 0; index < length; index += 1) {
        const delta = (left[index] || 0) - (right[index] || 0);
        if (delta) return delta;
    }
    return String(a || '').localeCompare(String(b || ''));
}

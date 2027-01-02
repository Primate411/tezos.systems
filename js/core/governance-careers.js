/**
 * Integrity checks for the two files that say how often a baker votes: a small
 * one for today's bakers and the full history of everyone who ever voted.
 */
import { sha256Text, stableJsonValue } from './sha256.js?serialization=1';

/** Validates data/baker-governance-signals.json and indexes it by address. */
export async function readGovernanceSignals(artifact) {
    if (Number(artifact?.schema) !== 1
        || artifact?.kind !== 'baker-governance-signals'
        || artifact?.coverage?.status !== 'complete'
        || artifact?.coverage?.mode !== 'source-active-delegate-governance-signal-projection'
        || !/Zero-valued fields mean zero only for an address present/i.test(artifact?.coverage?.zeroSemantics || '')
        || !/missing address.*not proof of no governance history/i.test(artifact?.coverage?.missingAddressSemantics || '')
        || !artifact?.records
        || typeof artifact.records !== 'object'
        || Number(artifact?.recordCount) !== Object.keys(artifact.records).length
        || !/^[0-9a-f]{64}$/.test(artifact?.integrity?.contentHash || '')) {
        throw new Error('Baker governance signal artifact is incomplete');
    }
    const { integrity, ...unsigned } = artifact;
    const actualHash = await sha256Text(JSON.stringify(stableJsonValue(unsigned)));
    if (actualHash.toLowerCase() !== integrity.contentHash.toLowerCase()) {
        throw new Error('Baker governance signal artifact failed its SHA-256 integrity receipt');
    }
    const careerGeneratedAt = artifact?.sources?.careers?.generatedAt || null;
    const proposalsGeneratedAt = artifact?.sources?.governanceVotes?.generatedAt || null;
    if (!Number.isFinite(Date.parse(careerGeneratedAt || ''))
        || !Number.isFinite(Date.parse(proposalsGeneratedAt || ''))) {
        throw new Error('Baker governance signal source clocks are invalid');
    }

    const careerByAddress = new Map();
    const acceptedByAddress = new Map();
    const seenHashes = new Set();
    let acceptedProposalCount = 0;
    for (const [address, record] of Object.entries(artifact.records)) {
        const lifetimeBallots = Number(record?.lifetimeBallots);
        const currentStreak = Number(record?.currentBallotPeriodStreak);
        const longestStreak = Number(record?.longestBallotPeriodStreak);
        if (record?.address !== address
            || !/^tz[1-4][1-9A-HJ-NP-Za-km-z]{33}$/.test(address)
            || !Number.isSafeInteger(lifetimeBallots) || lifetimeBallots < 0
            || !Number.isSafeInteger(currentStreak) || currentStreak < 0
            || !Number.isSafeInteger(longestStreak) || longestStreak < currentStreak
            || !Array.isArray(record?.acceptedProposals)) {
            throw new Error(`Baker governance signal record is invalid: ${address}`);
        }
        const accepted = record.acceptedProposals.map((proposal) => {
            const hash = String(proposal?.hash || '').trim();
            const name = String(proposal?.name || '').trim();
            const epoch = proposal?.epoch == null ? null : Number(proposal.epoch);
            if (!hash || seenHashes.has(hash) || !name
                || (epoch !== null && (!Number.isSafeInteger(epoch) || epoch < 0))) {
                throw new Error(`Accepted proposal signal is invalid: ${hash || address}`);
            }
            seenHashes.add(hash);
            acceptedProposalCount += 1;
            return { hash, name, epoch };
        });
        careerByAddress.set(address, {
            address,
            lifetimeBallots,
            currentBallotPeriodStreak: currentStreak,
            longestBallotPeriodStreak: longestStreak
        });
        if (accepted.length) acceptedByAddress.set(address, accepted);
    }
    if (acceptedProposalCount !== Number(artifact.acceptedProposalCount)) {
        throw new Error('Baker governance signal proposal count does not reconcile');
    }
    return { careerByAddress, acceptedByAddress, careerGeneratedAt, proposalsGeneratedAt, sourceRecordCount: careerByAddress.size };
}

/** Validates data/maxis-careers.json. */
export async function assertCareerArtifact(artifact) {
    if (Number(artifact?.schema) !== 1 || artifact?.kind !== 'maxis-governance-careers'
        || artifact?.coverage?.status !== 'complete' || artifact?.coverage?.absenceMeansZero !== true
        || !artifact?.records || typeof artifact.records !== 'object') {
        throw new Error('The Governance career artifact has an unsupported or incomplete schema.');
    }
    const { integrity, ...unsigned } = artifact;
    if (integrity?.algorithm !== 'sha256-stable-json-v1' || !integrity?.contentHash) {
        throw new Error('The Governance career artifact has no integrity receipt.');
    }
    const contentHash = await sha256Text(JSON.stringify(stableJsonValue(unsigned)));
    if (contentHash !== integrity.contentHash) {
        throw new Error('The Governance career artifact failed its SHA-256 integrity receipt.');
    }
    return artifact;
}

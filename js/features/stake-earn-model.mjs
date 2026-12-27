/**
 * What a balance would earn with each baker, staked and delegated, and how
 * each baker's staking edge changed. DOM-free.
 *
 * Gross rates are network averages. Only the staking edge is on chain, so the
 * delegated figure stays "before the baker's own fee" instead of guessing one.
 */
import { buildBakerCapacitySnapshot, normalizeBakerRewardEdge } from '../core/baker-capacity.mjs';

/** Edge changes per baker, newest first. Setting the same edge again is not a change. */
export function edgeHistories(operations) {
    const histories = new Map();
    for (const row of [...operations].sort((a, b) => a.level - b.level)) {
        const address = row.sender?.address;
        if (!address || row.edgeOfBakingOverStaking == null) continue;
        const history = histories.get(address) || [];
        const edge = normalizeBakerRewardEdge(row.edgeOfBakingOverStaking);
        if (history[0]?.edge !== edge) {
            history.unshift({ edge, from: history[0]?.edge ?? null, time: row.timestamp, cycle: Number(row.activationCycle) });
        }
        histories.set(address, history);
    }
    return histories;
}

/** One row per baker that takes outside money, best staked result first. */
export function earningRows({ balance, bakers, histories, rates, delegationLimit, cycle }) {
    return bakers.map((baker) => {
        const capacity = buildBakerCapacitySnapshot(baker, delegationLimit);
        const history = histories.get(baker.address) || [];
        const edge = capacity.rewardEdge;
        const terms = capacity.stakingLimit > 0 && edge < 1;
        const stakeRoom = terms && capacity.freeStakingCapacity >= balance;
        const delegateRoom = capacity.freeDelegationCapacity >= balance;
        return {
            address: baker.address,
            name: baker.alias || '',
            edge: terms ? edge : null,
            staked: stakeRoom ? balance * rates.stake / 100 * (1 - edge) : null,
            stakedNote: stakeRoom ? '' : terms ? 'No room' : 'Not offered',
            delegated: delegateRoom ? balance * rates.delegate / 100 : null,
            delegatedNote: delegateRoom ? '' : 'No room',
            room: capacity.freeStakingCapacity,
            history,
            next: history[0]?.cycle > cycle ? history[0] : null
        };
    }).filter((row) => row.staked !== null || row.delegated !== null)
        .sort((a, b) => (b.staked ?? -1) - (a.staked ?? -1) || b.room - a.room || a.address.localeCompare(b.address));
}

/** Rows whose name or address contains the search text. */
export function matchingRows(rows, query) {
    const text = String(query || '').trim().toLowerCase();
    return text ? rows.filter((row) => `${row.name} ${row.address}`.toLowerCase().includes(text)) : rows;
}

export function parseBalance(value) {
    const amount = Number(String(value ?? '').replace(/[,\s]/g, ''));
    return Number.isFinite(amount) && amount > 0 && amount <= 1e9 ? amount : null;
}

export function formatEdge(edge) {
    return `${+(edge * 100).toFixed(2)}%`;
}

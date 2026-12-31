/**
 * "Your Tezos 2026": the arithmetic, free of the DOM and the network so it can
 * be tested in Node. Money rules are the same as Rewards for taxes: only
 * finished cycles count, baking income is gross, and a payout sender counts
 * only after the visitor says it is their baker's.
 */
import { payoutRows, protocolRewardRows, sumRows } from './tax-rewards-model.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const wholeCount = (value) => Math.round(value).toLocaleString('en-US');

/** Whole tez from 100 up, two decimals below. Always rounded down: a card never claims more than was earned. */
export function formatTez(mutez) {
    const tez = mutez / 1e6;
    const digits = tez >= 100 ? 0 : 2;
    const floored = Math.floor(tez * 10 ** digits) / 10 ** digits;
    return `${floored.toLocaleString('en-US', { minimumFractionDigits: tez >= 100 ? 0 : 2, maximumFractionDigits: digits })} tez`;
}

/** Cycles that ended inside the period and are final. */
export function finishedCycleSet(cycles, period, now = Date.now()) {
    return new Set(cycles.flatMap((cycle) => {
        const ended = Date.parse(cycle.endTime);
        return ended >= period.start && ended < period.end && ended <= now ? [Number(cycle.index)] : [];
    }));
}

/** The month with the most reward. One month of history has no best month. */
export function bestMonth(rows) {
    const months = new Map();
    for (const row of rows) {
        const month = new Date(row.time).getUTCMonth();
        months.set(month, (months.get(month) || 0) + row.mutez);
    }
    if (months.size < 2) return null;
    const [month, mutez] = [...months].sort((left, right) => right[1] - left[1] || left[0] - right[0])[0];
    return mutez > 0 ? { name: MONTHS[month], mutez } : null;
}

/** One vote for each voting period, however many ballots or upvotes it took. */
export function countVotes(ballots, proposals, period) {
    return new Set([...ballots, ...proposals].flatMap((vote) => {
        const time = Date.parse(vote.timestamp);
        const index = vote.period?.index;
        return time >= period.start && time < period.end && Number.isInteger(index) ? [index] : [];
    })).size;
}

/** The baker this account spent the most finished cycles with. */
export function mainBaker(rows, finished) {
    const bakers = new Map();
    for (const row of rows) {
        const address = row.baker?.address;
        if (!address || !finished.has(Number(row.cycle))) continue;
        const entry = bakers.get(address) || { address, name: row.baker.alias || '', cycles: new Set() };
        entry.cycles.add(Number(row.cycle));
        bakers.set(address, entry);
    }
    const [top] = [...bakers.values()].sort((left, right) => right.cycles.size - left.cycles.size || left.address.localeCompare(right.address));
    return top ? { address: top.address, name: top.name } : null;
}

/** Everything the card says, or null when the year holds nothing to show. */
export function buildYear({ cycles, staking, baking, delegating, transfers = [], confirmed = [], votes = null, period, amountOf, now = Date.now() }) {
    const currency = 'usd';
    const finished = finishedCycleSet(cycles, period, now);
    const during = (rows) => new Set(rows.map((row) => Number(row.cycle)).filter((cycle) => finished.has(cycle)));
    const protocol = [
        ...protocolRewardRows({ rows: staking, cycles, period, currency, type: 'Staking reward', amountOf: (row) => row.rewards, now }),
        ...protocolRewardRows({ rows: baking, cycles, period, currency, type: 'Baking reward', amountOf, now })
    ];
    const rows = [...protocol, ...payoutRows({ transfers, senders: confirmed, cycles, period, currency })];
    const earned = Math.max(0, sumRows(rows).mutez);
    const baked = during(baking), staked = during(staking), delegated = during(delegating);
    const role = baked.size ? 'baked' : staked.size ? 'staked' : 'delegated';
    const count = (role === 'baked' ? baked : new Set([...staked, ...delegated])).size;
    if (!count && !earned && !votes) return null;
    const through = Math.max(0, ...cycles.filter((cycle) => finished.has(Number(cycle.index))).map((cycle) => Date.parse(cycle.endTime)));
    return { earned, role, cycles: count, votes, best: bestMonth(rows), complete: now >= period.end, through: through || null };
}

/** The words on the card. A figure that could not be read is left out, never shown as zero. */
export function yearCardWords(year, { bakerName = '' } = {}) {
    const did = { baked: 'baked', staked: 'staked', delegated: 'delegated' }[year.role];
    const figures = [];
    if (year.earned > 0 && year.cycles) figures.push([`Cycles ${did}`, wholeCount(year.cycles)]);
    if (year.best) figures.push(['Best month', year.best.name, formatTez(year.best.mutez)]);
    if (Number.isInteger(year.votes)) {
        figures.push([year.role === 'baked' ? 'Votes cast' : 'Votes by my baker', wholeCount(year.votes), year.role === 'baked' ? '' : bakerName]);
    }
    const headline = year.earned > 0 ? formatTez(year.earned) : `${wholeCount(year.cycles)} ${year.cycles === 1 ? 'cycle' : 'cycles'}`;
    const under = year.earned > 0 ? { baked: 'earned baking', staked: 'earned staking', delegated: 'earned delegating' }[year.role] : did;
    return { headline, under, figures };
}

export function yearShareText(words, year) {
    const facts = words.figures.map(([label, value]) => `${label}: ${value}`);
    return [`My Tezos ${year}: ${words.headline} ${words.under}.`, facts.join('\n'), `Make yours: tezos.systems/${year}`].filter(Boolean).join('\n\n');
}

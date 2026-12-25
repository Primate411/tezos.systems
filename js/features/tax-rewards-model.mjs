/**
 * Rewards for taxes: the arithmetic, free of the DOM and the network so it can
 * be tested in Node.
 *
 * Two kinds of income are kept apart because their evidence differs. Protocol
 * rewards are read per cycle from the chain's own accounting. Delegation
 * payouts are ordinary transfers from a wallet the baker chooses, so only the
 * visitor can confirm which senders pay them; this module only ranks senders.
 */

const DAY_MS = 86_400_000;
const FIRST_TAX_YEAR = 2018;

/** Currencies TzKT quotes for every block. */
export const TAX_CURRENCIES = Object.freeze([
    { id: 'usd', label: 'US dollar', digits: 2 },
    { id: 'eur', label: 'Euro', digits: 2 },
    { id: 'gbp', label: 'British pound', digits: 2 },
    { id: 'jpy', label: 'Japanese yen', digits: 0 },
    { id: 'cny', label: 'Chinese yuan', digits: 2 },
    { id: 'krw', label: 'South Korean won', digits: 0 },
    { id: 'btc', label: 'Bitcoin', digits: 8 },
    { id: 'eth', label: 'Ether', digits: 8 }
]);

export function taxCurrency(id) {
    return TAX_CURRENCIES.find((currency) => currency.id === id) || TAX_CURRENCIES[0];
}

export function taxYears(now = Date.now()) {
    const latest = new Date(now).getUTCFullYear();
    return Array.from({ length: latest - FIRST_TAX_YEAR + 1 }, (_, index) => latest - index);
}

function utcDay(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? Date.parse(`${value}T00:00:00Z`) : NaN;
}

/** Whole UTC days, both ends included. Returns null for an impossible range. */
export function taxPeriod({ from, to }) {
    const start = utcDay(from);
    const last = utcDay(to);
    if (!Number.isFinite(start) || !Number.isFinite(last) || last < start) return null;
    return { from, to, start, end: last + DAY_MS };
}

export function taxYearPeriod(year) {
    return taxPeriod({ from: `${year}-01-01`, to: `${year}-12-31` });
}

function within(period, timestamp) {
    return timestamp >= period.start && timestamp < period.end;
}

/** Cycles that ended inside the period. An unfinished cycle has no final reward. */
function finishedCycles(cycles, period, now) {
    return new Map(cycles
        .map((cycle) => ({ ...cycle, ended: Date.parse(cycle.endTime) }))
        .filter((cycle) => cycle.ended <= now && within(period, cycle.ended))
        .map((cycle) => [Number(cycle.index), cycle]));
}

function priceOf(source, currency) {
    const price = source?.quote?.[currency];
    return Number.isFinite(price) && price > 0 ? price : null;
}

/**
 * One row for each finished cycle whose protocol reward was not zero. A
 * negative row is real: a slash, or the chain rounding a withdrawal.
 */
export function protocolRewardRows({ rows, cycles, period, currency, type, amountOf, now = Date.now() }) {
    const finished = finishedCycles(cycles, period, now);
    return rows.flatMap((row) => {
        const cycle = finished.get(Number(row.cycle));
        const mutez = Number(amountOf(row));
        if (!cycle || !Number.isFinite(mutez) || mutez === 0) return [];
        return [{
            time: cycle.ended,
            cycle: Number(row.cycle),
            type,
            mutez,
            sender: 'Tezos protocol',
            baker: row.baker?.alias || row.baker?.address || '',
            hash: '',
            price: priceOf(cycle, currency)
        }];
    });
}

function cycleAtLevel(cycles, level) {
    return cycles.find((cycle) => level >= cycle.firstLevel && level <= cycle.lastLevel)?.index ?? '';
}

export function payoutRows({ transfers, senders, cycles, period, currency }) {
    const confirmed = new Set(senders);
    return transfers.flatMap((transfer) => {
        const time = Date.parse(transfer.timestamp);
        const sender = transfer.sender?.address;
        if (!confirmed.has(sender) || !within(period, time)) return [];
        return [{
            time,
            cycle: cycleAtLevel(cycles, Number(transfer.level)),
            type: 'Delegation payout',
            mutez: Number(transfer.amount),
            sender,
            baker: transfer.sender?.alias || '',
            hash: transfer.hash || '',
            price: priceOf(transfer, currency)
        }];
    });
}

function median(values) {
    if (!values.length) return null;
    const sorted = [...values].sort((left, right) => left - right);
    const middle = sorted.length >> 1;
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Plain letters, so a name set in superscript or small capitals still matches. */
function plainName(value) {
    return String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function namesAPayoutWallet(alias, bakerNames) {
    const name = plainName(alias);
    if (!name) return false;
    if (/\b(payouts?|payments?|rewards?|distribut\w*)\b/.test(name)) return true;
    return bakerNames.some((baker) => baker.length > 3 && name.includes(baker));
}

/**
 * Rank senders by how much they behave like a payout wallet. The order uses
 * facts the visitor is shown, never a hidden score: a name or address that
 * belongs to one of their bakers first, then a steady rhythm of steady amounts,
 * then the number of days it paid. Nothing here selects a sender.
 */
export function rankPayoutSenders(transfers, { bakers = [], address = '' } = {}) {
    const bakerAddresses = new Set(bakers.map((baker) => baker.address));
    const bakerNames = bakers.map((baker) => plainName(baker.alias)).filter(Boolean);
    const groups = new Map();
    for (const transfer of transfers) {
        const sender = transfer.sender?.address;
        const mutez = Number(transfer.amount);
        const time = Date.parse(transfer.timestamp);
        if (!sender || sender === address || !(mutez > 0) || !Number.isFinite(time)) continue;
        if (!groups.has(sender)) groups.set(sender, { address: sender, alias: transfer.sender.alias || '', amounts: [], days: new Set() });
        const group = groups.get(sender);
        group.amounts.push(mutez);
        group.days.add(Math.floor(time / DAY_MS));
    }
    return [...groups.values()].map(({ amounts, days, ...sender }) => {
        const dates = [...days].sort((left, right) => left - right);
        const gaps = dates.slice(1).map((day, index) => day - dates[index]);
        const everyDays = median(gaps);
        const onTime = gaps.length ? gaps.filter((gap) => Math.abs(gap - everyDays) <= Math.max(1, everyDays * .25)).length / gaps.length : 0;
        const typical = median(amounts);
        const spread = median(amounts.map((amount) => Math.abs(amount - typical))) / typical;
        const knownPayer = bakerAddresses.has(sender.address) ? 'baker' : namesAPayoutWallet(sender.alias, bakerNames) ? 'name' : '';
        const steadyRhythm = dates.length >= 4 && onTime >= .7;
        const steadyAmounts = amounts.length >= 4 && spread <= .35;
        return {
            ...sender,
            count: amounts.length,
            days: dates.length,
            everyDays,
            typicalMutez: Math.round(typical),
            totalMutez: amounts.reduce((sum, amount) => sum + amount, 0),
            knownPayer,
            steadyRhythm,
            steadyAmounts,
            // A contract that pays steadily is usually a shop or an app, not a baker.
            likely: Boolean(knownPayer) || (steadyRhythm && steadyAmounts && !sender.address.startsWith('KT1'))
        };
    }).sort((left, right) => Number(right.likely) - Number(left.likely)
        || Number(Boolean(right.knownPayer)) - Number(Boolean(left.knownPayer))
        || Number(right.steadyRhythm && right.steadyAmounts) - Number(left.steadyRhythm && left.steadyAmounts)
        || right.days - left.days
        || right.count - left.count
        || left.address.localeCompare(right.address));
}

/** Exact decimal XTZ from whole mutez, with no thousands separators. */
export function xtzDecimal(mutez) {
    const whole = Math.round(Number(mutez));
    const digits = String(Math.abs(whole)).padStart(7, '0');
    return `${whole < 0 ? '-' : ''}${digits.slice(0, -6)}.${digits.slice(-6)}`;
}

export function sumRows(rows) {
    return rows.reduce((total, row) => ({
        count: total.count + 1,
        mutez: total.mutez + row.mutez,
        value: total.value + (row.price === null ? 0 : row.mutez / 1e6 * row.price),
        unpriced: total.unpriced + Number(row.price === null)
    }), { count: 0, mutez: 0, value: 0, unpriced: 0 });
}

/** Rows in time order, header first, ready for csvText(). */
export function taxTable(rows, currencyId) {
    const { id, digits } = taxCurrency(currencyId);
    const code = id.toUpperCase();
    return [
        ['Date (UTC)', 'Cycle', 'Type', 'Amount (XTZ)', 'Sender', 'Baker or sender name', 'Transaction hash', `XTZ price (${code})`, `Value (${code})`],
        ...[...rows].sort((left, right) => left.time - right.time || left.type.localeCompare(right.type)).map((row) => [
            new Date(row.time).toISOString().replace('.000Z', 'Z'),
            row.cycle,
            row.type,
            xtzDecimal(row.mutez),
            row.sender,
            row.baker,
            row.hash,
            row.price === null ? '' : row.price.toPrecision(8),
            row.price === null ? '' : (row.mutez / 1e6 * row.price).toFixed(Math.max(digits, 4))
        ])
    ];
}

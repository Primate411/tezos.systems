import assert from 'node:assert/strict';
import { taxYearPeriod } from '../js/features/tax-rewards-model.mjs';
import { bestMonth, buildYear, countVotes, formatTez, mainBaker, yearCardWords, yearShareText } from '../js/features/year-card-model.mjs';

const period = taxYearPeriod(2026);
const now = Date.parse('2027-01-03T00:00:00Z');
const cycles = [
  { index: 1, endTime: '2025-12-31T23:59:00Z' }, { index: 2, endTime: '2026-01-15T00:00:00Z' },
  { index: 3, endTime: '2026-03-10T00:00:00Z' }, { index: 4, endTime: '2026-03-20T00:00:00Z' }, { index: 5, endTime: '2027-01-02T00:00:00Z' }
];
const baker = { address: 'tz1baker', alias: 'Good Baker' };
const staking = [1, 2, 3, 4, 5].map((cycle) => ({ cycle, baker, rewards: cycle * 1_000_000 }));
const base = { cycles, staking, baking: [], delegating: [], period, amountOf: (row) => row.earned, now };

const staker = buildYear({ ...base, votes: 3 });
assert.deepEqual([staker.earned, staker.role, staker.cycles, staker.complete], [9_000_000, 'staked', 3, true], 'only cycles that ended in the year count');
assert.deepEqual(staker.best, { name: 'March', mutez: 7_000_000 });
assert.deepEqual(yearCardWords(staker, { bakerName: 'Good Baker' }), { headline: '9.00 tez', under: 'earned staking', figures: [['Cycles staked', '3'], ['Best month', 'March', '7.00 tez'], ['Votes by my baker', '3', 'Good Baker']] });
assert.equal(buildYear({ ...base, now: Date.parse('2026-03-12T00:00:00Z') }).complete, false, 'a year that is still running says so');
assert.equal(buildYear({ ...base, now: Date.parse('2026-03-12T00:00:00Z') }).cycles, 2, 'an unfinished cycle is not counted');

const bakerYear = buildYear({ ...base, staking: [], baking: [{ cycle: 2, earned: 150_990_000 }, { cycle: 3, earned: 0 }], votes: 0 });
assert.deepEqual(yearCardWords(bakerYear), { headline: '150 tez', under: 'earned baking', figures: [['Cycles baked', '2'], ['Votes cast', '0', '']] }, 'one month of rewards has no best month; a real zero is shown');

const transfers = [{ timestamp: '2026-02-01T00:00:00Z', level: 1, amount: 5_000_000, sender: { address: 'tz1pay' } }, { timestamp: '2026-04-01T00:00:00Z', level: 1, amount: 6_000_000, sender: { address: 'tz1pay' } }];
const delegator = { ...base, staking: [], delegating: [{ cycle: 2, baker }, { cycle: 3, baker }], transfers };
const quiet = buildYear(delegator);
assert.equal(quiet.earned, 0, 'a payout sender never counts before the visitor confirms it');
assert.deepEqual(yearCardWords(quiet), { headline: '2 cycles', under: 'delegated', figures: [] }, 'an unread vote count is left out');
const paid = buildYear({ ...delegator, confirmed: ['tz1pay'] });
assert.equal(paid.earned, 11_000_000);
assert.equal(paid.best.name, 'April');

assert.equal(buildYear({ ...base, staking: [] }), null, 'an empty year has no card');
assert.equal(buildYear({ ...base, staking: [{ cycle: 2, baker, rewards: -5 }] }).earned, 0, 'a loss is not a reward');
assert.equal(countVotes([{ timestamp: '2026-05-01T00:00:00Z', period: { index: 7 } }, { timestamp: '2025-05-01T00:00:00Z', period: { index: 6 } }],
  [{ timestamp: '2026-05-01T00:00:00Z', period: { index: 7 } }, { timestamp: '2026-04-01T00:00:00Z', period: { index: 5 } }], period), 2, 'one vote for each voting period');
assert.deepEqual(mainBaker([{ cycle: 2, baker }, { cycle: 1, baker: { address: 'tz1old' } }], new Set([2])), { address: 'tz1baker', name: 'Good Baker' });
assert.equal(bestMonth([]), null);
assert.deepEqual(['99.999', '100.9', '1234567.8', '0.019'].map((tez) => formatTez(tez * 1e6)), ['99.99 tez', '100 tez', '1,234,567 tez', '0.01 tez'], 'amounts round down');
assert.match(yearShareText(yearCardWords(staker), 2026), /^My Tezos 2026: 9\.00 tez earned staking\.[\s\S]*tezos\.systems\/2026$/);
console.log('ok - year card: finished cycles, best month, votes, confirmed payouts and honest gaps');

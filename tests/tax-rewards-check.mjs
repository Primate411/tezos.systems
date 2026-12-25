import assert from 'node:assert/strict';
import {
  payoutRows, protocolRewardRows, rankPayoutSenders, sumRows, taxPeriod, taxTable, taxYearPeriod, taxYears, xtzDecimal
} from '../js/features/tax-rewards-model.mjs';
import { loadModule } from './lib/browser-source-vm.mjs';

const { csvText } = await loadModule('js/core/utils.js', 'csvText');
const DAY = 86_400_000;
const NOW = Date.parse('2026-12-25T12:00:00Z');
const iso = (time) => new Date(time).toISOString();

// Periods are whole UTC days with both ends included.
const year = taxYearPeriod(2026);
assert.equal(iso(year.start), '2026-01-01T00:00:00.000Z');
assert.equal(iso(year.end), '2027-01-01T00:00:00.000Z');
assert.equal(taxPeriod({ from: '2026-04-06', to: '2026-04-05' }), null);
assert.equal(taxPeriod({ from: '', to: '2026-04-05' }), null);
assert.deepEqual([taxYears(NOW)[0], taxYears(NOW).at(-1)], [2026, 2018]);

// Protocol rewards: finished cycles inside the period only, dated and priced at the cycle's end.
const cycles = [
  { index: 100, firstLevel: 1, lastLevel: 100, endTime: '2025-12-31T23:59:59Z', quote: { usd: 9 } },
  { index: 101, firstLevel: 101, lastLevel: 200, endTime: '2026-01-01T00:00:00Z', quote: { usd: 0.5 } },
  { index: 102, firstLevel: 201, lastLevel: 300, endTime: '2026-06-01T00:00:00Z', quote: { usd: 0.25 } },
  { index: 103, firstLevel: 301, lastLevel: 400, endTime: '2026-07-01T00:00:00Z', quote: {} },
  { index: 104, firstLevel: 401, lastLevel: 500, endTime: '2026-12-26T00:00:00Z', quote: { usd: 0.2 } }
];
const baker = { address: 'tz1Baker', alias: 'QA Baker' };
const staking = protocolRewardRows({
  rows: [[100, 7], [101, 1_500_000], [102, -2], [103, 4_000_000], [104, 9]].map(([cycle, rewards]) => ({ cycle, rewards, baker }))
    .concat({ cycle: 102, rewards: 0, baker }),
  cycles, period: year, currency: 'usd', type: 'Staking reward', amountOf: (row) => row.rewards, now: NOW
});
assert.deepEqual(staking.map((row) => [row.cycle, row.mutez, row.price]), [[101, 1_500_000, 0.5], [102, -2, 0.25], [103, 4_000_000, null]],
  'outside, unfinished and zero cycles are left out; a loss and a missing price are kept');
assert.deepEqual(sumRows(staking), { count: 3, mutez: 5_499_998, value: 0.75 - 0.0000005, unpriced: 1 });

// Payout wallets: a steady daily sender, a superscript name and the baker itself are suggested; a marketplace is not.
let id = 0;
const pay = (address, day, amount, alias) => ({ id: ++id, level: 150, timestamp: iso(year.start + day * DAY + 3_600_000), amount, hash: `o${id}`, quote: { usd: 0.4 }, sender: { address, alias } });
const transfers = [
  ...Array.from({ length: 30 }, (_, day) => pay('tz1Daily', day, 250_000 + (day % 5) * 9_000)),
  ...Array.from({ length: 6 }, (_, week) => pay('tz1Weekly', week * 7 + (week % 2), 2_000_000 + week * 40_000)),
  ...[0, 1, 1, 9, 30, 31].map((day, index) => pay('KT1Market', day, [500_000, 90_000_000, 1_000, 7_000_000, 300, 42_000_000][index], 'objkt.com Marketplace')),
  ...Array.from({ length: 20 }, (_, day) => pay('KT1SteadySales', day * 2, 6_790_000)),
  pay('tz1Named', 3, 5, 'Bake Nug ᵖᵃʸᵒᵘᵗˢ'), pay('tz1Baker', 4, 5), pay('tz1Friend', 5, 1_000_000), pay('tz1Me', 6, 1_000_000)
];
const ranked = rankPayoutSenders(transfers, { bakers: [baker], address: 'tz1Me' });
assert.deepEqual(ranked.filter((sender) => sender.likely).map((sender) => sender.address), ['tz1Baker', 'tz1Named', 'tz1Daily', 'tz1Weekly']);
assert(ranked.some((sender) => sender.address === 'KT1SteadySales'), 'a steady contract is listed, not suggested');
assert(!ranked.some((sender) => sender.address === 'tz1Me'), 'moving XTZ to yourself is never a payout');
assert.equal(ranked.find((sender) => sender.address === 'tz1Daily').everyDays, 1);
assert(rankPayoutSenders([pay('tz1Shop', 1, 5, 'QA Baker Payout Wallet')], { bakers: [baker] })[0].likely);

// Only confirmed senders are exported.
assert.deepEqual(payoutRows({ transfers, senders: [], cycles, period: year, currency: 'usd' }), []);
const payouts = payoutRows({ transfers, senders: ['tz1Daily'], cycles, period: year, currency: 'usd' });
assert.equal(payouts.length, 30);
assert.deepEqual([payouts[0].cycle, payouts[0].hash, payouts[0].price], [101, 'o1', 0.4]);

// The file: exact amounts, time order, and names a spreadsheet cannot run as a formula.
assert.deepEqual([1_500_000, -2, 0, 123_456_789_012].map(xtzDecimal), ['1.500000', '-0.000002', '0.000000', '123456.789012']);
const table = taxTable([...payouts, ...staking], 'usd');
assert.equal(table.length, 34);
assert.deepEqual(table[1], ['2026-01-01T00:00:00Z', 101, 'Staking reward', '1.500000', 'Tezos protocol', 'QA Baker', '', '0.50000000', '0.7500']);
assert.deepEqual(table.at(-1).slice(-2), ['', ''], 'a missing price stays blank, never zero');
for (let index = 2; index < table.length; index += 1) assert(table[index - 1][0] <= table[index][0]);
assert.equal(csvText([['a"b', '=1+1', '-0.000002', null]]), '"a""b","\'=1+1","-0.000002",""\n');

console.log('tax rewards checks passed');

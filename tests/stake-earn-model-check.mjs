import assert from 'node:assert/strict';
import { earningRows, edgeHistories, formatEdge, matchingRows, parseBalance } from '../js/features/stake-earn-model.mjs';

const XTZ = 1e6;
const op = (address, level, edge, activationCycle) => ({ sender: { address }, level, timestamp: `2026-01-0${level}T00:00:00Z`, edgeOfBakingOverStaking: edge, activationCycle });
const histories = edgeHistories([
  op('tz1A', 3, 100_000_000, 1460), op('tz1A', 1, 50_000_000, 1440), op('tz1A', 2, 50_000_000, 1445),
  op('tz1B', 1, 0, 1000), op('tz1C', 1, null, 1000)
]);
assert.deepEqual(histories.get('tz1A').map(({ from, edge, cycle }) => [from, edge, cycle]), [[0.05, 0.1, 1460], [null, 0.05, 1440]],
  'newest first, input order ignored, and repeating the same edge is not a change');
assert.equal(histories.get('tz1B').length, 1);
assert.equal(histories.has('tz1C'), false);

const baker = (address, over = {}) => ({
  address, alias: address, active: true, stakedBalance: 1_000 * XTZ, externalStakedBalance: 0, externalDelegatedBalance: 0,
  limitOfStakingOverBaking: 5_000_000, edgeOfBakingOverStaking: 50_000_000, ...over
});
const rows = (balance, bakers) => earningRows({ balance, bakers, histories, rates: { stake: 8, delegate: 2.5 }, delegationLimit: 9, cycle: 1456 });
const [first, second, third, fourth] = rows(1000, [
  baker('tz1D', { limitOfStakingOverBaking: 0 }), baker('tz1A'), baker('tz1B', { edgeOfBakingOverStaking: 0 }),
  baker('tz1E', { externalStakedBalance: 4_500 * XTZ }), baker('tz1Full', { limitOfStakingOverBaking: 0, externalDelegatedBalance: 9_000 * XTZ })
]);
assert.deepEqual([first.address, first.staked, first.delegated], ['tz1B', 80, 25]);
assert.deepEqual([second.address, second.staked, second.next.cycle], ['tz1A', 76, 1460], 'an edge change still to come is flagged, and today’s edge is used');
assert.equal(first.next, null);
assert.deepEqual([third.stakedNote, fourth.stakedNote].sort(), ['No room', 'Not offered']);
assert.equal(rows(1000, [baker('tz1Full', { limitOfStakingOverBaking: 0, externalDelegatedBalance: 9_000 * XTZ })]).length, 0, 'a baker with no room at all is left out');
assert.equal(rows(1000, [baker('tz1F', { edgeOfBakingOverStaking: 1_000_000_000 })])[0].stakedNote, 'Not offered', 'a 100% edge pays stakers nothing');
assert.equal(matchingRows([first, second], ' TZ1a').length, 1);
assert.deepEqual(['1,000', ' 2 500.5 ', '0', '-1', 'abc', '', '2e9'].map(parseBalance), [1000, 2500.5, null, null, null, null, null]);
assert.deepEqual([0, 0.05, 0.1234, 1].map(formatEdge), ['0%', '5%', '12.34%', '100%']);
console.log('ok - what would I earn: net staked, gross delegated, room and edge history');

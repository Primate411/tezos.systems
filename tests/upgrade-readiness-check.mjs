import assert from 'node:assert/strict';
import { delegatorUpgradeAlert, readinessBoard, upcomingUpgrade, versionReadiness } from '../js/core/upgrade-readiness.mjs';

const A = 'PsViennaAZVMmEM7Fm8VfaY6fyRkyLiN7Cv96jM2yJywf24zK1N';
const B = 'PtViennaBpBo7SqMhW2PbXBeBDnKS4QyyaBb3pQNkAx86WL8Ezc';
const period = (kind, over = {}) => ({ index: 189, epoch: 103, kind, startTime: '2026-12-17T00:00:00Z', endTime: '2026-12-31T00:00:00Z', ...over });
const epoch = { index: 103, proposals: [{ hash: A, votingPower: 5, status: 'active', lastPeriod: 189 }, { hash: B, votingPower: 9, status: 'active', lastPeriod: 189 }] };

const voting = upcomingUpgrade(period('proposal'), epoch);
assert.deepEqual([voting.stage, voting.names, voting.required, voting.activation], ['voting', ['Vienna B', 'Vienna A'], '27.0', '2027-02-25T00:00:00.000Z'],
  'four more two-week periods after Proposal');
assert.equal(upcomingUpgrade(period('promotion'), epoch).activation, '2027-01-14T00:00:00.000Z');
const due = upcomingUpgrade(period('adoption'), { index: 103, proposals: [{ hash: A, votingPower: 5, status: 'rejected', lastPeriod: 185 }, { hash: B, votingPower: 9, status: 'accepted', lastPeriod: 189 }] });
assert.deepEqual([due.stage, due.names, due.activation], ['scheduled', ['Vienna B'], '2026-12-31T00:00:00.000Z']);
assert.equal(upcomingUpgrade(period('proposal'), { index: 103, proposals: [] }).stage, 'none');
assert.equal(upcomingUpgrade(period('proposal'), { ...epoch, index: 102 }), null, 'receipts from two epochs are never mixed');
assert.equal(upcomingUpgrade(null, epoch), null);
const stranger = upcomingUpgrade(period('exploration'), { index: 103, proposals: [{ hash: 'PtUnknownProposalHash', status: 'active', lastPeriod: 189 }] });
assert.deepEqual([stranger.required, stranger.names], [null, ['PtUnknownP…']], 'an unnamed version is not guessed');

const runs = (version) => ({ known: version !== null, version: version || 'Unknown' });
assert.deepEqual(['v27.0', 'v27.1', 'v28.0', 'v26.1', null].map((version) => versionReadiness(runs(version), '27.0')), ['ready', 'ready', 'ready', 'behind', 'unknown']);
assert.equal(versionReadiness(runs('v27.0'), null), 'unknown');

const bakers = [['big', 60, 'v26.1'], ['new', 30, 'v27.0'], ['quiet', 10, null]].map(([address, power, version]) => ({ address, power, software: runs(version) }));
const board = readinessBoard(bakers, due);
assert.deepEqual([board.ready, board.behind, board.unknown, board.readyShare], [1, 1, 1, 30]);
assert.deepEqual(board.rows.map(({ address }) => address), ['big', 'quiet', 'new'], 'once scheduled, those who still have to act come first');
assert.deepEqual(readinessBoard(bakers, voting).rows.map(({ address }) => address), ['new', 'big', 'quiet']);

assert.equal(delegatorUpgradeAlert(runs('v26.1'), voting), null, 'no alarm while bakers are still voting');
assert.equal(delegatorUpgradeAlert(runs('v27.0'), due), null);
assert.equal(delegatorUpgradeAlert(runs(null), due), null, 'an unreported version is not called unready');
assert.deepEqual(delegatorUpgradeAlert(runs('v26.1'), due), { name: 'Vienna B', required: '27.0', version: 'v26.1', activation: due.activation });
console.log('ok - upgrade readiness: schedule, versions, board and delegator alert');
